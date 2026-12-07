import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { WithdrawalEntity } from '../withdrawals/withdrawal.entity';
import { CreateWithdrawals1796600000001 } from '../migrations/1796600000001-CreateWithdrawals';

export default new DataSource({
  type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME ?? 'wallet_app', password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME ?? 'portfolio_wallet', entities: [WithdrawalEntity],
  migrations: [CreateWithdrawals1796600000001], migrationsTableName: 'ledger_migrations',
  entityPrefix: 'ledger_', synchronize: false, logging: false,
});
