import { NextResponse } from "next/server";
import { getSectionJob, sectionStorageKey } from "@/lib/ai/sections";
import { enqueueSection } from "@/lib/queue";
import {
  clearReportSection,
  getOrder,
  getReport,
  JOB_TTL_SECONDS,
  saveReportMeta,
} from "@/lib/store";

/**
 * 개발 전용: 한 장만 지우고 다시 QStash section 작업을 발행한다.
 * 나머지 장은 유지. 비용은 usage ledger에 해당 jobId로 추가된다.
 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "invalid_json" }, { status: 400 });
  }

  const orderId = typeof body.orderId === "string" ? body.orderId : "";
  const jobId = typeof body.jobId === "string" ? body.jobId : "";
  const viewToken = typeof body.viewToken === "string" ? body.viewToken : "";
  if (!orderId || !jobId || !viewToken) {
    return NextResponse.json({ error: "orderId/jobId/viewToken required" }, { status: 400 });
  }

  const order = await getOrder(orderId);
  if (!order || order.viewToken !== viewToken) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }

  const sectionJob = getSectionJob(jobId);
  if (!sectionJob) {
    return NextResponse.json({ error: "unknown_job" }, { status: 400 });
  }

  const report = await getReport(orderId, [sectionStorageKey(sectionJob)]);
  if (!report?.core || !report.chart) {
    return NextResponse.json({ error: "core_not_ready" }, { status: 409 });
  }

  const storageKey = sectionStorageKey(sectionJob);
  await clearReportSection(orderId, storageKey, jobId);

  // 발송 후에도 재생성할 수 있게 report TTL을 다시 72h로
  const fresh = await getReport(orderId);
  if (fresh) {
    await saveReportMeta(
      {
        ...fresh,
        status: "core_done",
        updatedAt: new Date().toISOString(),
      },
      JOB_TTL_SECONDS,
    );
  }

  const publishedAt = new Date().toISOString();
  await enqueueSection(orderId, jobId, publishedAt);

  const devModel = (process.env.DEV_SECTION_MODEL ?? "").trim();
  return NextResponse.json({
    ok: true,
    orderId,
    jobId,
    publishedAt,
    sectionModel: devModel || "claude-sonnet-5-5",
  });
}
