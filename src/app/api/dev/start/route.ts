import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { enqueueCore } from "@/lib/queue";
import { parseBirthInput } from "@/lib/birth-input";
import { computeChart } from "@/lib/saju/compute";
import { getIljuProfile } from "@/lib/saju/ilju";
import { buildPreview } from "@/lib/saju/preview";
import { getReportYears } from "@/lib/years";
import { reportNow } from "@/lib/now";
import {
  createViewToken,
  initReport,
  saveJob,
  saveOrder,
  type JobPayload,
  type OrderRecord,
} from "@/lib/store";

/** 개발 전용: 결제 없이 테스트 생일로 리포트 파이프라인 시작 */
export async function POST(request: Request) {
  if (process.env.NODE_ENV === "production") {
    return NextResponse.json({ error: "not_found" }, { status: 404 });
  }

  let body: Record<string, unknown> = {};
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    body = {};
  }

  const asOfRaw =
    typeof body.asOf === "string" && body.asOf
      ? body.asOf
      : process.env.DEV_NOW || process.env.REPORT_AS_OF || reportNow().toISOString();
  const asOf = new Date(asOfRaw);
  if (Number.isNaN(asOf.getTime())) {
    return NextResponse.json({ error: "invalid_asOf" }, { status: 400 });
  }

  // 개발 기본값은 필드가 아예 없을 때(undefined)만 채운다. 시간 모름(hour: null)·빈 질문(question: null)은 값 그대로 존중한다
  // (예전에는 null도 기본값(10:30, 예시 질문)으로 바뀌어 '시간 모름'·'질문 없음' 경로를 탈 수 없었다)
  const DEFAULTS: Record<string, unknown> = { name: "테스트", gender: "M", calendar: "solar", year: 1990, month: 5, day: 15, hour: 10, minute: 30, concern: "방향", question: "올해 이직해도 될까?", maritalStatus: "single" };
  const merged: Record<string, unknown> = { ...body };
  for (const [k, v] of Object.entries(DEFAULTS)) if (merged[k] === undefined) merged[k] = v;
  const input = parseBirthInput(merged, () => asOf.toISOString());
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  const failOnceJobId =
    typeof body.failOnceJobId === "string" && body.failOnceJobId
      ? body.failOnceJobId
      : undefined;

  try {
    const chart = computeChart(input);
    const ilju = getIljuProfile(chart.ilju);
    const preview = buildPreview(chart, ilju);
    const yearRoles = getReportYears(asOf);
    const orderId = randomUUID();
    const viewToken = createViewToken();
    const now = new Date().toISOString();

    const order: OrderRecord = {
      orderId,
      productId: "lifetime",
      amount: 0,
      email: "dev@localhost",
      status: "paid",
      viewToken,
      yearRoles,
      createdAt: now,
    };
    await saveOrder(order);

    const job: JobPayload = {
      orderId,
      productId: "lifetime",
      input,
      previewText: preview.previewText,
      email: order.email,
      failOnceJobId,
    };
    await saveJob(job);
    await initReport(orderId);
    await enqueueCore(orderId);

    return NextResponse.json({ orderId, viewToken, yearRoles, mockAi: process.env.MOCK_AI === "1" });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "unknown";
    console.error("dev start failed", msg);
    return NextResponse.json({ error: msg }, { status: 500 });
  }
}
