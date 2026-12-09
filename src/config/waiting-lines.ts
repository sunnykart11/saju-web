/**
 * 결제 후 리포트 대기 화면의 말풍선 문구. 영상(writing) 위에 약 8초마다 하나씩 바꿔 보여 주고, 끝나면 처음부터 반복한다.
 * 1~3번은 이 주문 명식의 오행 개수로 채우고, 명식 값을 쓸 수 없으면 건너뛴다(4~11번만 반복).
 */

export type ElementKey = "wood" | "fire" | "earth" | "metal" | "water";

/** 동률일 때 앞의 것을 고르는 순서: 목·화·토·금·수 */
export const ELEMENT_ORDER: readonly ElementKey[] = ["wood", "fire", "earth", "metal", "water"];

/** 쉬운 말 + 한자 이름 */
export const ELEMENT_NAME: Record<ElementKey, string> = {
  wood: "나무(목)",
  fire: "불(화)",
  earth: "흙(토)",
  metal: "쇠(금)",
  water: "물(수)",
};

/** 2번: 강한 오행 성향 한 줄 */
export const ELEMENT_TRAIT: Record<ElementKey, string> = {
  wood: "밀고 나가는 힘이 좋은 대신 고집이 세지기 쉬워.",
  fire: "표현이 시원한 대신 마음이 급해지기 쉬워.",
  earth: "믿음직한 대신 변화엔 느린 편이야.",
  metal: "결단이 빠른 대신 말이 날카로워지기 쉬워.",
  water: "생각이 깊은 대신 결정이 늦어지기 쉬워.",
};

/** 4~11번(명식과 무관한 문구). 8번(사람 복·돈 복)이 9~11번보다 먼저 온다 */
export const WAITING_FIXED_LINES: readonly string[] = [
  "좋은 달엔 움직이고, 조심할 달엔 지키면 돼.",
  "같은 일이라도 언제 하느냐가 결과를 바꿔.",
  "네가 고른 고민, 그 답도 같이 쓰고 있어.",
  "10년마다 바뀌는 큰 흐름도 보고 있어.",
  "사람 복, 돈 복이 언제 들어오는지도.",
  "거의 다 왔어. 조금만 기다려 줘.",
  "마지막으로 편지 한 장 쓰는 중이야.",
  "다 되면 바로 보여 줄게.",
];

/** 문구 하나를 보여 주는 시간(11개 한 바퀴 약 1분 30초) */
export const WAITING_LINE_MS = 8000;

/** 가장 많은 오행·가장 적은 오행(동률이면 목·화·토·금·수 순서로 앞의 것) */
export function strongWeakElements(count: Partial<Record<ElementKey, number>>): { strong: ElementKey; weak: ElementKey } | null {
  const values = ELEMENT_ORDER.map((k) => count[k]);
  if (values.some((v) => typeof v !== "number" || !Number.isFinite(v))) return null;
  let strong: ElementKey = ELEMENT_ORDER[0];
  let weak: ElementKey = ELEMENT_ORDER[0];
  for (const k of ELEMENT_ORDER) {
    if (count[k]! > count[strong]!) strong = k;
    if (count[k]! < count[weak]!) weak = k;
  }
  return { strong, weak };
}

/** 대기 화면 문구 목록: 명식 값이 있으면 11개, 없으면 4~11번 8개 */
export function waitingLines(elementCount: Partial<Record<ElementKey, number>> | null | undefined): string[] {
  const sw = elementCount ? strongWeakElements(elementCount) : null;
  if (!sw) return [...WAITING_FIXED_LINES];
  return [
    `너는 ${ELEMENT_NAME[sw.strong]} 기운이 강한 편이야.`,
    ELEMENT_TRAIT[sw.strong],
    `대신 ${ELEMENT_NAME[sw.weak]} 기운은 일부러 채워 줘야 해.`,
    ...WAITING_FIXED_LINES,
  ];
}
