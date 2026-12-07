import { Body, Controller, Get, Headers, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiHeader, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InternalAuthGuard } from './internal-auth.guard';
import { WithdrawalsService } from './withdrawals.service';

@ApiTags('withdrawals')
@ApiBearerAuth()
@UseGuards(InternalAuthGuard)
@Controller('withdrawals')
export class WithdrawalsController {
  constructor(private readonly withdrawals: WithdrawalsService) {}

  @Get('wallet')
  @ApiOperation({ summary: 'Get the operator wallet selected by its database type' })
  wallet() { return this.withdrawals.wallet(); }

  @Post()
  @HttpCode(202)
  @ApiOperation({ summary: 'Accept an idempotent Sepolia ETH withdrawal' })
  @ApiHeader({ name: 'Idempotency-Key', required: true })
  @ApiBody({ schema: { type: 'object', required: ['recipientAddress', 'amountWei'], properties: {
    recipientAddress: { type: 'string' }, amountWei: { type: 'string' },
  } } })
  create(@Headers('idempotency-key') key: string, @Body() body: unknown) { return this.withdrawals.create(key, body); }

  @Get()
  @ApiOperation({ summary: 'List the latest 50 withdrawals' })
  list() { return this.withdrawals.list(); }

  @Get(':id')
  @ApiOperation({ summary: 'Get withdrawal processing status' })
  get(@Param('id') id: string) { return this.withdrawals.get(id); }
}
