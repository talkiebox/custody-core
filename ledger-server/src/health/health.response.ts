import { ApiProperty } from '@nestjs/swagger';

export class HealthResponse {
  @ApiProperty({ example: 'ok' })
  status!: string;

  @ApiProperty({ example: 'ledger-server' })
  service!: string;

  @ApiProperty({ example: '2026-12-02T00:00:00.000Z', format: 'date-time' })
  timestamp!: string;
}
