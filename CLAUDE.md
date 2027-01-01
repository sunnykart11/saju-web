# CLAUDE.md — saju-web 작업 규칙

기획 기준은 항상 루트 `PRD.md`다. 이 문서는 PRD 위에 얹는 **고정 규칙**이다. 충돌하면 이 문서가 먼저다.

## 고정 규칙 (예외 없음)

1. **`git push` 금지.** 커밋까지만 한다. 푸시는 사용자가 직접 한다.
2. **API 키를 대화·코드·로그·문서에 쓰지 않는다.** 키는 `.env.local`에만 둔다. `.env.local` 내용을 출력하거나 커밋하지 않는다.
3. **실제 AI 호출은 사용자 허락을 받은 뒤에만 한다.** 기본은 `MOCK_AI=1`(가짜 리포트)이다. 허락을 구할 때는 호출 횟수·모델·예상 비용과 오늘 이미 쓴 횟수·금액을 같이 말한다. 이전 승인은 다음 실행에 이어지지 않는다.
4. **dev 서버(`npm run dev` 등)를 백그라운드로 띄우지 않는다.** 화면 확인이 필요하면 사용자에게 직접 띄워 달라고 한다.
5. **작업이 끝나면 `npm run typecheck`, `npm run lint`, `npm test`, `npm run build`를 모두 돌려 결과를 보고한다.** 실패한 것은 숨기지 않고 출력과 함께 말한다.
   - **4개 검사를 모두 통과하면 커밋한다.** 푸시는 하지 않는다. 하나라도 실패하면 커밋하지 않고 보고한다.
6. **보고는 한국어로 한다.**
7. **생성 방식(프롬프트·데이터 표·JSON 스키마·장/소제목 구조)을 바꾸면 `PRD.md`의 해당 부분(4장, 7-4, 8-1)도 같이 고친다.**

## 리포트 생성 구조 (2026-12-07 변경)

- 계산된 명식을 프롬프트에 넣어 **AI가 JSON으로 쓴 글을 화면 양식에 끼워 넣기만** 한다. 호출은 **뼈대 1회 → 본문 3개(A·B·C) 동시**이다(프롬프트 캐시 지점은 두지 않는다: 호출마다 출력 스키마가 달라 캐시가 읽히지 않았다). 코드는 `src/lib/report-v2/`: 명식 데이터 표(`data-table.ts`) → 프롬프트(`prompt.ts`, `SYSTEM_PROMPT` 7줄 이하 — 줄을 더하지 않고 고친다) → 구조화 출력 스키마(`schema.ts`) → 스트리밍 호출(`client.ts`·`generate.ts`) → 합치기(`assemble.ts`) → 화면 양식(`render.ts`).
- 장 순서·제목·소제목·본문 호출 배정은 `outline.ts` 하나(리포트 화면·결제 전 구성 보기·PDF·메일·A4 썸네일이 같은 순서표를 쓴다). 첫 장 맨 위에 뼈대의 질문 결론(verdict) 2~3문장 + 고정 문장 "왜 그런지는 아래에서 차근차근 풀어 줄게."(질문 있을 때만, 2026-12-25). 그 아래 첫마디는 AI 글 없이 고정 멘트 + 은행 본문 + 다리 문장이고, 그 바로 뒤에 답변 장이 온다. 기혼이면 연애·결혼 장이 "부부·가정운" 한 장으로 합쳐진다(`sectionOrderOf`).
- 받은 문장은 **고치지 않는다.** 코드 후처리·문장 교정·자동 감사를 덧대지 않는다. 품질은 실제 생성본을 사람이 읽고 프롬프트·데이터 표·스키마를 고쳐서 올린다.
- 실패한 호출(JSON 깨짐·형식 안 맞음)만 1회 다시 부르고, 그래도 실패하면 생성 실패(환불 대상)로 둔다. AI 글을 코드로 검사·수정하는 후처리·감사는 만들지 않는다.
- 사주 계산은 `computeChart`와 해석 엔진(`src/lib/saju/analysis/`)만 한다. 엔진은 계산만 하고 해석 문장을 만들지 않는다. AI는 계산하지 않는다.
- QStash 작업은 `generate` → `send` 두 단계(send: 화면 공개 `ready` → 이메일이 있으면 메일 → `sent`. 이메일은 결제 뒤 받는다, 2026-12-24). 작업 라우트 `maxDuration = 800`(Vercel Pro). `MANUAL_APPROVAL=true`면 send에서 held로 두고 `npx tsx scripts/release-held.ts <주문번호>`로 발송한다.
- 결제 전 화면: 맨 위 질문 카드(무료 대화의 마지막 질문 + 엔진 사실, `saju/pre-pay.ts chatCardOf` — 달이 움직이는 횟수는 말하고 몇 월인지는 가림, 2026-12-25). 첫마디는 문장 은행(`src/config/first-words-bank.json`) + 코드가 만든 노란 다리 문장(고민 분야, 질문이 있으면 "네가 물어본 것"). 다리 아래 후킹 카드 2~3개는 엔진 사실만 고정 문장으로 보여 준다(`saju/hook-cards.ts`, 고민 달은 가림). 신년·달 평가는 결제 전 화면에서 미리 말하지 않는다(열두 달 표는 전부 잠금).

## Redis 키 목록

PRD 기본 3종(`order:` / `job:` / `report:`) 외에 키가 필요하면 **접두어를 정해서** 쓰고, 새 키를 만들면 **이 표에 먼저 추가**한다. 표에 없는 키는 만들지 않는다.

| 접두어 | 용도 | TTL | 출처 |
| --- | --- | --- | --- |
| `order:{orderId}` | 주문 기록(상태·금액·yearRoles·결제 키·승인 시각·held/환불 시각·초대 코드·승인 결과를 아직 모르는 결제 표시 `confirming`. 복주머니 주문이면 회원 번호·개수·환불 금액, 주문번호가 `p_`로 시작). 미결제(pending) 주문은 24시간 뒤 자동 삭제, 결제되면 TTL 없음 | 미결제 24시간 / 결제 후 법정 보존 | PRD 7-2 |
| `order:{orderId}:email` | 결제 뒤 받은 리포트 PDF 이메일과 받은 시각(2026-12-24, 주문 기록과 따로 둬 동시 쓰기에 지워지지 않게). 로그에 남기지 않는다 | 없음(주문 기록과 같이 법정 보존) | `store.ts` |
| `job:{orderId}` | 암호화한 사주 입력값 | 72시간 | PRD 7-2 |
| `report:{orderId}` | 리포트(차트·AI JSON·핵심 값·진행률·생성 시각) | 72시간 / 발송 후 30일 | PRD 7-2, `store.ts` |
| `report:{orderId}:ledger` | API 호출 원장(RPUSH 리스트, 토큰·캐시 토큰·모델) | `report:`와 동일 | `store.ts` |
| `rl:order:{ip}:{YYYYMMDDHHmm}` | 주문 만들기 요청 제한(리포트·복주머니 합쳐 같은 IP 분당 10회, INCR). IP는 키에만 쓰고 로그에 남기지 않는다 | 2분 | `rate-limit.ts` |
| `lock:confirm:{orderId}` | 결제 승인 중복 실행 방지(SET NX, 끝나면 지움) | 90초 | `pay/orders.ts` |
| `lock:mail:{orderId}` | 리포트 메일 동시 발송 방지(SET NX, 보낸 뒤·실패 뒤 지움) | 10분 | `jobs/handlers.ts` |
| `metric:{YYYY-MM-DD}` | 전환 카운터(해시, 필드 `{이벤트}:{mode}`, HINCRBY). 첫 화면에서 누른 제자(`home_click:{hong\|daon\|baek}`)도 여기서 세어 최근 7일에 가장 많이 누른 제자에게 '인기'를 붙인다(2027-01-01). 개인정보 없음 | 400일 | `metrics.ts`, `online.ts` |
| `visit:all` | 첫 화면의 "다녀간 사람 N명"(HyperLogLog, 지금까지의 누적). 브라우저에 저장해 둔 무작위 번호를 PFADD해 사람 수만 어림하고, 번호는 남지 않는다. 날짜별로 세던 `visit:{YYYY-MM-DD}`(2027-01-01 밤까지)는 여기로 옮긴 뒤 이틀 안에 저절로 지워지고, 접속 중인 사람을 세던 `online`은 더 만들지 않는다(2027-01-01) | 없음 | `online.ts` |
| `visit:all:{hong\|daon\|baek}` | 제자 카드의 "N명 대화"에 들어가는, 그 제자의 대화창에 들어온 사람(HyperLogLog, 지금까지의 누적. 가입하지 않은 사람도 센다). 번호는 남지 않는다(2027-01-01) | 없음 | `online.ts` |
| `visit:base` | 위 수를 세기 전에 그 제자와 대화한 회원 수(해시 `hong`·`daon`·`baek`, 처음 한 번만 적고 바꾸지 않는다). "N명 대화" = 이 값 + 위 값(2027-01-01) | 없음 | `online.ts` |
| `invite:used:{code}` | 초대 링크 코드 사용 횟수(INCR). 코드와 최대 횟수는 환경변수 `INVITE_CODES`(예 `mom:1,friends:10`) | 없음 | `invite.ts` |
| `review:{orderId}` | 리포트 후기 1건(별점·보여 줄 이름·글·노출 동의·노출 상태·초대 주문 여부·시각). 로그에 글·이름을 남기지 않는다 | 없음 | `reviews.ts` |
| `review:d_{userId}` | 제자와의 첫 상담 뒤에 회원이 남긴 한 줄 후기(어느 제자·별점·글 30자·노출 동의·노출 상태·시각, 이름 없음, 회원마다 1개, 2027-01-01) | 탈퇴까지 | `reviews.ts` |
| `reviews:index` | 두 가지 후기의 목록(정렬 집합, 점수=처음 쓴 시각). 탈퇴하면 그 회원의 것은 뺀다 | 없음 | `reviews.ts` |
| `rl:invite:` / `rl:review:` / `rl:admin:` `{ip}:{YYYYMMDDHHmm}` | 초대 받기(분당 5회)·초대 확인(20회)·후기 쓰기(리포트·제자 상담 합쳐 10회)·관리 화면(후기·복주머니 환불, 30회) 요청 제한 | 2분 | `rate-limit.ts` |
| `rl:email:` / `rl:pdf:` `{ip}:{YYYYMMDDHHmm}` | 결제 뒤 이메일 저장(분당 10회)·웹 PDF 받기(3회) 요청 제한 | 2분 | `rate-limit.ts` |
| `rl:chat:{ip}:{YYYYMMDDHHmm}` | 무료 대화 분당 요청 제한(6회) | 2분 | `rate-limit.ts` |
| `rl:chatday:{ip}:{YYYYMMDD}` | 무료 대화 같은 IP 하루 호출 수(10회 — 2026-12-25 1턴 전환 뒤 대화 10번, INCR). 서울 날짜. 기기당 하루 1번은 브라우저 저장소(Redis 아님) | 2일 | `chat/limits.ts` |
| `chat:spend:{YYYY-MM-DD}` | 무료 대화와 제자의 첫 답 미리 듣기(가입 전)의 하루 AI 비용 합계(마이크로달러, INCRBY). 상한 `FREE_CHAT_DAILY_USD`(기본 10) | 2일 | `chat/limits.ts` |
| `chat:alert:{YYYY-MM-DD}:{80|100}` | 무료 대화 하루 상한 80%·100% 운영자 알림 메일을 하루 한 번씩만 보내기(SET NX) | 2일 | `chat/limits.ts` |
| `member:{userId}` | 회원 기록(해시: 가입 방법·가입 시각·선물 시각·24시간 할인이 시작된 시각과 그 값에 산 시각, 할인을 열지 않는 사람이라는 표시(2027-01-01)·암호화한 카카오 회원번호나 이메일·암호화한 생일 정보(제자들이 보는 것)·사주 목록 `p:{id}`(등록한 사람마다 한 칸, 이름·생일·고민을 암호화, 20명까지, 2026-12-31)). 로그에 남기지 않는다 | 탈퇴까지 | `member/members.ts` |
| `member:key:{kakao\|email}:{hmac}` | 카카오 회원번호·이메일(HMAC) → userId | 탈퇴까지 | `member/members.ts` |
| `session:{sha256(토큰)}` | 로그인 상태 → userId. 토큰 원문은 손님 쿠키(httpOnly·Secure·SameSite=Lax)에만 있다 | 90일 | `member/session.ts` |
| `login:code:{hmac(이메일)}` / `…:try` | 이메일 인증번호(HMAC)와 보낸 시각 / 틀린 횟수(INCR, 5번까지) | 10분 | `member/email-code.ts` |
| `login:mail:{YYYY-MM-DD}` | 하루 인증 메일 수(INCR). 상한 `LOGIN_MAIL_DAILY`(기본 70), 넘으면 그날 새로 가입하는 사람은 카카오만, 이미 가입한 사람은 20통 더 | 2일 | `member/email-code.ts` |
| `ask:draft:{id}` | 카카오로 넘어가기 직전의 제자·생일·질문(암호화). 한 번 읽으면 지운다 | 1시간 | `member/draft.ts` |
| `ask:preview:{id}` | 가입 전에 앞 말풍선 3개만 들려준 답: 제자·생일·질문·답 전체(암호화). 번호는 `ask:draft:`와 같은 쿠키(`saju_draft`)로만 오간다. 가입해서 마저 들으면 내용을 지우고 들려줬다는 표시(복주머니 기록의 시각)만 남긴다 | 1시간 | `disciple/preview.ts` |
| `rl:previewday:{ip}:{YYYYMMDD}` | 같은 IP 하루 미리 듣기 수(10번, INCR). 서울 날짜. 기기당 하루 1번은 브라우저 저장소(Redis 아님) | 2일 | `disciple/preview.ts` |
| `pouch:{userId}` | 복주머니 잔액(INCRBY·DECR) | 탈퇴까지 | `member/pouch.ts` |
| `pouch:{userId}:log` | 복주머니 받은·산·쓴·돌려준·환불 기록(RPUSH). 구매는 `order:`에도 법정 보존 | 탈퇴까지 | `member/pouch.ts` |
| `pouch:done:{orderId}` | 같은 복주머니 주문을 두 번 지급하지 않기 | 없음 | `pay/pouch-orders.ts` |
| `lock:pouch:{orderId}` | 복주머니 지급·환불이 동시에 두 번 돌지 않게(SET NX) | 1~2분 | `pay/pouch-orders.ts` |
| `gift:{기기 id}` / `gift:{hmac(회원 확인값)}` | 같은 폰 / 같은 사람(탈퇴하고 다시 가입해도)의 가입 선물 한 번 | 400일 | `member/gift.ts` |
| `gift:count:{YYYY-MM-DD}` | 하루에 나간 가입 선물 수(INCR). 상한 `GIFT_DAILY_MAX`(기본 500), 넘으면 다음 날 준다 | 2일 | `member/gift.ts` |
| `talk:{userId}:{hong\|daon\|baek}` | 그 제자와 나눈 질문과 답, 하던 이야기의 고민 분야만(암호화), 최근 100개. 답을 만들 때 이 키 하나만 읽는다. 첫 화면의 "N명 대화"를 세기 시작할 때 제자마다 이 키가 몇 개인지 한 번 세어 `visit:base`에 적는다(2027-01-01) | 탈퇴까지 | `disciple/talk.ts` |
| `lock:ask:{userId}` | 한 회원의 질문·생일과 사주 목록 고치기·환불·탈퇴를 한 번에 하나만(SET NX, 끝나면 지움) | 2분 | `disciple/ask.ts`, `api/member/birth`, `api/member/people`, `pay/pouch-orders.ts` |
| `rl:hook:{ip}:{YYYYMMDDHHmm}` | 토스 웹훅 요청 제한(분당 60회, 2027-01-01) | 2분 | `rate-limit.ts` |
| `rl:login:` / `rl:ask:` `{ip}:{YYYYMMDDHHmm}` | 로그인·가입(분당 20회)·제자 질문과 생일·사주 목록 고치기(분당 10회) 요청 제한 | 2분 | `rate-limit.ts` |
| `rl:loginday:` / `rl:gift:` `{ip}:{YYYYMMDD}` | 같은 IP 하루 인증 메일 수(20통)·가입 선물 수(10개). 서울 날짜 | 2일 | `member/email-code.ts`, `member/gift.ts` |

## 작업 방식

- **결과물(생성본·비교표·보고용 파일)은 프로젝트 안 `docs/compare/`에 저장한다(커밋 제외).** 저장한 뒤 경로를 보고에 적는다.
- 코드를 고치기 전에 계획을 먼저 보여 주고, 승인을 받은 범위만 고친다. 계획만 요청받았으면 코드를 건드리지 않는다.
- 연도는 `getReportYears()`만 쓴다. 고정 연도를 코드에 박지 않는다. 나이는 `saju/age.ts`.
- 새 라이브러리는 PRD에 적힌 것만 쓴다(Anthropic·Resend는 `fetch`로 호출).
- 로그에 이름·생년월일·이메일·질문·본문을 찍지 않는다. `orderId`와 단계만 남긴다.

## 자주 쓰는 명령

| 목적 | 명령 |
| --- | --- |
| 타입 검사 | `npm run typecheck` |
| 린트 | `npm run lint` |
| 테스트 | `npm test` |
| 빌드 | `npm run build` |
| 보류 주문 발송 | `npx tsx scripts/release-held.ts <주문번호>` |
| 첫마디 은행 다시 만들기 | `npx tsx scripts/build-first-words-bank.ts`(기본은 계획만 출력, 실제 생성은 승인 뒤) |
| A4 썸네일 | `python scripts/a4-thumbs.py <pdf>` → `public/a4/`, `src/config/a4-pages.json` |

## 보고 형식

- 한 일 / 4개 검사 결과 / 남은 문제 / 사용자 결정이 필요한 것 순서로, 짧게.
- 되돌리기 어려운 작업(삭제·덮어쓰기·외부 전송)은 하기 전에 먼저 묻는다.
