/**
 * 무료 재검증(AI 0회): 저장된 주문의 AI 원문(후처리 전)에 지금 코드의 후처리를 다시 적용하고 감사를 다시 돌린다.
 *   npx tsx scripts/replay.ts <주문앞자리> [<주문앞자리> ...]      (없으면 가장 최근 일괄 테스트 5건)
 *
 * - Redis의 report:{id}:raw(dev 전용)를 docs/compare/raw/<앞자리>/<jobId>.md 로 저장한다(이미 있으면 덮어쓰지 않는다).
 * - 원문이 없는 장은 저장된 최종 본문을 재료로 쓰고 결과 파일에 표시한다.
 * - 후처리 이후의 Haiku 복원·재생성·안전망은 AI·상태가 필요해 재현하지 않는다.
 * - 감사는 scripts/audit.ts를 그대로 쓴다(전: 주문 id, 후: 번들). 결과: docs/compare/replay-<시각>.md
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}
const DEFAULT = ["ba018a61", "ec7f63ca", "07909e87", "1fe1983f", "49e29d07"];

function runAudit(arg: string, id: string): { fatal: number; note: number; codes: Record<string, number>; file: string } {
  const r = spawnSync("npx", ["tsx", "scripts/audit.ts", arg], { cwd: ROOT, encoding: "utf8", shell: true });
  const out = `${r.stdout}${r.stderr}`;
  const m = /치명 (\d+)건 \/ 참고 (\d+)건/.exec(out);
  const fm = /→ (docs\/audit\/\S+\.md)/.exec(out);
  const file = fm ? path.join(ROOT, fm[1]) : path.join(ROOT, "docs", "audit", `${id}.md`);
  const codes: Record<string, number> = {};
  if (fs.existsSync(file)) {
    for (const l of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
      const c = /^\| 치명 \| (.+?) \| (\d+) \|$/.exec(l);
      if (c) codes[c[1]] = Number(c[2]);
    }
  }
  return { fatal: m ? Number(m[1]) : -1, note: m ? Number(m[2]) : -1, codes, file };
}

function stamp(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

async function main() {
  const prefixes = process.argv.slice(2).length ? process.argv.slice(2) : DEFAULT;
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { reprocessStoredSection } = await import("../src/lib/ai/generate");
  const { sanitizeCoreMonthConflicts } = await import("../src/lib/saju/month-scores");
  const redis = store.getRedis();
  const out: string[] = [`# replay ${stamp()} (AI 0회)`, "", "후처리·감사만 다시 돌린 결과. 전 = 저장된 최종 본문(당시 코드), 후 = 같은 AI 원문에 지금 코드의 후처리.", ""];
  const summary: string[] = ["| # | 주문 | 치명 전 | 치명 후 | 원문 없는 장 |", "| --- | --- | ---: | ---: | --- |"];
  const detail: string[] = [];
  for (const [i, prefix] of prefixes.entries()) {
    const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
    if (!key) {
      out.push(`- ${prefix}: 주문 없음(만료)`);
      continue;
    }
    const orderId = key.slice("order:".length);
    const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
    if (!report?.chart || !report.core) throw new Error(`${prefix}: report 비어 있음`);
    const rawAll = await store.getRawBodies(orderId);
    const dir = path.join(ROOT, "docs", "compare", "raw", prefix);
    fs.mkdirSync(dir, { recursive: true });
    const jobs: Record<string, { markdown: string; jobId: string }> = {};
    const missing: string[] = [];
    const core = sanitizeCoreMonthConflicts(report.chart, report.core);
    for (const job of SECTION_JOBS) {
      const k = sectionStorageKey(job);
      const raw = rawAll[job.jobId] ?? rawAll[k];
      const file = path.join(dir, `${job.jobId}.md`);
      if (raw && !fs.existsSync(file)) fs.writeFileSync(file, raw, "utf8");
      const source = raw ?? (fs.existsSync(file) ? fs.readFileSync(file, "utf8") : undefined) ?? report.sections[k]?.markdown;
      if (!raw && !fs.existsSync(file)) missing.push(job.jobId);
      if (source == null) continue;
      const r = await reprocessStoredSection({ rawMarkdown: source, chart: report.chart, core, job, runRewrite: false });
      jobs[k] = { markdown: r.markdown, jobId: job.jobId };
    }
    let input: unknown = null;
    try {
      input = (await store.getJob(orderId))?.input ?? null;
    } catch {
      /* 입력 만료 */
    }
    const bundle = path.join(dir, "after-bundle.json");
    fs.writeFileSync(bundle, JSON.stringify({ meta: { source: "replay", partial: false }, chart: report.chart, core, jobs, input }), "utf8");
    // 후 본문을 사람이 읽을 수 있게도 저장
    fs.writeFileSync(path.join(dir, "after.md"), SECTION_JOBS.map((j) => `<!-- ${j.jobId} -->\n${jobs[sectionStorageKey(j)]?.markdown ?? "(없음)"}`).join("\n\n"), "utf8");
    const before = runAudit(orderId, orderId.slice(0, 8));
    const beforeFile = path.join(dir, "before-audit.md");
    if (fs.existsSync(before.file)) fs.copyFileSync(before.file, beforeFile);
    const after = runAudit(`bundle:${path.relative(ROOT, bundle).replace(/\\/g, "/")}`, "after-bundle");
    if (fs.existsSync(after.file)) fs.copyFileSync(after.file, path.join(dir, "after-audit.md"));
    summary.push(`| ${i + 1} | ${prefix} | ${before.fatal} | ${after.fatal} | ${missing.join(", ") || "-"} |`);
    const codes = [...new Set([...Object.keys(before.codes), ...Object.keys(after.codes)])];
    detail.push(`### ${i + 1}번 ${prefix}`, "", "| 치명 코드 | 전 | 후 |", "| --- | ---: | ---: |", ...codes.map((c) => `| ${c} | ${before.codes[c] ?? 0} | ${after.codes[c] ?? 0} |`), "");
    // 전후 본문 차이(줄 단위, 최대 40줄)
    const diff: string[] = [];
    for (const job of SECTION_JOBS) {
      const k = sectionStorageKey(job);
      const a = (report.sections[k]?.markdown ?? "").split("\n");
      const b = (jobs[k]?.markdown ?? "").split("\n");
      const setA = new Set(a);
      const setB = new Set(b);
      for (const l of a) if (l.trim() && !setB.has(l)) diff.push(`- 전 \`${job.jobId}\` ${l.slice(0, 150)}`);
      for (const l of b) if (l.trim() && !setA.has(l)) diff.push(`+ 후 \`${job.jobId}\` ${l.slice(0, 150)}`);
    }
    detail.push(`본문이 달라진 줄(전 → 후, 이름은 마스킹 전 원문이라 이 파일은 커밋하지 않는다): ${diff.length}줄`, "", ...diff.slice(0, 40), "");
  }
  out.push(...summary, "", ...detail);
  const file = path.join(ROOT, "docs", "compare", `replay-${stamp()}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(`replay 저장: ${path.relative(ROOT, file)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
