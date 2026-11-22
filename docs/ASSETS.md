# 이미지·미디어 자산 목록

이미지 파일은 나중에 `public/` 아래 경로에 넣는다. 코드는 경로만 참고하고, 파일이 없으면 자리표시(아바타) 또는 영역 숨김(샘플)으로 처리한다.

| 파일 경로 | 권장 크기 (px) | 형식 | 쓰이는 화면 |
| --- | --- | --- | --- |
| `public/characters/hyean/default.png` | 512×512 (정사각, 얼굴·상반신) | PNG 또는 WebP | S4 미리보기 아바타, 기본 포즈 |
| `public/characters/hyean/focus.png` | 512×512 | PNG 또는 WebP | S1 랜딩, S3 분석 연출 (진지한 표정) |
| `public/characters/hyean/hand.png` | 512×512 | PNG 또는 WebP | S5 결제 (손 내민 포즈) |
| `public/characters/wolha/default.png` | 512×512 | PNG 또는 WebP | (2차) 연애운 상품 기본 |
| `public/characters/wolha/focus.png` | 512×512 | PNG 또는 WebP | (2차) 연애운 로딩·랜딩 |
| `public/characters/wolha/hand.png` | 512×512 | PNG 또는 WebP | (2차) 연애운 결제 |
| `public/samples/report-01.webp` | 750×1200 (모바일 세로 리포트 캡처) | WebP 권장 (PNG 가능) | S5 샘플 리포트 미리보기 |
| `public/samples/report-02.webp` | 750×1200 | WebP 권장 | S5 샘플 리포트 미리보기 |
| `public/samples/report-03.webp` | 750×1200 | WebP 권장 | S5 샘플 리포트 미리보기 |
| `public/og.png` | 1200×630 | PNG 또는 WebP | 공유용 Open Graph / 카카오·SNS 미리보기 |

## 넣는 방법

1. 위 경로에 파일을 저장한다.
2. **샘플 리포트**: `src/config/samples.ts`의 `SAMPLE_REPORT_IMAGES`에 `{ src, alt }`를 추가한다. 배열이 비어 있으면 S5 샘플 영역은 통째로 숨겨진다.
3. **캐릭터**: `src/config/characters.ts` 경로와 파일명이 맞으면 `HyeanAvatar`가 자동으로 쓴다. 없으면 원형 자리표시만 보인다.
4. **OG**: `src/app/layout.tsx`의 `metadata.openGraph.images`가 `/og.png`를 가리킨다. 파일이 없으면 공유 미리보기만 비고, 앱 화면은 깨지지 않는다. 배포 도메인은 `NEXT_PUBLIC_SITE_URL`(예: `https://example.com`)로 `metadataBase`를 맞춘다.

## 이미지로 쓰지 않는 것

| 화면 | 처리 |
| --- | --- |
| S1 「흐릿한 월별 운세 달력」 | `BlurredMonthCalendar` — 가짜 데이터 + CSS 블러 (이미지 파일 없음) |
| S4 잠금 달력 티저 | 같은 방식의 CSS 블러 UI |

## (선택·2차) 모션

`characters.ts`의 `motion.blink` / `motion.loop`에 경로를 넣으면 깜빡임·루프 영상으로 바뀐다. 지금은 `null`.
