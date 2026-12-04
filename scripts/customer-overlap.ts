/**
 * 고객 간 유사도 검사(AI 0회): 서로 다른 고객 리포트끼리 같은 문장·같은 장면·거의 같은 조언을 찾는다.
 *   npx tsx scripts/customer-overlap.ts c15c20ce e3a784c1 478078e1 ...   (docs/compare/<앞자리>-rewrite.md, 이름 마스킹된 최종 본문)
 *   npx tsx scripts/customer-overlap.ts --files a.md b.md                  (파일 직접 지정)
 * 결과: docs/compare/overlap-<시각>.md (커밋하지 않는다)
 * 보는 것: ① 같은/거의 같은 문장(2명 이상) ② 장면 은행·옛 고정 장면이 몇 명에게 나왔는가 ③ ✅ 아씨의 한마디가 거의 같은 쌍 ④ 쌍별 겹침 비율
 */
import fs from "node:fs";
import path from "node:path";
import { SCENE_BANK } from "../src/lib/report/scene-bank";

const ROOT = path.resolve(__dirname, "..");
const argv = process.argv.slice(2);
const useFiles = argv[0] === "--files";
const names = useFiles ? argv.slice(1) : argv;
if (!names.length) {
  console.error("사용법: npx tsx scripts/customer-overlap.ts <주문앞자리 ...> | --files <파일 ...>");
  process.exit(1);
}
const files = names.map((n) => (useFiles ? path.resolve(n) : path.join(ROOT, "docs", "compare", `${n}-rewrite.md`)));
for (const f of files) if (!fs.existsSync(f)) throw new Error(`파일 없음: ${path.relative(ROOT, f)}`);

type Sent = { text: string; norm: string; grams: Set<string>; chapter: string; advice: boolean };
const normalize = (s: string): string =>
  s.replace(/[✅📜]/g, "").replace(/아씨의 한마디:/g, "").replace(/\d+/g, "").replace(/[^가-힣]/g, "");
const bigrams = (s: string): Set<string> => {
  const g = new Set<string>();
  for (let i = 0; i + 2 <= s.length; i++) g.add(s.slice(i, i + 2));
  return g;
};
const jaccard = (a: Set<string>, b: Set<string>): number => {
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter || 1);
};

function load(file: string): Sent[] {
  const out: Sent[] = [];
  let chapter = "";
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (/^##\s/.test(line)) {
      chapter = line.replace(/^##\s*/, "").trim();
      continue;
    }
    if (!line.trim() || /^(?:#|📜|\*\*|<<<|-\s)/.test(line.trim())) continue;
    const advice = /^\s*✅/.test(line);
    for (const t of line.split(/(?<=[.!?。])\s+/).map((x) => x.trim()).filter(Boolean)) {
      const norm = normalize(t);
      if (norm.length < 14) continue; // 짧은 문장은 우연히 같다
      out.push({ text: t, norm, grams: bigrams(norm), chapter, advice });
    }
  }
  return out;
}

const labels = names.map((n) => (useFiles ? path.basename(n) : n.slice(0, 8)));
const docs = files.map(load);
const THRESH = 0.72;

type Hit = { a: number; b: number; sa: Sent; sb: Sent; sim: number };
const hits: Hit[] = [];
for (let a = 0; a < docs.length; a++)
  for (let b = a + 1; b < docs.length; b++)
    for (const sa of docs[a])
      for (const sb of docs[b]) {
        const sim = sa.norm === sb.norm ? 1 : jaccard(sa.grams, sb.grams);
        if (sim >= THRESH) hits.push({ a, b, sa, sb, sim });
      }

const pair = (a: number, b: number) => hits.filter((h) => h.a === a && h.b === b);
const out: string[] = [`# 고객 간 유사도 (AI 0회) — ${labels.join(", ")}`, "", `기준: 두 글자 조각 유사도 ${THRESH} 이상(숫자·연도 무시, 14자 미만 문장 제외). 이름은 마스킹된 본문이다 — 커밋하지 않는다.`, ""];

out.push("## 쌍별 겹침", "", "| 쌍 | 겹친 문장 쌍 | 조언(✅) 겹침 | A 문장 수 | B 문장 수 |", "| --- | ---: | ---: | ---: | ---: |");
for (let a = 0; a < docs.length; a++)
  for (let b = a + 1; b < docs.length; b++) {
    const ph = pair(a, b);
    out.push(`| ${labels[a]} ↔ ${labels[b]} | ${ph.length} | ${ph.filter((h) => h.sa.advice && h.sb.advice).length} | ${docs[a].length} | ${docs[b].length} |`);
  }

out.push("", "## 장면 은행·옛 고정 장면이 몇 명의 본문에 나왔는가", "", "| 장면 | 나온 고객 수 | 고객 |", "| --- | ---: | --- |");
const bodies = files.map((f) => fs.readFileSync(f, "utf8"));
const OLD = ["약속 시간에 늦는", "정리 안 된 책상", "영수증", "회의에서 말이 막히", "단체방"];
for (const key of [...OLD, ...SCENE_BANK.map((s) => s.text.slice(0, 10))]) {
  const who = labels.filter((_, i) => bodies[i].includes(key));
  if (who.length >= 2) out.push(`| ${key} | ${who.length} | ${who.join(", ")} |`);
}

out.push("", "## 같은 문장·거의 같은 문장 (상위 40, 유사도 순)", "");
const seen = new Set<string>();
let shown = 0;
for (const h of [...hits].sort((x, y) => y.sim - x.sim)) {
  const key = h.sa.norm.slice(0, 30);
  if (seen.has(key)) continue;
  seen.add(key);
  out.push(`- (${labels[h.a]} ${h.sa.chapter} ↔ ${labels[h.b]} ${h.sb.chapter}, ${h.sim.toFixed(2)}${h.sa.advice ? ", 조언" : ""}) ${h.sa.text.slice(0, 90)}`);
  if (++shown >= 40) break;
}
out.push("", `## 요약`, "", `- 겹친 문장 쌍 합계 ${hits.length}개, 서로 다른 문장 ${seen.size}종.`, `- 조언(✅) 겹침 ${hits.filter((h) => h.sa.advice && h.sb.advice).length}쌍.`);

const stamp = (() => {
  const d = new Date(Date.now() + 9 * 3600 * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}`;
})();
const outFile = path.join(ROOT, "docs", "compare", `overlap-${stamp}.md`);
fs.writeFileSync(outFile, out.join("\n"), "utf8");
console.log(`겹친 문장 쌍 ${hits.length}개 → ${path.relative(ROOT, outFile)}`);
