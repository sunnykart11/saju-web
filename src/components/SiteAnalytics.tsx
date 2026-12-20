"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";
import { SpeedInsights } from "@vercel/speed-insights/next";
import { scrubAnalyticsUrl } from "@/lib/analytics-url";

/**
 * Vercel Web Analytics: 페이지 조회 + 커스텀 이벤트(`lib/analytics-events.ts`).
 * Vercel Speed Insights(2026-12-20): 실제 방문자의 로딩 속도(Core Web Vitals). 둘 다 주소는 scrubAnalyticsUrl로 정리한다
 */
function beforeSend(event: BeforeSendEvent): BeforeSendEvent {
  return { ...event, url: scrubAnalyticsUrl(event.url) };
}

export function SiteAnalytics() {
  return (
    <>
      <Analytics beforeSend={beforeSend} />
      <SpeedInsights beforeSend={(e) => ({ ...e, url: scrubAnalyticsUrl(e.url) })} />
    </>
  );
}
