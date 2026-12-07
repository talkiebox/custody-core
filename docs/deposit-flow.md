# 입금 흐름 (Deposit Flow)

[전체 시스템 구조](../README.md#architecture)와 [출금 흐름](withdrawal-flow.md)을 바탕으로 작성한 **검토용 초안**입니다. 아래 입금 주소 조회, 감지, 기록 및 확정 처리는 아직 구현되지 않았으며, 감지 방식과 확정 기준도 미정입니다.

## 초안의 가정

- 우선 Ethereum Sepolia에서 외부 지갑이 서비스의 관리 주소로 직접 보내는 일반 ETH 전송을 대상으로 합니다. ERC-20과 컨트랙트 실행 내부에서 발생하는 ETH 전송은 별도 설계 대상으로 둡니다.
- 사용자는 이미 자신에게 연결된 관리 지갑을 가지고 있다고 가정합니다. web은 ledger를 거쳐 wallet에서 입금 주소를 조회합니다. 지갑 생성·가져오기 및 사용자와 주소의 연결 방식은 별도로 정합니다.
- ledger의 백그라운드 작업이 gateway를 통해 블록을 주기적으로 조회하는 방식(폴링)을 가정합니다. gateway가 블록체인 RPC를 호출하고, ledger는 입금 여부 판단과 상태 저장을 담당합니다.
- wallet은 주소 정보를 제공합니다. 입금 거래의 서명과 전파는 사용자의 외부 지갑이 수행하므로, 서비스 내부 wallet에 입금 서명을 요청하지 않습니다.

## 입금 감지 및 확정

```mermaid
%%{init: {"theme": "base", "themeVariables": {"background": "#ffffff", "primaryColor": "#e8f0fa", "primaryTextColor": "#25364a", "primaryBorderColor": "#7b9bbd", "lineColor": "#718096", "actorBkg": "#e8f0fa", "actorBorder": "#7b9bbd", "actorTextColor": "#25364a", "actorLineColor": "#a0aec0", "signalColor": "#52677e", "signalTextColor": "#34465c", "labelBoxBkgColor": "#f1f5f9", "labelBoxBorderColor": "#cbd5e1", "labelTextColor": "#34465c", "noteBkgColor": "#f1f5f9", "noteBorderColor": "#cbd5e1", "noteTextColor": "#34465c", "sequenceNumberColor": "#ffffff"}}}%%
sequenceDiagram
    autonumber
    participant U as 사용자
    participant W as Web
    participant L as Ledger
    participant G as Gateway
    participant S as Wallet
    participant B as Blockchain

    U->>W: 입금 주소 조회
    W->>L: 사용자 지갑의 입금 주소 요청
    L->>S: 권한 확인된 지갑의 주소 조회
    S-->>L: 지갑 식별자, 주소, 네트워크
    L->>L: 주소 및 감시 시작 지점 등록
    L-->>W: 입금 주소 및 네트워크
    W-->>U: 입금 주소 및 네트워크 표시

    U->>B: 외부 지갑에서 입금 주소로 ETH 전송
    Note over L,B: 이후 감지는 사용자 화면과 무관하게 백그라운드에서 수행

    loop 새 블록을 주기적으로 조회
        L->>G: 마지막 처리 지점 이후 블록·거래 조회
        G->>B: JSON-RPC로 블록·거래·receipt 조회
        B-->>G: 블록 정보, 거래 목록, 실행 결과
        G-->>L: 조회 결과
        L->>L: 관리 주소로 들어온 성공 거래 확인
        opt 입금 대상 거래 발견
            L->>L: 중복 확인 및 입금 기록 저장 — 확인 대기
        end
        L->>L: 해당 범위 저장 완료 후 처리 지점 갱신
    end

    loop 확인 대기 거래의 상태 추적
        L->>G: receipt 및 블록 확정 정보 조회
        G->>B: JSON-RPC 조회
        B-->>G: receipt 및 블록 정보
        G-->>L: 포함 블록, 실행 결과, 확정 판단 정보
        alt 포함 블록 유지 및 확정 기준 충족
            L->>L: 입금 상태를 확정으로 변경
        else 재조직으로 기존 블록 포함이 무효화됨
            L->>L: 기존 포함 기록 무효화 및 재조회 대상으로 전환
        end
    end

    U->>W: 입금 이력 조회
    W->>L: 거래 이력 및 상태 조회
    L-->>W: 입금 주소, 금액, TX Hash, 날짜, 상태
    W-->>U: 입금 이력 및 확인 대기 / 확정 상태 표시
```

확정 기준에 아직 도달하지 않았다면 확인 대기 상태를 유지합니다. RPC 조회 실패나 타임아웃만으로 입금 실패 또는 재조직을 판정하지 않고 다시 조회합니다. 블록체인 조회 화살표에는 기존 아키텍처의 RPC 제공자(Alchemy)가 포함되며, 사용자 → 블록체인 화살표는 서비스 웹 화면이 아닌 **사용자의 외부 지갑**에서 보내는 거래를 뜻합니다.

그림에는 확인 대기 거래의 추적을 표시했습니다. 이미 확정한 입금의 재검증 범위와 재조직 시 상태 복구 규칙도 확정 기준과 함께 정합니다.

## 기록 및 잔고 조회 원칙

- 실행이 성공하고 전송 금액이 0보다 큰 대상 거래를 입금으로 기록합니다. ledger는 `fromAddress`, `toAddress`, `txHash`, `chainId`, 금액(wei), 블록 번호·해시, 블록 시각, 감지·확정 시각, 처리 상태를 자신의 테이블에 기록합니다. 금액은 정수 최소 단위로 저장하고 API에서는 10진수 문자열로 전달합니다.
- 이 초안의 일반 ETH 전송 범위에서는 `chainId + txHash`로 중복 감지를 방지합니다. 같은 거래를 재조회하면 기존 기록을 갱신하며, 재조직으로 다른 블록에 다시 포함된 경우도 새 입금으로 중복 기록하지 않습니다. 세부 스키마와 상태명은 미정입니다.
- ledger는 wallet의 테이블을 직접 읽지 않습니다. 주소 정보는 wallet API로 조회하고, 감시 대상과 마지막 처리 블록을 저장해 재시작 후 이어서 조회합니다. 이미 등록된 주소의 감시 시작 지점은 주소를 다시 조회해도 초기화하지 않습니다.
- 입금 기록 저장이 끝난 블록 범위까지만 처리 지점을 전진시킵니다. 재조직 시에는 영향을 받은 기록을 재검증하고 해당 범위를 다시 조회합니다.
- 화면의 온체인 잔고는 기존처럼 `브라우저 → web → gateway → 블록체인`으로 조회합니다. ledger의 입금 금액을 합산해 잔고를 만들지 않습니다. 네트워크 잔고에 입금이 반영되는 시점과 ledger의 입금 확정 시점은 다를 수 있습니다.

## 검토 후 정할 항목

1. **입금 주소:** 사용자별 주소 연결 방식, 감시 대상 등록 시점(지갑 생성 시 또는 주소 조회 시), 신규·기존 지갑의 감시 시작 블록, 과거 입금 조회 범위.
2. **감지 방식:** ledger의 주기적 조회를 사용할지, gateway의 이벤트 전달 방식을 사용할지와 조회 주기.
3. **확정 기준:** 필요한 확인 횟수 또는 최종성 기준, 재조직 시 상태 변경 및 재조회 범위.
4. **지원 범위:** 일반 ETH 전송만 우선 지원할지, ERC-20·컨트랙트 내부 ETH 전송·서비스 관리 주소 간 전송까지 포함할지.
