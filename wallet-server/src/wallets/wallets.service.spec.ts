import { ConfigService } from '@nestjs/config';
import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Wallet, Transaction } from 'ethers';
import { KeyCipher } from './key-cipher';
import { WalletsService } from './wallets.service';

describe('offline wallet signing', () => {
  const wallet = Wallet.createRandom();
  const id = randomUUID();
  const key = randomBytes(32).toString('base64');
  const row = { id, type: 'OPERATOR', address: wallet.address, encryptedKey: new KeyCipher(key).encrypt(wallet.privateKey, `${id}:${wallet.address}:11155111`) };
  const repo = { findOne: jest.fn(), findOneBy: jest.fn() };
  const service = new WalletsService({ getRepository: () => repo } as unknown as DataSource, new ConfigService({ WALLET_ENCRYPTION_KEY: key }));
  const request = { chainId: '11155111', fromAddress: wallet.address, toAddress: Wallet.createRandom().address,
    amountWei: '1', nonce: 3, gasLimit: '25200', maxFeePerGas: '1000000000', maxPriorityFeePerGas: '100000000' };

  beforeEach(() => { repo.findOne.mockResolvedValue(row); repo.findOneBy.mockResolvedValue(row); });

  it('signs the exact transaction without a provider and recovers the sender', async () => {
    const result = await service.sign(id, request);
    const tx = Transaction.from(result.signedTransaction);
    expect(tx.from).toBe(wallet.address);
    expect(tx.hash).toBe(result.txHash);
    expect(tx.chainId).toBe(11155111n);
    expect(tx.value).toBe(1n);
    expect(tx.nonce).toBe(3);
    expect(tx.to).toBe(request.toAddress);
    expect(JSON.stringify(result)).not.toContain(wallet.privateKey);
    expect((await service.sign(id, request)).signedTransaction).toBe(result.signedTransaction);
  });

  it('only returns public metadata', async () => {
    expect(await service.find(id)).toEqual({ id, address: wallet.address, type: 'OPERATOR', chainId: '11155111' });
  });

  it('selects the operator by type, never by creation order', async () => {
    expect(await service.operator()).toMatchObject({ id, type: 'OPERATOR' });
    expect(repo.findOneBy).toHaveBeenCalledWith({ type: 'OPERATOR' });
  });

  it('reports missing operator instead of falling back to a user wallet', async () => {
    repo.findOneBy.mockResolvedValue(null);
    await expect(service.operator()).rejects.toThrow('Operator wallet has not been created.');
  });

  it('rejects signing from a regular user wallet', async () => {
    repo.findOne.mockResolvedValue({ ...row, type: 'USER' });
    await expect(service.sign(id, request)).rejects.toThrow('operator wallet');
  });

  it.each([
    { chainId: '1' }, { fromAddress: Wallet.createRandom().address }, { amountWei: '1.5' },
    { amountWei: '0' }, { nonce: -1 }, { data: '0x1234' }, { gasLimit: '500001' },
    { maxPriorityFeePerGas: '2000000000' }, { toAddress: '0x0000000000000000000000000000000000000000' },
  ])('rejects unsupported or mismatched transaction fields', async change => {
    await expect(service.sign(id, { ...request, ...change })).rejects.toThrow();
  });

  it('does not include key material in decryption errors', async () => {
    repo.findOne.mockResolvedValue({ ...row, encryptedKey: 'tampered' });
    await expect(service.sign(id, request)).rejects.toThrow('Offline signing unavailable.');
  });
});
