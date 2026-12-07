import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

export class KeyCipher {
  private readonly key: Buffer;

  constructor(encodedKey: string | undefined) {
    if (!encodedKey || !/^[A-Za-z0-9+/]{43}=$/.test(encodedKey)) {
      throw new Error('WALLET_ENCRYPTION_KEY must be a base64 encoded 32-byte key.');
    }
    this.key = Buffer.from(encodedKey, 'base64');
    if (this.key.length !== 32) throw new Error('Invalid WALLET_ENCRYPTION_KEY length.');
  }

  encrypt(privateKey: string, context: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(context));
    const ciphertext = Buffer.concat([cipher.update(privateKey, 'utf8'), cipher.final()]);
    return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), ciphertext.toString('base64')].join('.');
  }

  decrypt(value: string, context: string): string {
    const [version, iv, tag, ciphertext, extra] = value.split('.');
    if (version !== 'v1' || !iv || !tag || !ciphertext || extra) throw new Error('Invalid encrypted key.');
    const decipher = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    decipher.setAAD(Buffer.from(context));
    decipher.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([decipher.update(Buffer.from(ciphertext, 'base64')), decipher.final()]).toString('utf8');
  }
}
