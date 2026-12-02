import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { NextResponse } from "next/server";
import { isNonRetryableJobError, isRetryableJobError } from "@/lib/ai/errors";
import {
  failSectionOnly,
  handleCore,
  handleFailed,
  handleRegen,
  handleSection,
  handleSend,
} from "@/lib/jobs/handlers";
import { extractJobPayloadFromFailureCallback } from "@/lib/qstash-callback";
import { isQstashDev } from "@/lib/queue";
import { markOrderFailed } from "@/lib/store";

export const maxDuration = 300;

function stepFromUrl(request: Request): string {
  const path = new URL(request.url).pathname;
  const parts = path.split("/").filter(Boolean);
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

  // 일반 작업: 본문에 orderId/jobId. failureCallback: sourceBody(base64)에서 추출
  const extracted =
    step === "failed" ? extractJobPayloadFromFailureCallback(body) : null;

  const orderId =
    (extracted?.orderId && extracted.orderId) ||
    (typeof body.orderId === "string" ? body.orderId : "");
  const jobId =
    (extracted?.jobId && extracted.jobId) ||
    (typeof body.jobId === "string" ? body.jobId : undefined);
  const publishedAt = typeof body.publishedAt === "string" ? body.publishedAt : undefined;
  const failedStep =
    extracted?.stepFromUrl ||
    (typeof body.step === "string" ? body.step : undefined);

  try {
    if (step === "core") {
      if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });
      return NextResponse.json(await handleCore(orderId, publishedAt));
    }
    if (step === "section") {
      if (!orderId || !jobId) {
        return NextResponse.json({ error: "orderId/jobId required" }, { status: 400 });
      }
      return NextResponse.json(await handleSection(orderId, jobId, publishedAt));
    }
    if (step === "regen") {
      if (!orderId || !jobId) {
        return NextResponse.json({ error: "orderId/jobId required" }, { status: 400 });
      }
      return NextResponse.json(await handleRegen(orderId, jobId));
    }
    if (step === "send") {
      if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });
      return NextResponse.json(await handleSend(orderId, publishedAt));
    }
    if (step === "failed") {
      return NextResponse.json(
        await handleFailed({
          orderId: orderId || undefined,
          step: failedStep,
          jobId,
        }),
      );
    }
    return NextResponse.json({ error: "unknown step" }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("job handler error", step, orderId, msg);

    // 400·401·이어쓰기 실패: QStash 재시도 금지
    if (isNonRetryableJobError(err)) {
      if (orderId && err.sectionOnly && jobId && step === "section") {
        await failSectionOnly(orderId, jobId, err.userMessage);
      } else if (orderId) {
        await markOrderFailed(orderId, err.userMessage.slice(0, 500));
      }
      return NextResponse.json(
        { error: err.userMessage, code: "non_retryable" },
        {
          status: 489,
          headers: { "Upstash-NonRetryable-Error": "true" },
        },
      );
    }

    // 빈 응답·검증 실패·429·5xx → QStash 재시도 (500)
    if (isRetryableJobError(err)) {
      return NextResponse.json({ error: msg, code: "retryable" }, { status: 500 });
    }

    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const POST = verifySignatureAppRouter(handler, {
  devMode: isQstashDev() || undefined,
});
