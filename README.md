# custody-core

출금 처리와 거래 이력 관리를 담당하는 ledger 서비스를 갖춘 블록체인 커스터디 지갑 백엔드입니다.

네 개의 독립적인 서버로 구성됩니다. 아래 다이어그램은 목표 아키텍처이며, 입출금 처리와 거래 이력 기능은 아직 구현되지 않았습니다.

| 서버 | 기술 스택 | 기본 포트 | 현재 구현 범위 |
| --- | --- | --- | --- |
| web | Java / Spring Boot | 8080 | 지갑 조회·송금 화면, gateway를 통한 계정 조회 |
| gateway | TypeScript / NestJS | 3001 | 온체인 잔고·nonce 조회, 헬스 체크, Swagger |
| wallet | TypeScript / NestJS / PostgreSQL | 3002 | DB 연결, 헬스 체크, Swagger |
| [ledger](ledger-server/README.md) | TypeScript / NestJS / PostgreSQL | 3003 | DB 설정, 헬스 체크, Swagger, 자동화 테스트 |

- 온체인 잔고 조회: 브라우저 → web → gateway → 블록체인.
- 출금 요청: 브라우저 → web → ledger. ledger가 gateway의 조회·전파와 wallet의 서명을 조율합니다.
- 거래 이력 조회: 브라우저 → web → ledger → PostgreSQL의 ledger 소유 테이블.
- ledger는 거래 이력과 처리 상태를 기록합니다. 화면에 표시하는 온체인 잔고는 네트워크에서 조회합니다.
- wallet과 ledger는 하나의 PostgreSQL DB를 공유하되 각자의 테이블을 관리합니다. ledger 엔티티에는 `ledger_` 접두사를 사용하고, 마이그레이션 이력은 `ledger_migrations`에 기록합니다. 현재 거래 테이블은 아직 없습니다.

<a id="architecture"></a>

## 아키텍처

- [전체 시스템 구조](#architecture)
- [출금 흐름](docs/withdrawal-flow.md)
- [입금 흐름 — 검토용 초안](docs/deposit-flow.md)

```mermaid
%%{init: {"theme": "base", "themeVariables": {"background": "#ffffff", "primaryColor": "#e8f0fa", "primaryTextColor": "#25364a", "primaryBorderColor": "#7b9bbd", "lineColor": "#718096", "secondaryColor": "#f1f5f9", "secondaryTextColor": "#34465c", "secondaryBorderColor": "#cbd5e1", "tertiaryColor": "#f1f5f9", "tertiaryTextColor": "#34465c", "tertiaryBorderColor": "#cbd5e1", "clusterBkg": "#f1f5f9", "clusterBorder": "#cbd5e1", "edgeLabelBackground": "#ffffff"}}}%%
flowchart LR
    subgraph APP["사용자 요청 영역"]
        direction TB

        USER(["사용자"])
        WEB["web 서버 · Spring Boot"]

        USER -->|"HTTPS"| WEB
    end

    subgraph CORE["ledger 서비스"]
        direction TB

        LEDGER["ledger 서버 · NestJS"]
    end

    subgraph GATEWAY_PATH["블록체인 조회·전파 경로"]
        direction TB

        subgraph GATEWAY_SERVICE["gateway 서비스"]
            GW["gateway 서버 · NestJS"]
        end

        subgraph EXTERNAL["외부 블록체인 네트워크"]
            direction TB

            RPC["RPC 제공자 · Alchemy"]
            CHAIN(["Ethereum Sepolia"])

            RPC --> CHAIN
        end

        GATEWAY_SERVICE -->|"JSON-RPC 조회 / 거래 전파"| EXTERNAL
    end

    subgraph WALLET_SERVICE["wallet 서비스 · 외부 통신 차단"]
        direction TB

        WALLET["wallet 서버 · NestJS"]
    end

    DB[("공유 PostgreSQL · portfolio_wallet")]
    LEDGER -->|"ledger_* 테이블 · 거래 이력 / 처리 상태"| DB
    WALLET -->|"wallet 소유 테이블 · 주소 / 암호화된 개인키"| DB

    WEB <-->|"REST API · 출금 요청 / 거래 이력"| LEDGER
    WEB <-->|"REST API · 실시간 온체인 잔고 조회"| GW

    CORE <-->|"REST API · 조회 / 거래 전파"| GATEWAY_PATH
    CORE <-->|"REST API · 서명 요청 / 서명된 거래"| WALLET_SERVICE

    classDef component fill:#e8f0fa,stroke:#7b9bbd,color:#25364a
    class USER,WEB,LEDGER,GW,WALLET,DB,RPC,CHAIN component

    style APP fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style CORE fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style GATEWAY_PATH fill:#f1f5f9,stroke:#cbd5e1,color:#34465c,stroke-dasharray:5 5
    style GATEWAY_SERVICE fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style EXTERNAL fill:#f1f5f9,stroke:#cbd5e1,color:#34465c
    style WALLET_SERVICE fill:#f1f5f9,stroke:#7b9bbd,color:#34465c,stroke-width:2px
```
