import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddWalletType1796600000002 implements MigrationInterface {
  async up(runner: QueryRunner): Promise<void> {
    // Existing wallets remain regular wallets; never silently promote a funded wallet.
    await runner.query(`ALTER TABLE wallet_keys ADD COLUMN type varchar(16) NOT NULL DEFAULT 'USER'
      CONSTRAINT wallet_type_valid CHECK (type IN ('OPERATOR', 'USER'))`);
    await runner.query(`CREATE UNIQUE INDEX wallet_single_operator ON wallet_keys (type) WHERE type = 'OPERATOR'`);
  }

  async down(runner: QueryRunner): Promise<void> {
    await runner.query('DROP INDEX wallet_single_operator');
    await runner.query('ALTER TABLE wallet_keys DROP COLUMN type');
  }
}
