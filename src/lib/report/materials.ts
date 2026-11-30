/**
 * 장별 근거 재료 — 해석 엔진(analysis)이 계산한 근거 중 그 장에 배정된 것만, 강도 순으로 프롬프트에 넘긴다.
 * 프롬프트는 이 문장의 '뜻'만 쓰게 하고(그대로 베끼면 감사 경고), 강도 3 근거가 본문에 반영되지 않으면 감사 치명이다.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId, Evidence } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { classifyQuestion, type QuestionType } from "./question-type";

/** 장(jobId) → 목차 id. 한 잡이 두 장을 쓰면 둘 다 */
export const JOB_CHAPTERS: Record<string, ChapterId[]> = {
  intro_letter: ["intro"],
  myeongsik: ["myeongsik"],
  daewoon: ["daewoon"],
  threeYears: ["threeYears"],
  money: ["money"],
  career: ["career"],
  love: ["love"],
  marriage: ["marriage"],
  health: ["health"],
  people_gaewoon: ["people", "gaewoon"],
  answer_futureLetters: ["answer", "futureLetters"],
};

/** 장마다 넘기는 근거 수 상한(입력 토큰·1회 비용을 약 1,000원 이하로 맞추기 위한 값) */
export const MATERIAL_CAPS: Record<ChapterId, number> = {
  intro: 4,
  myeongsik: 7,
  daewoon: 8,
  threeYears: 3,
  money: 5,
  career: 6,
  love: 4,
  marriage: 5,
  health: 5,
  people: 5,
  gaewoon: 3,
  answer: 4,
  futureLetters: 2,
};

const ANSWER_CHAPTER: Record<QuestionType, ChapterId | null> = {
  career: "career",
  money: "money",
  love: "love",
  marriage: "marriage",
  health: "health",
  family: "marriage",
  direction: null,
};

export type ChapterMaterial = { chapter: ChapterId; items: Evidence[] };

/** 대운·세운처럼 긴 문장은 앞 n문장만 넘긴다 */
export function firstSentences(text: string, n: number): string {
  return text.split(/(?<=[.!?])\s+/).slice(0, n).join(" ");
}

function byStrength(list: Evidence[]): Evidence[] {
  return list.map((e, i) => ({ e, i })).sort((a, b) => b.e.strength - a.e.strength || a.i - b.i).map((x) => x.e);
}

export function materialsForChapter(chart: ChartFacts, chapter: ChapterId): ChapterMaterial {
  const a = analysisOf(chart);
  const cap = MATERIAL_CAPS[chapter];
  let keys: string[];
  if (chapter === "answer") {
    const mapped = ANSWER_CHAPTER[classifyQuestion(chart.question, chart.concern)];
    const base = mapped ? a.chapterPlan[mapped] : a.chapterPlan.intro;
    keys = base.filter((k) => !k.startsWith("wolun:") && !k.startsWith("seun:"));
  } else if (chapter === "threeYears") {
    // 두 해 세운만. 열두 달은 별도 줄(monthLinesForPrompt)로 준다
    keys = a.chapterPlan.threeYears.filter((k) => k.startsWith("seun:"));
  } else {
    keys = a.chapterPlan[chapter];
  }
  let items = byStrength(keys.map((k) => a.evidenceIndex[k]));
  // 대운 장은 지금 대운부터(현재 대운 → 앞 → 지난 순) 말고 전체 흐름 순서를 지킨다
  if (chapter === "daewoon") {
    const daeun = items.filter((e) => e.key.startsWith("daeun:")).sort((x, y) => Number(x.key.slice(6)) - Number(y.key.slice(6)));
    const rest = items.filter((e) => !e.key.startsWith("daeun:"));
    items = [...rest, ...daeun];
    return { chapter, items: items.slice(0, cap + 4) };
  }
  return { chapter, items: items.slice(0, cap) };
}

export function materialsForJob(chart: ChartFacts, jobId: string): ChapterMaterial[] {
  return (JOB_CHAPTERS[jobId] ?? []).map((c) => materialsForChapter(chart, c));
}

const MONTH_LABEL: Record<string, string> = { 기회: "좋은 달", 재물: "좋은 달", 귀인: "좋은 달", 연애: "좋은 달", 다지기: "다지기 달", 휴식: "쉬어 가는 달", 주의: "조심할 달" };

/** 신년 열두 달: 달마다 코드가 정한 이름과 가장 센 이유 한 가지(없으면 이름만) */
export function monthLinesForPrompt(chart: ChartFacts): string[] {
  const a = analysisOf(chart);
  return a.wolun
    .filter((w) => w.id.slice(6).startsWith(`${chart.yearRoles.main}-`))
    .map((w) => {
      const ym = w.id.slice(6);
      const t = a.monthTags.find((x) => x.ym === ym)!;
      const reason = w.reasons[0] ? firstSentences(w.reasons[0], 2) : "";
      return `- ${ym} · ${MONTH_LABEL[t.tag]}${w.moving ? " · 움직임 큰 달" : ""}${reason ? ` — ${reason}` : ""}`;
    });
}

export const MATERIAL_RULES = [
  "[근거 재료 사용 규칙]",
  "- 모든 문단은 아래 근거 중 하나 이상을 딛고 선다. 근거에 없는 성격 묘사·덕담·누구에게나 맞는 말은 쓰지 않는다.",
  "- 강도 3 근거는 반드시 본문에서 풀어 쓴다(그 뜻이 본문에 나와야 한다). 강도 순서대로 비중을 둔다.",
  "- 근거 문장은 '뜻'으로만 쓴다. 문장을 그대로 베끼지 말고 네 말과 이 사람의 생활 장면(구체 장면 2개 이상)으로 풀어 써라. 근거 문장과 8어절 이상 똑같으면 안 된다.",
  "- 근거에 적힌 자리(어린 시절·일터·속마음·말년 자리)와 십신 이름 대신 쓴 쉬운 말('꾸준히 쌓는 돈' 등)을 그대로 따른다. 새 십신·구조를 지어내지 않는다.",
  "- 도화·역마·화개·천을귀인·문창귀인(양인·괴강은 근거에 있을 때만)은 근거 재료에 나온 것만 쓰고, 처음 나올 때 한 문장으로 쉽게 풀어 준다. 백호·공망은 쓰지 않는다.",
  "- 성격·성향은 현재형으로 자신 있게 쓰고, '~했을 수 있어'는 과거 연도 사건에만 쓴다. 과거 연도는 근거에 적힌 연도만, 단정 없이 '~했을 수 있어'로 쓴다.",
  "- 몸에 관한 말은 컨디션·생활 습관까지만. 앞으로의 수술·질병·사고는 예측하지 않는다. 과거는 '몸을 돌봐야 할 일이 생겼을 수 있어' 수준이다.",
].join("\n");

export function formatMaterialsForPrompt(chart: ChartFacts, jobId: string): string {
  const mats = materialsForJob(chart, jobId);
  const lines: string[] = [MATERIAL_RULES];
  for (const m of mats) {
    lines.push("", `[근거 재료 — ${m.chapter} · 강도 높은 순]`);
    m.items.forEach((e, i) => {
      const text = e.key.startsWith("seun:") || e.key.startsWith("wolun:") ? firstSentences(e.plain, 4) : e.plain;
      lines.push(`${i + 1}. (강도 ${e.strength}) ${text}`);
    });
    if (m.chapter === "threeYears") lines.push("", "[신년 열두 달 — 달 이름·별점은 코드가 붙인다. 각 달 풀이는 이 이유를 뜻으로 풀어 쓴다]", ...monthLinesForPrompt(chart));
  }
  return lines.join("\n");
}
