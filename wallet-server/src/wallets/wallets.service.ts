import { BadRequestException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { DataSource } from 'typeorm';
import { getAddress, Transaction, Wallet, ZeroAddress } from 'ethers';
import { WalletEntity } from './wallet.entity';
import { KeyCipher } from './key-cipher';

@Injectable()
export class WalletsService {
  constructor(private readonly db: DataSource, private readonly config: ConfigService) {}

  async find(id: string) {
    this.validateId(id);
    const wallet = await this.db.getRepository(WalletEntity).findOneBy({ id });
    if (!wallet) throw new NotFoundException('Wallet not found.');
    return { id: wallet.id, address: wallet.address, type: wallet.type, chainId: '11155111' };
  }

  async operator() {
    const wallet = await this.db.getRepository(WalletEntity).findOneBy({ type: 'OPERATOR' });
    if (!wallet) throw new NotFoundException('Operator wallet has not been created.');
    return { id: wallet.id, address: wallet.address, type: wallet.type, chainId: '11155111' };
  }

  async sign(id: string, input: unknown) {
    this.validateId(id);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new BadRequestException('Invalid transaction.');
    const body = input as Record<string, unknown>;
    const allowed = ['chainId', 'fromAddress', 'toAddress', 'amountWei', 'nonce', 'gasLimit', 'maxFeePerGas', 'maxPriorityFeePerGas'];
    if (Object.keys(body).some(key => !allowed.includes(key)) || body.chainId !== '11155111'
      || !Number.isSafeInteger(body.nonce) || (body.nonce as number) < 0) throw new BadRequestException('Invalid transaction fields.');
    let from: string, to: string;
    try { from = getAddress(String(body.fromAddress)); to = getAddress(String(body.toAddress)); }
    catch { throw new BadRequestException('Invalid EVM address.'); }
    const amount = this.uint(body.amountWei);
    const gasLimit = this.uint(body.gasLimit);
    const maxFeePerGas = this.uint(body.maxFeePerGas);
    const maxPriorityFeePerGas = this.uint(body.maxPriorityFeePerGas);
    if (to === ZeroAddress || to === from || amount === 0n || gasLimit < 21000n || gasLimit > 500000n
      || maxFeePerGas === 0n || maxPriorityFeePerGas > maxFeePerGas) throw new BadRequestException('Unsupported transfer.');
    const wallet = await this.db.getRepository(WalletEntity).findOne({
      where: { id }, select: { id: true, address: true, type: true, encryptedKey: true },
    });
    if (!wallet) throw new NotFoundException('Wallet not found.');
    if (wallet.type !== 'OPERATOR') throw new BadRequestException('Withdrawals must use the operator wallet.');
    if (wallet.address !== from) throw new BadRequestException('Sender does not match the selected wallet.');
    try {
      const cipher = new KeyCipher(this.config.get<string>('WALLET_ENCRYPTION_KEY'));
      const signer = new Wallet(cipher.decrypt(wallet.encryptedKey, `${id}:${wallet.address}:11155111`));
      if (signer.address !== wallet.address) throw new Error('Key mismatch.');
      const signedTransaction = await signer.signTransaction({
        type: 2, chainId: 11155111n, to, value: amount, nonce: body.nonce as number,
        gasLimit, maxFeePerGas, maxPriorityFeePerGas, data: '0x', accessList: [],
      });
      return { signedTransaction, txHash: Transaction.from(signedTransaction).hash };
    } catch { throw new ServiceUnavailableException('Offline signing unavailable.'); }
  }

  private uint(value: unknown): bigint {
    if (typeof value !== 'string' || !/^(0|[1-9][0-9]{0,77})$/.test(value) || BigInt(value) >= 2n ** 256n) {
      throw new BadRequestException('Transaction quantities must be uint256 decimal strings.');
    }
    return BigInt(value);
  }

  private validateId(id: string) {
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
      throw new BadRequestException('Invalid wallet identifier.');
    }
  }
}
