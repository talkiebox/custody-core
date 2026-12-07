import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PreparedTransfer } from './withdrawal.entity';

export interface ReceiptState {
  txHash: string; chainId: string; state: 'UNKNOWN' | 'PENDING' | 'MINED';
  success?: boolean; blockNumber?: number; blockHash?: string;
  minedAt?: string; feeWei?: string; finalized?: boolean;
}

export class PreparationRejected extends Error {
  constructor(readonly code: 'INSUFFICIENT_FUNDS' | 'TRANSFER_REJECTED') { super(code); }
}

@Injectable()
export class InternalClients {
  constructor(private readonly config: ConfigService) {}

  operatorWallet(): Promise<{ id: string; address: string; type: string; chainId: string }> {
    return this.request('WALLET_URL', 'wallets/operator');
  }
  prepare(fromAddress: string, toAddress: string, amountWei: string): Promise<PreparedTransfer & { balanceWei: string }> {
    return this.request('GATEWAY_URL', 'transactions/prepare', { fromAddress, toAddress, amountWei });
  }
  sign(id: string, prepared: PreparedTransfer): Promise<{ signedTransaction: string; txHash: string }> {
    return this.request('WALLET_URL', `wallets/${encodeURIComponent(id)}/sign`, prepared);
  }
  broadcast(signedTransaction: string): Promise<{ txHash: string; chainId: string }> {
    return this.request('GATEWAY_URL', 'transactions/broadcast', { signedTransaction });
  }
  status(txHash: string): Promise<ReceiptState> {
    return this.request('GATEWAY_URL', `transactions/${encodeURIComponent(txHash)}`);
  }

  private async request<T>(service: 'WALLET_URL' | 'GATEWAY_URL', path: string, body?: unknown): Promise<T> {
    const token = this.config.get<string>('INTERNAL_API_TOKEN');
    if (!token || token.length < 32) throw new ServiceUnavailableException('Internal authentication is not configured.');
    const base = this.config.get<string>(service, service === 'WALLET_URL' ? 'http://127.0.0.1:3002/api/v1' : 'http://127.0.0.1:3001/api/v1');
    try {
      const response = await fetch(`${base.replace(/\/$/, '')}/${path}`, {
        method: body === undefined ? 'GET' : 'POST', redirect: 'error', signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (!response.ok) {
        if (service === 'GATEWAY_URL' && path === 'transactions/prepare' && response.status === 400) {
          const rejection = await response.json() as { code?: string };
          if (rejection.code === 'INSUFFICIENT_FUNDS' || rejection.code === 'TRANSFER_REJECTED') throw new PreparationRejected(rejection.code);
        }
        throw new Error('Downstream rejected request.');
      }
      return await response.json() as T;
    } catch (error) {
      if (error instanceof PreparationRejected) throw error;
      throw new ServiceUnavailableException('Internal service unavailable.');
    }
  }
}
