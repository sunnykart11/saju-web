/**
 * 개인정보처리방침 개정(이용약관·환불 규정과 따로). 시행 전에는 /privacy 맨 위에 개정 안내를 보이고 본문은 이전 문구,
 * 시행 시각(한국 시간)부터는 새 문구와 변경 이력을 보인다. 공지는 시행 7일 전까지 배포해야 한다.
 * Meta 픽셀(components/MetaPixel.tsx)도 이 시각부터 켜진다.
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
    "제13조(처리방침의 변경): 처리하는 개인정보 항목이나 목적이 늘어나는 등 중요한 변경은 시행 7일 전부터, 그 밖의 변경은 시행일에 공지하도록 변경",
  ],
} as const;

export function privacyRevisionInEffect(now: Date): boolean {
  return now.getTime() >= new Date(PRIVACY_REVISION.effectiveAt).getTime();
}

/**
 * 2차 개정(2026-12-28 시행): 결제 전 무료 상담(AI 대화)의 국외 이전. 처리 목적이 늘어나는 중요한 변경이라 시행 7일 전(2026-12-21)까지 공지를 배포해야 한다.
 * 시행 전에도 무료 상담은 대화 화면의 별도 동의(「개인정보 보호법」 제28조의8 제1항 제1호, lib/chat/lines.ts CHAT_CONSENT_ITEMS)를 받고 보낸다.
 */
export const PRIVACY_REVISION_2 = {
  previousEndDate: "2026년 12월 27일",
  effectiveDate: "2026년 12월 28일",
  effectiveAt: "2026-12-28T00:00:00+09:00",
  changes: [
    "제1조·제3조(결제 전 무료 상담): 결제 전 무료 상담(혜안아씨와의 대화)에서 처리하는 정보(생년월일·출생 시각·성별·고민 분야, 상담 질문)와 목적(무료 상담 답변 작성)을 추가하고, 회사 서버에는 대화를 저장하지 않는다는 내용을 명시",
    "제2조·제4조·제5조(국외 이전): 무료 상담 답변 작성을 위해 Anthropic, PBC(미국)로 보내는 이전을 추가. 질문을 보내기 전에 별도로 동의를 받고, 동의하지 않아도 무료 상담 없이 서비스를 이용할 수 있음을 명시",
    "제9조(자동 수집 장치): 무료 상담을 기기마다 하루 한 번 제공하기 위해 이용 날짜를 이용자 브라우저 저장소에 보관한다는 내용을 추가",
  ],
} as const;

/** 처리방침 단계: 0 = 1차 개정 전, 1 = 1차 개정 시행, 2 = 2차 개정 시행 */
export function privacyStage(now: Date): 0 | 1 | 2 {
  if (now.getTime() >= new Date(PRIVACY_REVISION_2.effectiveAt).getTime()) return 2;
  return privacyRevisionInEffect(now) ? 1 : 0;
}

