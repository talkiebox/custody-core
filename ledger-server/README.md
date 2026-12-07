# Ledger Server

NestJS service for Sepolia ETH withdrawal orchestration and transaction history. See the [withdrawal setup and API guide](../docs/withdrawals.md) for the complete four-service setup.

## Implemented scope

- Persist withdrawal requests, signed transactions for recovery, block inclusion, execution results and finality.
- Enforce UUID idempotency keys and one active withdrawal per network/sender using a PostgreSQL partial unique index.
- Coordinate gateway queries/broadcasting and wallet offline signing; verify the signed transaction against the recorded input.
- Recover incomplete requests at startup and every 15 seconds, using PostgreSQL advisory locks across processes.
- Expose protected withdrawal/operator-wallet/history APIs, health, Swagger UI at `/api`, and OpenAPI JSON at `/api-json`.
- Keep displayed balances on `web -> gateway`; never access wallet tables or blockchain RPC directly.

## Local setup

Use Node.js 24.11 or newer. Run commands from `ledger-server`:

```bash
npm ci
npm run migration:run
npm run dev
```

Before running these commands, create or update the ignored `.env` from `.env.example`. Preserve the existing wallet database settings. Create the operator wallet with `npm run wallet:create -- --type=OPERATOR` in wallet-server. Ledger resolves it through `GET /api/v1/wallets/operator`; no sender ID setting is required.

Default addresses:

- Health: http://localhost:3003/api/v1/health
- Swagger: http://localhost:3003/api
- OpenAPI: http://localhost:3003/api-json

Health reports process liveness, not downstream readiness. Startup requires PostgreSQL. Withdrawal execution also requires configured gateway/wallet services and the migration. Financial endpoints fail closed without the internal token.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` / `HOST` | `3003` / `127.0.0.1` | HTTP binding |
| `DB_HOST` / `DB_PORT` | `localhost` / `5432` | Shared PostgreSQL |
| `DB_USERNAME` / `DB_NAME` | `wallet_app` / `portfolio_wallet` | Same local DB as wallet |
| `DB_PASSWORD` | Required | Ignored local configuration only |
| `DB_RETRY_ATTEMPTS` / `DB_RETRY_DELAY` | `3` / `3000` | Startup retry settings |
| `INTERNAL_API_TOKEN` | Unset | Shared local internal token, at least 32 characters |
| `WALLET_URL` | `http://127.0.0.1:3002/api/v1` | Internal wallet API |
| `GATEWAY_URL` | `http://127.0.0.1:3001/api/v1` | Internal gateway API |
| `WITHDRAWAL_WORKER_ENABLED` | `true` | Set `false` to disable background recovery |

Schema synchronization and SQL query logging are always disabled. Ledger owns only `ledger_withdrawals` and `ledger_migrations`; wallet owns separate tables in the same database. Prefixes are conventions, not database permissions. Never export signed payloads in browser responses or logs.

## Verification

```bash
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

Default tests mock external services and PostgreSQL. The optional root script `scripts/verify-withdrawal-db.cjs` verifies actual PostgreSQL migrations, locking and recovery in a disposable schema with a simulated blockchain. See the linked setup guide for the command.

## Limits

This version supports a login-free local web interface, one operator wallet selected by database type, and native ETH on Sepolia. Wallet rows are classified as OPERATOR or USER; only the operator wallet may send web withdrawals. It does not implement ERC-20, deposits, user-owned wallet selection, automatic fee replacement or force-release APIs. `REVIEW_REQUIRED` and indefinitely pending transactions require investigation. A broadcast hash is not final success; terminal execution status waits for the network's finalized block.
