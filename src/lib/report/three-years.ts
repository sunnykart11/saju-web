/**
 * 복기·신년운(threeYears)은 JSON(structured output)으로 받는다.
 * AI는 문단과 월별 본문만 쓰고, 제목·달 이름·별점·월 근거 줄·두 해 요약 목록은 코드가 조립한다.
 */
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { sectionTitle } from "../saju/preview";
import {
  buildYearSummaryBlock,
  mainYearMonthYms,
  monthEvidenceLine,
  monthHeadingLine,
} from "./facts";

export type ThreeYearsPart = { text: string; evidence: string; advice: string };

export type ThreeYearsData = {
  oneLine: string;
  review: ThreeYearsPart;
  reviewHeavy: ThreeYearsPart;
  main: ThreeYearsPart;
  months: { ym: string; text: string }[];
  monthsAdvice: string;
  summary: ThreeYearsPart;
};

const PART_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["text", "evidence", "advice"],
  properties: {
    text: { type: "string", description: "본문 문단들. 문단 사이는 빈 줄. 제목·마크다운 표·📜·✅ 금지" },
    evidence: { type: "string", description: "명식 근거 한 줄. '📜 근거:' 접두어 없이 내용만. 십신 이름·오행 한자 금지" },
    advice: { type: "string", description: "실천 조언 1~2문장. '✅ 아씨의 한마디:' 접두어 없이 내용만" },
  },
} as const;

export const THREE_YEARS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["oneLine", "review", "reviewHeavy", "main", "months", "monthsAdvice", "summary"],
  properties: {
    oneLine: { type: "string", description: "한 줄 요약. 80자 이내" },
    review: PART_SCHEMA,
    reviewHeavy: PART_SCHEMA,
    main: PART_SCHEMA,
    months: {
      type: "array",
      description: "신년 열두 달 본문. 1월부터 12월까지 정확히 12개",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["ym", "text"],
        properties: {
          ym: { type: "string", description: "YYYY-MM" },
          text: { type: "string", description: "그 달 풀이 2~3문장. 제목·달 이름 줄·별점·📜 근거 금지" },
        },
      },
    },
    monthsAdvice: { type: "string", description: "열두 달 마무리 조언 1~2문장" },
    summary: PART_SCHEMA,
  },
} as const;

export type ThreeYearsValidation =
  | { ok: true; value: ThreeYearsData }
  | { ok: false; reason: string };

function str(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

function part(raw: unknown, name: string): ThreeYearsPart | string {
  if (!raw || typeof raw !== "object") return `${name} must be object`;
  const o = raw as Record<string, unknown>;
  const text = str(o.text);
  const evidence = str(o.evidence);
  const advice = str(o.advice);
  if (!text) return `${name}.text empty`;
  if (!evidence) return `${name}.evidence empty`;
  if (!advice) return `${name}.advice empty`;
  return { text, evidence, advice };
}

/** 신년 12개월이 정확히 한 번씩 있는지까지 확인한다 */
export function validateThreeYears(raw: unknown, expectedYms: readonly string[]): ThreeYearsValidation {
  if (!raw || typeof raw !== "object") return { ok: false, reason: "root must be object" };
  const o = raw as Record<string, unknown>;
  const oneLine = str(o.oneLine);
  if (!oneLine) return { ok: false, reason: "oneLine empty" };
  const parts: Record<string, ThreeYearsPart> = {};
  for (const k of ["review", "reviewHeavy", "main", "summary"] as const) {
    const p = part(o[k], k);
    if (typeof p === "string") return { ok: false, reason: p };
    parts[k] = p;
  }
  if (!Array.isArray(o.months)) return { ok: false, reason: "months must be array" };
  const byYm = new Map<string, string>();
  for (const m of o.months) {
    const mm = m as { ym?: unknown; text?: unknown };
    const ym = str(mm?.ym);
    const text = str(mm?.text);
    if (!ym || !text) return { ok: false, reason: "months item invalid" };
    if (byYm.has(ym)) return { ok: false, reason: `months duplicate ${ym}` };
    byYm.set(ym, text);
  }
  for (const ym of expectedYms) if (!byYm.has(ym)) return { ok: false, reason: `months missing ${ym}` };
  if (byYm.size !== expectedYms.length) return { ok: false, reason: "months has unexpected ym" };
  const monthsAdvice = str(o.monthsAdvice);
  if (!monthsAdvice) return { ok: false, reason: "monthsAdvice empty" };
  return {
    ok: true,
    value: {
      oneLine,
      review: parts.review,
      reviewHeavy: parts.reviewHeavy,
      main: parts.main,
      months: expectedYms.map((ym) => ({ ym, text: byYm.get(ym)! })),
      monthsAdvice,
      summary: parts.summary,
    },
  };
}

function partMd(p: ThreeYearsPart, withAdvice = true): string {
  return [p.text, "", `📜 근거: ${p.evidence}`, ...(withAdvice ? [`✅ 아씨의 한마디: ${p.advice}`] : [])].join("\n");
}

/** JSON → 최종 마크다운. 제목·달 이름·별점·월 근거는 코드가 만든다 */
export function assembleThreeYears(chart: ChartFacts, core: CoreInsight, d: ThreeYearsData): string {
  const main = chart.yearRoles.main;
  const monthBlocks = d.months.map((m) =>
    [monthHeadingLine(core, m.ym), m.text, "", monthEvidenceLine(chart, m.ym)].join("\n"),
  );
  return [
    `## ${sectionTitle("threeYears", main)}`,
    "",
    "### 한 줄로 보면",
    d.oneLine,
    "",
    "### 복기 한 해",
    partMd(d.review),
    "",
    "### 복기에서 특히 무거운 달",
    partMd(d.reviewHeavy),
    "",
    "### 신년 한 해",
    partMd(d.main),
    "",
    "### 신년 열두 달",
    monthBlocks.join("\n\n"),
    "",
    `✅ 아씨의 한마디: ${d.monthsAdvice}`,
    "",
    "### 두 해 한눈에",
    buildYearSummaryBlock(core),
    "",
    partMd(d.summary),
  ].join("\n");
}

/** 프롬프트용 JSON 작성 안내 (글자 수는 장 브리프와 같은 값) */
export function threeYearsJsonGuide(chart: ChartFacts): string {
  const yms = mainYearMonthYms(chart).join(", ");
  return [
    "[출력 형식 — JSON만. 스키마를 그대로 따른다]",
    "oneLine 60~100자. review(복기 한 해) text 350~500자, reviewHeavy(복기에서 특히 무거운 달) text 400~550자, main(신년 한 해) text 350~500자, summary(두 해 한눈에 해설) text 250~350자.",
    "각 part의 evidence는 명식 근거 한 줄(쉬운 말, 십신 이름·오행 한자 금지), advice는 실천 조언 1~2문장. '📜 근거:'·'✅ 아씨의 한마디:' 접두어는 코드가 붙인다.",
    `months는 정확히 12개, ym은 ${yms}. 각 text는 100~130자(2~3문장). 달 이름 줄·별점·📜 근거는 쓰지 마(코드가 제목·달 이름·별점·근거를 붙인다). 각 달 text에는 다른 달(예: 3월·5월)의 이름을 쓰지 마(그 달은 자기 줄에서만 말한다). 그 달의 달 이름은 사주 데이터의 월별 목록(조심할 달·쉬어 가는 달·다지기 달·좋은 달)과 같은 말로만 부를 수 있다.`,
    "monthsAdvice는 열두 달 전체 마무리 조언 1~2문장.",
    "복기는 '~였을 수 있어', 신년 미래 달은 '~하기 쉬워'/'~흐름이 강해'. 두 해 요약 표는 코드가 붙이니 summary.text는 그 표를 풀어 주는 해설만.",
  ].join("\n");
}
