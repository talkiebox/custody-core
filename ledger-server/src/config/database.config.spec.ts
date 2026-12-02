import { ConfigService } from '@nestjs/config';
import { databaseConfig } from './database.config';
import { validateEnvironment } from './environment.config';

describe('ledger database configuration', () => {
  it('uses the configured shared database without enabling schema synchronization', async () => {
    const config = new ConfigService(validateEnvironment({
      DB_HOST: 'shared-db.internal',
      DB_PORT: '5433',
      DB_USERNAME: 'shared_app',
      DB_PASSWORD: 'test-only-placeholder',
      DB_NAME: 'shared_custody',
      DB_SYNCHRONIZE: 'true',
    }));

    const options = await databaseConfig.useFactory!(config);

    expect(options).toMatchObject({
      type: 'postgres',
      host: 'shared-db.internal',
      port: 5433,
      username: 'shared_app',
      database: 'shared_custody',
      entityPrefix: 'ledger_',
      migrationsTableName: 'ledger_migrations',
      synchronize: false,
      logging: false,
    });
  });
});
