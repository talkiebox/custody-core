import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateWalletKeys1796600000000 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TABLE wallet_keys (
      id uuid PRIMARY KEY, address varchar(42) NOT NULL UNIQUE,
      "encryptedKey" text NOT NULL, "createdAt" timestamptz NOT NULL DEFAULT now()
    )`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE wallet_keys');
  }
}
