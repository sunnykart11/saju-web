/**
 * 메일 첨부 HTML(과 .ics)을 실제로 만들어 `{{`·`}}`·`${` 표식이 나오는 위치를 찾는다(AI 0회, 서버 불필요).
 *   npx tsx scripts/mail-brace-check.ts <주문앞자리> ...
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const prefixes = process.argv.slice(2);
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { buildReportHtmlAttachment, buildMailSummaryHtml, buildMailSummaryBody } = await import("../src/lib/mail/template");
  const { assembleTocSections } = await import("../src/lib/ai/section-split");
  const { buildIcs, pickIcsMonths } = await import("../src/lib/mail/ics");
  const redis = store.getRedis();
  for (const prefix of prefixes) {
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) {
      console.log(prefix, "주문 없음");
      continue;
    }
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!report?.chart || !report.core) {
      console.log(prefix, "리포트 없음");
      continue;
    }
    const keys = SECTION_JOBS.map(sectionStorageKey);
    const stored: Record<string, string | undefined> = {};
    for (const k of keys) stored[k] = report.sections[k]?.markdown;
    const married = report.chart.maritalStatus === "married";
    const sections = assembleTocSections(stored, report.chart.yearRoles.main, married);
    const order = await store.getOrder(orderId);
    const job = await store.getJob(orderId);
    const html = buildReportHtmlAttachment({ name: "고객", chart: report.chart, core: report.core, sections, productId: order?.productId });
    const asOfYmd = (job?.input.asOf ?? report.chart.asOf).slice(0, 10);
    const ics = buildIcs({ mainYear: report.chart.yearRoles.main, months: pickIcsMonths(report.chart, report.core, asOfYmd) });
    const summary = { name: "고객", chart: report.chart, core: report.core, introMarkdown: sections.intro, productId: order?.productId, tocTitles: [] as string[], viewUrl: undefined };
    const visible = html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<script[^>]*>[\s\S]*?<\/script>/g, "");
    const targets: Record<string, string> = { 첨부HTML보이는부분: visible, ics, 요약HTML: buildMailSummaryHtml(summary as never), 요약텍스트: buildMailSummaryBody(summary as never) };
    let n = 0;
    for (const [label, body] of Object.entries(targets)) {
      const re = /\{\{|\}\}|\$\{/g;
      let m: RegExpExecArray | null;
      while ((m = re.exec(body))) {
        n++;
        const before = body.slice(0, m.index);
        const inStyle = before.lastIndexOf("<style") > before.lastIndexOf("</style>");
        console.log(`${prefix} ${label} #${n} @${m.index} style=${inStyle} …${body.slice(Math.max(0, m.index - 70), m.index + 70).replace(/\s+/g, " ")}…`);
        if (n >= 8) break;
      }
    }
    console.log(prefix, "표식", n, "건");
  }
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
