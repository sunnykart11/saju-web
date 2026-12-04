/**
 * 고쳐 쓰기 검증(Haiku 실호출, 소량): replay가 만든 docs/compare/raw/<앞자리>/after-bundle.json의 각 장에
 * 문장 수리(repairSectionSentences, 감사가 잡은 문장만 Haiku 1회) → 코드 대체(finalizeSentenceFixes)를 돌리고 감사를 다시 돈다.
 *   npx tsx scripts/replay-repair.ts <주문앞자리> [...]
 * 결과: docs/compare/raw/<앞자리>/repaired-bundle.json·repaired-audit.md, docs/compare/repair-<시각>.md(장별 대상·적용 수, 토큰)
 * 장당 Haiku 1회(대상 문장이 있을 때만). 이름·생년월일은 파일에 남기지 않는다(본문은 raw 폴더에만, 커밋 제외).
 */
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

function stamp(): string {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
}

async function main() {
  const prefixes = process.argv.slice(2);
  if (!prefixes.length) throw new Error("주문 앞자리를 적어 주세요");
  const { anthropicMessages } = await import("../src/lib/ai/generate");
  const { HAIKU_MODEL } = await import("../src/lib/ai/types");
  const { repairSectionSentences, finalizeSentenceFixes } = await import("../src/lib/report/sentence-repair");
  const out: string[] = [`# 고쳐 쓰기 검증 ${stamp()} (Haiku 실호출)`, "", "| 주문 | 장 | 대상 문장 | 적용 | 되돌림 | 입력토큰 | 출력토큰 |", "| --- | --- | ---: | ---: | --- | ---: | ---: |"];
  const summary: string[] = ["", "| 주문 | 치명 전(replay) | 치명 후(고쳐 쓰기+코드 대체) | 남은 치명 코드 |", "| --- | ---: | ---: | --- |"];
  let inTok = 0;
  let outTok = 0;
  for (const prefix of prefixes) {
    const dir = path.join(ROOT, "docs", "compare", "raw", prefix);
    const bundlePath = path.join(dir, "after-bundle.json");
    const bundle = JSON.parse(fs.readFileSync(bundlePath, "utf8")) as { chart: Parameters<typeof repairSectionSentences>[0]["chart"]; core: { questionTiming?: string }; jobs: Record<string, { markdown: string; jobId: string }> };
    for (const [key, job] of Object.entries(bundle.jobs)) {
      let tin = 0;
      let tout = 0;
      const r = await repairSectionSentences({
        chart: bundle.chart,
        jobId: job.jobId,
        markdown: job.markdown,
        core: bundle.core,
        rewriter: async (system, prompt) => {
          const res = await anthropicMessages({ model: HAIKU_MODEL, system, messages: [{ role: "user", content: prompt }], maxTokens: 900, role: "core" });
          tin += res.usage.inputTokens ?? 0;
          tout += res.usage.outputTokens ?? 0;
          return res.text;
        },
      });
      bundle.jobs[key] = { ...job, markdown: finalizeSentenceFixes(bundle.chart, r.markdown, job.jobId, bundle.core) };
      inTok += tin;
      outTok += tout;
      if (r.targets) out.push(`| ${prefix} | ${job.jobId} | ${r.targets} | ${r.applied} | ${r.reverted ? "예" : "-"} | ${tin} | ${tout} |`);
    }
    const repaired = path.join(dir, "repaired-bundle.json");
    fs.writeFileSync(repaired, JSON.stringify(bundle), "utf8");
    fs.writeFileSync(path.join(dir, "repaired.md"), Object.values(bundle.jobs).map((j) => `<!-- ${j.jobId} -->\n${j.markdown}`).join("\n\n"), "utf8");
    const run = spawnSync("npx", ["tsx", "scripts/audit.ts", `bundle:${path.relative(ROOT, repaired).replace(/\\/g, "/")}`], { cwd: ROOT, encoding: "utf8", shell: true });
    const m = /치명 (\d+)건/.exec(`${run.stdout}${run.stderr}`);
    const fm = /→ (docs\/audit\/\S+\.md)/.exec(`${run.stdout}${run.stderr}`);
    const file = fm ? path.join(ROOT, fm[1]) : "";
    const codes: string[] = [];
    if (file && fs.existsSync(file)) {
      fs.copyFileSync(file, path.join(dir, "repaired-audit.md"));
      for (const l of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
        const c = /^\| 치명 \| (.+?) \| (\d+) \|$/.exec(l);
        if (c) codes.push(`${c[1]}×${c[2]}`);
      }
    }
    const before = (fs.existsSync(path.join(dir, "after-audit.md")) ? fs.readFileSync(path.join(dir, "after-audit.md"), "utf8") : "").match(/치명 (\d+)건/)?.[1] ?? "?";
    summary.push(`| ${prefix} | ${before} | ${m ? m[1] : "?"} | ${codes.join(", ") || "-"} |`);
  }
  // Haiku 단가(입력 $1/M·출력 $5/M 근사)로 대략 비용
  const cost = (inTok * 1 + outTok * 5) / 1_000_000;
  out.push("", `합계 토큰: 입력 ${inTok} · 출력 ${outTok} (대략 $${cost.toFixed(3)})`, ...summary);
  const file = path.join(ROOT, "docs", "compare", `repair-${stamp()}.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(`repair 저장: ${path.relative(ROOT, file)} · 대략 $${cost.toFixed(3)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
