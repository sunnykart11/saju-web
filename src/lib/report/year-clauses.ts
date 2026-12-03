/**
 * 분야 장이 말할 이후 연도의 평가문(코드 문장): 시기 배정표(buildTimingPlan)의 연도·방향과 futureYearLine에서 나온다.
 * 후처리(ensureYearClauses)와 감사(배정 연도 평가문 미포함)가 같은 문장을 쓴다.
 */
import type { ChapterId } from "../saju/analysis";
import type { FieldId } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import type { YearClause } from "../ai/code-fixes";
import { agePhraseOf, futureYearLine } from "./life-language";
import { JOB_CHAPTERS } from "./materials";
import { buildTimingPlan } from "./timing-plan";

const FIELD_OF: Partial<Record<ChapterId, FieldId>> = { money: "money", career: "work", health: "health", people: "people", love: "bond", marriage: "marriage" };

export function yearClausesForJob(chart: ChartFacts, jobId: string): YearClause[] {
  const plan = buildTimingPlan(chart);
  const firstMeet = chart.maritalStatus !== "married" && plan.marriage.meetYears.length ? Math.min(...plan.marriage.meetYears) : null;
  const out: YearClause[] = [];
  for (const ch of JOB_CHAPTERS[jobId] ?? []) {
    const f = FIELD_OF[ch];
    if (!f) continue;
    for (const y of plan.chapters[ch].futureYears) {
      if (ch === "marriage" && firstMeet != null && y < firstMeet) continue; // 만나기 전의 해는 따로 쓴다
      const line = futureYearLine(chart, y, f, plan.chapters[ch].futureNotes?.[y] ?? "good");
      const clause = line.replace(/^\d{4}년\([^)]*\):\s*/, "");
      if (clause) out.push({ year: y, clause, sentence: `${y}년(${agePhraseOf(chart, y)})에는 ${clause}.` });
    }
  }
  return out;
}
