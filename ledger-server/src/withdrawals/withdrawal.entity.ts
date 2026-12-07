import { Column, CreateDateColumn, Entity, PrimaryColumn, UpdateDateColumn } from 'typeorm';

export type WithdrawalStatus = 'REQUESTED' | 'PREPARED' | 'SIGNED' | 'BROADCAST' | 'MINED' | 'CONFIRMED' | 'REVERTED' | 'FAILED' | 'REVIEW_REQUIRED';
export interface PreparedTransfer {
  chainId: string; fromAddress: string; toAddress: string; amountWei: string;
  nonce: number; gasLimit: string; maxFeePerGas: string; maxPriorityFeePerGas: string;
}
export const TERMINAL_STATUSES: WithdrawalStatus[] = ['CONFIRMED', 'REVERTED', 'FAILED'];

@Entity('withdrawals')
export class WithdrawalEntity {
  @PrimaryColumn('uuid') id!: string;
  @Column({ type: 'uuid', unique: true }) idempotencyKey!: string;
  @Column('uuid') walletId!: string;
  @Column({ length: 42 }) fromAddress!: string;
  @Column({ length: 42 }) toAddress!: string;
  @Column({ type: 'varchar', default: '11155111' }) chainId!: string;
  @Column({ type: 'numeric', precision: 78, scale: 0 }) amountWei!: string;
  @Column({ type: 'varchar' }) status!: WithdrawalStatus;
  @Column({ type: 'integer', nullable: true }) nonce!: number | null;
  @Column({ type: 'jsonb', nullable: true, select: false }) prepared!: PreparedTransfer | null;
  @Column({ type: 'text', nullable: true, select: false }) signedTransaction!: string | null;
  @Column({ type: 'varchar', length: 66, nullable: true, unique: true }) txHash!: string | null;
  @Column({ type: 'bigint', nullable: true }) blockNumber!: string | null;
  @Column({ type: 'varchar', length: 66, nullable: true }) blockHash!: string | null;
  @Column({ type: 'numeric', precision: 78, scale: 0, nullable: true }) feeWei!: string | null;
  @Column({ type: 'boolean', nullable: true }) executionSucceeded!: boolean | null;
  @Column({ type: 'varchar', nullable: true }) errorCode!: string | null;
  @CreateDateColumn({ type: 'timestamptz' }) requestedAt!: Date;
  @Column({ type: 'timestamptz', nullable: true }) broadcastAt!: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) minedAt!: Date | null;
  @Column({ type: 'timestamptz', nullable: true }) finalizedAt!: Date | null;
  @UpdateDateColumn({ type: 'timestamptz' }) updatedAt!: Date;
}
