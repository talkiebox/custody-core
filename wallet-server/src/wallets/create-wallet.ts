import db from '../config/data-source';
import { provisionWallet } from './provision-wallet';

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || (args[0] && !['--type=OPERATOR', '--type=USER'].includes(args[0]))) {
    throw new Error('Usage: npm run wallet:create -- --type=OPERATOR|USER');
  }
  const type = args[0] === '--type=OPERATOR' ? 'OPERATOR' : 'USER';
  await db.initialize();
  try {
    const wallet = await provisionWallet(db, process.env.WALLET_ENCRYPTION_KEY, type);
    // Only public metadata is printed. No private key or mnemonic is exported.
    process.stdout.write(JSON.stringify(wallet) + '\n');
  } finally { await db.destroy(); }
}

void main().catch(() => {
  process.stderr.write('Wallet creation failed. Use --type=OPERATOR or --type=USER and check encryption key, database configuration and migrations.\n');
  process.exitCode = 1;
});
