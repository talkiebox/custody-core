import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { databaseConfig } from './config/database.config';
import { validateEnvironment } from './config/environment.config';
import { HealthController } from './health/health.controller';
import { WithdrawalsController } from './withdrawals/withdrawals.controller';
import { WithdrawalsService } from './withdrawals/withdrawals.service';
import { WithdrawalsWorker } from './withdrawals/withdrawals.worker';
import { InternalClients } from './withdrawals/internal-clients';
import { InternalAuthGuard } from './withdrawals/internal-auth.guard';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      ignoreEnvFile: process.env.NODE_ENV === 'test',
      validate: validateEnvironment,
    }),
    TypeOrmModule.forRootAsync(databaseConfig),
  ],
  controllers: [HealthController, WithdrawalsController],
  providers: [WithdrawalsService, WithdrawalsWorker, InternalClients, InternalAuthGuard],
})
export class AppModule {}
