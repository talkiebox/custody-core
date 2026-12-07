# 출금 기능 실행 및 API 안내

[출금 흐름](withdrawal-flow.md)을 구현한 첫 버전입니다. **Sepolia ETH, 로그인 없는 개인 프로젝트, 운영자 지갑 자동 선택**을 기본 범위로 삼았습니다. 다중 사용자·기존 개인키 가져오기·ERC-20·자동 수수료 인상/대체 거래는 포함하지 않습니다.

## 서버별 역할

- web: 로그인 없이 사용하는 출금 화면과 자동 CSRF 보호, ETH 입력 검증, ledger 호출, 출금 상태·최근 50건 조회.
- ledger: 출금 요청과 상태 저장, 중복 요청 방지, 발신 주소별 동시 출금 제한, 미서명 거래 구성, 서명 검증, 전파·복구 조율.
- wallet: 운영자(`OPERATOR`)·일반 사용자(`USER`) 지갑 구분, AES-256-GCM으로 암호화한 개인키 저장과 Sepolia ETH 거래의 오프라인 서명. RPC에 연결하지 않습니다.
- gateway: Sepolia RPC를 통한 잔고·pending nonce·가스·EIP-1559 수수료 조회, 서명된 거래 전파, receipt 및 최종성 조회.

wallet/ledger는 `ethers`를 사용하고 web의 Spring Security는 로그인 없이 CSRF 보호에 사용합니다. Node.js 24.11 이상, Java 21을 사용합니다. 실제 외부 네트워크 격리는 별도 배포 설정이 필요하며, 로컬에서는 모든 서버가 기본적으로 `127.0.0.1`에 바인딩됩니다.

ethers의 하위 `ws` 의존성은 보안 수정이 포함된 `^8.23.0`으로 override합니다. 기존 NestJS·TypeORM 및 다른 전이 의존성에 대한 npm audit 항목은 별도 업데이트 작업으로 남아 있으므로 이 데모를 외부에 배포하기 전에 점검해야 합니다.

## 로컬 준비

기존 `.env`가 있으면 덮어쓰지 말고 각 `.env.example`에 추가된 항목을 병합합니다. wallet과 ledger의 DB 연결 설정은 동일하게 유지합니다. DB를 먼저 실행합니다.

1. wallet과 ledger에서 각각 `npm ci`, web에서 `./gradlew classes`로 새 의존성을 준비합니다.
2. `openssl rand -hex 32`로 내부 서비스 토큰을 생성합니다. 같은 값을 네 서버의 `INTERNAL_API_TOKEN`으로 설정합니다. 브라우저 코드에 넣지 않습니다.
3. `openssl rand -base64 32`로 wallet 전용 암호화 키를 생성해 `wallet-server/.env`의 `WALLET_ENCRYPTION_KEY`에 설정합니다. **지갑 생성 후 이 키를 잃거나 교체하면 기존 지갑을 복호화할 수 없습니다.** 암호화된 DB와 키를 별도로 보관합니다.
4. gateway의 `BLOCKCHAIN_RPC_URL`을 Sepolia RPC로 설정합니다. `.env.example`의 `YOUR_API_KEY`는 실제 키로 대체해야 하는 자리표시자입니다.

wallet 디렉터리에서 테이블을 생성하고 테스트 지갑을 준비합니다.

```bash
npm run migration:run
npm run wallet:create -- --type=OPERATOR
```

명령은 공개 정보인 `walletId`, `address`, `type`, `chainId`만 출력합니다. 운영자 지갑은 DB에서 한 개만 허용되며, 같은 명령을 다시 실행하면 기존 지갑을 반환합니다. 이 주소에 출금 금액과 수수료를 충당할 **Sepolia 테스트 ETH**를 준비합니다. ledger는 wallet API로 운영자 지갑을 찾으므로 별도의 발신 지갑 ID 설정은 필요 없습니다. 개인키나 mnemonic은 출력하지 않습니다.

일반 사용자 지갑은 다음 명령으로 생성합니다. `--type`을 생략한 경우도 `USER`로 생성합니다.

```bash
npm run wallet:create -- --type=USER
```

`wallet_keys.type`은 `OPERATOR` 또는 `USER`입니다. 기존 지갑은 마이그레이션 시 `USER`로 분류하며 자동으로 운영자 지갑으로 승격하지 않습니다. 웹 출금은 운영자 지갑만 사용하고 일반 사용자 지갑을 발신 지갑으로 지정할 수 없습니다.

ledger 디렉터리에서:

```bash
npm run migration:run
```

마이그레이션은 wallet의 `wallet_keys`/`wallet_migrations`, ledger의 `ledger_withdrawals`/`ledger_migrations`만 생성합니다. 스키마 자동 동기화는 비활성화되어 있습니다. 애플리케이션 시작 시 마이그레이션을 자동 실행하지 않습니다.

각 NestJS 서버 디렉터리에서 별도 터미널로 `npm run dev`를 실행합니다. web 디렉터리에서는 다음 명령으로 실행합니다. web도 작업 디렉터리의 `.env`를 자동으로 읽으며, 파일은 일반적인 `KEY=value` 형식을 사용합니다.

```bash
./gradlew bootRun
```

http://localhost:8080 에서 로그인 없이 수신 주소와 ETH 금액을 입력합니다. 화면에 표시된 **운영자 지갑**이 발신 지갑입니다. 잔고 조회에 입력한 임의의 주소나 일반 사용자 지갑이 발신 지갑으로 바뀌지는 않습니다. 운영자 지갑이 없으면 임의 지갑으로 대신 출금하지 않고 요청을 중단합니다. 서버 설정을 변경했다면 네 프로세스를 재시작합니다.


## API 계약

금액·가스·수수료는 최소 단위 정수의 10진수 문자열입니다. web의 사용자 입력 `amount`만 ETH 단위 문자열이며 소수점 18자리까지 허용합니다. web이 이를 정확한 정수 wei로 변환합니다.

| 서버 | API | 요청 / 응답 |
| --- | --- | --- |
| web | `GET /api/v1/csrf` | 화면에서 자동으로 사용하는 CSRF 헤더 이름·토큰 |
| web | `GET /api/v1/transfers/wallet` | 운영자 지갑의 `id`, `address`, `type`, `chainId` |
| web | `POST /api/v1/transfers` | `{recipientAddress, amount}` + `Idempotency-Key` UUID → HTTP 202, 출금 기록 |
| web | `GET /api/v1/transfers` / `GET /api/v1/transfers/{id}` | 최근 50건 / 상세 상태 |
| ledger | `GET /api/v1/withdrawals/wallet` | DB에서 선택한 운영자 지갑의 공개 정보 |
| ledger | `POST /api/v1/withdrawals` | `{recipientAddress, amountWei}` + `Idempotency-Key` UUID → HTTP 202, 출금 기록 |
| ledger | `GET /api/v1/withdrawals` / `GET /api/v1/withdrawals/{id}` | 최근 50건 / 상세 상태 |
| gateway | `POST /api/v1/transactions/prepare` | `{fromAddress, toAddress, amountWei}` → 잔고, nonce, 가스 한도, EIP-1559 수수료 |
| gateway | `POST /api/v1/transactions/broadcast` | `{signedTransaction}` → `txHash`, `chainId` |
| gateway | `GET /api/v1/transactions/{hash}` | 미확인·pending·블록 포함, 실행 결과, 최종성 정보 |
| wallet | `GET /api/v1/wallets/operator` | 유일한 운영자 지갑의 공개 정보 |
| wallet | `GET /api/v1/wallets/{id}` | 지갑 공개 정보 |
| wallet | `POST /api/v1/wallets/{id}/sign` | 완성된 미서명 거래 필드 → `signedTransaction`, `txHash` |

web의 transfers API는 로그인 없이 사용할 수 있습니다. POST에 필요한 CSRF 토큰은 화면이 자동으로 받아 전송하므로 별도 입력이 필요 없습니다. Spring Security 로그인·HTTP Basic·로그아웃과 사용자 계정 자동 생성은 비활성화했습니다. 내부 출금·지갑·거래 API는 `Authorization: Bearer <INTERNAL_API_TOKEN>`을 요구합니다. 잔고 조회 경로는 기존 `브라우저 → web → gateway`를 유지합니다.

wallet 서명 요청의 필드는 `chainId`, `fromAddress`, `toAddress`, `amountWei`, `nonce`, `gasLimit`, `maxFeePerGas`, `maxPriorityFeePerGas`입니다. `nonce`만 안전한 JSON 정수이고 수량은 문자열입니다. chainId는 `11155111`, 거래 형식은 type 2, data는 `0x`, access list는 빈 목록으로 고정합니다. 임의 calldata·다른 체인·발신 지갑 불일치는 거부합니다.

출금 응답에는 `id`, from/to, `chainId`, `amountWei`, `status`, `txHash`, nonce, 블록 정보, 실제 수수료, 실행 결과, 요청·전파·채굴·최종 확정·갱신 시각 및 `errorCode`가 포함됩니다. signed transaction, 미서명 거래 원문, 개인키는 브라우저에 반환하지 않습니다. 아직 알 수 없는 값은 null입니다.

## 상태와 복구 규칙

`REQUESTED → PREPARED → SIGNED → BROADCAST → MINED → CONFIRMED / REVERTED`

- 요청·서명 입력·서명된 거래를 각 단계에서 DB에 커밋한 뒤 다음 외부 동작을 수행합니다. DB 오류가 발생하면 같은 `Idempotency-Key`로 재확인합니다.
- 이 개인 프로젝트 전체에서 키 하나는 요청 하나를 뜻합니다. 같은 키·같은 내용은 원래 기록을 반환하고, 같은 키·다른 내용은 HTTP 409입니다. 화면은 미확정 요청의 키를 로컬 저장소에 유지합니다.
- DB의 부분 유니크 인덱스로 `(chainId, fromAddress)`당 진행 중 출금을 **한 건**으로 제한합니다. 추가 요청은 HTTP 409입니다. 다른 프로세스·재시작에도 적용되며, 처리 작업은 PostgreSQL advisory lock으로 조율합니다.
- 잔고는 `금액 + gasLimit × maxFeePerGas` 이상인지 확인합니다. 가스 한도는 추정치의 120%를 올림하고 최대 500,000으로 제한합니다. 다른 진행 중 출금을 허용하지 않으므로 같은 잔고를 이중 예약하지 않습니다.
- 전파 전에 발생한 확실한 잔고 부족·실행 추정 거부는 `FAILED`로 처리합니다. 오류 코드는 `INSUFFICIENT_FUNDS` 또는 `TRANSFER_REJECTED`입니다.
- 타임아웃·연결 장애는 `RECONCILIATION_PENDING`으로 표시하고 예약을 유지합니다. ledger는 시작 시 및 15초마다 재확인하고, 필요하면 **기존 서명된 바이트 그대로** 재전파합니다. 새 nonce나 새 거래를 자동 생성하지 않습니다. 개별 내부 호출의 타임아웃은 10초, web의 ledger 호출은 45초입니다.
- 서명이 요청 내용과 일치하지 않으면 `REVIEW_REQUIRED` / `SIGNATURE_MISMATCH`로 격리하고 전파하지 않습니다. 해당 지갑의 추가 출금도 차단합니다.
- `MINED`는 아직 최종 완료가 아닙니다. canonical 블록 해시를 확인하고 해당 높이가 네트워크의 `finalized` 블록 이하가 되면 실행 성공은 `CONFIRMED`, 실패는 `REVERTED`로 종료합니다.
- 최종 확정 전에 포함 블록이 사라지면 포함 정보를 지우고 동일 거래를 재확인합니다. finalized 이후의 합의 위반 수준 재조직이나 수동 대체 거래는 자동 처리하지 않습니다.

자동 수수료 인상·거래 대체·예약 강제 해제 API는 없습니다. 장시간 미확정 또는 `REVIEW_REQUIRED`인 건은 원인을 조사해야 합니다. 결과가 불명확한 거래의 DB 상태나 nonce를 임의로 수정해 새 출금을 허용하지 않습니다. 서명된 거래는 재시작 복구용으로 ledger DB에만 저장하므로 DB 접근·백업도 내부로 제한해야 합니다.

## 검증

각 NestJS 디렉터리에서 `npm run build`, `npm test -- --runInBand`, `npm run test:e2e -- --runInBand`, web에서 `./gradlew test`를 실행합니다. 기본 테스트는 외부 RPC와 개발자 DB를 사용하지 않습니다.

실제 PostgreSQL 검증은 명시적으로 실행합니다. wallet/ledger를 빌드한 뒤 루트에서:

```bash
node --env-file=wallet-server/.env scripts/verify-withdrawal-db.cjs
```

임의 이름의 임시 스키마를 만들고 종료 시 삭제합니다. 해당 DB 사용자는 스키마 생성 권한이 필요합니다. 두 서비스의 마이그레이션, 지갑 유형·운영자 유일성 및 운영자 선택, 암호화한 지갑의 실제 오프라인 서명, DB 유니크 제약·동시 실행 잠금, 전파 응답 유실 후 복구와 확정 처리를 검증합니다. RPC는 모의 구현이며 실제 전송은 하지 않습니다.

구현 참고: [ethers의 서명·전파·receipt API](https://docs.ethers.org/v6/api/providers/), [Spring Security의 CSRF 보호](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html).
