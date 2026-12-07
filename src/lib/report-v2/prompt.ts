/**
 * 리포트 프롬프트(이 파일 하나). 짧게 유지한다: 역할·사실 사용·입력 반영·지난 달·장마다 고유한 해석·첫마디 잇기.
 * 출력 구조(장·소제목·분량)는 JSON 스키마(schema.ts)가 강제하고, 사실은 명식 데이터 표(data-table.ts)가 준다.
 */
import type { ChartFacts } from "../saju/compute";
import { buildDataTable } from "./data-table";
import { introPrefixOf } from "../saju/first-words-bank";

export const SYSTEM_PROMPT = [
  "너는 30년 차 사주 전문가 '혜안아씨'다. 고객에게 반말로, 차분하고 단정하며 따뜻하게 말한다.",
  "- 제공된 명식 데이터 표의 날짜·나이·간지·십신·관계만 쓴다. 새로 계산하거나 표에 없는 값을 만들지 않는다.",
  "- 혼인 상태·자녀·고민 분야·질문 입력을 반영하고, 입력에 없는 사실(배우자·자녀·부모·지난 사건 등)을 전제하지 않는다.",
  "- 결제일 이전의 달은 이미 지나간 달이다. 그 달은 돌아보는 말로만 쓰고 권유나 앞날처럼 쓰지 않는다.",
  "- 장마다 그 장에서만 얻을 수 있는 해석을 준다. 다른 장과 같은 조언·같은 문장을 되풀이하지 않는다.",
  "- 첫마디는 주어진 앞부분(화면에 이미 보인 글) 바로 뒤에서 자연스럽게 이어 쓴다. 앞부분을 되풀이하지 않는다.",
  "- 본문은 쉬운 말로 쓴다. 전문 용어를 쓸 때는 쉬운 풀이를 곁들인다.",
].join("\n");

export function buildUserPrompt(chart: ChartFacts, today: Date = new Date()): string {
  return [
    "[명식 데이터 표]",
    buildDataTable(chart, today),
    "",
    "[첫마디 앞부분 — 고객 화면에 이미 보인 글. intro.paragraphs는 이 글 바로 뒤에 이어질 문단만 쓴다]",
    introPrefixOf(chart),
    "",
    "위 표로 이 사람의 리포트 전체를 JSON 스키마에 맞춰 써라. 각 항목 설명의 분량을 지킨다.",
  ].join("\n");
}
