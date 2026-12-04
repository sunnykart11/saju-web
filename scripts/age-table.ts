/**
 * 나이 규칙 변경 전후 표(AI 0회): tests/batch/cases.json 각 사례의 연도별 나이·대운 시작 나이를 옛 식과 새 식으로 비교한다.
 *   npx tsx scripts/age-table.ts → docs/compare/age-rule-<날짜>.md (이름·질문은 쓰지 않는다)
 */
import fs from "node:fs";
import path from "node:path";
import { computeChart } from "../src/lib/saju/compute";
import { ageInYear } from "../src/lib/report/timing-plan";

const ROOT = path.resolve(__dirname, "..");
const raw = JSON.parse(fs.readFileSync(path.join(ROOT, "tests/batch/cases.json"), "utf8"));
const cases = (Array.isArray(raw) ? raw : raw.cases) as { no: number; gender: "M" | "F"; birth: string; time: string | null; maritalStatus: string; concern: string; question: string | null; asOf?: string }[];
const out = ["# 나이 규칙 변경 전후", "", "옛 식 = 결제일 기준 만 나이 + (연도 − 결제 연도). 새 식 = 연도별은 연도 − 출생 연도, 대운 시작은 시작 날짜 기준 정확한 만 나이.", ""];
for (const c of cases) {
  const [y, m, d] = c.birth.split("-").map(Number);
  const [hh, mm] = c.time ? c.time.split(":").map(Number) : [null, null];
  const chart = computeChart({ name: "합성", gender: c.gender, calendar: "solar", year: y, month: m, day: d, isLeapMonth: false, hour: hh, minute: mm, concern: c.concern, question: null, maritalStatus: c.maritalStatus, asOf: c.asOf ?? "2026-12-02T12:00:00+09:00" } as never);
  const asOfYear = Number(chart.asOf.slice(0, 4));
  const old = (yr: number) => yr - asOfYear + chart.age;
  out.push(`## ${c.no}번 (출생 ${y}년 ${m}월 ${d}일, 지금 만 ${chart.age}세, 결제 ${chart.asOf.slice(0, 10)})`, "", "| 항목 | 옛 식 | 새 식 |", "| --- | ---: | ---: |");
  for (const yr of [chart.yearRoles.review, chart.yearRoles.main, chart.yearRoles.main + 1, chart.yearRoles.main + 2]) out.push(`| ${yr}년 나이 | ${old(yr)} | ${ageInYear(chart, yr)} |`);
  for (const dw of chart.daewoon.slice(0, 5)) out.push(`| 대운 ${dw.startDate} ${dw.stem}${dw.branch} 시작 | ${Number(dw.startDate!.slice(0, 4)) - asOfYear + chart.age} | ${dw.startAge} |`);
  out.push("");
}
const file = path.join(ROOT, "docs", "compare", `age-rule-${new Date().toISOString().slice(0, 10)}.md`);
fs.writeFileSync(file, out.join("\n"), "utf8");
console.log(path.relative(ROOT, file));
