# 혜안아씨 사주 웹 (saju-web)

모바일 AI 사주 리포트. 기획·규칙은 루트 `PRD.md`가 기준이다.

## 빠른 시작

```bash
cp .env.example .env.local
# .env.local에 키를 채운다 (.gitignore에 포함됨)

npm install
npm run dev
```

## 환경변수

PRD 7-6 목록은 `.env.example`을 본다. 실제 값은 `.env.local`에만 넣는다.

로컬 리포트 파이프라인용 추가 값:

| 변수 | 설명 |
| --- | --- |
| `MOCK_AI=1` | Anthropic을 호출하지 않고 장별 가짜 본문(1~3초 지연) |
| `DEV_SECTION_MODEL` | 개발에서만 본문 장 모델 덮어쓰기 (`claude-haiku-5-5`). 기본·운영은 Sonnet |
| `QSTASH_DEV=true` | Upstash QStash 로컬 개발 서버 자동 기동 |
| `NEXT_PUBLIC_SITE_URL` | QStash가 콜백할 앱 URL (예: `http://127.0.0.1:3000`) |
| `REPORT_AS_OF` | 개발에서만: 승인 시각 대신 쓸 ISO 시각 |

## 로컬 QStash (공식)

Upstash 공식 로컬 개발 서버를 쓴다.  
문서: https://upstash.com/docs/qstash/howto/local-development

### 권장: SDK 자동 기동

`.env.local`에 다음을 넣는다.

```bash
QSTASH_DEV=true
MOCK_AI=1
NEXT_PUBLIC_SITE_URL=http://127.0.0.1:3000
UPSTASH_REDIS_REST_URL=...
UPSTASH_REDIS_REST_TOKEN=...
PAYLOAD_ENCRYPTION_KEY=임의의긴비밀문자열
```

`QSTASH_DEV=true`이면 `@upstash/qstash`가 첫 publish 때 로컬 서버(기본 `http://127.0.0.1:8080`)를 받아 띄운다. 토큰·서명키는 개발 서버 값을 쓴다.

재시도 간격은 `retryDelay: pow(2, retried) * 2000`(2s→4s→8s)으로 둔다. QStash 기본값(1차 ~12s, 2차 ~2.5분)은 MOCK 병렬 테스트에 너무 길다. 공식 문서: https://upstash.com/docs/qstash/features/retry

**동시 실행(Max Parallelism)** — 앱은 11장을 한꺼번에 발행한다. QStash 요금제 한도([공식 가격표](https://upstash.com/pricing/qstash)): Free **10**, Pay as You Go **100**, Fixed 1M **200**, Fixed 10M **1000**. Free면 10개만 동시에 돌고 나머지는 대기하므로, 발행 순서를 긴 장 우선으로 둔다. 로컬 CLI 기본 쿼터는 `payg`(문서상 성능에는 영향 없다고 하나, 필요하면 `QSTASH_DEV_QUOTA=payg`).

```bash
npm run dev
# 다른 터미널에서 브라우저: http://127.0.0.1:3000/dev/report
```

### 수동 CLI

```bash
npx @upstash/qstash-cli dev
```

터미널에 찍히는 `QSTASH_URL` / `QSTASH_TOKEN` / signing key를 `.env.local`에 넣고, 이 경우 `QSTASH_DEV`는 끄고 수동 값을 써도 된다.

## 개발용 리포트

`/dev/report`는 `NODE_ENV=production`이 아닐 때만 열린다. 결제 없이 테스트 생일로 generate(AI 1회, MOCK_AI=1이면 가짜 리포트) → send를 돌리고, 생성 시간·토큰·비용을 화면에 보여 준다.

## 스크립트

```bash
npm run typecheck
npm run lint
npm test
npm run build
```

## 스택 메모

- 만세력: `computeChart`만 사용. AI는 계산하지 않는다.
- 연도: `getReportYears()`만 사용.
- 저장소: Upstash Redis 키는 `order:` / `job:` / `report:` 만.
- AI: 1단계 `claude-haiku-5-5`, 2단계 `claude-sonnet-5-5` × 12.
