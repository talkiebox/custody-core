import { CanActivate, ExecutionContext, Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash, timingSafeEqual } from 'node:crypto';

@Injectable()
export class InternalAuthGuard implements CanActivate {
  constructor(private readonly config: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const token = this.config.get<string>('INTERNAL_API_TOKEN');
    const supplied = context.switchToHttp().getRequest().headers.authorization;
    if (!token || token.length < 32 || typeof supplied !== 'string' || !timingSafeEqual(
      createHash('sha256').update(supplied).digest(),
      createHash('sha256').update(`Bearer ${token}`).digest(),
    )) {
      throw new UnauthorizedException('Internal authentication required.');
    }
    return true;
  }
}
