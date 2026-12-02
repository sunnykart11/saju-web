/**
 * 일괄 테스트 입력(tests/batch/cases.json)으로 코드가 만드는 부분(열두 달 블록·대운 목록·근거 줄)을 미리 뽑는다. AI 호출 없음.
 *   npx tsx scripts/preview-cases.ts   → docs/compare/preview-5cases.md (커밋 제외)
 */
import fs from "node:fs";
import path from "node:path";
import { mockThreeYearsData } from "../src/lib/ai/mock";
import { answerEvidenceLine } from "../src/lib/report/evidence-lines";
import { buildDaewoonListBlock } from "../src/lib/report/facts";
import { assembleThreeYears } from "../src/lib/report/three-years";
import { computeChart } from "../src/lib/saju/compute";
import { buildFixedCoreMonths, sanitizeCoreMonthConflicts } from "../src/lib/saju/month-scores";

type Case = { no: number; name: string; gender: "M" | "F"; birth: string; time: string | null; maritalStatus: "single" | "married" | "unknown"; concern: string; question: string | null; asOf: string | null };
const ROOT = path.resolve(__dirname, "..");
const cases = (JSON.parse(fs.readFileSync(path.join(ROOT, "tests/batch/cases.json"), "utf8")) as { cases: Case[] }).cases;
const out: string[] = ["# 5건 미리보기(코드가 만드는 부분)", "", "AI 호출 없음. 열두 달 블록·대운 목록·질문 장 근거 줄만 보여 준다. 이름·생년월일·질문은 싣지 않는다.", ""];
for (const c of cases) {
  const [y, m, d] = c.birth.split("-").map(Number);
  const [hh, mm] = c.time ? c.time.split(":").map(Number) : [null, null];
  const chart = computeChart({ name: "합성", gender: c.gender, calendar: "solar", year: y, month: m, day: d, isLeapMonth: false, hour: hh, minute: mm, concern: c.concern, question: c.question, maritalStatus: c.maritalStatus, asOf: c.asOf ?? "2026-12-02T12:00:00+09:00" } as never);
  const core = sanitizeCoreMonthConflicts(chart, { oneLine: "", keywords: [], strength: "weak", usefulElement: "금", yearThemes: [], months: buildFixedCoreMonths(chart), peakMoneyYm: "", cautionYms: [], questionTiming: "", luckyColor: "", luckyNumber: 1, luckyDirection: "" } as never);
  const md = assembleThreeYears(chart, core, mockThreeYearsData(chart));
  const i = md.indexOf("### 신년 열두 달");
  const j = md.indexOf("✅ 아씨의 한마디", i);
  const p = chart.pillars;
  const eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
  out.push(`## ${c.no}번 — ${eight} · ${c.gender === "M" ? "남" : "여"} · ${{ single: "미혼", married: "기혼", unknown: "선택 안 함" }[c.maritalStatus]} · 시간 ${c.time ? "있음" : "모름"} · 질문 ${c.question ? "있음" : "없음"} · 결제일 ${chart.asOf.slice(0, 10)}`, "", md.slice(i, j).trimEnd(), "", "### 대운 목록(코드 블록)", "", buildDaewoonListBlock(chart), "", "### 질문 장 근거 줄(코드)", "", answerEvidenceLine(chart), "");
}
const file = path.join(ROOT, "docs", "compare", "preview-5cases.md");
fs.mkdirSync(path.dirname(file), { recursive: true });
fs.writeFileSync(file, out.join("\n"), "utf8");
console.log(path.relative(ROOT, file));
