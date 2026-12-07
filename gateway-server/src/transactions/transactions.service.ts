import { BadRequestException, Injectable, OnModuleDestroy, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FetchRequest, getAddress, JsonRpcProvider, Transaction, ZeroAddress } from 'ethers';

const CHAIN_ID = 11155111n;

@Injectable()
export class TransactionsService implements OnModuleDestroy {
  private readonly provider: JsonRpcProvider;

  constructor(config: ConfigService) {
    const url = config.get<string>('BLOCKCHAIN_RPC_URL');
    if (!url) throw new ServiceUnavailableException('BLOCKCHAIN_RPC_URL is not configured.');
    const request = new FetchRequest(url);
    request.timeout = 10000;
    this.provider = new JsonRpcProvider(request, CHAIN_ID, { cacheTimeout: -1 });
  }

  onModuleDestroy() { this.provider.destroy(); }

  async prepare(input: unknown) {
    const body = this.body(input);
    const from = this.address(body.fromAddress);
    const to = this.address(body.toAddress);
    const value = this.amount(body.amountWei);
    if (to === ZeroAddress || from === to) throw new BadRequestException('Invalid recipient.');
    return this.rpc(async () => {
      await this.checkNetwork();
      const [balance, nonce, fees] = await Promise.all([
        this.provider.getBalance(from, 'latest'),
        this.provider.getTransactionCount(from, 'pending'),
        this.provider.getFeeData(),
      ]);
      if (balance < value) throw new BadRequestException({ code: 'INSUFFICIENT_FUNDS', message: 'Insufficient balance for transfer.' });
      let estimate: bigint;
      try { estimate = await this.provider.estimateGas({ from, to, value, data: '0x' }); }
      catch (error) {
        const code = (error as { code?: string }).code;
        if (code === 'INSUFFICIENT_FUNDS' || code === 'CALL_EXCEPTION') {
          throw new BadRequestException({ code: code === 'INSUFFICIENT_FUNDS' ? code : 'TRANSFER_REJECTED', message: 'Transfer estimation rejected.' });
        }
        throw error;
      }
      if (fees.maxFeePerGas == null || fees.maxPriorityFeePerGas == null) {
        throw new ServiceUnavailableException('EIP-1559 fee data unavailable.');
      }
      const gasLimit = (estimate * 120n + 99n) / 100n;
      if (gasLimit > 500000n) throw new BadRequestException('Gas limit exceeds the supported transfer limit.');
      return {
        chainId: CHAIN_ID.toString(), fromAddress: from, toAddress: to,
        amountWei: value.toString(), balanceWei: balance.toString(), nonce,
        gasLimit: gasLimit.toString(), maxFeePerGas: fees.maxFeePerGas.toString(),
        maxPriorityFeePerGas: fees.maxPriorityFeePerGas.toString(),
      };
    });
  }

  async broadcast(input: unknown) {
    const body = this.body(input);
    if (typeof body.signedTransaction !== 'string' || !/^0x[0-9a-fA-F]+$/.test(body.signedTransaction)
      || body.signedTransaction.length > 10000) throw new BadRequestException('Invalid signed transaction.');
    let tx: Transaction;
    try { tx = Transaction.from(body.signedTransaction); }
    catch { throw new BadRequestException('Invalid signed transaction.'); }
    if (!tx.isSigned() || tx.chainId !== CHAIN_ID || tx.type !== 2 || !tx.to
      || tx.to === ZeroAddress || tx.data !== '0x' || tx.value <= 0n || tx.gasLimit > 500000n) {
      throw new BadRequestException('Only signed Sepolia ETH transfers are supported.');
    }
    return this.rpc(async () => {
      await this.checkNetwork();
      // Retrying an accepted transaction must not require a new signature or nonce.
      const known = await this.provider.getTransaction(tx.hash!);
      if (!known) await this.provider.broadcastTransaction(body.signedTransaction as string);
      return { txHash: tx.hash, chainId: CHAIN_ID.toString() };
    });
  }

  async status(hash: string) {
    if (!/^0x[0-9a-fA-F]{64}$/.test(hash)) throw new BadRequestException('Invalid transaction hash.');
    return this.rpc(async () => {
      await this.checkNetwork();
      const receipt = await this.provider.getTransactionReceipt(hash);
      if (!receipt) {
        const tx = await this.provider.getTransaction(hash);
        return { txHash: hash, chainId: CHAIN_ID.toString(), state: tx ? 'PENDING' : 'UNKNOWN' };
      }
      const [block, finalized] = await Promise.all([
        this.provider.getBlock(receipt.blockNumber), this.provider.getBlock('finalized'),
      ]);
      if (!block || block.hash !== receipt.blockHash) {
        return { txHash: hash, chainId: CHAIN_ID.toString(), state: 'UNKNOWN' };
      }
      return {
        txHash: hash, chainId: CHAIN_ID.toString(), state: 'MINED',
        success: receipt.status === 1, blockNumber: receipt.blockNumber,
        blockHash: receipt.blockHash, minedAt: new Date(block.timestamp * 1000).toISOString(),
        feeWei: receipt.fee.toString(), finalized: !!finalized && finalized.number >= block.number,
      };
    });
  }

  private async checkNetwork() {
    if ((await this.provider.getNetwork()).chainId !== CHAIN_ID) {
      throw new ServiceUnavailableException('Configured RPC must use Ethereum Sepolia.');
    }
  }

  private async rpc<T>(operation: () => Promise<T>): Promise<T> {
    try { return await operation(); }
    catch (error) {
      if (error instanceof BadRequestException || error instanceof ServiceUnavailableException) throw error;
      // Provider exceptions can contain RPC credentials and raw signed payloads.
      throw new ServiceUnavailableException('Blockchain request failed; reconcile the existing transaction before retrying.');
    }
  }

  private body(value: unknown): Record<string, unknown> {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BadRequestException('Invalid request.');
    return value as Record<string, unknown>;
  }

  private address(value: unknown): string {
    try { if (typeof value === 'string') return getAddress(value); } catch { /* sanitized below */ }
    throw new BadRequestException('Invalid EVM address.');
  }

  private amount(value: unknown): bigint {
    if (typeof value !== 'string' || !/^[1-9][0-9]{0,77}$/.test(value) || BigInt(value) >= 2n ** 256n) {
      throw new BadRequestException('amountWei must be a positive uint256 decimal string.');
    }
    return BigInt(value);
  }
}
