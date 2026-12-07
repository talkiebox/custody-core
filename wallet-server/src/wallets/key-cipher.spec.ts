import { randomBytes } from 'node:crypto';
import { KeyCipher } from './key-cipher';

describe('wallet key encryption', () => {
  it('uses authenticated, randomized encryption bound to a wallet identity', () => {
    const cipher = new KeyCipher(randomBytes(32).toString('base64'));
    const plaintext = randomBytes(32).toString('hex');
    const first = cipher.encrypt(plaintext, 'wallet-one');
    const second = cipher.encrypt(plaintext, 'wallet-one');
    expect(first).not.toContain(plaintext);
    expect(first).not.toBe(second);
    expect(cipher.decrypt(first, 'wallet-one')).toBe(plaintext);
    expect(() => cipher.decrypt(first, 'wallet-two')).toThrow();
    expect(() => new KeyCipher(randomBytes(32).toString('base64')).decrypt(first, 'wallet-one')).toThrow();
    const parts = first.split('.');
    parts[3] = randomBytes(64).toString('base64');
    expect(() => cipher.decrypt(parts.join('.'), 'wallet-one')).toThrow();
  });

  it.each([undefined, '', 'short', Buffer.alloc(31).toString('base64')])('rejects invalid master key configuration', key => {
    expect(() => new KeyCipher(key)).toThrow();
  });
});
