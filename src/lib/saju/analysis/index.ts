/**
 * 해석 엔진 진입점. 원국 8글자(지장간 포함)와 운이 원국과 맺는 관계를 계산한다. AI 호출 0회.
 */
import { analyzeGyeok, analyzeStrength, buildPositions } from "./core";
import { daeunAtYear, effectOf, makeContext, pastYearEvidence, scanPastYears } from "./luck";
import { findRelations, relationEvidence } from "./relations";
import { findSinsal, sinsalEvidence } from "./sinsal";
import { buildFacets, detectStructures } from "./structures";
import { baseItems } from "./relations";
import type { AnalysisInput, ChartAnalysis, Evidence, LuckEffect } from "./types";
import { TEN_GOD_EASY, yearGanzhi, type ChapterId } from "./tables";
import type { ChartFacts } from "../compute";

export * from "./types";
export * from "./tables";
export { effectOf, scoreYear, scanPastYears, W as MONTH_SCORE_WEIGHTS } from "./luck";

/** ChartFacts → 엔진 입력 */
export function inputFromChart(chart: ChartFacts): AnalysisInput {
  const p = chart.pillars;
  const asOfYear = Number(chart.asOf.slice(0, 4));
  return {
    gender: chart.gender,
    pillars: {
      year: { stem: p.year.stem, branch: p.year.branch },
      month: { stem: p.month.stem, branch: p.month.branch },
      day: { stem: p.day.stem, branch: p.day.branch },
      hour: p.hour ? { stem: p.hour.stem, branch: p.hour.branch } : null,
    },
    reviewYear: chart.yearRoles.review,
    mainYear: chart.yearRoles.main,
    birthYear: asOfYear - chart.age,
    daewoon: chart.daewoon.map((d) => ({
      stem: d.stem,
      branch: d.branch,
      startYear: d.startDate ? Number(d.startDate.slice(0, 4)) : d.startYear,
      startAge: d.startAge,
    })),
    currentDaewoonIndex: chart.currentDaewoonIndex,
    monthly: chart.monthly.map((m) => ({ ym: m.ym, stem: m.stem, branch: m.branch })),
  };
}

const CHAPTERS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

const josaOf = (w: string, a: string, b: string): string => {
  const c = w.charCodeAt(w.length - 1);
  return w + (c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 !== 0 ? a : b);
};

function luckEvidence(e: LuckEffect, extra: { key: string; chapters: ChapterId[]; head: string; strength: 1 | 2 | 3; maxReasons?: number }): Evidence {
  const gods = `${josaOf(TEN_GOD_EASY[e.stemGod], "이", "가")} 겉으로, ${josaOf(TEN_GOD_EASY[e.branchGod], "이", "가")} 속으로 들어와.`;
  const reasons = e.reasons.slice(0, extra.maxReasons ?? 6).map((r) => (/[.!?]$/.test(r) ? r : `${r}.`));
  return {
    key: extra.key,
    kind: "luck",
    where: e.palaces,
    plain: `${extra.head} ${gods} ${reasons.join(" ")}`.trim(),
    chapters: extra.chapters,
    strength: extra.strength,
    keywords: [extra.head.split(" ")[0]],
    chars: [e.stem, e.branch],
  };
}

export function analyzeChart(input: AnalysisInput): ChartAnalysis {
  const positions = buildPositions(input);
  const strength = analyzeStrength(input, positions);
  const gyeok = analyzeGyeok(input, positions);
  const rels = findRelations(baseItems(positions));
  const relEv = relationEvidence(rels);
  const hits = findSinsal(positions);
  const sinsalEv = sinsalEvidence(hits);
  const structures = detectStructures(positions, strength);
  const facets = buildFacets(input, positions, strength, rels);
  const ctx = makeContext(input, positions, strength);

  // 대운 전부
  const daeun = (input.daewoon ?? []).map((d, i) => ({
    ...effectOf(ctx, "daeun", `daeun:${i}`, d.stem, d.branch, null),
    startYear: d.startYear,
    index: i,
  }));
  // 세운: 과거 15년 + 리포트 2년
  const seun: LuckEffect[] = [];
  for (let y = input.reviewYear - 15; y <= input.mainYear; y++) {
    const gz = yearGanzhi(y);
    seun.push(effectOf(ctx, "seun", `seun:${y}`, gz.stem, gz.branch, daeunAtYear(input, y)));
  }
  // 월운: 리포트 2년 × 12개월
  const wolun: LuckEffect[] = (input.monthly ?? []).map((m) => {
    const y = Number(m.ym.slice(0, 4));
    return effectOf(ctx, "wolun", `wolun:${m.ym}`, m.stem, m.branch, daeunAtYear(input, y));
  });
  const pastScan = scanPastYears(ctx);
  const pastYears = pastYearEvidence(pastScan);

  // 운 근거 항목
  const luckEv: Evidence[] = [];
  daeun.forEach((d) => {
    const age = input.daewoon?.[d.index].startAge;
    luckEv.push(
      luckEvidence(d, {
        key: `daeun:${d.index}`,
        chapters: ["daewoon"],
        head: `${age != null ? `${age}세 무렵` : `${d.startYear}년`}부터 10년 대운은`,
        strength: d.index === (input.currentDaewoonIndex ?? -1) ? 3 : 2,
      }),
    );
  });
  for (const e of seun.filter((s) => Number(s.id.slice(5)) >= input.reviewYear)) {
    const y = Number(e.id.slice(5));
    luckEv.push(luckEvidence(e, { key: e.id, chapters: ["threeYears", "futureLetters"], head: `${y}년은`, strength: 3 }));
  }
  for (const e of wolun) {
    if (e.raw >= 11 || e.raw <= 6) {
      luckEv.push(luckEvidence(e, { key: e.id, chapters: ["threeYears"], head: `${e.id.slice(6, 10)}년 ${Number(e.id.slice(11))}월은`, strength: e.raw >= 12 || e.raw <= 5 ? 2 : 1, maxReasons: 3 }));
    }
  }

  const all: Evidence[] = [gyeok.evidence, ...structures, ...relEv, ...sinsalEv, ...facets, ...pastYears, ...luckEv];
  const evidenceIndex: Record<string, Evidence> = {};
  for (const e of all) evidenceIndex[e.key] = e;

  // 첫마디: 가장 강한 근거 3개(종류당 최대 2개) + 과거 연도 1개
  const introPool = [gyeok.evidence, ...structures, ...relEv, ...sinsalEv, ...facets.filter((f) => f.kind !== "palace" && f.kind !== "element")]
    .filter((e) => e.strength >= 2)
    .sort((a, b) => b.strength - a.strength);
  const perKind: Record<string, number> = {};
  const introPick: Evidence[] = [];
  for (const e of introPool) {
    if (introPick.length >= 3) break;
    if ((perKind[e.kind] ?? 0) >= 2) continue;
    perKind[e.kind] = (perKind[e.kind] ?? 0) + 1;
    introPick.push(e);
  }

  const chapterPlan = Object.fromEntries(CHAPTERS.map((c) => [c, [] as string[]])) as Record<ChapterId, string[]>;
  for (const e of all) for (const c of e.chapters) chapterPlan[c].push(e.key);
  for (const e of introPick) if (!chapterPlan.intro.includes(e.key)) chapterPlan.intro.push(e.key);

  return {
    input,
    positions,
    strength,
    gyeok,
    structures,
    relations: { rels, evidence: relEv },
    sinsal: { hits, evidence: sinsalEv },
    facets,
    daeun,
    seun,
    wolun,
    pastScan,
    pastYears,
    chapterPlan,
    evidenceIndex,
  };
}
