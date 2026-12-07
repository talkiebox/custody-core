import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Wallet, Transaction } from 'ethers';
import { InternalClients, PreparationRejected } from './internal-clients';
import { WithdrawalEntity } from './withdrawal.entity';
import { WithdrawalsService } from './withdrawals.service';

describe('withdrawal state machine', () => {
  const sender = Wallet.createRandom();
  const to = Wallet.createRandom().address;
  let row: WithdrawalEntity;
  let persisted: WithdrawalEntity;
  let service: WithdrawalsService;
  let clients: Record<string, jest.Mock>;
  let repo: Record<string, jest.Mock>;
  let runner: { connect: jest.Mock; query: jest.Mock; release: jest.Mock; manager: { getRepository: () => unknown } };

  beforeEach(() => {
    row = Object.assign(new WithdrawalEntity(), { id: randomUUID(), idempotencyKey: randomUUID(), walletId: randomUUID(),
      fromAddress: sender.address, toAddress: to, amountWei: '1', chainId: '11155111', status: 'REQUESTED', requestedAt: new Date() });
    persisted = structuredClone(row);
    const builder: Record<string, jest.Mock> = {};
    for (const method of ['addSelect', 'where', 'orderBy', 'take']) builder[method] = jest.fn().mockReturnValue(builder);
    builder.getOne = jest.fn().mockImplementation(async () => Object.assign(new WithdrawalEntity(), structuredClone(persisted)));
    builder.getMany = jest.fn().mockImplementation(async () => [structuredClone(persisted)]);
    repo = {
      createQueryBuilder: jest.fn().mockReturnValue(builder),
      save: jest.fn().mockImplementation(async value => {
        persisted = structuredClone(value);
        delete value.prepared; delete value.signedTransaction; // TypeORM select:false save behavior
        return value;
      }),
      findOneBy: jest.fn().mockImplementation(async query => query.id || query.idempotencyKey === persisted.idempotencyKey ? structuredClone(persisted) : null),
      create: jest.fn().mockImplementation(value => value), find: jest.fn().mockImplementation(async () => [structuredClone(persisted)]),
    };
    runner = { connect: jest.fn(), query: jest.fn().mockResolvedValue([{ locked: true }]), release: jest.fn(), manager: { getRepository: () => repo } };
    clients = {
      operatorWallet: jest.fn().mockResolvedValue({ id: row.walletId, address: sender.address, type: 'OPERATOR', chainId: '11155111' }),
      prepare: jest.fn().mockResolvedValue({ chainId: '11155111', fromAddress: sender.address, toAddress: to, amountWei: '1',
        nonce: 8, gasLimit: '25200', maxFeePerGas: '10', maxPriorityFeePerGas: '2', balanceWei: '1000000' }),
      sign: jest.fn().mockImplementation(async (_id, tx) => {
        expect(persisted.status).toBe('PREPARED');
        const signedTransaction = await sender.signTransaction({ type: 2, chainId: BigInt(tx.chainId), to: tx.toAddress,
          value: BigInt(tx.amountWei), nonce: tx.nonce, gasLimit: BigInt(tx.gasLimit), maxFeePerGas: BigInt(tx.maxFeePerGas), maxPriorityFeePerGas: BigInt(tx.maxPriorityFeePerGas) });
        return { signedTransaction, txHash: Transaction.from(signedTransaction).hash };
      }),
      status: jest.fn().mockImplementation(async hash => ({ txHash: hash, chainId: '11155111', state: 'UNKNOWN' })),
      broadcast: jest.fn().mockImplementation(async signed => {
        expect(persisted.signedTransaction).toBe(signed);
        expect(persisted.txHash).toBe(Transaction.from(signed).hash);
        return { txHash: persisted.txHash, chainId: '11155111' };
      }),
    };
    service = new WithdrawalsService({ getRepository: () => repo, createQueryRunner: () => runner } as unknown as DataSource,
      clients as unknown as InternalClients);
  });

  it('uses the operator selected by wallet without a configured wallet ID', async () => {
    expect(await service.wallet()).toMatchObject({ id: row.walletId, type: 'OPERATOR', address: sender.address });
    expect(clients.operatorWallet).toHaveBeenCalledWith();
  });

  it('refuses a user wallet returned as the operator', async () => {
    clients.operatorWallet.mockResolvedValue({ id: row.walletId, address: sender.address, type: 'USER', chainId: '11155111' });
    await expect(service.create(randomUUID(), { recipientAddress: to, amountWei: '1' })).rejects.toThrow('operator wallet');
    expect(repo.save).not.toHaveBeenCalled();
  });

  it('persists request, prepared input and signed bytes before broadcasting', async () => {
    await service.process(row.id);
    expect(persisted.status).toBe('BROADCAST');
    expect(persisted.nonce).toBe(8);
    expect(clients.sign).toHaveBeenCalledTimes(1);
    expect(clients.broadcast).toHaveBeenCalledTimes(1);
    expect(runner.release).toHaveBeenCalled();
    const response = await service.get(row.id);
    expect(response).not.toHaveProperty('signedTransaction');
    expect(response).not.toHaveProperty('prepared');
  });

  it('rejects insufficient funds including maximum gas commitment before signing', async () => {
    clients.prepare.mockResolvedValue({ ...await clients.prepare(), balanceWei: '252000' });
    await service.process(row.id);
    expect(persisted).toMatchObject({ status: 'FAILED', errorCode: 'INSUFFICIENT_FUNDS' });
    expect(clients.sign).not.toHaveBeenCalled();
  });

  it('releases an unsigned request rejected by gas estimation', async () => {
    clients.prepare.mockRejectedValue(new PreparationRejected('INSUFFICIENT_FUNDS'));
    await service.process(row.id);
    expect(persisted).toMatchObject({ status: 'FAILED', errorCode: 'INSUFFICIENT_FUNDS' });
    expect(clients.sign).not.toHaveBeenCalled();
  });

  it('keeps nonce and signed bytes after an ambiguous broadcast and recovers without re-signing', async () => {
    clients.broadcast.mockRejectedValueOnce(new Error('timeout including sensitive payload'));
    await service.process(row.id);
    expect(persisted).toMatchObject({ status: 'SIGNED', errorCode: 'RECONCILIATION_PENDING' });
    const signed = persisted.signedTransaction;
    await service.recover();
    expect(persisted.status).toBe('BROADCAST');
    expect(clients.sign).toHaveBeenCalledTimes(1);
    expect(clients.broadcast).toHaveBeenNthCalledWith(2, signed);
    expect(JSON.stringify(await service.get(row.id))).not.toContain('sensitive');
  });

  it('reuses prepared nonce when signing must be retried after restart', async () => {
    clients.sign.mockRejectedValueOnce(new Error('sign timeout'));
    await service.process(row.id);
    expect(persisted.status).toBe('PREPARED');
    await service.recover();
    expect(clients.prepare).toHaveBeenCalledTimes(1);
    expect(persisted.nonce).toBe(8);
  });

  it('does not sign or broadcast when another process holds the lock', async () => {
    runner.query.mockResolvedValue([{ locked: false }]);
    await service.process(row.id);
    expect(clients.prepare).not.toHaveBeenCalled();
    expect(clients.sign).not.toHaveBeenCalled();
  });

  it('quarantines signature mismatch without broadcasting', async () => {
    clients.sign.mockResolvedValue({ signedTransaction: '0xdead', txHash: 'wrong' });
    await service.process(row.id);
    expect(persisted).toMatchObject({ status: 'REVIEW_REQUIRED', errorCode: 'SIGNATURE_MISMATCH' });
    expect(clients.broadcast).not.toHaveBeenCalled();
  });

  it.each([true, false])('waits for finality before releasing successful or reverted transfers (%s)', async success => {
    await service.process(row.id);
    clients.status.mockImplementation(async hash => ({ txHash: hash, chainId: '11155111', state: 'MINED', success,
      blockNumber: 42, blockHash: '0x' + 'a'.repeat(64), minedAt: new Date().toISOString(), feeWei: '210000', finalized: false }));
    await service.process(row.id);
    expect(persisted.status).toBe('MINED');
    clients.status.mockResolvedValue({ ...await clients.status(persisted.txHash), finalized: true });
    await service.process(row.id);
    expect(persisted.status).toBe(success ? 'CONFIRMED' : 'REVERTED');
  });

  it('reconciles the same transaction after its mined block disappears', async () => {
    await service.process(row.id);
    persisted.status = 'MINED'; persisted.blockHash = 'old'; persisted.blockNumber = '42';
    await service.process(row.id);
    expect(persisted.blockHash).toBeNull();
    expect(persisted.status).toBe('BROADCAST');
    expect(clients.sign).toHaveBeenCalledTimes(1);
  });

  it('returns the original record for the same request key and rejects a changed payload', async () => {
    expect(await service.create(row.idempotencyKey, { recipientAddress: to, amountWei: '1' })).toMatchObject({ id: row.id });
    await expect(service.create(row.idempotencyKey, { recipientAddress: to, amountWei: '2' })).rejects.toThrow('another request');
    expect(clients.operatorWallet).not.toHaveBeenCalled();
  });

  it('rejects an overlapping sender request when the database unique index wins the race', async () => {
    repo.save.mockRejectedValue({ code: '23505' });
    await expect(service.create(randomUUID(), { recipientAddress: to, amountWei: '1' })).rejects.toThrow('still in progress');
    expect(clients.prepare).not.toHaveBeenCalled();
  });

  it('does not sign or broadcast if recording the prepared state fails', async () => {
    repo.save.mockRejectedValue(new Error('database unavailable'));
    await expect(service.process(row.id)).rejects.toThrow('same idempotency key');
    expect(clients.sign).not.toHaveBeenCalled();
    expect(clients.broadcast).not.toHaveBeenCalled();
  });
});
