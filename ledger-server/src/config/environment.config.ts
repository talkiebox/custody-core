export function validateEnvironment(config: Record<string, unknown>): Record<string, unknown> {
  const text = (key: string, defaultValue?: string): string => {
    const value = config[key] ?? defaultValue;
    if (typeof value !== 'string' || value.trim().length === 0) {
      throw new Error(`${key} must be a non-empty string.`);
    }
    return key === 'DB_PASSWORD' ? value : value.trim();
  };

  const integer = (key: string, defaultValue: number, min: number, max: number): number => {
    const value = String(config[key] ?? defaultValue);
    const parsed = Number(value);
    if (!/^\d+$/.test(value) || !Number.isSafeInteger(parsed) || parsed < min || parsed > max) {
      throw new Error(`${key} must be an integer between ${min} and ${max}.`);
    }
    return parsed;
  };

  const logging = config.DB_LOGGING ?? 'false';
  if (logging !== 'true' && logging !== 'false') {
    throw new Error('DB_LOGGING must be true or false.');
  }

  return {
    ...config,
    PORT: integer('PORT', 3003, 1, 65535),
    DB_HOST: text('DB_HOST', 'localhost'),
    DB_PORT: integer('DB_PORT', 5432, 1, 65535),
    DB_USERNAME: text('DB_USERNAME', 'wallet_app'),
    DB_PASSWORD: text('DB_PASSWORD'),
    DB_NAME: text('DB_NAME', 'portfolio_wallet'),
    DB_LOGGING: logging === 'true',
    DB_RETRY_ATTEMPTS: integer('DB_RETRY_ATTEMPTS', 3, 1, 100),
    DB_RETRY_DELAY: integer('DB_RETRY_DELAY', 3000, 0, 60000),
  };
}
