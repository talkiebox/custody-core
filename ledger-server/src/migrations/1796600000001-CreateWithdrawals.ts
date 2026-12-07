import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWithdrawals1796600000001 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    await runner.query(`CREATE TABLE ledger_withdrawals (
      id uuid PRIMARY KEY, "idempotencyKey" uuid NOT NULL UNIQUE, "walletId" uuid NOT NULL,
      "fromAddress" varchar(42) NOT NULL, "toAddress" varchar(42) NOT NULL,
      "chainId" varchar NOT NULL DEFAULT '11155111', "amountWei" numeric(78,0) NOT NULL CHECK ("amountWei" > 0),
      status varchar NOT NULL CHECK (status IN ('REQUESTED','PREPARED','SIGNED','BROADCAST','MINED','CONFIRMED','REVERTED','FAILED','REVIEW_REQUIRED')),
      nonce integer, prepared jsonb, "signedTransaction" text, "txHash" varchar(66) UNIQUE,
      "blockNumber" bigint, "blockHash" varchar(66), "feeWei" numeric(78,0), "executionSucceeded" boolean,
      "errorCode" varchar, "requestedAt" timestamptz NOT NULL DEFAULT now(), "broadcastAt" timestamptz,
      "minedAt" timestamptz, "finalizedAt" timestamptz, "updatedAt" timestamptz NOT NULL DEFAULT now()
    )`);
    await runner.query(`CREATE UNIQUE INDEX ledger_one_active_withdrawal_per_sender
      ON ledger_withdrawals ("chainId", "fromAddress") WHERE status NOT IN ('CONFIRMED','REVERTED','FAILED')`);
    await runner.query('CREATE INDEX ledger_withdrawals_requested_at ON ledger_withdrawals ("requestedAt" DESC)');
  }
  async down(runner: QueryRunner): Promise<void> { await runner.query('DROP TABLE ledger_withdrawals'); }
}
