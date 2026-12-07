# Withdrawal Flow

ledger가 중심이 되어 gateway와 wallet을 호출하는 출금 흐름입니다. Sepolia ETH의 첫 구현과 설정·API·상태 전이 세부사항은 [출금 기능 안내](withdrawals.md)에 정리했습니다.

- ledger는 NestJS 기반이며, 거래 이력과 출금 처리 상태를 PostgreSQL에 기록합니다.
- 화면의 온체인 잔고 조회는 `web -> gateway -> blockchain` 경로를 사용합니다.
- 출금 실행 시 ledger는 gateway를 통해 잔고를 다시 조회하고, 진행 중인 출금 금액과 수수료를 고려합니다. 이는 별도의 고객 장부 잔고를 유지한다는 의미가 아닙니다.
- 요청 기록은 서명·전파 전에 생성하며, 같은 요청의 재시도와 같은 발신 주소의 동시 출금을 조율합니다.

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
    L->>L: 요청 기록 및 중복 요청 확인

    L->>G: Balance, Nonce, Gas 조회
    G->>B: JSON-RPC
    B-->>G: 조회 결과
    G-->>L: Balance, Nonce, Gas 반환

    L->>L: 동시성 제어 하에 잔고·수수료 검증 및 진행 중 출금 반영
    L->>L: Nonce 할당 및 TX 구성
    L->>S: Unsigned TX 서명 요청
    S->>S: Private Key로 서명
    S-->>L: Signed TX

    L->>L: 서명된 거래의 TX Hash 및 전파 시도 상태 기록

    L->>G: Signed TX 전파 요청
    G->>B: Broadcast
    B-->>G: TX Hash
    G-->>L: TX Hash

    L->>L: 전파 접수 상태 저장
    L-->>W: 출금 접수 결과
    W-->>U: TX Hash 및 진행 상태
```

TX Hash 반환은 출금 접수 결과이며 최종 성공을 의미하지 않습니다. ledger는 gateway의 receipt 조회를 통해 블록 포함 여부와 실행 결과를 확인하고 상태를 갱신해야 합니다. 첫 구현은 네트워크의 `finalized` 블록을 최종 완료 기준으로 사용하고, 발신 주소당 한 건의 진행 중 출금만 허용합니다. 재조직·전파 타임아웃에는 기존 서명 거래를 재확인하며, 자동 수수료 인상이나 대체 거래는 수행하지 않습니다.

전파 응답이 타임아웃된 경우에는 기존 거래 상태를 먼저 확인해야 합니다. 새 출금을 무조건 생성하거나 진행 중 출금 금액을 즉시 해제하지 않습니다. Signed TX는 wallet → ledger → gateway 내부 경로에서만 전달하며, 브라우저 응답과 로그에는 포함하지 않습니다.
