import { BadRequestException, ConflictException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { getAddress, Transaction, ZeroAddress } from 'ethers';
import { InternalClients, PreparationRejected } from './internal-clients';
import { PreparedTransfer, TERMINAL_STATUSES, WithdrawalEntity } from './withdrawal.entity';

@Injectable()
export class WithdrawalsService {
  constructor(private readonly db: DataSource, private readonly clients: InternalClients) {}

  async wallet() {
    const wallet = await this.clients.operatorWallet();
    if (!this.uuid(wallet.id) || wallet.type !== 'OPERATOR' || wallet.chainId !== '11155111') {
      throw new ServiceUnavailableException('A valid Sepolia operator wallet is required.');
    }
    return { id: wallet.id, address: getAddress(wallet.address), type: wallet.type, chainId: wallet.chainId };
  }

  async create(key: string, input: unknown) {
    if (!this.uuid(key)) throw new BadRequestException('Idempotency-Key must be a UUID.');
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid withdrawal request.');
    const body = input as Record<string, unknown>;
    if (Object.keys(body).some(field => !['recipientAddress', 'amountWei'].includes(field))) throw new BadRequestException('Unknown withdrawal field.');
    let recipient: string;
    try { recipient = getAddress(String(body.recipientAddress)); }
    catch { throw new BadRequestException('Invalid recipient address.'); }
    const amount = body.amountWei;
    if (recipient === ZeroAddress || typeof amount !== 'string' || !/^[1-9][0-9]{0,77}$/.test(amount)
      || BigInt(amount) >= 2n ** 256n) throw new BadRequestException('Invalid transfer amount or recipient.');
    key = key.toLowerCase();
    const repo = this.db.getRepository(WithdrawalEntity);
    const existing = await repo.findOneBy({ idempotencyKey: key });
    if (existing) return this.replay(existing, recipient, amount);
    const wallet = await this.wallet();
    if (wallet.address === recipient) throw new BadRequestException('Sender and recipient must differ.');
    const entry = repo.create({
      id: randomUUID(), idempotencyKey: key, walletId: wallet.id, fromAddress: wallet.address,
      toAddress: recipient, chainId: '11155111', amountWei: amount, status: 'REQUESTED',
    });
    try { await repo.save(entry); }
    catch (error) {
      if ((error as { code?: string }).code !== '23505') throw new ServiceUnavailableException('Could not persist withdrawal request.');
      const duplicate = await repo.findOneBy({ idempotencyKey: key });
      if (duplicate) return this.replay(duplicate, recipient, amount);
      throw new ConflictException('Another withdrawal from this sender is still in progress.');
    }
    // The request is durably committed before signing or broadcasting can start.
    await this.process(entry.id);
    return this.get(entry.id);
  }

  async get(id: string) {
    if (!this.uuid(id)) throw new BadRequestException('Invalid withdrawal identifier.');
    const entry = await this.db.getRepository(WithdrawalEntity).findOneBy({ id });
    if (!entry) throw new NotFoundException('Withdrawal not found.');
    return this.publicRecord(entry);
  }

  async list() {
    const entries = await this.db.getRepository(WithdrawalEntity).find({ order: { requestedAt: 'DESC' }, take: 50 });
    return entries.map(entry => this.publicRecord(entry));
  }

  async recover() {
    const entries = await this.db.getRepository(WithdrawalEntity).createQueryBuilder('w')
      .where('w.status NOT IN (:...terminal)', { terminal: [...TERMINAL_STATUSES, 'REVIEW_REQUIRED'] })
      .orderBy('w.requestedAt', 'ASC').take(50).getMany();
    for (const entry of entries) await this.process(entry.id);
  }

  async process(id: string): Promise<void> {
    const runner = this.db.createQueryRunner();
    let locked = false;
    try {
      await runner.connect();
      const [result] = await runner.query('SELECT pg_try_advisory_lock(hashtext($1), hashtext($2)) AS locked', ['ledger.withdrawal', id]);
      locked = result.locked;
      if (!locked) return;
      const repo = runner.manager.getRepository(WithdrawalEntity);
      // TypeORM removes select:false properties from the object passed to save.
      // Persist a copy so signed bytes and prepared input remain available to this worker.
      const persist = (value: WithdrawalEntity) => repo.save(repo.create({ ...value }));
      const entry = await repo.createQueryBuilder('w').addSelect(['w.prepared', 'w.signedTransaction'])
        .where('w.id = :id', { id }).getOne();
      if (!entry || TERMINAL_STATUSES.includes(entry.status) || entry.status === 'REVIEW_REQUIRED') return;
      try {
        if (entry.status === 'REQUESTED') {
          const quote = await this.clients.prepare(entry.fromAddress, entry.toAddress, entry.amountWei);
          const prepared: PreparedTransfer = {
            chainId: quote.chainId, fromAddress: quote.fromAddress, toAddress: quote.toAddress, amountWei: quote.amountWei,
            nonce: quote.nonce, gasLimit: quote.gasLimit, maxFeePerGas: quote.maxFeePerGas, maxPriorityFeePerGas: quote.maxPriorityFeePerGas,
          };
          this.validatePrepared(entry, prepared);
          if (BigInt(quote.balanceWei) < BigInt(entry.amountWei) + BigInt(quote.gasLimit) * BigInt(quote.maxFeePerGas)) {
            entry.status = 'FAILED'; entry.errorCode = 'INSUFFICIENT_FUNDS'; await persist(entry); return;
          }
          entry.prepared = prepared; entry.nonce = quote.nonce; entry.status = 'PREPARED'; entry.errorCode = null;
          await persist(entry);
        }
        if (entry.status === 'PREPARED') {
          const signed = await this.clients.sign(entry.walletId, entry.prepared!);
          if (!this.matchesSignature(entry.prepared!, signed.signedTransaction, signed.txHash)) {
            entry.status = 'REVIEW_REQUIRED'; entry.errorCode = 'SIGNATURE_MISMATCH'; await persist(entry); return;
          }
          entry.signedTransaction = signed.signedTransaction; entry.txHash = signed.txHash;
          entry.status = 'SIGNED'; entry.errorCode = null;
          await persist(entry);
        }
        if (entry.txHash && entry.signedTransaction) {
          const state = await this.clients.status(entry.txHash);
          if (state.chainId !== entry.chainId || state.txHash.toLowerCase() !== entry.txHash.toLowerCase()) throw new Error('Invalid status response.');
          if (state.state === 'MINED') {
            if (!Number.isSafeInteger(state.blockNumber) || !state.blockHash || !state.minedAt || !state.feeWei
              || typeof state.success !== 'boolean' || typeof state.finalized !== 'boolean') throw new Error('Incomplete receipt.');
            entry.status = state.finalized ? (state.success ? 'CONFIRMED' : 'REVERTED') : 'MINED';
            entry.blockNumber = String(state.blockNumber); entry.blockHash = state.blockHash;
            entry.minedAt = new Date(state.minedAt); entry.feeWei = state.feeWei;
            entry.executionSucceeded = state.success; entry.errorCode = state.success ? null : 'EXECUTION_REVERTED';
            entry.finalizedAt = state.finalized ? new Date() : null;
            await persist(entry); return;
          }
          // Reorg or unknown result: keep the reservation and reconcile this exact signed transaction.
          entry.blockNumber = null; entry.blockHash = null; entry.minedAt = null;
          entry.feeWei = null; entry.executionSucceeded = null;
          entry.status = state.state === 'PENDING' ? 'BROADCAST' : 'SIGNED';
          await persist(entry);
          if (state.state !== 'PENDING') {
            const broadcast = await this.clients.broadcast(entry.signedTransaction);
            if (broadcast.txHash.toLowerCase() !== entry.txHash.toLowerCase() || broadcast.chainId !== entry.chainId) throw new Error('Broadcast response mismatch.');
          }
          entry.status = 'BROADCAST'; entry.broadcastAt ??= new Date(); entry.errorCode = null;
          await persist(entry);
        }
      } catch (error) {
        // No raw provider errors or signed payloads in logs/responses. Never release an uncertain transfer.
        if (entry.status === 'REQUESTED' && error instanceof PreparationRejected) {
          entry.status = 'FAILED'; entry.errorCode = error.code;
        } else entry.errorCode = 'RECONCILIATION_PENDING';
        await persist(entry);
      }
    } catch {
      throw new ServiceUnavailableException('Withdrawal state could not be confirmed. Retry with the same idempotency key.');
    } finally {
      try {
        if (locked) await runner.query('SELECT pg_advisory_unlock(hashtext($1), hashtext($2))', ['ledger.withdrawal', id]);
      } catch {
        // A disconnected session releases its advisory locks on the database side.
      } finally { await runner.release(); }
    }
  }

  private validatePrepared(entry: WithdrawalEntity, tx: PreparedTransfer) {
    if (tx.chainId !== entry.chainId || tx.fromAddress !== entry.fromAddress || tx.toAddress !== entry.toAddress
      || tx.amountWei !== entry.amountWei || !Number.isSafeInteger(tx.nonce) || tx.nonce < 0
      || ![tx.gasLimit, tx.maxFeePerGas, tx.maxPriorityFeePerGas].every(value => typeof value === 'string' && /^(0|[1-9][0-9]{0,77})$/.test(value))
      || BigInt(tx.gasLimit) < 21000n || BigInt(tx.gasLimit) > 500000n || BigInt(tx.maxFeePerGas) <= 0n
      || BigInt(tx.maxPriorityFeePerGas) > BigInt(tx.maxFeePerGas)) throw new Error('Invalid fee quote.');
  }

  private matchesSignature(expected: PreparedTransfer, serialized: string, hash: string): boolean {
    try {
      const tx = Transaction.from(serialized);
      return tx.isSigned() && tx.type === 2 && tx.hash === hash && tx.from === expected.fromAddress
        && tx.to === expected.toAddress && tx.chainId.toString() === expected.chainId
        && tx.value.toString() === expected.amountWei && tx.nonce === expected.nonce
        && tx.gasLimit.toString() === expected.gasLimit && tx.maxFeePerGas?.toString() === expected.maxFeePerGas
        && tx.maxPriorityFeePerGas?.toString() === expected.maxPriorityFeePerGas
        && tx.data === '0x' && (tx.accessList?.length ?? 0) === 0;
    } catch { return false; }
  }

  private replay(entry: WithdrawalEntity, recipient: string, amount: string) {
    if (entry.toAddress !== recipient || entry.amountWei !== amount) throw new ConflictException('Idempotency key already used with another request.');
    return this.publicRecord(entry);
  }

  private uuid(value: unknown): value is string {
    return typeof value === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
  }

  private publicRecord(entry: WithdrawalEntity) {
    return {
      id: entry.id, fromAddress: entry.fromAddress, toAddress: entry.toAddress,
      chainId: entry.chainId, amountWei: entry.amountWei, status: entry.status,
      txHash: entry.txHash ?? null, nonce: entry.nonce ?? null, errorCode: entry.errorCode ?? null,
      blockNumber: entry.blockNumber ?? null, blockHash: entry.blockHash ?? null,
      feeWei: entry.feeWei ?? null, executionSucceeded: entry.executionSucceeded ?? null,
      requestedAt: entry.requestedAt, broadcastAt: entry.broadcastAt ?? null,
      minedAt: entry.minedAt ?? null, finalizedAt: entry.finalizedAt ?? null, updatedAt: entry.updatedAt,
    };
  }
}
