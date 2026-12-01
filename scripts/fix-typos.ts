/**
 * 번들(JSON)에 비문 탐지(Haiku)를 돌려 "확실한 오타"(kind=typo)만 그 문장 하나씩 Haiku가 고치게 하고 번들에 반영한다.
 * 나머지(어색한 문장)는 고치지 않고 건수만 출력한다. AI 호출은 Haiku 약 14회(비문 탐지 13 + 교정 1), 약 $0.02.
 *   npx tsx scripts/fix-typos.ts <입력.json> <출력.json>
 * 번들에는 이름·생년월일·질문이 있으니 저장소 밖에 둔다. 콘솔에는 건수만 출력한다.
 */
import fs from "node:fs";
import path from "node:path";
import { applyTypoFix, fixTypoSentences, proofreadSections } from "../src/lib/ai/proofread";
import { assembleTocSections } from "../src/lib/ai/section-split";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const [inArg, outArg] = process.argv.slice(2);
  if (!inArg || !outArg) throw new Error("사용법: <입력.json> <출력.json>");
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) throw new Error("ANTHROPIC_API_KEY가 없습니다(.env.local)");
  const b = JSON.parse(fs.readFileSync(path.resolve(inArg), "utf8")) as {
    chart: { yearRoles: { main: number }; maritalStatus?: string };
    jobs: Record<string, { markdown: string }>;
  };
  const stored: Record<string, string> = {};
  for (const [k, v] of Object.entries(b.jobs)) stored[k] = v.markdown;
  const secs = assembleTocSections(stored, b.chart.yearRoles.main, b.chart.maritalStatus === "married");

  const proof = await proofreadSections(secs, key);
  const fix = await fixTypoSentences(proof.issues, key);
  let applied = 0;
  for (const f of fix.fixes) {
    for (const job of Object.values(b.jobs)) {
      const r = applyTypoFix(job.markdown, f.before, f.after);
      if (r.applied) {
        job.markdown = r.markdown;
        applied += 1;
        break;
      }
    }
  }
  fs.writeFileSync(path.resolve(outArg), JSON.stringify(b), "utf8");
  const typos = proof.issues.filter((i) => i.kind === "typo").length;
  console.log(
    `proofread 의심 ${proof.issues.length}건(오타·확실 ${typos}, 어색 ${proof.issues.length - typos}) → Haiku 교정 반영 ${applied}건 · 호출 ${proof.calls + fix.calls}회 · $${(proof.usd + fix.usd).toFixed(4)}`,
  );
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
