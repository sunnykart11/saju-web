/**
 * 장별 배정표 확인(AI 0회): 5건의 장 재료(formatMaterialsForPrompt)를 뽑아, 성향·조언 주제·연도·장면 배정이 장끼리 겹치지 않는지 표로 본다.
 *   npx tsx scripts/allocation-table.ts  → docs/compare/allocation-<시각>.md  (이름·생년월일·질문은 싣지 않는다)
 * 겹침 기준: ① 핵심 성향 문장은 주인 장 재료에만 ② 조언 주제는 주제마다 최대 2개 장 ③ 같은 미래 연도는 최대 3개 장(질문 장 포함)
 *          ④ 장면 예시는 주인 장 재료에만.
 */
import fs from "node:fs";
import path from "node:path";
import { computeChart } from "../src/lib/saju/compute";
import { SECTION_JOBS } from "../src/lib/ai/sections";
import { JOB_CHAPTERS, formatMaterialsForPrompt } from "../src/lib/report/materials";
import { CORE_TRAIT_LABEL, CORE_TRAIT_OWNER, SCENE_OWNERS, type CoreTraitKey } from "../src/lib/report/allocation";
import { coreTraitsOf } from "../src/lib/report/core-traits";
import { adviceThemePlan, THEMES, type ThemeId } from "../src/lib/report/advice-themes";
import { buildTimingPlan } from "../src/lib/report/timing-plan";

type Case = { no: number; gender: "M" | "F"; birth: string; time: string | null; maritalStatus: "single" | "married" | "unknown"; concern: string; question: string | null; asOf: string | null };
const ROOT = path.resolve(__dirname, "..");
const cases = (JSON.parse(fs.readFileSync(path.join(ROOT, "tests/batch/cases.json"), "utf8")) as { cases: Case[] }).cases;
const out: string[] = ["# 장별 배정표 확인 (AI 0회)", "", "재료(formatMaterialsForPrompt)를 뽑아 성향·조언·연도·장면 배정이 장끼리 겹치는지 본다. 이름·생년월일·질문은 싣지 않는다.", ""];
let bad = 0;
for (const c of cases) {
  const [y, m, d] = c.birth.split("-").map(Number);
  const [hh, mm] = c.time ? c.time.split(":").map(Number) : [null, null];
  const chart = computeChart({ name: "합성", gender: c.gender, calendar: "solar", year: y, month: m, day: d, isLeapMonth: false, hour: hh, minute: mm, concern: c.concern, question: c.question, maritalStatus: c.maritalStatus, asOf: c.asOf ?? "2026-12-02T12:00:00+09:00" } as never);
  const t = coreTraitsOf(chart);
  const plan = buildTimingPlan(chart);
  const mats: Record<string, string> = {};
  for (const j of SECTION_JOBS) mats[j.jobId] = formatMaterialsForPrompt(chart, j.jobId);
  out.push(`## ${c.no}번 (${c.maritalStatus === "married" ? "기혼" : c.maritalStatus === "single" ? "미혼" : "선택 안 함"} · ${c.question ? "질문 있음" : "질문 없음"})`, "");
  // ① 성향
  out.push("### ① 핵심 성향 — 문장이 들어간 장", "", "| 성향 | 주인 장 | 문장이 들어간 잡 | 판정 |", "| --- | --- | --- | --- |");
  for (const k of Object.keys(CORE_TRAIT_OWNER) as CoreTraitKey[]) {
    const jobs = SECTION_JOBS.filter((j) => mats[j.jobId].includes(t[k].sentence)).map((j) => j.jobId);
    const owner = CORE_TRAIT_OWNER[k];
    const ownerJobs = SECTION_JOBS.filter((j) => (JOB_CHAPTERS[j.jobId] ?? []).includes(owner)).map((j) => j.jobId);
    // 질문 장은 질문 주제 장의 성향을 받는다(허용)
    const allowed = new Set([...ownerJobs, ...(plan.questionChapter === owner ? ["answer_futureLetters"] : []), ...(k === "power" ? ["intro_letter"] : [])]); // 첫마디는 한 줄 요약 허용
    const stray = jobs.filter((j) => !allowed.has(j));
    if (stray.length) bad += 1;
    out.push(`| ${CORE_TRAIT_LABEL[k]} | ${owner} | ${jobs.join(", ") || "-"} | ${stray.length ? `✗ 겹침: ${stray.join(", ")}` : "✓"} |`);
  }
  out.push("");
  // ② 조언 주제
  const themePlan = adviceThemePlan();
  const perTheme: Record<string, string[]> = {};
  for (const [ch, ts] of Object.entries(themePlan)) for (const th of ts ?? []) (perTheme[th] ??= []).push(ch);
  out.push("### ② 조언 주제 배정(장당 2개, 주제당 최대 2개 장)", "", "| 주제 | 배정된 장 | 판정 |", "| --- | --- | --- |");
  for (const [th, chs] of Object.entries(perTheme)) {
    if (chs.length > 2) bad += 1;
    out.push(`| ${THEMES[th as ThemeId].label} | ${chs.join(", ")} | ${chs.length > 2 ? "✗ 3개 장 이상" : "✓"} |`);
  }
  out.push("");
  // ③ 연도
  out.push("### ③ 이후 연도 배정(같은 연도 최대 3개 장)", "", "| 연도 | 배정된 장 | 판정 |", "| --- | --- | --- |");
  const years = new Set<number>();
  for (const v of Object.values(plan.chapters)) for (const yy of v.futureYears) years.add(yy);
  for (const yy of [...years].sort()) {
    const chs = Object.entries(plan.chapters).filter(([k, v]) => k !== "daewoon" && k !== "futureLetters" && v.futureYears.includes(yy)).map(([k]) => k);
    if (chs.length > 3) bad += 1;
    out.push(`| ${yy}년 | ${chs.join(", ") || "-"} | ${chs.length > 3 ? "✗ 4개 장 이상" : "✓"} |`);
  }
  out.push("");
  // ④ 장면
  out.push("### ④ 장면 예시 배정", "", "| 장면 | 주인 장 | 재료에 들어간 잡 | 판정 |", "| --- | --- | --- | --- |");
  for (const [ch, scenes] of Object.entries(SCENE_OWNERS)) {
    for (const sc of scenes ?? []) {
      // 장면 문구는 "이 장에서 쓸 수 있는 장면:" 줄과 "다른 장이 쓰는 장면" 금지 줄에 모두 나오므로, 쓸 수 있는 장면 줄에서만 센다
      const jobs = SECTION_JOBS.filter((j) => (mats[j.jobId].split("\n").find((l) => l.startsWith("[장면 예시 배정] 이 장에서 쓸 수 있는 장면:")) ?? "").split(". 다른 장이")[0].includes(sc)).map((j) => j.jobId);
      const ownerJobs = SECTION_JOBS.filter((j) => (JOB_CHAPTERS[j.jobId] ?? []).includes(ch as never)).map((j) => j.jobId);
      const stray = jobs.filter((j) => !ownerJobs.includes(j));
      if (stray.length) bad += 1;
      out.push(`| ${sc} | ${ch} | ${jobs.join(", ") || "-"} | ${stray.length ? `✗ ${stray.join(", ")}` : "✓"} |`);
    }
  }
  out.push("");
}
out.push(`## 합계`, `- 겹침 ${bad}건 ${bad === 0 ? "(모두 통과)" : "(위 ✗ 확인)"}`);
const d = new Date(Date.now() + 9 * 3600 * 1000);
const p = (n: number) => String(n).padStart(2, "0");
const file = path.join(ROOT, "docs", "compare", `allocation-${d.getUTCFullYear()}-${p(d.getUTCMonth() + 1)}-${p(d.getUTCDate())}-${p(d.getUTCHours())}${p(d.getUTCMinutes())}.md`);
fs.writeFileSync(file, out.join("\n"), "utf8");
console.log(`저장: ${path.relative(ROOT, file)} · 겹침 ${bad}건`);
