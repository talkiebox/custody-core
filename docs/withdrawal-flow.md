# Withdrawal Flow

출금 트랜잭션 처리 흐름을 설명합니다.

```mermaid
%%{init: {"theme": "base", "themeVariables": {"background": "#ffffff", "primaryColor": "#e8f0fa", "primaryTextColor": "#25364a", "primaryBorderColor": "#7b9bbd", "lineColor": "#718096", "actorBkg": "#e8f0fa", "actorBorder": "#7b9bbd", "actorTextColor": "#25364a", "actorLineColor": "#a0aec0", "signalColor": "#52677e", "signalTextColor": "#34465c", "labelBoxBkgColor": "#f1f5f9", "labelBoxBorderColor": "#cbd5e1", "labelTextColor": "#34465c", "noteBkgColor": "#f1f5f9", "noteBorderColor": "#cbd5e1", "noteTextColor": "#34465c", "sequenceNumberColor": "#ffffff"}}}%%
sequenceDiagram
    autonumber
    participant U as User
    participant W as Web
    participant L as Ledger
    participant G as Gateway
    participant S as Wallet
    participant B as Blockchain

    U->>W: 출금 요청
    W->>L: 출금 API 호출
    L->>L: 잔액 검증 및 출금 금액 예약

    L->>G: Nonce, Gas 조회
    G->>B: JSON-RPC
    B-->>G: 조회 결과
    G-->>L: Nonce, Gas 반환

    L->>L: Nonce 예약 및 TX 구성
    L->>S: Unsigned TX 서명 요청
    S->>S: Private Key로 서명
    S-->>L: Signed TX

    L->>G: Signed TX 전파 요청
    G->>B: Broadcast
    B-->>G: TX Hash
    G-->>L: TX Hash

    L->>L: 출금 상태 저장
    L-->>W: 출금 접수 결과
    W-->>U: TX Hash 및 진행 상태
```
