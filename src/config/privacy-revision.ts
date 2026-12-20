/**
 * 개인정보처리방침 개정(이용약관·환불 규정과 따로). 시행 전에는 /privacy 맨 위에 개정 안내를 보이고 본문은 이전 문구,
 * 시행 시각(한국 시간)부터는 새 문구와 변경 이력을 보인다. 두 개정은 서로 따로 켜진다(2차가 1차보다 먼저 시행).
 * Meta 픽셀(components/MetaPixel.tsx)은 1차 개정 시각부터 켜진다.
 */
export const PRIVACY_REVISION = {
  /** 이전 처리방침(시행일은 BUSINESS.effectiveDate)이 적용된 마지막 날 */
  previousEndDate: "2026년 12월 21일",
  effectiveDate: "2026년 12월 22일",
  effectiveAt: "2026-12-22T00:00:00+09:00",
  changes: [
    "제9조(자동 수집 장치): 방문 통계에 이용 단계(정보 입력 시작·완료, 결제창 열기, 결제 성공·실패와 그 오류 코드)의 익명 집계를 추가하고, 이름·생년월일·이메일·질문 등 입력한 정보는 보내지 않는다는 내용을 명시",
    "제1조·제5조·제9조(Meta 픽셀): 광고 성과 측정과 맞춤형 광고를 위해 Meta Platforms, Inc.의 Meta 픽셀을 사용하고, 수집 항목(쿠키 식별자, 방문 페이지, 상품 조회·결제창 열기·구매와 상품명·결제 금액·주문번호, IP 주소, 브라우저·기기 정보)·국외 이전(미국)·보유 기간·거부 방법을 명시. 이에 따라 '광고 추적 목적의 쿠키는 사용하지 않습니다' 문장을 삭제",
    "제9조(자동 수집 장치): 방문 통계의 유입 경로에 광고 캠페인 이름(utm)을 포함",
  ],
} as const;

export function privacyRevisionInEffect(now: Date): boolean {
  return now.getTime() >= new Date(PRIVACY_REVISION.effectiveAt).getTime();
}

/**
 * 2차 개정(2026-12-21 시행, 2026-12-20 사용자 결정으로 공지 즉시 시행): 결제 전 무료 상담(AI 대화)의 국외 이전과 처리방침 변경 공지 방식.
 * 시행 전에 무료 상담을 쓰면 대화 화면의 별도 동의(lib/chat/lines.ts CHAT_CONSENT_ITEMS)를 받는다(chatConsentRequired).
 */
export const PRIVACY_REVISION_2 = {
  /** 이전 처리방침(시행일은 BUSINESS.effectiveDate)이 적용된 마지막 날 */
  previousEndDate: "2026년 12월 20일",
  effectiveDate: "2026년 12월 21일",
  effectiveAt: "2026-12-21T00:00:00+09:00",
  changes: [
    "제1조·제3조(결제 전 무료 상담): 결제 전 무료 상담(혜안아씨와의 대화)에서 처리하는 정보(생년월일·출생 시각·성별·고민 분야, 상담 질문)와 목적(무료 상담 답변 작성)을 추가하고, 회사 서버에는 대화를 저장하지 않는다는 내용을 명시",
    "제4조·제5조(처리위탁·국외 이전): 무료 상담 답변 작성을 위해 Anthropic, PBC(미국)에 상담 질문 등을 보내는 처리위탁·국외 이전을 추가",
    "제9조(자동 수집 장치): 무료 상담을 기기마다 하루 한 번 제공하기 위해 이용 날짜를 이용자 브라우저 저장소에 보관한다는 내용을 추가",
    "제13조(처리방침의 변경): 변경 공지 방식을 '바뀌는 내용과 시행일을 사이트에 공지하고, 바뀌기 전과 후를 비교해 볼 수 있게 한다'로 변경(시행 7일 전 공지 문구 삭제)",
  ],
} as const;

export function privacyRevision2InEffect(now: Date): boolean {
  return now.getTime() >= new Date(PRIVACY_REVISION_2.effectiveAt).getTime();
}

/** 무료 상담 국외 이전에 대화 화면 별도 동의가 필요한가(2차 개정 시행 전) */
export const chatConsentRequired = (now: Date): boolean => !privacyRevision2InEffect(now);
