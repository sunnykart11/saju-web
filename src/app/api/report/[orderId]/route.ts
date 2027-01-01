import { NextResponse } from "next/server";
import { estimateUsd } from "@/lib/report-v2/pricing";
import { renderSections } from "@/lib/report-v2/render";
import { PROGRESS_TOTAL } from "@/lib/report-v2/generate";
import { sectionOrderOf, sectionTitle } from "@/lib/report-v2/outline";
import { buildFirstWords } from "@/lib/saju/first-words";
import { buildWaitingMessage } from "@/lib/saju/waiting-message";
import { buildOrderIcs } from "@/lib/mail/ics";
import { buildLuckyCalendar } from "@/lib/saju/lucky-days";
import { profileOf } from "@/lib/saju/profile-line";
import { getOrder, getOrderEmail, getReport, isReleased } from "@/lib/store";
import { isPaidReport } from "@/lib/last-report";
import { maskEmail } from "@/lib/mask-name";

type RouteCtx = { params: Promise<{ orderId: string }> };

export async function GET(request: Request, ctx: RouteCtx) {
  const { orderId } = await ctx.params;
  const query = new URL(request.url).searchParams;
  const token = query.get("t");
  if (!orderId || !token) return NextResponse.json({ error: "missing" }, { status: 400 });

  const order = await getOrder(orderId);
  if (!order || order.viewToken !== token) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  // ?brief=1: 첫 화면의 "만들던 내 리포트 보기"가 지금도 결제한 리포트인지만 묻는다
  if (query.get("brief") === "1") return NextResponse.json({ paid: isPaidReport({ status: order.status, free: order.amount === 0 }) }, { headers: { "Cache-Control": "no-store" } });

  const report = await getReport(orderId);
  const years = order.yearRoles;
  const chart = report?.chart ?? null;
  const isDev = process.env.NODE_ENV !== "production";

  let usd = 0;
  let inTok = 0;
  let outTok = 0;
  for (const e of report?.usageLedger ?? []) {
    inTok += e.inputTokens ?? 0;
    outTok += e.outputTokens ?? 0;
    usd += estimateUsd({ model: e.model, inputTokens: e.inputTokens ?? 0, outputTokens: e.outputTokens ?? 0, cacheCreationInputTokens: e.cacheCreationInputTokens ?? 0, cacheReadInputTokens: e.cacheReadInputTokens ?? 0 });
  }

  const sections = chart && report?.content ? renderSections(chart, report.content) : {};
  const noQuestion = !chart?.question?.trim();
  const sectionIds = chart ? sectionOrderOf(chart) : [];
  const toc = sectionIds.map((id) => ({ id, title: sectionTitle(id, years.main, chart?.maritalStatus ?? "unknown", noQuestion), ready: Boolean(sections[id]?.trim()) }));
  const total = PROGRESS_TOTAL;
  const done = report?.content ? total : Math.min(report?.progress.done ?? 0, total);

  // 공개(ready·sent) 전에는 본문을 고객 화면으로 내보내지 않는다(held 중에도). 메일과 상관없이 완성되면 공개된다(2026-12-24).
  // 첫마디(결제 전 화면에 보인 글)는 작성 중에도 보여 준다. 환불된 주문은 개발 환경에서도 본문·첫마디를 내보내지 않는다
  const refunded = order.status === "refunded";
  const released = isReleased(order.status);
  const withheld = refunded || order.status === "held" || (!isDev && !released);
  const email = await getOrderEmail(order);
  return NextResponse.json({
    orderId,
    status: order.status,
    withheld,
    reportStatus: report?.status ?? "pending",
    yearRoles: years,
    completedJobs: done,
    totalJobs: total,
    tocReadyCount: withheld ? 0 : toc.filter((t) => t.ready).length,
    tocTotal: sectionIds.length,
    firstWords: chart && !refunded ? buildFirstWords(chart) : null,
    // 작성 중 화면의 혜안아씨 문구(결제 전 첫마디와 다른 글: 질문·원국 신살로 조립). 완성되면 화면이 쓰지 않는다
    waitingMessage: chart && !refunded && !report?.content ? buildWaitingMessage(chart) : null,
    // 배경화면 달력(좋은 날·조심할 날, 메일 첨부·.ics와 같은 날): 본문이 열릴 때만
    wallpaper: !withheld && chart && report?.content ? buildLuckyCalendar(chart) : null,
    calendar: released && chart && report?.core ? buildOrderIcs({ orderId, chart, asOfYmd: chart.asOf.slice(0, 10) }) : null,
    core: withheld ? null : (report?.core ?? null),
    chart: chart && !refunded
      ? { pillars: chart.pillars, elementCount: chart.elementCount, ilju: chart.ilju, dayMaster: chart.dayMaster, daewoon: chart.daewoon, birthTimeKnown: chart.birthTimeKnown, profile: profileOf(chart) }
      : null,
    sections: withheld ? {} : sections,
    toc: refunded ? [] : toc,
    ...(isDev ? { generation: report?.generation ?? null } : {}),
    usage: { totalInputTokens: inTok, totalOutputTokens: outTok, estimatedUsd: usd, callCount: report?.usageLedger.length ?? 0 },
    // 결제 뒤 이메일 칸: 받아 둔 이메일(가린 주소)과 발송 여부
    // 초대 링크(0원) 주문이면 결제 완료 대신 "준비 완료"
    free: order.amount === 0,
    mail: { email: email ? maskEmail(email) : null, sent: order.status === "sent" },
    // 웹 [PDF로 받기]: 공개된 주문만
    pdfUrl: released ? `/api/report/${encodeURIComponent(orderId)}/pdf?t=${encodeURIComponent(token)}` : null,
    createdAt: order.createdAt,
    sentAt: order.sentAt ?? null,
    failReason: isDev ? (order.failReason ?? null) : null,
  });
}
