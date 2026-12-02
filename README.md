# custody-core
A blockchain custody wallet backend with a ledger service for withdrawal orchestration and transaction history.

Four independent services make up the project. The diagram describes the target architecture; withdrawal execution is not implemented yet.

| Service | Stack | Default port | Current implementation |
| --- | --- | --- | --- |
| web | Java / Spring Boot | 8080 | Wallet lookup/transfer UI and gateway account queries |
| gateway | TypeScript / NestJS | 3001 | On-chain balance/nonce queries, health, Swagger |
| wallet | TypeScript / NestJS / PostgreSQL | 3002 | Database connection, health, Swagger |
| [ledger](ledger-server/README.md) | TypeScript / NestJS / PostgreSQL | 3003 | Database configuration, health, Swagger, automated tests |

- On-chain balance lookup: browser → web → gateway → blockchain.
- Withdrawal submission: browser → web → ledger → gateway/wallet.
- Transaction history: browser → web → ledger → ledger-owned tables in PostgreSQL.
- Ledger records transaction history and processing state. The displayed on-chain balance comes from the network.
- Wallet and ledger share one PostgreSQL database with separate table ownership. Ledger entities use the `ledger_` prefix and a `ledger_migrations` migration history table; no transaction tables exist yet.

## Architecture

- [System Architecture](#architecture)
- [Withdrawal Flow](docs/withdrawal-flow.md)
- [Deposit Flow](docs/deposit-flow.md)

```mermaid
flowchart LR
    subgraph APP["사용자 요청 영역"]
        direction TB

        USER(["User"])
        WEB["Web Server"]

        USER -->|"HTTPS"| WEB
    end

    subgraph CORE["Ledger Service"]
        direction TB

        LEDGER["Ledger Server · NestJS"]
    end

    subgraph GATEWAY_PATH["블록체인 조회·전파 경로"]
        direction TB

        subgraph GATEWAY_SERVICE["Gateway Service"]
            GW["Gateway Server · NestJS"]
        end

        subgraph EXTERNAL["External Blockchain Network"]
            direction TB

            RPC["RPC Provider · Alchemy"]
            CHAIN(["Ethereum Sepolia"])

            RPC --> CHAIN
        end

        GATEWAY_SERVICE -->|"JSON-RPC 조회 / Broadcast"| EXTERNAL
    end

    subgraph WALLET_SERVICE["Wallet Service · 외부 통신 차단"]
        direction TB

        WALLET["Wallet Server · NestJS"]
    end

    DB[("공유 PostgreSQL · portfolio_wallet")]
    LEDGER -->|"ledger_* 테이블 · 거래 이력 / 처리 상태"| DB
    WALLET -->|"wallet 소유 테이블 · 주소 / 암호화된 개인키"| DB

    WEB <-->|"REST API · 출금 요청 / 거래 이력"| LEDGER
    WEB <-->|"REST API · 실시간 온체인 잔고 조회"| GW

    CORE <-->|"REST API · 조회 / TX 전파"| GATEWAY_PATH
    CORE <-->|"REST API · 서명 요청 / signedTx"| WALLET_SERVICE

    classDef web fill:#f1f5f9,stroke:#64748b,color:#334155
    classDef core fill:#dcfce7,stroke:#16a34a,color:#14532d
    classDef gateway fill:#dbeafe,stroke:#2563eb,color:#1e3a8a
    classDef wallet fill:#ffedd5,stroke:#ea580c,color:#7c2d12
    classDef storage fill:#fef3c7,stroke:#d97706,color:#78350f
    classDef external fill:#f3e8ff,stroke:#9333ea,color:#581c87

    class USER,WEB web
    class LEDGER core
    class GW gateway
    class WALLET wallet
    class DB storage
    class RPC,CHAIN external

    style APP fill:#f8fafc,stroke:#cbd5e1
    style CORE fill:#f0fdf4,stroke:#86efac
    style GATEWAY_PATH fill:#f8fafc,stroke:#cbd5e1,stroke-dasharray:5 5
    style GATEWAY_SERVICE fill:#eff6ff,stroke:#93c5fd
    style EXTERNAL fill:#faf5ff,stroke:#d8b4fe
    style WALLET_SERVICE fill:#fff7ed,stroke:#ea580c,stroke-width:2px
```
