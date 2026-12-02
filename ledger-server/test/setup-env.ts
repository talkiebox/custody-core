// Synthetic configuration only. The E2E DataSource is mocked and never connects to PostgreSQL.
Object.assign(process.env, {
  NODE_ENV: 'test',
  PORT: '3103',
  DB_HOST: '127.0.0.1',
  DB_PORT: '5432',
  DB_USERNAME: 'ledger_test',
  DB_PASSWORD: 'test-only-placeholder',
  DB_NAME: 'ledger_test',
  DB_LOGGING: 'false',
  DB_RETRY_ATTEMPTS: '1',
  DB_RETRY_DELAY: '0',
});
