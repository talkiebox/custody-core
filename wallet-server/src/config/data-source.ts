import 'reflect-metadata';
import { DataSource } from 'typeorm';
import { WalletEntity } from '../wallets/wallet.entity';
import { CreateWalletKeys1796600000000 } from '../migrations/1796600000000-CreateWalletKeys';
import { AddWalletType1796600000002 } from '../migrations/1796600000002-AddWalletType';

export default new DataSource({
  type: 'postgres', host: process.env.DB_HOST ?? 'localhost', port: Number(process.env.DB_PORT ?? 5432),
  username: process.env.DB_USERNAME ?? 'wallet_app', password: process.env.DB_PASSWORD,
  database: process.env.DB_NAME ?? 'portfolio_wallet', entities: [WalletEntity],
  migrations: [CreateWalletKeys1796600000000, AddWalletType1796600000002], migrationsTableName: 'wallet_migrations',
  synchronize: false, logging: false,
});
