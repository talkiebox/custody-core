import { randomBytes, randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Wallet } from 'ethers';
import { KeyCipher } from './key-cipher';
import { provisionWallet } from './provision-wallet';

describe('wallet provisioning', () => {
  const key = randomBytes(32).toString('base64');
  let repo: { findOne: jest.Mock; create: jest.Mock; insert: jest.Mock };
  let db: DataSource;
  beforeEach(() => {
    repo = { findOne: jest.fn().mockResolvedValue(null), create: jest.fn(value => value), insert: jest.fn() };
    db = { getRepository: () => repo } as unknown as DataSource;
  });

  it.each(['OPERATOR', 'USER'] as const)('creates a typed wallet and returns only public metadata (%s)', async type => {
    const result = await provisionWallet(db, key, type);
    expect(result).toEqual({ walletId: expect.any(String), address: expect.any(String), type, chainId: '11155111' });
    const stored = repo.insert.mock.calls[0][0];
    const privateKey = new KeyCipher(key).decrypt(stored.encryptedKey, `${stored.id}:${stored.address}:11155111`);
    expect(new Wallet(privateKey).address).toBe(result.address);
    expect(JSON.stringify(result)).not.toContain(privateKey);
  });

  it('reuses an existing operator without replacing its key', async () => {
    const wallet = Wallet.createRandom();
    const id = randomUUID();
    repo.findOne.mockResolvedValue({ id, address: wallet.address, type: 'OPERATOR',
      encryptedKey: new KeyCipher(key).encrypt(wallet.privateKey, `${id}:${wallet.address}:11155111`) });
    expect(await provisionWallet(db, key, 'OPERATOR')).toMatchObject({ walletId: id, address: wallet.address });
    expect(repo.insert).not.toHaveBeenCalled();
    await expect(provisionWallet(db, randomBytes(32).toString('base64'), 'OPERATOR')).rejects.toThrow();
    expect(repo.insert).not.toHaveBeenCalled();
  });
});
