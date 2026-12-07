/**
 * 첫마디 은행 12개를 결제 직전 화면에 보이는 모양 그대로(한 줄 + 본문 + 노란 다리 문장) docs/compare/first-words-sample.md에 쓴다.
 * 일주·힘이 서로 다른 12개를 고르고 고민 분야는 돌려 가며 바꾼다. AI 0회. 실명·생일 없음(합성 입력).
 *   npx tsx scripts/first-words-sample.ts
 */
import fs from "node:fs";
import path from "node:path";
import { computeChart } from "../src/lib/saju/compute";
import { bridgeOf, powerOf } from "../src/lib/saju/first-words-bank";
import { buildFirstWords } from "../src/lib/saju/first-words";

const CONCERNS = ["돈", "일", "사랑", "가족", "방향", "건강"] as const;
const seen = new Set<string>();
const rows: string[] = [];
let n = 0;
for (let y = 1958; y < 2006 && rows.length < 12; y++) {
  for (const [m, d] of [[2, 10], [5, 21], [8, 3], [11, 17]]) {
    if (rows.length >= 12) break;
    const concern = CONCERNS[n % CONCERNS.length];
    const chart = computeChart({ name: "합성", gender: n % 2 ? "M" : "F", calendar: "solar", year: y, month: m, day: d, hour: 12, minute: 0, concern, question: null, maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00" } as never);
    const key = `${chart.ilju}/${powerOf(chart)}`;
    if (seen.has(key) || [...seen].some((k) => k.startsWith(chart.ilju))) continue;
    seen.add(key);
    n++;
    const fw = buildFirstWords(chart);
    rows.push([`## ${rows.length + 1}. ${chart.ilju}일주 · 타고난 힘 ${powerOf(chart) === "strong" ? "센 편" : "약한 편"} · 고민 ${concern}`, "", `> **${fw.hook}**`, "", fw.sentences.join(" "), "", `🟡 ${bridgeOf(chart)}`, ""].join("\n"));
  }
}
const out = path.resolve(__dirname, "../docs/compare/first-words-sample.md");
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, `# 첫마디 샘플 12개 (결제 직전 화면 그대로: 한 줄 → 본문 → 노란 다리 문장)\n\n읽어 보고 고치고 싶은 문장은 \`src/config/first-words-bank.json\`에서 일주·힘으로 찾아 고치면 돼.\n\n${rows.join("\n")}`, "utf8");
console.log(`저장: docs/compare/first-words-sample.md (${rows.length}개)`);
