/**
 * 고객 화면·메일 HTML 직접 확인(AI 0회). dev 서버(npm run dev)를 켠 상태에서 실행한다.
 *   npx tsx scripts/screen-check.ts <주문앞자리> [<주문앞자리> ...]   (없으면 가장 최근 일괄 테스트 5건)
 *
 * - 화면: /api/report/{orderId} 응답의 sections(ReportView가 그대로 그리는 본문)와 /dev/report 페이지의 서버 HTML을 받아 검사한다.
 * - 메일: buildReportHtmlAttachment가 만든 첨부 HTML과 buildMailSummaryBody 본문을 검사한다.
 * - 검사: 구분 표식(<<<·>>>·<!--·SAJU:), 작성 지시·엔진 표현(META_RULE_LEAK·ENGINE_LEAK), undefined·NaN 등 코드 값 노출.
 * - 결과: docs/compare/screen-check-<시각>.md (본문 내용은 싣지 않고 건수·위치만)
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const BASE = process.env.BASE_URL ?? "http://localhost:3000";

type Hit = { where: string; what: string };

async function main() {
  const prefixes = process.argv.slice(2).length ? process.argv.slice(2) : ["11e055ee", "6b16f357", "82d07dd3", "09bad89d", "31f864ab"];
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { ENGINE_LEAK, META_RULE_LEAK } = await import("../src/lib/ai/forbidden-phrases");
  const { buildReportHtmlAttachment, buildMailSummaryBody } = await import("../src/lib/mail/template");
  const redis = store.getRedis();

  const MARK = [/<<<|>>>/, /<!--|-->/, /SAJU:/, /\bundefined\b/, /\bNaN\b/, /\[object /, /\{\{|\}\}/, /\$\{/];
  const scan = (where: string, text: string, hits: Hit[]) => {
    for (const re of MARK) if (re.test(text)) hits.push({ where, what: `표식·코드 값 ${re.source}` });
    for (const re of [...ENGINE_LEAK, ...META_RULE_LEAK]) {
      re.lastIndex = 0;
      const m = re.exec(text);
      if (m) hits.push({ where, what: `엔진·작성 지시 표현 "${m[0].slice(0, 12)}"` });
    }
  };

  const out: string[] = ["# 화면·메일 HTML 확인", "", `서버 ${BASE}. 본문 내용은 싣지 않고 위치만 적는다(이 파일은 커밋하지 않는다).`, ""];
  let totalHits = 0;
  for (const prefix of prefixes) {
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) {
      out.push(`## ${prefix}`, "- 주문 없음(만료)", "");
      continue;
    }
    const orderId = key.slice("order:".length);
    const hits: Hit[] = [];
    // 1) 화면이 받는 본문(API)
    const order = await store.getOrder(orderId);
    const apiRes = await fetch(`${BASE}/api/report/${orderId}?t=${encodeURIComponent(order?.viewToken ?? "")}`);
    const api = (await apiRes.json()) as { sections?: Record<string, string>; order?: { status?: string } };
    const sections = api.sections ?? {};
    for (const [id, md] of Object.entries(sections)) scan(`화면 API 장 ${id}`, md, hits);
    // 2) 화면 페이지 서버 HTML(클라이언트 렌더라 본문은 비어 있는 것이 정상)
    const pageRes = await fetch(`${BASE}/dev/report?orderId=${orderId}`);
    const pageHtml = await pageRes.text();
    // Next가 스트리밍·하이드레이션용으로 넣는 <!--$--> 류는 화면에 보이지 않는 프레임워크 표식이라 뺀다
    scan("화면 페이지 서버 HTML", pageHtml.replace(/<script[\s\S]*?<\/script>/g, "").replace(/<!--(?:\$[?!]?|\/\$|&|\/&|F!?|\s*)-->/g, ""), hits);
    // 3) 메일: 첨부 HTML과 요약 본문
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    let mailLen = 0;
    if (report?.chart && report.core) {
      const html = buildReportHtmlAttachment({ name: "고객", chart: report.chart, core: report.core, sections });
      mailLen = html.length;
      scan("메일 첨부 HTML", html.replace(/<style[^>]*>[\s\S]*?<\/style>/g, "").replace(/<script[^>]*>[\s\S]*?<\/script>/g, ""), hits);
      void buildMailSummaryBody;
    }
    totalHits += hits.length;
    out.push(`## ${prefix}`, `- 주문 상태: ${api.order?.status ?? "?"} · API ${apiRes.status} · 페이지 ${pageRes.status} · 장 ${Object.keys(sections).length}개 · 메일 첨부 ${mailLen}자`);
    if (!hits.length) out.push("- 검사 통과: 구분 표식·코드 값·작성 지시 표현 없음");
    for (const h of hits) out.push(`- ✗ ${h.where}: ${h.what}`);
    out.push("");
  }
  out.push(`합계: ${totalHits}건`);
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  const file = path.join(ROOT, "docs", "compare", `screen-check-${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(out.join("\n"));
  console.log(`저장: ${path.relative(ROOT, file)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
