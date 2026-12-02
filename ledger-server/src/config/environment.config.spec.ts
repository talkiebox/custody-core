import { validateEnvironment } from './environment.config';

describe('validateEnvironment', () => {
  const base = { DB_PASSWORD: 'test-only-placeholder' };

  it('uses the shared wallet database defaults while retaining the ledger port', () => {
    expect(validateEnvironment(base)).toMatchObject({
      PORT: 3003,
      DB_HOST: 'localhost',
      DB_PORT: 5432,
      DB_USERNAME: 'wallet_app',
      DB_NAME: 'portfolio_wallet',
      DB_LOGGING: false,
    });
  });

  it('converts configured ports and booleans without trimming the password', () => {
    expect(validateEnvironment({
      ...base,
      PORT: '3103',
      DB_PORT: '5433',
      DB_LOGGING: 'true',
      DB_PASSWORD: ' test-only-placeholder ',
    })).toMatchObject({
      PORT: 3103,
      DB_PORT: 5433,
      DB_LOGGING: true,
      DB_PASSWORD: ' test-only-placeholder ',
    });
  });

  it.each([undefined, '', '   '])('rejects a missing or blank database password (%p)', (password) => {
    expect(() => validateEnvironment({ DB_PASSWORD: password }))
      .toThrow('DB_PASSWORD must be a non-empty string.');
  });

  it.each([
    ['PORT', '0'],
    ['PORT', '65536'],
    ['PORT', '3003.5'],
    ['DB_PORT', 'invalid-value'],
    ['DB_HOST', ''],
    ['DB_NAME', ''],
    ['DB_USERNAME', ''],
    ['DB_LOGGING', 'yes'],
    ['DB_RETRY_ATTEMPTS', '0'],
    ['DB_RETRY_DELAY', '-1'],
  ])('rejects invalid %s configuration', (key, value) => {
    expect(() => validateEnvironment({ ...base, [key]: value })).toThrow(key);
  });

  it('does not include configuration values in validation errors', () => {
    expect(() => validateEnvironment({ ...base, DB_PORT: 'sensitive-value' }))
      .toThrow('DB_PORT must be an integer between 1 and 65535.');
  });
});
