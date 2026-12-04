/**
 * 마지막 관문(실제 주문 경로): 리포트가 완성된 뒤 메일을 보내기 전에 전체 감사를 1번 돌린다.
 * - 치명이 남으면 걸린 장만 1번 더 고쳐 쓴다(문장 수리 + 코드 대체).
 * - 그래도 남으면 status=held로 두고 발송하지 않는다. 운영자 메일(OPS_EMAIL)로 주문번호와 항목 코드만 알린다(고객 이름·생일·질문·본문은 넣지 않는다).
 * - MANUAL_APPROVAL=true(소프트 런칭)면 치명이 없어도 모든 주문을 held로 둔다. 기본 false.
 * - 운영자가 확인한 뒤 scripts/release-held.ts <주문번호>로 발송한다(releaseHeldOrder).
 * 표면(배정 밖 연도·달 언급)은 기록만 하고 막지 않는다.
 */
import { SECTION_JOBS, sectionStorageKey } from "../ai/sections";
import { deliverReportMail, sendViaResend } from "../mail/send";
import { auditWholeReport, jobIdsOfFindings } from "../report/section-audit";
import { finalizeSentenceFixes } from "../report/sentence-repair";
import { getOrder, getReport, listOrderIds, markSent, replaceReportSection, updateOrderStatus } from "../store";
import type { ChartFacts } from "../saju/compute";
import type { DepthFinding } from "../report/audit-depth";

export type GateRepair = (args: { chart: ChartFacts; jobId: string; markdown: string; core?: { questionTiming?: string } }) => Promise<{ markdown: string }>;

export type GateResult = { held: boolean; manual: boolean; fatal: { code: string; section: string; line: number }[]; surfaceCount: number; repairedJobs: string[] };

export const isManualApproval = (): boolean => process.env.MANUAL_APPROVAL === "true";

const brief = (fs: readonly DepthFinding[]) => fs.map((f) => ({ code: f.code, section: f.section, line: f.line }));

/** 운영자 알림 본문: 주문번호와 걸린 항목(코드·장·줄)만. 고객 정보·본문 없음 */
export function heldMailText(orderId: string, result: Pick<GateResult, "manual" | "fatal">): string {
  const counts = new Map<string, number>();
  for (const f of result.fatal) counts.set(`${f.code} (${f.section})`, (counts.get(`${f.code} (${f.section})`) ?? 0) + 1);
  const items = [...counts.entries()].map(([k, n]) => `- ${k} × ${n}`).join("\n");
  return [`주문 ${orderId} 발송이 보류(held)되었습니다.`, result.manual ? "사유: 수동 승인 모드(MANUAL_APPROVAL=true)" : "사유: 마지막 관문 감사에서 치명이 남았습니다.", items, "", `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`].filter((l) => l !== "").join("\n");
}

async function notifyOps(orderId: string, result: GateResult): Promise<void> {
  const to = process.env.OPS_EMAIL;
  if (!to || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    console.error(`OPS_ALERT held ${orderId} (OPS_EMAIL/메일 환경 없음) ${result.manual ? "manual" : result.fatal.map((f) => f.code).join(",")}`);
    return;
  }
  try {
    const text = heldMailText(orderId, result);
    await sendViaResend({ to, subject: `[보류] 주문 ${orderId}`, html: `<pre>${text}</pre>`, text, attachments: [], idempotencyKey: `held:${orderId}` });
  } catch (e) {
    console.error("OPS_ALERT held mail failed", orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
  }
}

export async function runReleaseGate(orderId: string, repair: GateRepair): Promise<GateResult> {
  const manual = isManualApproval();
  const empty: GateResult = { held: false, manual, fatal: [], surfaceCount: 0, repairedJobs: [] };
  let report = await getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart || !report.core) return manual ? await hold(orderId, { ...empty, held: true }) : empty;
  const collect = (r: NonNullable<typeof report>) => {
    const md: Record<string, string> = {};
    for (const j of SECTION_JOBS) {
      const s = r.sections[sectionStorageKey(j)]?.markdown;
      if (s) md[j.jobId] = s;
    }
    return md;
  };
  const chart = report.chart;
  const core = report.core;
  let audit = auditWholeReport(chart, collect(report), core);
  const repairedJobs: string[] = [];
  if (audit.fatal.length) {
    // 걸린 장만 1번 더 고쳐 쓴다(문장 수리 → 코드 대체 문장)
    for (const jobId of jobIdsOfFindings(audit.fatal)) {
      const job = SECTION_JOBS.find((j) => j.jobId === jobId)!;
      const key = sectionStorageKey(job);
      const sec = report.sections[key];
      if (!sec) continue;
      const fixed = await repair({ chart, jobId, markdown: sec.markdown, core });
      const md = finalizeSentenceFixes(chart, fixed.markdown, jobId, core);
      if (md !== sec.markdown) {
        await replaceReportSection(orderId, key, { ...sec, markdown: md, charCount: md.length });
        repairedJobs.push(jobId);
      }
    }
    if (repairedJobs.length) {
      report = (await getReport(orderId, SECTION_JOBS.map(sectionStorageKey))) ?? report;
      audit = auditWholeReport(chart, collect(report), core);
    }
  }
  const result: GateResult = { held: manual || audit.fatal.length > 0, manual, fatal: brief(audit.fatal), surfaceCount: audit.surface.length, repairedJobs };
  console.log("job send gate", orderId, result.held ? "held" : "pass", "fatal", result.fatal.length, "surface", result.surfaceCount, "repaired", repairedJobs.join(",") || "-", manual ? "manual" : "");
  return result.held ? await hold(orderId, result) : result;
}

async function hold(orderId: string, result: GateResult): Promise<GateResult> {
  const reason = result.manual ? "manual approval" : result.fatal.map((f) => `${f.code}@${f.section}:${f.line}`).join(", ").slice(0, 400);
  await updateOrderStatus(orderId, { status: "held", heldReason: reason, heldAt: new Date().toISOString() });
  await notifyOps(orderId, result);
  return result;
}

/** 운영자 확인 뒤 발송: held 주문만. 메일을 보내고 sent로 표시한다 */
export async function releaseHeldOrder(orderId: string): Promise<{ ok: boolean; reason?: string }> {
  const order = await getOrder(orderId);
  if (!order) return { ok: false, reason: "주문 없음" };
  if (order.status !== "held") return { ok: false, reason: `held 아님(현재 ${order.status})` };
  await deliverReportMail(orderId);
  await markSent(orderId, SECTION_JOBS.map(sectionStorageKey));
  return { ok: true };
}

/** held 주문 보관·알림 시간(개인정보 처리방침의 보관 기간과 맞춘다: 24시간 안에 발송하거나 환불) */
export const HELD_REMIND_MS = 12 * 60 * 60 * 1000;
export const HELD_DEADLINE_MS = 24 * 60 * 60 * 1000;

/** 환불 API 연결 자리(지금은 로그만). 실제 환불은 운영자가 확인 뒤 처리한다 */
export async function requestRefund(orderId: string): Promise<void> {
  console.error("REFUND_HOOK not connected", orderId);
}

async function opsMail(orderId: string, subject: string, lines: string[], key: string): Promise<void> {
  const to = process.env.OPS_EMAIL;
  const text = lines.join(String.fromCharCode(10));
  if (!to || !process.env.RESEND_API_KEY || !process.env.MAIL_FROM) {
    console.error(`OPS_ALERT ${key} ${orderId} (OPS_EMAIL/메일 환경 없음)`);
    return;
  }
  try {
    await sendViaResend({ to, subject, html: `<pre>${text}</pre>`, text, attachments: [], idempotencyKey: `${key}:${orderId}` });
  } catch (e) {
    console.error("OPS_ALERT mail failed", key, orderId, e instanceof Error ? e.message.slice(0, 80) : "unknown");
  }
}

/** held 주문 점검: 12시간 지나면 운영자 재알림, 24시간 지나면 환불 필요 표시 + 알림(주문번호만, 고객 정보 없음). 이미 한 것은 다시 하지 않는다 */
export async function runHeldChecks(nowMs = Date.now()): Promise<{ held: number; reminded: number; refundNeeded: number }> {
  const out = { held: 0, reminded: 0, refundNeeded: 0 };
  for (const orderId of await listOrderIds()) {
    const order = await getOrder(orderId);
    if (!order || order.status !== "held") continue;
    out.held++;
    const since = nowMs - Date.parse(order.heldAt ?? order.createdAt);
    if (!Number.isFinite(since)) continue;
    if (since >= HELD_DEADLINE_MS && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { refundNeededAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[환불 필요] 주문 ${orderId}`, [`주문 ${orderId}가 24시간 안에 발송되지 않았습니다. 환불이 필요합니다.`, `확인 후 발송하려면: npx tsx scripts/release-held.ts ${orderId}`], "refund");
      await requestRefund(orderId);
      out.refundNeeded++;
    } else if (since >= HELD_REMIND_MS && !order.heldReminderAt && !order.refundNeededAt) {
      await updateOrderStatus(orderId, { heldReminderAt: new Date(nowMs).toISOString() });
      await opsMail(orderId, `[보류 12시간] 주문 ${orderId}`, [`주문 ${orderId}가 12시간째 보류 중입니다. 24시간이 지나면 환불 필요로 표시됩니다.`, `확인 후 발송: npx tsx scripts/release-held.ts ${orderId}`], "heldremind");
      out.reminded++;
    }
  }
  return out;
}
