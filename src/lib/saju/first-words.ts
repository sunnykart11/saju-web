/**
 * 혜안아씨의 첫마디 미리보기(임시 구현, mode "code"). 공통 사실표 문장으로 4~5문장 + 다리(bridge) 한 문장을 만든다.
 * 나중에 AI 생성(mode "ai")으로 바꿔도 응답 형식 { hook, sentences, bridge, mode }은 그대로 둔다.
 * 확정 표현("반드시·100%")과 질병·사고·죽음 예언을 쓰지 않는다. 성별·결혼 상대를 단정하지 않는다.
 */
import { CONCERN_OPENERS } from "./preview";
import { coreTraitsOf, elementDistribution } from "../report/core-traits";
import { yearDirectionsOf } from "../report/year-tone";
import { fieldLabel } from "./analysis/fields";
import { elementLineOf, hookOf } from "./pre-pay";
import { getIljuProfile } from "./ilju";
import type { ChartFacts } from "./compute";
import type { Concern } from "../birth";

export type FirstWords = { hook: string; sentences: string[]; bridge: string; mode: "code" | "ai" };

const END = (s: string) => (/[.!?…]$/.test(s) ? s : `${s}.`);

export function buildFirstWords(chart: ChartFacts): FirstWords {
  const t = coreTraitsOf(chart);
  const main = chart.yearRoles.main;
  const married = chart.maritalStatus === "married";
  const d = yearDirectionsOf(chart, main);
  const dist = elementDistribution(chart);
  const max = Math.max(...dist.map((x) => x.n));
  const many = dist.filter((x) => x.n === max).map((x) => x.name).join("·");
  const prof = getIljuProfile(chart.ilju);
  const oneLine = prof.oneLine.trim();
  // 다섯 번째 사실: 돈·표현·책임 중 가장 뚜렷한 것(강함 > 없음 > 약함 순)
  const rank = (l: string) => (l === "강함" ? 3 : l === "없음" ? 2 : l === "약함" ? 1 : 0);
  const extra = [t.money, t.expression, t.duty].sort((a, b) => rank(b.level) - rank(a.level))[0];
  const hooks = prof.hookLines;
  // 열 문장: 고민 → 일주 → 한마디 → 일주 속마음 셋 사이에 사실표(힘·내 편·뚜렷한 감각)와 오행 → 다리
  const sentences = [
    CONCERN_OPENERS[chart.concern as Concern] ?? CONCERN_OPENERS.방향,
    `네 일주는 ${chart.ilju}일주야. 여덟 글자 가운데 ${many} 기운이 가장 두드러져.`,
    /사람\.$/.test(oneLine) ? `한마디로 ${oneLine.replace(/\.$/, "")}이야.` : "",
    hooks[0] ?? "",
    END(t.power.sentence),
    hooks[1] ?? "",
    END(t.allies.sentence),
    extra && rank(extra.level) > 0 ? END(extra.sentence) : "",
    hooks[2] ?? "",
    elementLineOf(chart),
  ].filter(Boolean);
  const up = [...new Set((d?.up ?? []).filter((f) => married || f !== "child").map((f) => (!married && f === "marriage" ? "인연" : fieldLabel(f, married))))];
  const bridge = up.length
    ? `근데 진짜 이야기는 여기서부터야. 네 ${main}년에는 ${up.join("·")} 쪽으로 문이 열리는데…`
    : `근데 진짜 이야기는 여기서부터야. 네 ${main}년에는 네가 다져 둔 만큼 돌아오는 흐름이 있는데…`;
  return { hook: hookOf(t), sentences, bridge, mode: "code" };
}
