"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { scrubAnalyticsUrl } from "@/lib/analytics-url";

/** Vercel Web Analytics: 페이지 조회만 보낸다(커스텀 이벤트 없음). 주소는 scrubAnalyticsUrl로 정리한다 */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  if (event.type !== "pageview") return null;
  return { ...event, url: scrubAnalyticsUrl(event.url) };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
