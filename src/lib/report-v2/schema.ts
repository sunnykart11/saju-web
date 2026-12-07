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

function chapterSchema(spec: ChapterSpec): JsonSchema {
  const each = Math.round(spec.chars / (spec.headings.length + 1) / 10) * 10;
  const sections: Record<string, JsonSchema> = {};
  for (const h of spec.headings) sections[h] = strArr(`소제목 '${h}'의 문단들(약 ${each}자)`);
  const props: Record<string, JsonSchema> = {};
  if (spec.oneLine) props.oneLine = str("'한 줄로 보면': 이 장의 결론 한 문장(60자 안팎)");
  props.sections = obj(sections);
  if (spec.evidence) props.evidence = str("근거 한 줄: 이 장 해석이 딛고 선 표의 글자·간지·관계(80자 안팎)");
  if (spec.advice) props.advice = str("아씨의 한마디: 이 장에서만 줄 수 있는 한 문장");
  if (spec.key === "daewoon") {
    props.labels = { type: "array", description: "대운표의 번호마다 짧은 이름(10자 안팎)", items: obj({ index: { type: "integer", description: "대운 번호(1부터)" }, label: str("짧은 이름") }) };
  }
  if (spec.key === "threeYears") {
    props.months = {
      type: "array",
      description: "신년 1월~12월 12개 모두. 지난 달은 돌아보는 말로만",
      items: obj({
        month: { type: "integer", description: "1~12" },
        tag: { type: "string", enum: [...MONTH_LABELS] },
        stars: { type: "integer", description: "별점 1~5" },
        body: str("그 달 풀이 2~3문장"),
      }),
    };
    props.twoYears = {
      type: "array",
      description: "복기 해와 신년 두 해",
      items: obj({ year: { type: "integer" }, label: str("그 해 짧은 라벨(예: '일 열림 · 돈 조심')"), stars: { type: "integer", description: "별점 1~5" } }),
    };
  }
  if (spec.key === "answer") props.opening = str("질문(또는 고민 분야) 상황을 쉬운 말로 짚는 1~2문장");
  return obj(props, `${spec.guide} 장 전체 약 ${spec.chars}자.`);
}

export function buildReportSchema(chart: ChartFacts): JsonSchema {
  const props: Record<string, JsonSchema> = {
    oneLine: str("표지에 올릴 이 사람의 한 줄(40자 안팎)"),
    keywords: strArr("이 사람을 나타내는 핵심 단어 3개"),
    intro: obj({ paragraphs: strArr(`첫마디: 주어진 앞부분 바로 뒤에 이어질 문단들(약 ${INTRO_CHARS}자, 3~5문단). 마지막 문장은 사주를 하나씩 풀어 보겠다는 말`) }),
  };
  for (const spec of chapterSpecs(chart)) props[spec.key] = chapterSchema(spec);
  props.futureLetter = obj({ paragraphs: strArr(`${chart.yearRoles.main}년 12월 31일의 내가 지금의 나에게 쓰는 편지(약 ${LETTER_CHARS}자)`) });
  return obj(props);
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
    const ch = r[spec.key] as { sections?: Record<string, unknown> } | undefined;
    if (!ch || typeof ch.sections !== "object" || !ch.sections) {
      issues.push(spec.key);
      continue;
    }
    for (const h of spec.headings) if (!Array.isArray(ch.sections[h])) issues.push(`${spec.key}.${h}`);
  }
  const months = r.threeYears?.months;
  const got = new Set((months ?? []).map((m) => m.month));
  if (!Array.isArray(months) || got.size !== 12 || [...got].some((m) => m < 1 || m > 12)) issues.push("threeYears.months(12)");
  return issues;
}
