import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InternalAuthGuard } from './internal-auth.guard';
import { TransactionsService } from './transactions.service';

@ApiTags('transactions')
@ApiBearerAuth()
@UseGuards(InternalAuthGuard)
@Controller('transactions')
export class TransactionsController {
  constructor(private readonly transactions: TransactionsService) {}

  @Post('prepare')
  @HttpCode(200)
  @ApiOperation({ summary: 'Query balance, pending nonce and EIP-1559 fees for a Sepolia ETH transfer' })
  @ApiBody({ schema: { type: 'object', required: ['fromAddress', 'toAddress', 'amountWei'], properties: {
    fromAddress: { type: 'string' }, toAddress: { type: 'string' }, amountWei: { type: 'string' },
  } } })
  prepare(@Body() body: unknown) { return this.transactions.prepare(body); }

  @Post('broadcast')
  @HttpCode(200)
  @ApiOperation({ summary: 'Broadcast an already signed transaction (internal only)' })
  @ApiBody({ schema: { type: 'object', required: ['signedTransaction'], properties: { signedTransaction: { type: 'string' } } } })
  broadcast(@Body() body: unknown) { return this.transactions.broadcast(body); }

  @Get(':hash')
  @ApiOperation({ summary: 'Query transaction inclusion, execution and finalized block status' })
  status(@Param('hash') hash: string) { return this.transactions.status(hash); }
}
