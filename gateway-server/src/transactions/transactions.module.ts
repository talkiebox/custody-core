import { Module } from '@nestjs/common';
import { InternalAuthGuard } from './internal-auth.guard';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';

@Module({ controllers: [TransactionsController], providers: [TransactionsService, InternalAuthGuard] })
export class TransactionsModule {}
