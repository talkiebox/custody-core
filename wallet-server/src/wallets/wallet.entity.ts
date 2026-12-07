import { Column, CreateDateColumn, Entity, PrimaryColumn } from 'typeorm';

export type WalletType = 'OPERATOR' | 'USER';

@Entity('wallet_keys')
export class WalletEntity {
  @PrimaryColumn('uuid') id!: string;
  @Column({ unique: true, length: 42 }) address!: string;
  @Column({ type: 'varchar', length: 16, default: 'USER' }) type!: WalletType;
  @Column({ type: 'text', select: false }) encryptedKey!: string;
  @CreateDateColumn({ type: 'timestamptz' }) createdAt!: Date;
}
