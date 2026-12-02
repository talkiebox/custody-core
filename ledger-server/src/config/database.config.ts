import { ConfigService } from '@nestjs/config';
import { TypeOrmModuleAsyncOptions } from '@nestjs/typeorm';

export const databaseConfig: TypeOrmModuleAsyncOptions = {
  inject: [ConfigService],
  useFactory: (configService: ConfigService) => ({
    type: 'postgres',
    host: configService.getOrThrow<string>('DB_HOST'),
    port: configService.getOrThrow<number>('DB_PORT'),
    username: configService.getOrThrow<string>('DB_USERNAME'),
    password: configService.getOrThrow<string>('DB_PASSWORD'),
    database: configService.getOrThrow<string>('DB_NAME'),
    autoLoadEntities: true,
    entityPrefix: 'ledger_',
    migrationsTableName: 'ledger_migrations',
    synchronize: false,
    logging: configService.getOrThrow<boolean>('DB_LOGGING'),
    retryAttempts: configService.getOrThrow<number>('DB_RETRY_ATTEMPTS'),
    retryDelay: configService.getOrThrow<number>('DB_RETRY_DELAY'),
  }),
};
