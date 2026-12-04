import { NextResponse } from "next/server";
import { isMetricEvent, isMetricMode, recordMetric } from "@/lib/metrics";

/** 전환 이벤트 기록: { event, mode }만 받는다(그 밖의 필드는 버린다). 개인정보는 받지도 저장하지도 않는다 */
export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const b = (body ?? {}) as Record<string, unknown>;
  if (!isMetricEvent(b.event) || !isMetricMode(b.mode)) return NextResponse.json({ ok: false }, { status: 400 });
  await recordMetric(b.event, b.mode);
  return NextResponse.json({ ok: true });
}
