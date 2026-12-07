// Explicit integration check: uses a disposable schema, never the application's tables or RPC.
// Build wallet and ledger first, then run with wallet's local DB environment.
const assert = require('node:assert/strict');
const { randomBytes, randomUUID } = require('node:crypto');
const { Client } = require('../wallet-server/node_modules/pg');
const { DataSource } = require('../wallet-server/node_modules/typeorm');
const { ConfigService } = require('../wallet-server/node_modules/@nestjs/config');
const { Wallet, Transaction } = require('../wallet-server/node_modules/ethers');
const { WalletEntity } = require('../wallet-server/dist/wallets/wallet.entity');
const { KeyCipher } = require('../wallet-server/dist/wallets/key-cipher');
const { WalletsService } = require('../wallet-server/dist/wallets/wallets.service');
const { provisionWallet } = require('../wallet-server/dist/wallets/provision-wallet');
const { AddWalletType1796600000002 } = require('../wallet-server/dist/migrations/1796600000002-AddWalletType');
const { CreateWalletKeys1796600000000 } = require('../wallet-server/dist/migrations/1796600000000-CreateWalletKeys');
const { WithdrawalEntity } = require('../ledger-server/dist/withdrawals/withdrawal.entity');
const { WithdrawalsService } = require('../ledger-server/dist/withdrawals/withdrawals.service');
const { CreateWithdrawals1796600000001 } = require('../ledger-server/dist/migrations/1796600000001-CreateWithdrawals');

async function main() {
  const schema = `withdrawal_test_${randomUUID().replaceAll('-', '')}`;
  const connection = {
    host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 5432),
    user: process.env.DB_USERNAME || 'wallet_app', password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME || 'portfolio_wallet', connectionTimeoutMillis: 5000,
  };
  const admin = new Client(connection);
  const options = { type: 'postgres', host: connection.host, port: connection.port, username: connection.user,
    password: connection.password, database: connection.database, schema, synchronize: false, logging: false,
    extra: { options: `-c search_path=${schema}` } };
  const walletDb = new DataSource({ ...options, entities: [WalletEntity], migrations: [CreateWalletKeys1796600000000, AddWalletType1796600000002], migrationsTableName: 'wallet_migrations' });
  const ledgerDb = new DataSource({ ...options, entities: [WithdrawalEntity], entityPrefix: 'ledger_', migrations: [CreateWithdrawals1796600000001], migrationsTableName: 'ledger_migrations' });
  await admin.connect();
  let created = false;
  try {
    await admin.query(`CREATE SCHEMA "${schema}"`);
    created = true;
    await walletDb.initialize(); await walletDb.runMigrations();
    await ledgerDb.initialize(); await ledgerDb.runMigrations();
    const wallet = Wallet.createRandom();
    const walletId = randomUUID();
    const encryptionKey = randomBytes(32).toString('base64');
    const user = await provisionWallet(walletDb, encryptionKey, 'USER');
    await walletDb.getRepository(WalletEntity).insert({ id: walletId, type: 'OPERATOR', address: wallet.address,
      encryptedKey: new KeyCipher(encryptionKey).encrypt(wallet.privateKey, `${walletId}:${wallet.address}:11155111`) });
    const signing = new WalletsService(walletDb, new ConfigService({ WALLET_ENCRYPTION_KEY: encryptionKey }));
    const selected = await signing.operator();
    assert.equal(selected.id, walletId);
    assert.equal(selected.type, 'OPERATOR');
    assert.notEqual(selected.id, user.walletId);
    assert.equal((await provisionWallet(walletDb, encryptionKey, 'OPERATOR')).walletId, walletId);
    await assert.rejects(() => walletDb.getRepository(WalletEntity).insert({ id: randomUUID(), address: Wallet.createRandom().address, type: 'OPERATOR', encryptedKey: 'test-only-unused' }), error => error.code === '23505');
    await assert.rejects(() => walletDb.getRepository(WalletEntity).insert({ id: randomUUID(), address: Wallet.createRandom().address, type: 'UNKNOWN', encryptedKey: 'test-only-unused' }), error => error.code === '23514');
    const recipient = user.address;
    const broadcasts = [];
    let observed = 'UNKNOWN';
    let finalized = false;
    let signatures = 0;
    const clients = {
      operatorWallet: () => signing.operator(),
      prepare: async (fromAddress, toAddress, amountWei) => ({ fromAddress, toAddress, amountWei, chainId: '11155111',
        balanceWei: '1000000000000000000', nonce: 0, gasLimit: '25200', maxFeePerGas: '10', maxPriorityFeePerGas: '2' }),
      sign: async (id, tx) => {
        signatures++;
        if (!tx || typeof tx !== 'object') process.stderr.write(`Prepared input type: ${typeof tx}\n`);
        try { return await signing.sign(id, tx); }
        catch (error) {
          if (error.getStatus) process.stderr.write(`Offline signing validation failed: HTTP ${error.getStatus()} (${error.message}).\n`);
          throw error;
        }
      },
      broadcast: async signed => {
        broadcasts.push(signed);
        // Simulate acceptance followed by response loss on the first broadcast.
        if (broadcasts.length === 1) throw new Error('simulated transport timeout');
        observed = 'PENDING';
        return { txHash: Transaction.from(signed).hash, chainId: '11155111' };
      },
      status: async txHash => ({ txHash, chainId: '11155111', state: observed,
        ...(observed === 'MINED' ? { blockNumber: 10, blockHash: '0x' + 'b'.repeat(64),
          success: true, finalized, minedAt: new Date().toISOString(), feeWei: '210000' } : {}) }),
    };
    const ledger = new WithdrawalsService(ledgerDb, clients);
    const key = randomUUID();
    const request = { recipientAddress: recipient, amountWei: '1' };
    const first = await ledger.create(key, request);
    if (first.status !== 'SIGNED') {
      const stored = await ledgerDb.query(`SELECT prepared IS NULL AS missing FROM ledger_withdrawals WHERE id=$1`, [first.id]);
      process.stderr.write(`Unexpected initial state: ${first.status}, ${first.errorCode}; signatures=${signatures}, broadcasts=${broadcasts.length}, missingPrepared=${stored[0].missing}\n`);
    }
    assert.equal(first.status, 'SIGNED');
    assert.equal(first.errorCode, 'RECONCILIATION_PENDING');
    assert.equal((await ledger.create(key, request)).id, first.id);
    await assert.rejects(() => ledger.create(key, { ...request, amountWei: '2' }), /another request/);
    await assert.rejects(() => ledger.create(randomUUID(), request), /still in progress/);
    // Two recovery calls share a PostgreSQL advisory lock; only one rebroadcast may occur.
    await Promise.all([ledger.process(first.id), ledger.process(first.id)]);
    assert.equal(signatures, 1);
    assert.equal(broadcasts.length, 2);
    assert.equal(broadcasts[0], broadcasts[1]);
    assert.equal((await ledger.get(first.id)).status, 'BROADCAST');
    observed = 'MINED';
    await ledger.process(first.id);
    assert.equal((await ledger.get(first.id)).status, 'MINED');
    finalized = true;
    await ledger.process(first.id);
    assert.equal((await ledger.get(first.id)).status, 'CONFIRMED');
    const publicRecord = JSON.stringify(await ledger.get(first.id));
    assert.ok(!publicRecord.includes('signedTransaction'));
    assert.ok(!publicRecord.includes(wallet.privateKey));
    const tables = await admin.query('SELECT tablename FROM pg_tables WHERE schemaname = $1', [schema]);
    assert.deepEqual(tables.rows.map(row => row.tablename).sort(), ['ledger_migrations', 'ledger_withdrawals', 'wallet_keys', 'wallet_migrations']);
    process.stdout.write('PASS: isolated migrations, operator/user types, unique operator selection, encrypted signing, recovery, idempotency, concurrent locking and finality.\n');
  } finally {
    if (ledgerDb.isInitialized) await ledgerDb.destroy();
    if (walletDb.isInitialized) await walletDb.destroy();
    if (created) await admin.query(`DROP SCHEMA "${schema}" CASCADE`);
    await admin.end();
  }
}

void main().catch(error => {
  // Never emit connection credentials, query parameters or signed payloads.
  process.stderr.write(`Withdrawal DB verification failed (${error.code || error.name || 'unknown'}).\n`);
  if (error.code === 'ERR_ASSERTION') {
    const frame = String(error.stack).split('\n').find(line => line.startsWith('    at ') && line.includes('verify-withdrawal-db.cjs:'));
    if (frame) process.stderr.write(frame + '\n');
  }
  process.exitCode = 1;
});
