# Ledger Server

NestJS service for custody-core withdrawal orchestration and transaction history. Uses PostgreSQL through TypeORM, with the same dependency versions and lockfile baseline as `wallet-server`.

## Implemented scope

- Validated environment configuration through `@nestjs/config`.
- Shared PostgreSQL connection setup with ledger table prefixes and schema synchronization disabled.
- `GET /api/v1/health`, Swagger UI at `/api`, OpenAPI JSON at `/api-json`.
- Configuration unit tests and HTTP/Swagger E2E tests with a mocked TypeORM DataSource.

Transaction entities/migrations, withdrawal/history APIs, gateway/wallet clients, and receipt monitoring are planned work. No placeholder financial APIs are exposed.

## Responsibilities

- Ledger will coordinate gateway balance/nonce/gas queries, wallet signing, broadcasting, and transaction state tracking.
- Gateway owns blockchain RPC access; wallet owns signing keys and offline signing.
- Browser on-chain balance queries follow `web -> gateway`; history and withdrawals follow `web -> ledger`.
- Wallet and ledger share one PostgreSQL database with separate table ownership. Ledger tables store transaction history and processing state; they do not replace the network as the source of on-chain balance.
- Ledger entity tables use `ledger_` as a prefix (for example, an entity table named `transactions` becomes `ledger_transactions`). Migration history uses `ledger_migrations`. These tables will be created by future migrations, not by the scaffold.
- Both services must access only their own tables. With a shared database user, prefixes are an application convention rather than database-level access restrictions.

## Local setup

Use Node.js 24 (minimum 24.11) and npm. Run commands from `ledger-server`.

```bash
npm ci
cp .env.example .env
```

Use the PostgreSQL database already configured for `wallet-server`. Set `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, and `DB_NAME` in the ledger `.env` to the same values as `wallet-server/.env`. Keep ledger's `PORT=3003`; do not copy wallet's HTTP port. No extra database or user is required.

The default database/user are `portfolio_wallet` / `wallet_app`, matching the wallet configuration defaults. `DB_PASSWORD` intentionally has no default and must be set in the ignored local `.env`. Keep actual credentials out of examples, logs, and command history. Each process loads its own `.env`; later credential changes need to be applied to both.

```bash
npm run dev
```

The server requires a working database connection during startup. Default URLs:

- Health: http://localhost:3003/api/v1/health
- Swagger: http://localhost:3003/api
- OpenAPI: http://localhost:3003/api-json

The health endpoint reports process liveness; it does not perform a fresh database query or check gateway/wallet readiness. `PORT` in `.env` controls both the listening port and the Swagger server origin. No gateway or wallet process is required for the current scaffold.

## Configuration

| Variable | Default | Meaning |
| --- | --- | --- |
| `PORT` | `3003` | HTTP port |
| `DB_HOST` | `localhost` | PostgreSQL host |
| `DB_PORT` | `5432` | PostgreSQL port |
| `DB_USERNAME` | `wallet_app` | Same PostgreSQL user as wallet in local development |
| `DB_PASSWORD` | Required | Database password; stored only in the local environment |
| `DB_NAME` | `portfolio_wallet` | Shared PostgreSQL database |
| `DB_LOGGING` | `false` | TypeORM query logging; avoid enabling for sensitive transaction data |
| `DB_RETRY_ATTEMPTS` | `3` | Startup connection attempts, 1–100 |
| `DB_RETRY_DELAY` | `3000` | Retry delay in milliseconds, 0–60000 |

Schema synchronization is always `false`; there is no `DB_SYNCHRONIZE` switch. Introduce explicit migrations with future transaction entities. Entity table names omit the `ledger_` prefix because TypeORM adds it; migrations must target the final prefixed names and must not alter wallet tables. Real credentials, build output, and dependencies are ignored by Git.

## Verification

```bash
npm run build
npm test -- --runInBand
npm run test:e2e -- --runInBand
```

The default tests do not require `.env`, PostgreSQL, RPC access, or running application servers. E2E tests use synthetic configuration, ignore local `.env`, and override the DataSource before initialization. They verify HTTP routing, health, and Swagger configuration, not real PostgreSQL connectivity.

To check a configured local database, start the service and call the health endpoint after successful startup:

```bash
curl --fail http://localhost:3003/api/v1/health
```

## Source layout

```text
src/
├── config/       # Application setup, environment validation, database options
├── health/       # Liveness controller and response DTO
├── app.module.ts
└── main.ts
test/             # HTTP/Swagger E2E tests and isolated test environment
```

## Before withdrawal implementation

Define sender wallet authorization, service authentication, API/error contracts, state transitions, idempotency scope, nonce/concurrency rules, fee and confirmation policies, and transaction migrations. External deposit detection and ERC-20 support are separate scope decisions.
