import { Body, Controller, Get, HttpCode, Param, Post, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiBody, ApiOperation, ApiTags } from '@nestjs/swagger';
import { InternalAuthGuard } from './internal-auth.guard';
import { WalletsService } from './wallets.service';

@ApiTags('wallets')
@ApiBearerAuth()
@UseGuards(InternalAuthGuard)
@Controller('wallets')
export class WalletsController {
  constructor(private readonly wallets: WalletsService) {}

  @Get('operator')
  @ApiOperation({ summary: 'Get the unique operator withdrawal wallet (internal only)' })
  operator() { return this.wallets.operator(); }

  @Get(':id')
  @ApiOperation({ summary: 'Get public wallet metadata (internal only)' })
  find(@Param('id') id: string) { return this.wallets.find(id); }

  @Post(':id/sign')
  @HttpCode(200)
  @ApiOperation({ summary: 'Offline sign a Sepolia ETH transaction (internal only)' })
  @ApiBody({ schema: { type: 'object', properties: {
    chainId: { type: 'string' }, fromAddress: { type: 'string' }, toAddress: { type: 'string' },
    amountWei: { type: 'string' }, nonce: { type: 'integer' }, gasLimit: { type: 'string' },
    maxFeePerGas: { type: 'string' }, maxPriorityFeePerGas: { type: 'string' },
  } } })
  sign(@Param('id') id: string, @Body() body: unknown) { return this.wallets.sign(id, body); }
}
