import { ConfigService } from '@nestjs/config';
import { JsonRpcProvider, Wallet } from 'ethers';
import { TransactionsService } from './transactions.service';

jest.mock('ethers', () => ({ ...jest.requireActual('ethers'), JsonRpcProvider: jest.fn() }));

describe('gateway transaction operations', () => {
  const sender = Wallet.createRandom();
  const to = Wallet.createRandom().address;
  let service: TransactionsService;
  let provider: Record<string, jest.Mock>;

  beforeEach(() => {
    provider = {
      getNetwork: jest.fn().mockResolvedValue({ chainId: 11155111n }),
      getBalance: jest.fn().mockResolvedValue(1000000n), getTransactionCount: jest.fn().mockResolvedValue(7),
      getFeeData: jest.fn().mockResolvedValue({ maxFeePerGas: 10n, maxPriorityFeePerGas: 2n }),
      estimateGas: jest.fn().mockResolvedValue(21000n), getTransaction: jest.fn().mockResolvedValue(null),
      broadcastTransaction: jest.fn().mockResolvedValue({}), getTransactionReceipt: jest.fn().mockResolvedValue(null),
      getBlock: jest.fn(), destroy: jest.fn(),
    };
    (JsonRpcProvider as unknown as jest.Mock).mockImplementation(() => provider);
    service = new TransactionsService(new ConfigService({ BLOCKCHAIN_RPC_URL: 'http://rpc.invalid' }));
  });

  it('quotes integer fees with a 20 percent gas margin and pending nonce', async () => {
    const result = await service.prepare({ fromAddress: sender.address, toAddress: to, amountWei: '1' });
    expect(result).toMatchObject({ chainId: '11155111', amountWei: '1', gasLimit: '25200', nonce: 7, balanceWei: '1000000' });
    expect(provider.getBalance).toHaveBeenCalledWith(sender.address, 'latest');
    expect(provider.getTransactionCount).toHaveBeenCalledWith(sender.address, 'pending');
  });

  it.each(['1.2', '0', '-1', '1e18', (2n ** 256n).toString()])('rejects invalid amounts before RPC', async amountWei => {
    await expect(service.prepare({ fromAddress: sender.address, toAddress: to, amountWei })).rejects.toThrow();
    expect(provider.getNetwork).not.toHaveBeenCalled();
  });

  it('rejects a wrong RPC network', async () => {
    provider.getNetwork.mockResolvedValue({ chainId: 1n });
    await expect(service.prepare({ fromAddress: sender.address, toAddress: to, amountWei: '1' })).rejects.toThrow('Sepolia');
    expect(provider.estimateGas).not.toHaveBeenCalled();
  });

  it('rejects insufficient transfer funds before gas estimation', async () => {
    provider.getBalance.mockResolvedValue(0n);
    await expect(service.prepare({ fromAddress: sender.address, toAddress: to, amountWei: '1' })).rejects.toMatchObject({
      response: expect.objectContaining({ code: 'INSUFFICIENT_FUNDS' }),
    });
    expect(provider.estimateGas).not.toHaveBeenCalled();
  });

  it('sanitizes RPC failures', async () => {
    provider.estimateGas.mockRejectedValue(new Error('secret-rpc-url-and-signed-payload'));
    await expect(service.prepare({ fromAddress: sender.address, toAddress: to, amountWei: '1' })).rejects.toThrow('Blockchain request failed');
  });

  it('rebroadcasts the same signed bytes and handles already known transactions', async () => {
    const signedTransaction = await sender.signTransaction({ type: 2, chainId: 11155111, to, value: 1n,
      nonce: 7, gasLimit: 25200n, maxFeePerGas: 10n, maxPriorityFeePerGas: 2n });
    const first = await service.broadcast({ signedTransaction });
    expect(provider.broadcastTransaction).toHaveBeenCalledWith(signedTransaction);
    provider.getTransaction.mockResolvedValue({ hash: first.txHash });
    expect(await service.broadcast({ signedTransaction })).toEqual(first);
    expect(provider.broadcastTransaction).toHaveBeenCalledTimes(1);
  });

  it('keeps unknown or reorged receipts separate from execution failure', async () => {
    const hash = '0x' + 'a'.repeat(64);
    expect(await service.status(hash)).toMatchObject({ state: 'UNKNOWN' });
    provider.getTransactionReceipt.mockResolvedValue({ blockNumber: 5, blockHash: 'old' });
    provider.getBlock.mockResolvedValue({ number: 5, hash: 'new' });
    expect(await service.status(hash)).toMatchObject({ state: 'UNKNOWN' });
  });

  it('reports execution outcome separately from finality', async () => {
    provider.getTransactionReceipt.mockResolvedValue({ blockNumber: 5, blockHash: 'canonical', status: 0, fee: 42000n });
    provider.getBlock.mockImplementation(async block => block === 'finalized'
      ? { number: 4 } : { number: 5, hash: 'canonical', timestamp: 1700000000 });
    expect(await service.status('0x' + 'a'.repeat(64))).toMatchObject({ state: 'MINED', success: false, finalized: false, feeWei: '42000' });
  });
});
