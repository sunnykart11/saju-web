import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { enqueueGenerate } from "@/lib/queue";
import { parseBirthInput } from "@/lib/birth-input";
import { computeChart } from "@/lib/saju/compute";
import { getReportYears } from "@/lib/years";
import { reportNow } from "@/lib/now";
import { createViewToken, initReport, saveJob, saveOrder, type JobPayload, type OrderRecord } from "@/lib/store";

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

  const asOfRaw = typeof body.asOf === "string" && body.asOf ? body.asOf : process.env.DEV_NOW || process.env.REPORT_AS_OF || reportNow().toISOString();
  const asOf = new Date(asOfRaw);
  if (Number.isNaN(asOf.getTime())) {
    return NextResponse.json({ error: "invalid_asOf" }, { status: 400 });
  }

  // 개발 기본값은 필드가 아예 없을 때(undefined)만 채운다. 시간 모름(hour: null)·빈 질문(question: null)은 값 그대로 존중한다
  const DEFAULTS: Record<string, unknown> = { name: "테스트", gender: "M", calendar: "solar", year: 1990, month: 5, day: 15, hour: 10, minute: 30, concern: "방향", question: "올해 이직해도 될까?", maritalStatus: "single" };
  const merged: Record<string, unknown> = { ...body };
  for (const [k, v] of Object.entries(DEFAULTS)) if (merged[k] === undefined) merged[k] = v;
  const input = parseBirthInput(merged, () => asOf.toISOString());
  if (!input) return NextResponse.json({ error: "invalid_input" }, { status: 400 });

  try {
    const chart = computeChart(input);
    const yearRoles = getReportYears(asOf);
    const orderId = randomUUID();
    const viewToken = createViewToken();
    const order: OrderRecord = { orderId, productId: "lifetime", amount: 0, email: "dev@localhost", status: "paid", viewToken, yearRoles, createdAt: new Date().toISOString() };
    await saveOrder(order);
    const job: JobPayload = { orderId, productId: "lifetime", input, email: order.email };
    await saveJob(job);
    // 차트를 먼저 저장해 작성 중 화면이 첫마디(문장 은행 본문 + 다리)를 바로 보여 준다
    await initReport(orderId, chart);
    await enqueueGenerate(orderId);
    return NextResponse.json({ orderId, viewToken, yearRoles, mockAi: process.env.MOCK_AI === "1" });
  } catch (err) {
    console.error("dev start failed", err instanceof Error ? err.message : "unknown");
    return NextResponse.json({ error: "dev_start_failed" }, { status: 500 });
  }
}
