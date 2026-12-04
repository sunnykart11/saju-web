/**
 * 실제 발송 테스트 1통(AI 0회): golden 리포트(MOCK)를 임시 주문으로 Redis에 올리고, 운영과 같은 발송 경로
 * (composeOrderMail → sendViaResend)로 지정한 이메일에 딱 1통만 보낸다.
 *   npx tsx scripts/mail-test.ts <받을 이메일>            → 계획만 출력(보내지 않음, 구성 크기 확인)
 *   npx tsx scripts/mail-test.ts <받을 이메일> --confirm   → 실제 1통 발송
 * .env.local의 RESEND_API_KEY·MAIL_FROM(·APP_BASE_URL)을 읽는다(값은 출력하지 않는다).
 * 이메일 주소는 어디에도 저장·기록하지 않는다(주문은 임시 키, 1시간 뒤 만료).
 */
import { ageYearMapOf } from "../src/lib/saju/age";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [email, flag] = process.argv.slice(2);
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("사용법: <받을 이메일> [--confirm]");
  const confirm = flag === "--confirm";
  const { randomUUID } = await import("node:crypto");
  const { SECTION_JOB_COUNT, SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { computeChart } = await import("../src/lib/saju/compute");
  const { getIljuProfile } = await import("../src/lib/saju/ilju");
  const { buildPreview } = await import("../src/lib/saju/preview");
  const { postprocessSection } = await import("../src/lib/ai/postprocess");
  const { sanitizeCoreMonthConflicts } = await import("../src/lib/saju/month-scores");
  const store = await import("../src/lib/store");
  const { composeOrderMail, sendViaResend } = await import("../src/lib/mail/send");

  const golden = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/fixtures/report-golden.json"), "utf8"));
  const chart = computeChart(golden.input);
  const preview = buildPreview(chart, getIljuProfile(chart.ilju));
  const orderId = randomUUID();
  const now = new Date().toISOString();
  const keys = SECTION_JOBS.map(sectionStorageKey);
  const TTL = 60 * 60;

  await store.saveOrder({ orderId, productId: "lifetime", amount: 0, email, status: "generating", viewToken: store.createViewToken(), yearRoles: chart.yearRoles, createdAt: now });
  await store.saveJob({ orderId, productId: "lifetime", input: golden.input, previewText: preview.previewText, email }, TTL);
  await store.initReport(orderId);
  const core = sanitizeCoreMonthConflicts(chart, golden.core);
  await store.setReportCore(orderId, core, chart, { publishedAt: now, startedAt: now, completedAt: now, durationMs: 0, inputTokens: null, outputTokens: null, stopReason: "end_turn" });
  for (const job of SECTION_JOBS) {
    const md = golden.jobs[job.jobId]?.markdown as string | undefined;
    if (!md) continue;
    const processed = postprocessSection(md, chart.age, {
      jobId: job.jobId, name: chart.name, asOf: chart.asOf, ageYears: ageYearMapOf(chart), mainYear: chart.yearRoles.main, daewoon: chart.daewoon,
      currentDaewoonIndex: chart.currentDaewoonIndex, gaewoon: chart.gaewoon, cautionYms: core.cautionYms,
      questionTiming: core.questionTiming, allowedSectionIds: job.sectionIds,
    });
    await store.setReportSection(
      orderId, sectionStorageKey(job),
      { markdown: processed.markdown, durationMs: 0, jobId: job.jobId, publishedAt: now, startedAt: now, completedAt: now, inputTokens: null, outputTokens: null, stopReason: "end_turn", styleIssues: [], styleRewrites: [], charCount: processed.markdown.length, rawCharCount: md.length, contentBlockCounts: {}, attempts: 1, continued: false },
      SECTION_JOB_COUNT, keys,
    );
  }
  // 실제 흐름과 같이 장 발행 표시(core 작업이 하는 일)까지 해 둔다. 발송 뒤 sent 처리는 아래에서 한다
  await store.markSectionsPublished(orderId, now);
  const redis = store.getRedis();
  // 임시 주문은 1시간 뒤 사라진다
  const expireAll = async () => {
    for (const k of await redis.keys(`report:${orderId}*`)) await redis.expire(k, TTL);
    for (const k of [`order:${orderId}`, `job:${orderId}`]) await redis.expire(k, TTL);
  };
  await expireAll();

  const mail = await composeOrderMail(orderId);
  if ("skipReason" in mail && mail.skipReason) throw new Error(`구성 실패: ${mail.skipReason}`);
  const m = mail as Awaited<ReturnType<typeof composeOrderMail>> & { attachments: { filename: string; content: string }[]; html: string; text: string; subject: string };
  console.log(`주문 ${orderId.slice(0, 8)} · 제목 ${m.subject}`);
  console.log(`본문 HTML ${(Buffer.byteLength(m.html) / 1024).toFixed(1)}KB · 텍스트 ${m.text.length}자 · 링크 ${m.html.includes("/report/") ? "있음" : "없음(APP_BASE_URL 비어 있음)"}`);
  for (const a of m.attachments) console.log(`첨부 ${a.filename} · ${(Buffer.from(a.content, "base64").length / 1024).toFixed(1)}KB`);
  if (!process.env.RESEND_API_KEY || !process.env.MAIL_FROM) throw new Error("RESEND_API_KEY·MAIL_FROM이 .env.local에 없어");
  if (!confirm) {
    console.log("\n--confirm 없이 실행해서 보내지 않았어.");
    return;
  }
  // 보내기 전에 메일의 리포트 링크가 이 PC에서 200인지 확인한다(링크·토큰은 출력하지 않는다)
  const link = /https?:\/\/[^\s"<]+\/report\/[^\s"<]+/.exec(m.text)?.[0];
  if (link) {
    const res = await fetch(link).catch(() => null);
    console.log(`리포트 링크 확인: ${res ? res.status : "연결 실패"}`);
    if (!res || res.status !== 200) throw new Error("리포트 링크가 200이 아니라서 보내지 않았어");
  }
  const { id } = await sendViaResend(m as never);
  // 운영 send 작업과 같은 순서: 메일 발송 → 발송 완료 처리(order·report 상태 sent)
  await store.markSent(orderId, keys);
  await expireAll();
  if (link) {
    // 화면이 읽는 API로 완성 상태를 확인한다(토큰·내용은 출력하지 않는다)
    const j = (await (await fetch(link.replace("/report/", "/api/report/"))).json()) as { status?: string; completedJobs?: number; totalJobs?: number; sectionsPublishedAt?: string | null; calendar?: unknown };
    console.log(`완성 상태: status=${j.status} 장 ${j.completedJobs}/${j.totalJobs} 발행표시=${j.sectionsPublishedAt ? "있음" : "없음"} 캘린더=${j.calendar ? "있음" : "없음"}`);
  }
  console.log(`\n발송 완료 (Resend id ${id ?? "?"}). 1통만 보냈어. 주문은 sent 상태로 저장(1시간 뒤 삭제).`);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
