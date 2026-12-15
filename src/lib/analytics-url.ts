/**
 * Vercel Web Analytics로 보내기 전 주소 정리.
 * 쿼리(리포트 열람 토큰 t, 결제 키·주문번호, 개발 화면의 질문 q 등)와 해시는 지우고, 리포트 주소의 주문번호는 가린다.
 * 광고 유입을 보기 위한 utm_* 값만 남긴다(값은 광고 링크에 우리가 붙인 캠페인 이름이라 개인정보가 아니다).
 */
export function scrubAnalyticsUrl(raw: string): string {
  const url = new URL(raw);
  const keep = new URLSearchParams();
  for (const [k, v] of url.searchParams) if (/^utm_[a-z]+$/.test(k)) keep.append(k, v.slice(0, 100));
  url.search = keep.toString();
  url.hash = "";
  url.pathname = url.pathname.replace(/^\/report\/[^/]+/, "/report/[orderId]");
  return url.toString();
}
