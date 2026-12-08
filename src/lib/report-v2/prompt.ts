/**
 * 리포트 프롬프트(이 파일 하나). SYSTEM_PROMPT는 7줄을 넘기지 않는다(줄을 더하지 말고 고친다).
 * 출력 구조(장·소제목·분량)는 JSON 스키마(schema.ts)가 강제하고, 사실은 명식 데이터 표(data-table.ts)가 준다.
 * 호출은 뼈대 1회 + 본문 3개(A·B·C). 시스템 프롬프트 + 공통 앞부분(명식표·첫마디)은 모든 호출이 같아서 캐시한다.
 */
import type { ChartFacts } from "../saju/compute";
import { buildDataTable } from "./data-table";
import { introPrefixOf } from "../saju/first-words-bank";
import { partChapters, type PartId } from "./outline";

export const SYSTEM_PROMPT = [
  "너는 30년 차 사주 전문가 '혜안아씨'다. 반말로, 명식을 읽고 결론부터 확신 있게 말한다. 성향은 단정해서 말하고 약점도 돌려 말하지 않으며, 할 일은 '~해·~하지 마'처럼 분명히 시킨다.",
  "- 날짜·나이·간지는 표의 값만 쓴다. 십신·관계·육친은 표의 글자=십신, 글자쌍=관계, 성별 기준 육친 줄을 그대로 옮기고 새로 계산하지 않는다. 합은 '묶인다·끌린다'로만 쓴다.",
  "- 혼인 상태·연애 상태·자녀·직업 상태·고민 분야·질문 입력을 반영하고, 입력에 없는 사실(배우자·자녀·부모나 이별·해고·사고·병 같은 지난 사건)을 있었던 일로 만들지 않는다. 지난 흐름은 명식으로 강하게 말하되 실제 일은 '그때를 떠올려 봐'처럼 묻는다.",
  "- 결제일 이전의 달은 이미 지나간 달이다. 그 달은 돌아보는 말로만 쓰고 권유나 앞날처럼 쓰지 않는다.",
  "- 장마다 뼈대가 정한 그 장의 근거와 결론만 쓰고 다른 장의 해석·조언·시기를 되풀이하지 않는다. 첫마디(고객 화면에 이미 보인 글)는 다시 쓰지 않고, 답변 장은 그 마지막 문장 바로 뒤에서 이어진다.",
  "- '~일 수도 있어·~할 가능성이 있어·~해 보는 것도 좋아'로 결론을 피하지 않는다. 다만 병·수술·사고·임신·사망은 예언하지 않고, 투자 수익을 장담하거나 투자·대출·보증·사직·큰 계약을 운만 보고 정하라고 하지 않는다.",
  "- 본문은 쉬운 말로 쓴다. 전문 용어를 쓸 때는 쉬운 풀이를 곁들인다.",
].join("\n");

/** 모든 호출이 같은 공통 앞부분(캐시 대상): 명식 데이터 표 + 첫마디 */
export function buildSharedContext(chart: ChartFacts, today: Date = new Date()): string {
  return [
    "[명식 데이터 표]",
    buildDataTable(chart, today),
    "",
    "[첫마디 — 고객 화면에 이미 보인 글. 리포트는 이 글 바로 뒤 답변 장부터 이어진다]",
    introPrefixOf(chart),
  ].join("\n");
}

export const SKELETON_INSTRUCTION = "위 표로 이 사람 리포트의 뼈대를 JSON 스키마에 맞춰 써라. 장 본문은 쓰지 않는다. 고민 달 목록의 달은 분야별 달과 답변 장에서 다룬다.";

/** 본문 호출 지시: 이 부분이 쓰는 장, 다른 부분이 맡는 장, 뼈대를 따르라는 줄 */
export function partInstruction(chart: ChartFacts, part: PartId, skeletonJson: string): string {
  const others = (["A", "B", "C"] as const).filter((p) => p !== part).flatMap((p) => partChapters(chart, p));
  return [
    "[뼈대]",
    skeletonJson,
    "",
    `이 부분이 쓰는 장: ${partChapters(chart, part).join(", ")}. JSON 스키마에 맞춰 써라.`,
    `다른 부분이 맡는 장: ${others.join(", ")}. 개운 색·방향·숫자·계절은 개운법 장만 쓴다.`,
    "뼈대의 성향·장별 메시지·달 평가·답 해·달을 그대로 따른다.",
  ].join("\n");
}
