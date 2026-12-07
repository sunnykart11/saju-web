import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { NextResponse } from "next/server";
import { isNonRetryableJobError, isRetryableJobError } from "@/lib/report-v2/errors";
import { handleFailed, handleGenerate, handleSend } from "@/lib/jobs/handlers";
import { extractJobPayloadFromFailureCallback } from "@/lib/qstash-callback";
import { isQstashDev } from "@/lib/queue";
import { getOrder, markOrderFailed } from "@/lib/store";

/** 리포트 생성은 AI 1회 호출(스트리밍)로 5~7분 걸린다. Vercel Pro(Fluid compute) 최대 800초 */
export const maxDuration = 800;

function stepFromUrl(request: Request): string {
  const parts = new URL(request.url).pathname.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  try {
    return (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }
}

async function handler(request: Request) {
  const step = stepFromUrl(request);
  const body = await parseBody(request);
  // 일반 작업: 본문에 orderId. failureCallback: sourceBody(base64)에서 추출
  const extracted = step === "failed" ? extractJobPayloadFromFailureCallback(body) : null;
  const orderId = (extracted?.orderId && extracted.orderId) || (typeof body.orderId === "string" ? body.orderId : "");
  const failedStep = extracted?.stepFromUrl || (typeof body.step === "string" ? body.step : undefined);

  try {
    if (step === "generate") {
      if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });
      return NextResponse.json(await handleGenerate(orderId));
    }
    if (step === "send") {
      if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });
      return NextResponse.json(await handleSend(orderId));
    }
    if (step === "failed") return NextResponse.json(await handleFailed({ orderId: orderId || undefined, step: failedStep }));
    return NextResponse.json({ error: "unknown step" }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("job handler error", step, orderId, msg.slice(0, 200));
    // 400·401·생성 실패: QStash 재시도 금지
    if (isNonRetryableJobError(err)) {
      if (orderId && (await getOrder(orderId))?.status !== "failed") await markOrderFailed(orderId, err.message.slice(0, 500));
      return NextResponse.json({ error: err.userMessage, code: "non_retryable" }, { status: 489, headers: { "Upstash-NonRetryable-Error": "true" } });
    }
    // 429·5xx·스트림 끊김 → QStash 재시도 (500)
    if (isRetryableJobError(err)) return NextResponse.json({ error: msg, code: "retryable" }, { status: 500 });
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const POST = verifySignatureAppRouter(handler, { devMode: isQstashDev() || undefined });
