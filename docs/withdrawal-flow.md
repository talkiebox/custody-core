# Withdrawal Flow

출금 트랜잭션 처리 흐름을 설명합니다.

```mermaid
sequenceDiagram
    participant Ledger
    participant Gateway
    participant Wallet

    Ledger->>Gateway: Nonce 및 Gas 조회
    Gateway-->>Ledger: 조회 결과

    Ledger->>Wallet: 서명 요청
    Wallet-->>Ledger: Signed TX

    Ledger->>Gateway: Broadcast 요청
    Gateway-->>Ledger: TX Hash
```
