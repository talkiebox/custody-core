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
%%{init: {"theme": "base", "themeVariables": {"background": "#ffffff", "primaryColor": "#e8f0fa", "primaryTextColor": "#25364a", "primaryBorderColor": "#7b9bbd", "lineColor": "#718096", "secondaryColor": "#f1f5f9", "secondaryTextColor": "#34465c", "secondaryBorderColor": "#cbd5e1", "tertiaryColor": "#f1f5f9", "tertiaryTextColor": "#34465c", "tertiaryBorderColor": "#cbd5e1", "clusterBkg": "#f1f5f9", "clusterBorder": "#cbd5e1", "edgeLabelBackground": "#ffffff"}}}%%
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

    classDef component fill:#e8f0fa,stroke:#7b9bbd,color:#25364a
    class USER,WEB,LEDGER,GW,WALLET,DB,RPC,CHAIN component

    style APP fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style CORE fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style GATEWAY_PATH fill:#f1f5f9,stroke:#cbd5e1,color:#34465c,stroke-dasharray:5 5
    style GATEWAY_SERVICE fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style EXTERNAL fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style WALLET_SERVICE fill:#f1f5f9,stroke:#7b9bbd,color:#34465c,stroke-width:2px
```
