/**
 * Vercel Web Analytics로 보내기 전 주소 정리.
 * 쿼리(리포트 열람 토큰 t, 결제 키·주문번호, 개발 화면의 질문 q 등)와 해시는 통째로 지우고, 리포트 주소의 주문번호는 가린다.
 */
export function scrubAnalyticsUrl(raw: string): string {
  const url = new URL(raw);
  url.search = "";
  url.hash = "";
  url.pathname = url.pathname.replace(/^\/report\/[^/]+/, "/report/[orderId]");
  return url.toString();
}
