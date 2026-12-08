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
    keywords: arr(str(), "이 사람을 나타내는 핵심 단어 3개"),
    traits: arr(str(), "핵심 성향 3가지(한 줄씩). 모든 장이 이 성향으로 사람을 말한다"),
    chapterMessages: arr(
      obj({ chapter: str(), message: str("이 장의 결론 한 줄(단정형)"), basis: str("이 장만 쓰는 표 근거(글자·간지·관계·용신 등). 같은 근거를 두 장에 주지 않는다") }),
      `장마다 결론과 근거를 나눠 맡긴다: ${[...chapters, sectionTitle("futureLetters", main)].join(", ")}. 같은 성향·시기·조언이 여러 장에 겹치지 않게 한다`,
    ),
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
  if (part === "A") props.answerOpening = str("답변 장 첫머리: 첫마디의 마지막(다리) 문장에 바로 이어지는 1~2문장. 질문이 있으면 질문 상황을, 없으면 고민 분야를 짚는다");
  for (const spec of chapterSpecs(chart).filter((s) => s.part === part)) {
    props[spec.key] = { $ref: "#/$defs/chapter", description: chapterGuide(spec) };
    if (spec.key === "threeYears") {
      props.monthBodies = arr(obj({ month: int(), body: str() }), "신년 1~12월 12개 모두의 풀이 2~3문장. 첫 문장은 그달의 결론 한마디(달 이름·별점은 뼈대). 결제일 이전 달은 돌아보는 말로만");
      props.keyMonths = arr(
        obj({ month: int(), keyword: str("그달 핵심 키워드(10자 안팎)"), check: str("반드시 확인할 일 한 문장"), act: str("적극적으로 해볼 행동 한 문장"), avoid: str("피할 선택 한 문장") }),
        "신년 핵심 달 3~4개(결제일 이후 달, 뼈대의 달 평가를 따른다). 달마다 다른 내용",
      );
    }
  }
  if (part === "C")
    props.futureLetter = obj(
      { paragraphs: arr(str()) },
      `${chart.yearRoles.main}년 12월 31일의 내가 결제일(${chart.asOf.slice(0, 10)})의 나에게 쓰는 편지(약 ${LETTER_CHARS}자). 가상의 회고라서 그사이 일은 바람·당부로 쓰고 실제로 일어난 일로 단정하지 않는다. 리포트의 핵심 한두 가지를 감성적으로 마무리한다`,
    );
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
