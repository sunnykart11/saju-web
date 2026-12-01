import { NextResponse } from "next/server";
import { randomUUID } from "node:crypto";
import { enqueueCore } from "@/lib/queue";
import { computeChart, type ComputeInput } from "@/lib/saju/compute";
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

  const input: ComputeInput = {
    name: typeof body.name === "string" && body.name.trim() ? body.name.trim() : "테스트",
    gender: body.gender === "F" ? "F" : "M",
    calendar: body.calendar === "lunar" ? "lunar" : "solar",
    year: typeof body.year === "number" ? body.year : 1990,
    month: typeof body.month === "number" ? body.month : 5,
    day: typeof body.day === "number" ? body.day : 15,
    isLeapMonth: Boolean(body.isLeapMonth),
    hour: typeof body.hour === "number" ? body.hour : 10,
    minute: typeof body.minute === "number" ? body.minute : 30,
    concern: typeof body.concern === "string" ? body.concern : "방향",
    question: typeof body.question === "string" ? body.question : "올해 이직해도 될까?",
    maritalStatus: body.maritalStatus === "married" ? "married" : body.maritalStatus === "unknown" ? "unknown" : "single",
    asOf: asOf.toISOString(),
  };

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
