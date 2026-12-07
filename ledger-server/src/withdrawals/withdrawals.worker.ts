import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { WithdrawalsService } from './withdrawals.service';

@Injectable()
export class WithdrawalsWorker implements OnModuleInit, OnModuleDestroy {
  private timer?: NodeJS.Timeout;
  private running?: Promise<void>;
  private readonly logger = new Logger(WithdrawalsWorker.name);

  constructor(private readonly service: WithdrawalsService, private readonly config: ConfigService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test' || this.config.get<string>('WITHDRAWAL_WORKER_ENABLED', 'true') === 'false') return;
    this.timer = setInterval(() => this.tick(), 15000);
    this.timer.unref();
    this.tick();
  }

  private tick() {
    if (this.running) return;
    this.running = this.service.recover()
      .catch(() => { this.logger.warn('Withdrawal recovery deferred. Check database migrations and internal service availability.'); })
      .finally(() => { this.running = undefined; });
  }

  async onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    await this.running;
  }
}
