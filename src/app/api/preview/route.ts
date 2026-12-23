import { NextResponse } from "next/server";
import { parseBirthInput } from "@/lib/birth-input";
import { computeChart } from "@/lib/saju/compute";
import { buildPreview } from "@/lib/saju/preview";
import { inputHash } from "@/lib/prepay-cache";
import { buildPrePay } from "@/lib/saju/pre-pay";
import { resolveAsOf } from "@/lib/dev-asof";
import { priceInfo } from "@/config/pricing";

export async function POST(request: Request) {
  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const input = parseBirthInput(raw, resolveAsOf);
  if (!input) {
    return NextResponse.json({ error: "invalid_input" }, { status: 400 });
  }

  try {
    const chart = computeChart(input);
    const preview = buildPreview(chart);
    // 결제 직전 화면의 가격도 서버가 정한다(특가 기간이면 특가 + 취소선 정가)
    const productId = typeof (raw as { productId?: unknown })?.productId === "string" ? String((raw as { productId: string }).productId) : "lifetime";
    return NextResponse.json({ ...preview, prepay: buildPrePay(chart, inputHash(raw)), price: priceInfo(productId) ?? priceInfo("lifetime") });
  } catch (err) {
    // 이름·생년월일·질문 등 PII는 로그에 남기지 않는다. 원인만 남긴다.
    const cause = err instanceof Error ? err.message : "unknown";
    console.error("preview failed", cause);
    return NextResponse.json({ error: "preview_failed" }, { status: 500 });
  }
}
