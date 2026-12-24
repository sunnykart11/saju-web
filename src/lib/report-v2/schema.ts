/**
 * 구조화 출력 스키마(뼈대 1개 + 본문 A·B·C) + 받은 JSON의 최소 형식 점검(문장 내용은 보지 않는다).
 * 소제목마다 키를 두면 API가 "문법이 너무 크다"(400)로 거절해서, 모든 장은 같은 모양(#/$defs/chapter)으로 받고
 * 장별 소제목 순서·분량은 설명으로 알려 준다. 장·소제목은 outline.ts가 정한다.
 */
import type { ChartFacts } from "../saju/compute";
import { chapterSpecs, LETTER_CHARS, sectionTitle, hasQuestion, type ChapterSpec, type PartId } from "./outline";
import { FIELDS, MONTH_LABELS, MONTH_TONES, type ChapterContent, type Skeleton } from "./types";

type JsonSchema = Record<string, unknown>;

const str = (description?: string): JsonSchema => ({ type: "string", ...(description ? { description } : {}) });
const int = (description?: string): JsonSchema => ({ type: "integer", ...(description ? { description } : {}) });
const arr = (items: JsonSchema, description?: string): JsonSchema => ({ type: "array", items, ...(description ? { description } : {}) });
const obj = (properties: Record<string, JsonSchema>, description?: string): JsonSchema => ({
  type: "object",
  additionalProperties: false,
  required: Object.keys(properties),
  properties,
  ...(description ? { description } : {}),
});

const CHAPTER_DEF = obj({
  oneLine: str(),
  sections: arr(obj({ heading: str(), paragraphs: arr(str()) })),
  evidence: str(),
  advice: str("아씨의 한마디: 이 장에서만 줄 수 있는 한 문장"),
});

function chapterGuide(spec: ChapterSpec): string {
  const each = Math.round(spec.chars / (spec.headings.length + 1) / 10) * 10;
  const extra = [spec.oneLine ? "oneLine은 '한 줄로 보면' 결론 한 문장" : "oneLine은 빈 문자열", spec.evidence ? "evidence는 근거 한 줄(표의 글자·간지·관계)" : "evidence는 빈 문자열"].join(", ");
  const sections = spec.headings.length
    ? `sections는 소제목 ${spec.headings.length}개를 이 순서 그대로(${spec.headings.map((h) => `'${h}'`).join(" → ")}), 소제목마다 약 ${each}자`
    : "sections는 소제목 없이 문단 묶음 하나(heading은 빈 문자열)";
  return `${spec.guide} 장 전체 약 ${spec.chars}자. ${sections}. ${extra}.`;
}

/** 1단계 뼈대: 작은 JSON */
export function buildSkeletonSchema(chart: ChartFacts): JsonSchema {
  const main = chart.yearRoles.main;
  const chapters = chapterSpecs(chart).map((s) => sectionTitle(s.key, main, chart.maritalStatus, !hasQuestion(chart)));
  return obj({
    oneLine: str("표지에 올릴 이 사람의 한 줄(40자 안팎)"),
    verdict: str(
      hasQuestion(chart)
        ? "리포트 맨 위에 먼저 보여 줄, 질문에 대한 결론 2~3문장. 결론(무엇을 어떻게 하면 되는지와 그때)만 말하고 왜 그런지는 쓰지 않는다. answerWhen의 해·달과 같은 결론"
        : "빈 문자열(질문이 없다)",
    ),
    keywords: arr(str(), "이 사람을 나타내는 핵심 단어 3개"),
    traits: arr(str(), "핵심 성향 3가지(한 줄씩). 모든 장이 이 성향으로 사람을 말한다"),
    chapterMessages: arr(obj({ chapter: str(), message: str() }), `장마다 핵심 메시지 한 줄: ${[...chapters, sectionTitle("futureLetters", main)].join(", ")}`),
    months: arr(obj({ month: int(), tag: { type: "string", enum: [...MONTH_LABELS] }, stars: int(), tone: { type: "string", enum: [...MONTH_TONES] } }), `신년 ${main}년 1월~12월 12개 모두: 달 이름·별점(1~5)·좋음/보통/조심`),
    twoYears: arr(obj({ year: int(), label: str(), stars: int() }), "복기 해와 신년 두 해의 짧은 라벨(예: '일 열림 · 돈 조심')과 별점(1~5)"),
    daewoonLabels: arr(obj({ index: int(), label: str() }), "대운표 번호(1부터)마다 짧은 이름(10자 안팎)"),
    fieldMonths: arr(obj({ field: { type: "string", enum: [...FIELDS] }, good: arr(int()), caution: arr(int()) }), "분야별(돈·일·연애·건강) 신년 좋은 달·조심 달(월 숫자). 결제일 이전 달은 넣지 않는다"),
    answerWhen: obj({ year: int(), months: arr(int()), note: str() }, "답변 장의 답이 되는 해와 달(결제일 이후), note는 한 줄 요지"),
  });
}

/** 2단계 본문 A·B·C */
export function buildPartSchema(chart: ChartFacts, part: PartId): JsonSchema {
  const props: Record<string, JsonSchema> = {};
  if (part === "A") props.answerOpening = str("답변 장 첫머리 1문장: 첫마디의 마지막(다리) 문장에 바로 이어서, 질문 상황(질문이 없으면 고민 분야)을 짚으면서 결론(무엇을 하면 되는지)까지 한 문장에 말한다. 그때(해·달)는 본문 첫 문장에서 말한다.");
  for (const spec of chapterSpecs(chart).filter((s) => s.part === part)) {
    props[spec.key] = { $ref: "#/$defs/chapter", description: chapterGuide(spec) };
    if (spec.key === "threeYears") props.monthBodies = arr(obj({ month: int(), body: str() }), "신년 1~12월 12개 모두의 풀이 2~3문장(달 이름·별점은 이미 정해져 있다). 결제일과 무관하게 12개 모두 현재시제");
  }
  if (part === "C") props.futureLetter = obj({ paragraphs: arr(str()) }, `${chart.yearRoles.main}년 12월 31일의 내가 지금의 나에게 쓰는 편지(약 ${LETTER_CHARS}자)`);
  return { ...obj(props), $defs: { chapter: CHAPTER_DEF } };
}

const twelve = (list: unknown): boolean => {
  if (!Array.isArray(list)) return false;
  const got = new Set(list.map((m) => (m as { month?: unknown })?.month));
  return got.size === 12 && [...got].every((m) => typeof m === "number" && m >= 1 && m <= 12);
};

/** 뼈대 형식 점검 */
export function validateSkeleton(c: unknown): string[] {
  const s = c as Partial<Skeleton> | null;
  if (!s || typeof s !== "object") return ["not an object"];
  const issues: string[] = [];
  if (typeof s.oneLine !== "string") issues.push("oneLine");
  if (typeof s.verdict !== "string") issues.push("verdict");
  if (!twelve(s.months)) issues.push("months(12)");
  if (!s.answerWhen || typeof s.answerWhen.year !== "number") issues.push("answerWhen");
  return issues;
}

/** 본문 형식 점검: 맡은 장마다 소제목 목록이 있고, B는 열두 달 본문, C는 편지가 있어야 한다 */
export function validatePart(chart: ChartFacts, part: PartId, c: unknown): string[] {
  const r = c as Record<string, unknown> | null;
  if (!r || typeof r !== "object") return ["not an object"];
  const issues: string[] = [];
  for (const spec of chapterSpecs(chart).filter((s) => s.part === part)) {
    const ch = r[spec.key] as ChapterContent | undefined;
    if (!ch || !Array.isArray(ch.sections) || ch.sections.length === 0 || ch.sections.some((x) => !Array.isArray(x?.paragraphs))) issues.push(spec.key);
  }
  if (part === "B" && !twelve(r.monthBodies)) issues.push("monthBodies(12)");
  if (part === "C" && !Array.isArray((r.futureLetter as { paragraphs?: unknown })?.paragraphs)) issues.push("futureLetter");
  return issues;
}
