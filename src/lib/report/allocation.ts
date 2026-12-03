/**
 * 장별 배정표(구조 변경): 핵심 성향·세어 쓰는 사실·장면 예시마다 "주인 장"을 하나 정하고, 각 장 재료에는 자기가 맡은 것만 준다.
 * 지금까지는 모든 장이 공통 사실표를 통째로 받아 같은 성향·조언을 되풀이하고 장끼리 다르게 말했다.
 * 규칙:
 * - 성향 설명은 주인 장에서만 한다. 첫마디(intro)만 한 줄 요약을 허용한다. 다른 장 재료에는 주제 이름만 넣는다.
 * - 개수 같은 사실이 꼭 필요한 장(명식·개운·건강·대운·결혼)은 필요한 줄만 받는다.
 * - 장면 예시(약속 시간·회의 장면 …)도 장마다 다르게 배정한다.
 * 순수 함수(AI 호출 없음). 공통 사실표(coreTraitsOf·countFactsOf)는 감사와 검수가 그대로 쓴다.
 */
import type { ChapterId } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { coreTraitsOf, countLines } from "./core-traits";
import { bodyTemperature } from "./materials";

export type CoreTraitKey = "power" | "allies" | "money" | "expression" | "duty";

/** 핵심 성향의 주인 장(하나씩) */
export const CORE_TRAIT_OWNER: Record<CoreTraitKey, ChapterId> = {
  power: "myeongsik",
  allies: "people",
  money: "money",
  expression: "career",
  duty: "career",
};

export const CORE_TRAIT_LABEL: Record<CoreTraitKey, string> = {
  power: "힘의 세기와 그 이유",
  allies: "내 편 수",
  money: "돈 바탕",
  expression: "재주·표현력",
  duty: "책임 방식",
};

/** 사실 줄(countLines의 순서: 하늘 글자 · 대운 구간 · 오행 분포 · 내 편 · 받쳐 주는 기운 · 자녀) 중 장마다 받는 것 */
const FACT_INDEX = { stems: 0, daewoon: 1, dist: 2, allies: 3, support: 4, child: 5 } as const;
type FactKey = keyof typeof FACT_INDEX;
export const FACT_OWNERS: Partial<Record<ChapterId, FactKey[]>> = {
  myeongsik: ["stems", "dist", "allies", "support"],
  daewoon: ["daewoon"],
  health: ["dist"],
  gaewoon: ["dist"],
  people: ["allies", "support"],
  marriage: ["child"],
};

/** 장면 예시 배정: 장마다 쓸 수 있는 장면. 다른 장의 장면은 쓰지 않는다 */
export const SCENE_OWNERS: Partial<Record<ChapterId, string[]>> = {
  myeongsik: ["약속 시간에 늦는 사람을 보는 순간", "정리 안 된 책상을 보는 순간"],
  money: ["영수증·가계부를 정리하는 밤", "가격·조건을 흥정하는 자리"],
  career: ["회의에서 말이 막히는 순간", "마감 앞의 보고서"],
  love: ["답장을 기다리는 시간", "데이트 약속을 잡는 장면"],
  marriage: ["양가 인사 자리", "살림 기준을 정하는 대화"],
  health: ["늦은 밤 야식", "아침에 몸이 무거운 순간"],
  people: ["단체방에서 말없이 있는 순간", "부탁하기 전에 망설이는 순간"],
};

const ALL_SCENES = Object.values(SCENE_OWNERS).flat() as string[];

/** 이 장들이 맡는 성향·사실 줄만 돌려준다. questionChapter는 질문 장이 답할 때 쓰는 질문 주제 장 */
export function allocatedTraitLines(chart: ChartFacts, chapters: ChapterId[], questionChapter?: ChapterId | null): string[] {
  const t = coreTraitsOf(chart);
  const own = new Set<ChapterId>(chapters);
  // 질문 장은 질문 주제 장의 성향·사실을 받는다(질문에 답하려면 필요하다)
  if (chapters.includes("answer") && questionChapter) own.add(questionChapter);
  const keys = (Object.keys(CORE_TRAIT_OWNER) as CoreTraitKey[]).filter((k) => own.has(CORE_TRAIT_OWNER[k]));
  const others = (Object.keys(CORE_TRAIT_OWNER) as CoreTraitKey[]).filter((k) => !keys.includes(k));
  const lines: string[] = [""];
  const sentenceOf = (k: CoreTraitKey): string => {
    if (k === "power") return t.power.sentence + (t.power.sentence.includes("더 커서") ? " (힘이 약하다·세다고 말할 때는 이 이유를 함께 쓴다)" : "");
    if (k === "allies") return `${t.allies.sentence} (받쳐 주는 기운과 구분: 나를 돕는 기운은 "받쳐 주는 기운", "내 편"은 나와 같은 기운에만 쓴다)`;
    return t[k].sentence;
  };
  if (chapters.includes("intro")) {
    lines.push("[성향 요약 — 첫마디는 이 한 줄 요약만 허용. 장면·예시로 풀어 설명하지 않는다(풀이는 사주명식풀이가 맡는다)]", `- 힘의 세기: ${sentenceOf("power")}`);
  } else if (keys.length) {
    lines.push("[이 장이 맡은 성향 — 코드 판정. 이 장에서만 풀어 쓰고, 다르게 말하지 않는다]");
    for (const k of keys) lines.push(`- ${CORE_TRAIT_LABEL[k]}: ${sentenceOf(k)}`);
  }
  // 세어 쓰는 사실: 필요한 줄만
  const all = countLines(chart, true);
  const factKeys = new Set<FactKey>();
  for (const c of own) for (const f of FACT_OWNERS[c] ?? []) factKeys.add(f);
  // 미혼은 결혼 장 밖에서 자녀 이야기를 하지 않는다
  if (!chapters.includes("marriage") && chart.maritalStatus !== "married") factKeys.delete("child");
  if (factKeys.size) {
    lines.push("[이 장에서 쓸 수 있는 사실 — 코드가 센 값. 이와 다르게 쓰지 않는다]");
    for (const f of factKeys) if (all[FACT_INDEX[f]]) lines.push(all[FACT_INDEX[f]]);
  }
  // 건강·개운: 몸의 온도는 하나(태어난 달 기준). 오행 약함 설명도 이 온도와 반대로 쓰지 않는다
  if (own.has("health") || own.has("gaewoon")) {
    const t = bodyTemperature(chart);
    lines.push(`[몸의 온도 — 코드 판정] ${t === "hot" ? "더운 쪽(열이 쌓이기 쉽다)" : t === "cold" ? "찬 쪽(몸이 식기 쉽다)" : "치우치지 않음"}. 건강운과 개운법은 몸이 차다·열이 많다를 이 판정과 반대로 말하지 않는다.`);
  }
  const ownedHere = new Set(keys);
  const rest = others.filter((k) => !ownedHere.has(k)).map((k) => CORE_TRAIT_LABEL[k]);
  if (rest.length) lines.push(`[다른 장이 다루는 주제 — 이 장에서 설명하지 않는다] ${rest.join(" · ")}. 이 장의 재료에 비슷한 말이 있어도 풀어 쓰지 말고, 필요하면 한 구절로만 스친다.`);
  // 장면 예시
  const mine = chapters.flatMap((c) => SCENE_OWNERS[c] ?? []); // 질문 장은 질문 주제 장의 장면을 쓰지 않는다
  if (mine.length) {
    const banned = ALL_SCENES.filter((s) => !mine.includes(s));
    lines.push(`[장면 예시 배정] 이 장에서 쓸 수 있는 장면: ${mine.join(" · ")}. 다른 장이 쓰는 장면(${banned.join(" · ")})과 "약속 시간·회의 장면"을 이 장에서 다시 쓰지 않는다.`);
  } else if (chapters.some((c) => c !== "intro" && c !== "answer" && c !== "futureLetters")) {
    lines.push(`[장면 예시 배정] 이 장은 구체적인 장면 예시를 새로 들지 않는다(다른 장이 쓰는 장면 ${ALL_SCENES.length}가지를 되풀이하지 않는다).`);
  }
  return lines;
}
