import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { Wallet } from 'ethers';
import { KeyCipher } from './key-cipher';
import { WalletEntity, WalletType } from './wallet.entity';

export async function provisionWallet(db: DataSource, encodedKey: string | undefined, type: WalletType) {
  if (type !== 'OPERATOR' && type !== 'USER') throw new Error('Wallet type must be OPERATOR or USER.');
  const cipher = new KeyCipher(encodedKey);
  const repo = db.getRepository(WalletEntity);
  const publicInfo = (row: WalletEntity) => ({ walletId: row.id, address: row.address, type: row.type, chainId: '11155111' });
  const existingOperator = () => repo.findOne({ where: { type: 'OPERATOR' },
    select: { id: true, address: true, type: true, encryptedKey: true } });
  const verifyExisting = (row: WalletEntity) => {
    const signer = new Wallet(cipher.decrypt(row.encryptedKey, `${row.id}:${row.address}:11155111`));
    if (signer.address !== row.address) throw new Error('Existing operator key mismatch.');
    return publicInfo(row);
  };
  if (type === 'OPERATOR') {
    const existing = await existingOperator();
    if (existing) return verifyExisting(existing);
  }
  const wallet = Wallet.createRandom();
  const id = randomUUID();
  const row = repo.create({ id, address: wallet.address, type,
    encryptedKey: cipher.encrypt(wallet.privateKey, `${id}:${wallet.address}:11155111`) });
  try { await repo.insert(row); }
  catch (error) {
    if (type !== 'OPERATOR' || (error as { code?: string }).code !== '23505') throw error;
    const existing = await existingOperator();
    if (!existing) throw new Error('Operator provisioning conflict.');
    return verifyExisting(existing);
  }
  return publicInfo(row);
}
