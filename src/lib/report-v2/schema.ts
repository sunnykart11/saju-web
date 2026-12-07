/**
 * 리포트 JSON 스키마(구조화 출력으로 강제) + 받은 JSON의 최소 점검.
 * 장·소제목은 outline.ts가 정한다. 문장 내용은 점검하지 않는다(형식만).
 */
import type { ChartFacts } from "../saju/compute";
import { chapterSpecs, INTRO_CHARS, LETTER_CHARS, type ChapterSpec } from "./outline";
import { MONTH_LABELS, type ReportContent } from "./types";

type JsonSchema = Record<string, unknown>;

const str = (description: string): JsonSchema => ({ type: "string", description });
const strArr = (description: string): JsonSchema => ({ type: "array", items: { type: "string" }, description });
const obj = (properties: Record<string, JsonSchema>, description?: string): JsonSchema => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
  ...(description ? { description } : {}),
});

/** 장 하나의 안내(소제목 순서·분량·맡는 내용). 문법 크기를 줄이려고 장 모양은 $defs 하나로 두고 장별 안내는 설명에만 적는다 */
function chapterGuide(spec: ChapterSpec): string {
  const each = Math.round(spec.chars / (spec.headings.length + 1) / 10) * 10;
  const extra = [spec.oneLine ? "oneLine은 '한 줄로 보면' 결론 한 문장" : "oneLine은 빈 문자열", spec.evidence ? "evidence는 근거 한 줄" : "evidence는 빈 문자열"].join(", ");
  return `${spec.guide} 장 전체 약 ${spec.chars}자. sections는 소제목 ${spec.headings.length}개를 이 순서 그대로(${spec.headings.map((h) => `'${h}'`).join(" → ")}), 소제목마다 약 ${each}자. ${extra}.`;
}

/**
 * 구조화 출력 스키마. 소제목마다 키를 두거나 장마다 모양을 따로 두면 API가 "문법이 너무 크다"(400)로 거절해서,
 * 모든 장을 같은 모양(#/$defs/chapter)으로 받고 장별 소제목 순서는 설명으로 알려 준다.
 */
export function buildReportSchema(chart: ChartFacts): JsonSchema {
  const chapterRef = (spec: ChapterSpec): JsonSchema => ({ $ref: "#/$defs/chapter", description: chapterGuide(spec) });
  const props: Record<string, JsonSchema> = {
    oneLine: str("표지에 올릴 이 사람의 한 줄(40자 안팎)"),
    keywords: strArr("이 사람을 나타내는 핵심 단어 3개"),
    intro: obj({ paragraphs: strArr(`첫마디: 주어진 앞부분 바로 뒤에 이어질 문단들(약 ${INTRO_CHARS}자, 3~5문단). 마지막 문장은 사주를 하나씩 풀어 보겠다는 말`) }),
  };
  for (const spec of chapterSpecs(chart)) props[spec.key] = chapterRef(spec);
  props.daewoonLabels = { type: "array", description: "대운표의 번호마다 짧은 이름(10자 안팎)", items: obj({ index: { type: "integer", description: "대운 번호(1부터)" }, label: str("짧은 이름") }) };
  props.months = {
    type: "array",
    description: "신년 1월~12월 12개 모두: 달 이름·별점(1~5)·풀이 2~3문장. 결제일 이전 달은 돌아보는 말로만",
    items: obj({ month: { type: "integer" }, tag: { type: "string", enum: [...MONTH_LABELS] }, stars: { type: "integer" }, body: { type: "string" } }),
  };
  props.twoYears = { type: "array", description: "복기 해와 신년 두 해의 짧은 라벨(예: '일 열림 · 돈 조심')과 별점(1~5)", items: obj({ year: { type: "integer" }, label: { type: "string" }, stars: { type: "integer" } }) };
  props.answerOpening = str("질문 장 첫머리: 질문(없으면 고민 분야) 상황을 쉬운 말로 짚는 1~2문장");
  props.futureLetter = obj({ paragraphs: strArr(`${chart.yearRoles.main}년 12월 31일의 내가 지금의 나에게 쓰는 편지(약 ${LETTER_CHARS}자)`) });
  return {
    ...obj(props),
    $defs: {
      chapter: obj({
        oneLine: { type: "string" },
        sections: { type: "array", items: obj({ heading: { type: "string" }, paragraphs: { type: "array", items: { type: "string" } } }) },
        evidence: { type: "string" },
        advice: { type: "string", description: "아씨의 한마디: 이 장에서만 줄 수 있는 한 문장" },
      }),
    },
  };
}

/** 화면에 끼워 넣을 수 없는 형식 문제만 잡는다(문장 내용은 보지 않는다) */
export function validateContent(chart: ChartFacts, c: unknown): string[] {
  const issues: string[] = [];
  const r = c as Partial<ReportContent> | null;
  if (!r || typeof r !== "object") return ["not an object"];
  if (typeof r.oneLine !== "string") issues.push("oneLine");
  if (!Array.isArray(r.intro?.paragraphs) || r.intro.paragraphs.length === 0) issues.push("intro");
  if (!Array.isArray(r.futureLetter?.paragraphs) || r.futureLetter.paragraphs.length === 0) issues.push("futureLetter");
  for (const spec of chapterSpecs(chart)) {
    const ch = r[spec.key] as { sections?: { heading?: unknown; paragraphs?: unknown }[] } | undefined;
    if (!ch || !Array.isArray(ch.sections) || ch.sections.length === 0 || ch.sections.some((x) => !Array.isArray(x?.paragraphs))) issues.push(spec.key);
  }
  const months = r.months;
  const got = new Set((months ?? []).map((m) => m.month));
  if (!Array.isArray(months) || got.size !== 12 || [...got].some((m) => m < 1 || m > 12)) issues.push("months(12)");
  return issues;
}
