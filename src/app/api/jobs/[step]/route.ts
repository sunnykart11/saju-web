import { verifySignatureAppRouter } from "@upstash/qstash/nextjs";
import { NextResponse } from "next/server";
import { handleCore, handleFailed, handleSection, handleSend } from "@/lib/jobs/handlers";
import { isQstashDev } from "@/lib/queue";

export const maxDuration = 300;

function stepFromUrl(request: Request): string {
  const path = new URL(request.url).pathname;
  const parts = path.split("/").filter(Boolean);
  return parts[parts.length - 1] ?? "";
}

async function parseBody(request: Request): Promise<Record<string, unknown>> {
  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return {};
  }

  // QStash failureCallback 래핑
  if (body.sourceMessage && typeof body.sourceMessage === "object") {
    const src = body.sourceMessage as { body?: string };
    if (typeof src.body === "string") {
      try {
        const decoded = Buffer.from(src.body, "base64").toString("utf8");
        body = { ...body, ...(JSON.parse(decoded) as Record<string, unknown>) };
      } catch {
        /* keep */
      }
    }
  }
  return body;
}

async function handler(request: Request) {
  const step = stepFromUrl(request);
  const body = await parseBody(request);
  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const jobId = typeof body.jobId === "string" ? body.jobId : undefined;
  const publishedAt = typeof body.publishedAt === "string" ? body.publishedAt : undefined;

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
    if (step === "send") {
      if (!orderId) return NextResponse.json({ error: "orderId required" }, { status: 400 });
      return NextResponse.json(await handleSend(orderId, publishedAt));
    }
    if (step === "failed") {
      return NextResponse.json(
        await handleFailed({
          orderId: orderId || undefined,
          step: typeof body.step === "string" ? body.step : undefined,
          jobId,
        }),
      );
    }
    return NextResponse.json({ error: "unknown step" }, { status: 404 });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("job handler error", step, orderId, msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}

export const POST = verifySignatureAppRouter(handler, {
  devMode: isQstashDev() || undefined,
});
