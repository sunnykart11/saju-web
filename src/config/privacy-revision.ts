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
