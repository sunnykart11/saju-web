/**
 * 해석 엔진 진입점. 원국 8글자(지장간 포함)와 운이 원국과 맺는 관계를 계산한다. AI 호출 0회.
 */
import { analyzeGyeok, analyzeStrength, buildPositions } from "./core";
import { daeunAtYear, daeunSentences, effectOf, makeContext, pastYearEvidence, relCtxOf, scanPastYears } from "./luck";
import { annotateRels, baseItems, findRelations, relationEvidence } from "./relations";
import { findSinsal, sinsalEvidence } from "./sinsal";
import { buildFacets, detectStructures } from "./structures";
import { assignMonthTags } from "./month-tags";
import { fieldScoresOf, makeFieldCtx, yearRow, type YearFieldRow } from "./fields";
import type { AnalysisInput, ChartAnalysis, Evidence, LuckEffect } from "./types";
import { monthGanzhi, yearGanzhi, type ChapterId } from "./tables";
import type { ChartFacts } from "../compute";

export * from "./types";
export * from "./tables";
export { effectOf, scoreYear, scanPastYears, W as MONTH_SCORE_WEIGHTS } from "./luck";
export { assignMonthTags, starForTag } from "./month-tags";
export * from "./fields";

/** 리포트에 쓰는 대운 칸 수(8세~78세 무렵) */
export const DAEUN_USED = 8;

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
      startMonth: d.startDate ? Number(d.startDate.slice(5, 7)) : undefined,
    })),
    currentDaewoonIndex: chart.currentDaewoonIndex,
    monthly: chart.monthly.map((m) => ({ ym: m.ym, stem: m.stem, branch: m.branch })),
    married: chart.maritalStatus === "married",
  };
}

/** 신년 다음 해부터 더 계산하는 해 수 */
export const FUTURE_YEARS = 3;

const CHAPTERS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

function luckEvidence(e: LuckEffect, extra: { key: string; chapters: ChapterId[]; head: string; strength: 1 | 2 | 3; sentences?: string[]; moving?: boolean }): Evidence {
  const parts = [extra.head, ...(extra.moving ? ["변화와 움직임이 큰 달이야."] : []), ...(extra.sentences ?? e.reasons)];
  return {
    key: extra.key,
    kind: "luck",
    where: e.palaces,
    plain: parts.join(" ").trim(),
    chapters: extra.chapters,
    strength: extra.strength,
    keywords: [extra.head.split(" ")[0].replace(/(은|는)$/, "").replace(/무렵$/, "")],
    chars: [e.stem, e.branch],
  };
}

export function analyzeChart(input0: AnalysisInput): ChartAnalysis {
  // 월운 입력이 없으면 리포트 2년의 월건을 만든다
  const input: AnalysisInput = input0.monthly
    ? input0
    : {
        ...input0,
        monthly: [input0.reviewYear, input0.mainYear].flatMap((y) =>
          Array.from({ length: 12 }, (_, i) => ({ ym: `${y}-${String(i + 1).padStart(2, "0")}`, ...monthGanzhi(y, i + 1) })),
        ),
      };
  const positions = buildPositions(input);
  const strength = analyzeStrength(input, positions);
  const gyeok = analyzeGyeok(input, positions);
  const ctx = makeContext(input, positions, strength);
  const rc = relCtxOf(ctx);
  const rels = annotateRels(findRelations(baseItems(positions)), rc);
  const relEv = relationEvidence(rels, rc);
  const hits = findSinsal(positions);
  const sinsalEv = sinsalEvidence(hits);
  const structures = detectStructures(positions, strength);
  const facets = buildFacets(input, positions, strength, rels);

  // 대운: 앞 8개만(8세~78세 무렵)
  const daeun = (input.daewoon ?? []).slice(0, DAEUN_USED).map((d, i) => ({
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
  // 분야별 점수: 리포트 2년 + 이후 3년(세운), 월운 24개월
  const fc = makeFieldCtx(ctx);
  const years: YearFieldRow[] = [];
  for (let y = input.reviewYear; y <= input.mainYear + (input.futureYears ?? FUTURE_YEARS); y++) {
    const gz = yearGanzhi(y);
    const e = y <= input.mainYear ? seun.find((s) => s.id === `seun:${y}`)! : effectOf(ctx, "seun", `seun:${y}`, gz.stem, gz.branch, daeunAtYear(input, y));
    years.push(yearRow(fc, e, y));
  }
  const monthFields = wolun.map((w) => ({ ym: w.id.slice(6), scores: fieldScoresOf(fc, w) }));
  const monthTags = assignMonthTags(
    wolun.map((w) => ({
      ym: w.id.slice(6),
      raw: w.raw,
      volatility: w.volatility,
      moving: w.moving,
      yongBound: w.relations.some((r) => (r.kind === "육합" || r.kind === "천간합") && r.judge?.bound === "용신"),
    })),
  );
  const pastScan = scanPastYears(ctx);
  const pastYears = pastYearEvidence(pastScan);

  // 운 근거 항목
  const luckEv: Evidence[] = [];
  const cur = input.currentDaewoonIndex ?? -1;
  daeun.forEach((d) => {
    const age = input.daewoon?.[d.index].startAge;
    // 지금·다음 대운은 2~3문장, 지난 대운과 48세 이후 대운은 1문장, 그 사이는 2문장
    const all2 = daeunSentences(ctx, d, d.index === cur);
    const long = d.index === cur || d.index === cur + 1;
    const short = d.index < cur || (age != null && age >= 48);
    const sentences = long ? all2 : short ? all2.slice(0, 1) : all2.map((t, i) => (i === 1 ? t.split(/(?<=[.!?])\s+/)[0] : t));
    luckEv.push(
      luckEvidence(d, {
        key: `daeun:${d.index}`,
        chapters: ["daewoon"],
        // 대운 시작은 나이 없이 연월로 말한다(본문 나이는 연도별 나이 한 함수에서만 가져온다)
        head: `${d.startYear}년${input.daewoon?.[d.index].startMonth ? ` ${input.daewoon[d.index].startMonth}월` : ""}부터 10년 대운은`,
        strength: d.index === cur ? 3 : 2,
        sentences,
      }),
    );
  });
  for (const e of seun.filter((s) => Number(s.id.slice(5)) >= input.reviewYear)) {
    const y = Number(e.id.slice(5));
    luckEv.push(luckEvidence(e, { key: e.id, chapters: ["threeYears", "futureLetters"], head: `${y}년은`, strength: 3 }));
  }
  for (const e of wolun) {
    const row = monthTags.find((r) => r.ym === e.id.slice(6))!;
    if (row.tag === "기회" || row.tag === "재물" || row.tag === "주의" || e.moving) {
      luckEv.push(
        luckEvidence(e, {
          key: e.id,
          chapters: ["threeYears"],
          head: `${e.id.slice(6, 10)}년 ${Number(e.id.slice(11))}월은`,
          strength: row.tag === "주의" || e.moving ? 2 : 1,
          moving: e.moving,
        }),
      );
    }
  }

  let all: Evidence[] = [gyeok.evidence, ...structures, ...relEv, ...sinsalEv, ...facets, ...pastYears, ...luckEv];

  // 첫마디: 가장 강한 근거 3개(종류당 최대 2개, 이미 장이 2개인 근거는 제외) + 과거 연도 1개
  const introPool = all
    .filter(
      (e) =>
        e.chapters.length === 1 &&
        e.strength >= 2 &&
        !["luck", "pastYear", "element", "palace"].includes(e.kind) &&
        !["yongshin", "heesin", "gisin"].includes(e.key),
    )
    .sort((a, b) => b.strength - a.strength);
  const perKind: Record<string, number> = {};
  const introKeys = new Set<string>();
  for (const e of introPool) {
    if (introKeys.size >= 3) break;
    if ((perKind[e.kind] ?? 0) >= 2) continue;
    perKind[e.kind] = (perKind[e.kind] ?? 0) + 1;
    introKeys.add(e.key);
  }
  all = all.map((e) => (introKeys.has(e.key) ? { ...e, chapters: [...e.chapters, "intro" as ChapterId] } : e));

  const evidenceIndex: Record<string, Evidence> = {};
  for (const e of all) evidenceIndex[e.key] = e;
  const chapterPlan = Object.fromEntries(CHAPTERS.map((c) => [c, [] as string[]])) as Record<ChapterId, string[]>;
  const assistPlan = Object.fromEntries(CHAPTERS.map((c) => [c, [] as string[]])) as Record<ChapterId, string[]>;
  for (const e of all) {
    for (const c of e.chapters) chapterPlan[c].push(e.key);
    for (const c of e.assist ?? []) assistPlan[c].push(e.key);
  }

  return {
    input,
    positions,
    strength,
    gyeok: { ...gyeok, evidence: evidenceIndex.gyeok ?? gyeok.evidence },
    structures: structures.map((s) => evidenceIndex[s.key] ?? s),
    relations: { rels, evidence: relEv.map((e) => evidenceIndex[e.key] ?? e) },
    sinsal: { hits, evidence: sinsalEv.map((e) => evidenceIndex[e.key] ?? e) },
    facets: facets.map((f) => evidenceIndex[f.key] ?? f),
    daeun,
    seun,
    wolun,
    pastScan,
    pastYears: pastYears.map((e) => evidenceIndex[e.key] ?? e),
    chapterPlan,
    assistPlan,
    monthTags,
    evidenceIndex,
    years,
    monthFields,
  };
}
