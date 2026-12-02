/**
 * 복기·신년운(threeYears)은 JSON(structured output)으로 받는다.
 * AI는 문단과 월별 본문만 쓰고, 제목·달 이름·별점·월 근거 줄·두 해 요약 목록은 코드가 조립한다.
 */
import { toBanmal } from "./banmal";
import { replaceRelativeYearsWithBase } from "../ai/postprocess";
import type { CoreInsight } from "../ai/types";
import type { ChartFacts } from "../saju/compute";
import { sectionTitle } from "../saju/preview";
import {
  buildYearSummaryBlock,
  mainYearMonthYms,
  monthHeadingLine,
} from "./facts";
import { agePhraseOf } from "./life-language";
import { pastYmsOf } from "../saju/month-scores";
import { fieldLabel } from "../saju/analysis/fields";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { findLowestEnergyMonth } from "../saju/preview";

/** evidence는 코드가 만든다(AI가 써도 덮어쓴다) */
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
  required: ["text", "advice"],
  properties: {
    text: { type: "string", description: "본문 문단들. 문단 사이는 빈 줄. 제목·마크다운 표·📜·✅ 금지" },
    evidence: { type: "string", description: "쓰지 않아도 된다(근거 줄은 코드가 붙인다)" },
    advice: { type: "string", description: "실천 조언 1~2문장. '✅ 아씨의 한마디:' 접두어 없이 내용만" },
  },
} as const;

export const THREE_YEARS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["oneLine", "review", "reviewHeavy", "main", "months", "monthsAdvice", "summary"],
  properties: {
    oneLine: { type: "string", description: "한 줄 요약. 80자 이내. 반말 해체(~야/~해)로 끝내고 ~다로 끝내지 않는다" },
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
          text: { type: "string", description: "그 달 풀이 정확히 두 문장: ① 이 달에 일어나는 일 ② 할 일과 피할 일. 제목·달 이름 줄·별점·📜 근거 금지" },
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
  const evidence = str(o.evidence) ?? "";
  const advice = str(o.advice);
  if (!text) return `${name}.text empty`;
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
      oneLine: toBanmal(oneLine),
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

/** 근거 줄은 코드가 생활 언어로 만든다(간지 한자 + 대표 분야). 내부 표현·오행·자리 이름이 들어갈 수 없다 */
export function yearEvidenceLine(chart: ChartFacts, year: number): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  const eff = a.seun.find((s) => s.id === `seun:${year}`);
  if (!row || !eff) return "";
  const married = chart.maritalStatus === "married";
  const fields = row.top.map((f) => fieldLabel(f, married)).join("·");
  const note = row.verdict === "주의" ? "조심하며 다지는 해" : row.verdict === "기회" ? "기회가 열리는 해" : "차분히 이어지는 해";
  return `${year}년 ${eff.stem}${eff.branch}년(${agePhraseOf(chart, year)}) — ${fields} 쪽이 두드러지고 ${note}`;
}

export function heavyMonthEvidenceLine(chart: ChartFacts): string {
  const m = findLowestEnergyMonth(chart);
  const a = analysisOf(chart);
  const ym = `${chart.yearRoles.review}-${String(m).padStart(2, "0")}`;
  const w = a.wolun.find((x) => x.id === `wolun:${ym}`);
  return `${chart.yearRoles.review}년 ${m}월${w ? ` ${w.stem}${w.branch}월` : ""} — 그해 안에서 기운이 가장 가라앉는 달`;
}

/** 두 해 한눈에 해설의 근거 줄 */
export function summaryEvidenceLine(chart: ChartFacts): string {
  return `${yearEvidenceLine(chart, chart.yearRoles.review)} · ${yearEvidenceLine(chart, chart.yearRoles.main)}`;
}

const MONTH_FILLER: Record<string, string> = {
  "좋은 달": "이 달의 흐름을 믿고 미뤄 둔 일 하나를 먼저 움직여 봐.",
  "다지기 달": "새로 벌이기보다 하던 일의 기반을 하나 더 단단히 해 둬.",
  "조심할 달": "큰 결정은 한 걸음 미루고 말과 서명을 한 번 더 확인해.",
  "쉬어 가는 달": "무리하지 않고 쉬는 시간을 일정에 먼저 넣어 둬.",
};

/**
 * 달 풀이는 최소 2문장이다. 모델이 1문장만 줬을 때는 재호출 없이 달 이름(코드가 정한 태그)에 맞는 한 문장을 덧붙인다.
 */
export function ensureTwoSentences(text: string, monthLabel: string): string {
  const n = (text.match(/[^.!?。…]+[.!?。…]+/g) ?? []).length;
  if (n >= 2) return text;
  const filler = MONTH_FILLER[monthLabel];
  return filler ? `${text.trim()} ${filler}` : text;
}

/** 앞에서 n문장만 남긴다(달 풀이는 두 문장) */
export function limitSentences(text: string, n: number): string {
  const sents = text.match(/[^.!?。…]+[.!?。…]+/g);
  if (!sents || sents.length <= n) return text;
  return sents.slice(0, n).join("").trim();
}

/** 아직 오지 않은 달에 "지금은"이라 쓰면 "이 달은"으로 바꾼다(미래 달에 현재형 시점 표현 금지) */
export function fixFutureNow(text: string, ym: string, asOfYm: string): string {
  if (ym <= asOfYm) return text;
  return text.replace(/지금(?=[은는이가도을를의]|\s)/g, "이 달");
}

/** JSON → 최종 마크다운. 제목·달 이름·별점·월 근거는 코드가 만든다 */
export function assembleThreeYears(chart: ChartFacts, core: CoreInsight, d0: ThreeYearsData): string {
  const main = chart.yearRoles.main;
  // 필드마다 "올해"의 기준 연도가 다르다: 복기 필드 = 복기 해, 신년·열두 달 필드 = 신년 해
  const rev = (t: string) => replaceRelativeYearsWithBase(t, chart.yearRoles.review);
  const mainFix = (t: string) => replaceRelativeYearsWithBase(t, main);
  const d: ThreeYearsData = {
    ...d0,
    review: { ...d0.review, text: rev(d0.review.text), advice: rev(d0.review.advice) },
    reviewHeavy: { ...d0.reviewHeavy, text: rev(d0.reviewHeavy.text), advice: rev(d0.reviewHeavy.advice) },
    main: { ...d0.main, text: mainFix(d0.main.text), advice: mainFix(d0.main.advice) },
    months: d0.months.map((m) => ({ ...m, text: mainFix(m.text) })),
    monthsAdvice: mainFix(d0.monthsAdvice),
  };
  const asOfYm = chart.asOf.slice(0, 7);
  d.review.evidence = yearEvidenceLine(chart, chart.yearRoles.review);
  d.reviewHeavy.evidence = heavyMonthEvidenceLine(chart);
  d.main.evidence = yearEvidenceLine(chart, main);
  d.summary.evidence = summaryEvidenceLine(chart);
  const past = new Set(pastYmsOf(chart));
  const monthBlocks = d.months.map((m) =>
    // 결제일 이전 달은 지난 달로 한 문장만(할 일 추천 없음), 이후 달은 두 문장
    [monthHeadingLine(core, m.ym), past.has(m.ym) ? limitSentences(m.text, 1) : limitSentences(fixFutureNow(m.text, m.ym, asOfYm), 2)].join("\n"),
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
  const pastList = pastYmsOf(chart).filter((ym) => ym.startsWith(String(chart.yearRoles.main) + "-"));
  const pastNote = pastList.length
    ? `결제일 이전 달(${pastList.join(", ")})은 이미 지난 달이다. 그 달의 text는 **한 문장만**, 재료의 '일어나는 일'을 과거형(~였을 거야·~했을 거야)으로 쓰고, 할 일·권유·미래형(~해 봐·~하는 달이야·~가 들어와)은 쓰지 마라. 아래 '두 문장' 규칙은 결제일 이후 달에만 적용한다. `
    : "";
  return [
    "[출력 형식 — JSON만. 스키마를 그대로 따른다]",
    "oneLine 60~100자. review(복기 한 해) text 350~500자, reviewHeavy(복기에서 특히 무거운 달) text 400~550자, main(신년 한 해) text 350~500자, summary(두 해 한눈에 해설) text 250~350자.",
    "각 part의 advice는 실천 조언 1~2문장. evidence는 쓰지 마라(📜 근거 줄은 코드가 붙인다). '✅ 아씨의 한마디:' 접두어도 코드가 붙인다.",
    "복기·신년 한 해, 무거운 달, 두 해 한눈에는 오행 이름(물·불·쇠·나무·흙 기운)·'어린 시절·일터·속마음·말년 자리' 같은 자리 이름·십신 풀이 말(책임 기운·재주 기운·도움 기운·돈 기운) 대신 생활 말(일·돈·사람·몸·집·결정)로만 쓴다. 재료의 대표 분야와 기회·조심 판정을 이 사람의 생활 장면으로 풀어 쓴다.",
    `months는 정확히 12개, ym은 ${yms}. ${pastNote}각 text는 **정확히 두 문장**이다: ① 이 달에 일어나는 일(일·돈·사람·몸·결정 중 무엇이 어느 쪽으로 움직이는지) ② 할 일과 피할 일. 재료의 그 달 줄(일어나는 일 · 할 일·피할 일)의 뜻을 따른다. 달 이름 줄·별점은 쓰지 마라(코드가 제목·달 이름·별점을 붙이고, 열두 달에는 📜 근거 줄이 없다). 아직 오지 않은 달에는 "지금은"·"지금"을 쓰지 말고 "이 달은"으로 쓰되, 제목에 이미 있는 "이 달은 좋은 달이야."처럼 달 이름만 되풀이하는 문장은 쓰지 마. 각 달 text에는 다른 달(예: 3월·5월)의 이름을 쓰지 마. 열두 달 text에는 다음 말을 쓰지 마: 어린 시절, 말년, 자녀, '○○ 자리'(궁위 이름), 책임 기운·재주 기운·도움 기운·돈 기운·경쟁자, 물·불·쇠·나무·흙 기운, 비유·은유 표현(예: 물길·바람·얼어붙은·꽃이 피는). 가정·가까운 관계는 '집안·윗사람·바깥 평판(년주)', '직장·일(월주)', '가까운 관계·나 자신(일지)', '계획·결과·후배(시주)'처럼 지금의 생활 영역으로만 말한다.`,
    "monthsAdvice는 열두 달 전체 마무리 조언 1~2문장.",
    "복기는 '~였을 거야'처럼, 신년 달은 '~하는 달이야'/'~가 들어와'처럼 확신형으로. 두 해 요약 표는 코드가 붙이니 summary.text는 그 표를 풀어 주는 해설만. '결제 시점·결제일·결제한 지금' 대신 '지금·현재'라고 쓴다.",
  ].join("\n");
}

/**
 * 조립된 복기·신년운 마크다운의 열두 달 항목을 보정한다(저장본 재처리에도 쓴다):
 * 풀이가 1문장이면 달 이름에 맞는 한 문장을 덧붙이고, 아직 오지 않은 달의 "지금"은 "이 달"로 바꾼다.
 */
export function fixThreeYearsMonthBlocks(markdown: string, asOfYm: string, pastYms?: readonly string[]): string {
  const past = new Set(pastYms ?? []);
  const lines = markdown.split("\n");
  for (let i = 0; i < lines.length; i++) {
    const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·\s*([^·*]+?)\s*·/.exec(lines[i]);
    if (!h) continue;
    const ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`;
    const label = h[3].trim();
    // 풀이 줄: 제목 다음 첫 비어 있지 않은 줄 (📜·다음 제목 전까지)
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j >= lines.length || /^\s*(?:📜|\*\*|#)/.test(lines[j])) continue;
    // "이 달은 좋은 달이야."처럼 제목의 달 이름만 되풀이하는 첫 문장은 지운다(여러 달에서 같은 문장이 반복됨)
    // 신년 달 항목에서 조사 없이 동사구가 바로 오는 지난 연도("2026년 얻은")는 "올해"였던 것이므로 신년 해로 바로잡는다
    const mainYear = Number(h[1]);
    lines[j] = lines[j].replace(new RegExp(`${mainYear - 1}년(?=\\s+(?:서두르기보다|정리|점검|얻은|쌓|굳힌|지킨|옮긴|준비|시작|마무리|겪은|세운|내린|배운|벌인|맺은|이룬|이어|다진|정한))`, "g"), `${mainYear}년`);
    const stripped = lines[j].replace(/^\s*(?:이 달은|지금은)\s*(?:좋은|다지기|조심할|쉬어 가는)\s*달이야\.\s*/, "");
    lines[j] = past.has(ym) ? limitSentences(stripped || lines[j], 1) : fixFutureNow(ensureTwoSentences(stripped || lines[j], label), ym, asOfYm);
  }
  return lines.join("\n");
}
