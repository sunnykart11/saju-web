"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { scrubAnalyticsUrl } from "@/lib/analytics-url";

/** Vercel Web Analytics: 페이지 조회 + 커스텀 이벤트(`lib/analytics-events.ts`). 둘 다 주소는 scrubAnalyticsUrl로 정리한다 */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: scrubAnalyticsUrl(event.url) };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
