# custody-core

출금 처리와 거래 이력 관리를 담당하는 ledger 서비스를 갖춘 블록체인 커스터디 지갑 백엔드입니다.

네 개의 독립적인 서버로 구성됩니다. 아래 다이어그램을 기준으로 Sepolia ETH 출금과 출금 이력 기능을 구현했습니다. 입금 감지·기록은 검토용 초안 단계입니다.

| 서버 | 기술 스택 | 기본 포트 | 현재 구현 범위 |
| --- | --- | --- | --- |
| web | Java / Spring Boot | 8080 | 계정 조회, 로그인 없는 운영자 지갑 출금·상태·이력 화면 |
| gateway | TypeScript / NestJS | 3001 | 잔고·nonce·가스·수수료 조회, 거래 전파·receipt 조회 |
| wallet | TypeScript / NestJS / PostgreSQL | 3002 | 운영자·일반 지갑 구분, 암호화 저장, 오프라인 서명 |
| [ledger](ledger-server/README.md) | TypeScript / NestJS / PostgreSQL | 3003 | 출금 조율·이력, 중복 방지, 재처리·최종성 추적 |

- 온체인 잔고 조회: 브라우저 → web → gateway → 블록체인.
- 출금 요청: 브라우저 → web → ledger. ledger가 gateway의 조회·전파와 wallet의 서명을 조율합니다.
- 거래 이력 조회: 브라우저 → web → ledger → PostgreSQL의 ledger 소유 테이블.
- ledger는 거래 이력과 처리 상태를 기록합니다. 화면에 표시하는 온체인 잔고는 네트워크에서 조회합니다.
- wallet과 ledger는 하나의 PostgreSQL DB를 공유하되 각자의 테이블을 관리합니다. ledger 엔티티에는 `ledger_` 접두사를 사용하고, 마이그레이션 이력은 `ledger_migrations`에 기록합니다. 출금 기록은 `ledger_withdrawals`, 지갑은 `wallet_keys`에 저장하며 명시적인 마이그레이션으로 생성합니다.

## 출금 실행

설정·마이그레이션·지갑 생성·실행 명령과 API 계약은 [출금 기능 안내](docs/withdrawals.md)를 참고하세요. 첫 구현은 **Sepolia ETH / 로그인 없는 웹 출금 / DB 운영자 지갑 자동 선택**을 지원합니다. 실제 테스트넷 출금에는 환경변수 설정과 테스트 ETH가 필요합니다.

<a id="architecture"></a>

## Architecture

- [System Architecture](#architecture)
- [Withdrawal Flow](docs/withdrawal-flow.md)
- [Deposit Flow — Draft](docs/deposit-flow.md)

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
