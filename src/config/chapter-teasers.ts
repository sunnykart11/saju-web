/**
 * 결제 직전 화면의 장별 "보여 주기용 고정 맛보기 문장"(AI 0회). 노출 문장은 전부 여기에 모은다.
 * - 장마다 후보 3개 이상. 입력값 해시(seed)로 후보를 골라 같은 고객은 새로고침해도 같은 문장을 본다.
 * - 후보마다 쓸 수 있는 조건(when: 혼인 상태·나이대·질문 유무)이 있고, 입력값이 맞는 후보만 뽑는다.
 *   장마다 조건 없는 후보(주장이 없는 안내 문장)를 하나 두어 어떤 고객에게도 후보가 비지 않는다.
 * - [월]·[연도]·[분야]·[핵심 단어]는 가림 자리다. 실제 값은 어디에도 보내지 않고 화면은 가짜 글자(■)로만 그린다.
 *   한 문장 묶음에 가림 자리는 최대 2개. {reviewYear}·{mainYear}·{concern}은 서버가 평문으로 채운다("올해·내년"은 해가 바뀌면 틀려서 쓰지 않는다).
 * - "반드시·100%·만나게 돼" 같은 확정 표현과 건강 예측은 쓰지 않는다("~하기 좋은 때"·"~쪽으로 흐르기 쉬워" 흐름으로).
 */
export type Marital = "single" | "married" | "divorced" | "widowed" | "unknown";
export type AgeBand = "u30" | "30s" | "40s" | "50s" | "60p";

/** 서버가 chart에서 뽑은 순수 값(이름·생일·질문 원문 없음) */
export type TeaserCtx = {
  reviewYear: number;
  mainYear: number;
  /** 고른 고민 칩(돈·일·사랑·건강·가족·방향) */
  concern: string;
  marital: Marital;
  hasQuestion: boolean;
  ageBand: AgeBand;
};

/** 후보 조건은 입력값(혼인 상태·나이대·질문 유무)만 쓴다. 신년·달 판정은 리포트(AI)가 하므로 결제 전 문장이 미리 말하지 않는다 */
type When = {
  marital?: Marital[];
  question?: boolean;
  age?: AgeBand[];
};

type Teaser = { id: string; text: string; when?: When };

export function matches(w: When | undefined, c: TeaserCtx): boolean {
  if (!w) return true;
  if (w.marital && !w.marital.includes(c.marital)) return false;
  if (w.question !== undefined && w.question !== c.hasQuestion) return false;
  if (w.age && !w.age.includes(c.ageBand)) return false;
  return true;
}


export const SLOT_RE = /\[(월|연도|분야|핵심 단어)\]/g;
export function slotCount(text: string): number {
  return (text.match(SLOT_RE) ?? []).length;
}

/** 장 id → 후보(2~3문장, 가림 자리 최대 2개). 마지막 후보는 조건 없는 안내 문장 */
export const CHAPTER_TEASERS: Record<string, Teaser[]> = {
  intro: [
    { id: "intro-1", text: "네 사주를 펼치자마자 가장 먼저 눈에 들어온 건 [핵심 단어]였어. 그게 네 {mainYear}년을 읽는 열쇠야." },
    { id: "intro-2", text: "사주를 처음 보고 건네는 말인데, 너는 [핵심 단어]한 사람이야. 남들은 잘 모르는 속마음까지 짚어 뒀어." },
    { id: "intro-q", when: { question: true }, text: "네 질문을 읽고 나서 사주를 다시 봤어. 답의 실마리는 [핵심 단어]에 있어." },
    { id: "intro-nq", when: { question: false }, text: "요즘 {concern} 쪽이 마음에 걸리지? 그 이유는 [핵심 단어]에서 시작돼." },
  ],
  myeongsik: [
    { id: "ms-b", text: "네 타고난 힘이 어느 쪽으로 쏠려 있는지, 그래서 무엇을 채워야 하는지 짚었어. 그 열쇠는 [핵심 단어]야." },
    { id: "ms-a", text: "네 여덟 글자가 서로 어떻게 돕고 부딪히는지 자리마다 짚었어. 네 기질을 한마디로 하면 [핵심 단어]야." },
    { id: "ms-1", text: "여덟 글자 한가운데 [핵심 단어] 기운이 자리 잡고 있어. 그래서 너는 속으로 [핵심 단어]를 가장 먼저 따져." },
  ],
  daewoon: [
    { id: "dw-b", text: "지나온 10년과 앞으로의 10년을 이어서 읽었어. 네 인생에서 결이 크게 바뀌는 때는 [연도] 무렵이야." },
    { id: "dw-a", text: "지금 네가 지나는 10년이 어떤 결인지, 다음 10년은 어떻게 달라지는지 나란히 놓고 풀었어. 흐름이 바뀌는 해는 [연도]야." },
    { id: "dw-0", text: "10년 단위 큰 흐름을 나이별로 쭉 펼쳐 놨어. 네게 가장 중요한 구간은 [핵심 단어]야." },
  ],
  threeYears: [
    { id: "ty-b", text: "{reviewYear}년이 왜 그렇게 흘러갔는지부터 짚고 {mainYear}년으로 넘어가. 한 해를 관통하는 말은 [핵심 단어]야." },
    { id: "ty-a", text: "{mainYear}년 열두 달을 달마다 풀어 놨어. 한 해의 흐름이 바뀌는 달은 [월]이야." },
    { id: "ty-1", text: "{reviewYear}년을 돌아보고 {mainYear}년과 한눈에 비교해 놨어. {mainYear}년의 키워드는 [핵심 단어]야." },
  ],
  money: [
    { id: "mo-b", text: "돈이 붙는 방식은 사람마다 달라. 네 돈은 [핵심 단어] 쪽으로 붙고, 새는 길도 따로 있어." },
    { id: "mo-a", text: "{mainYear}년 돈이 들어오기 좋은 때와 지켜야 할 때를 해와 달로 짚었어. 새기 쉬운 곳은 [핵심 단어]야." },
    { id: "mo-0", text: "돈이 들어오는 길과 새는 길을 따로 짚었어. 네 돈 감각의 중심은 [핵심 단어]야." },
  ],
  career: [
    { id: "ca-a", text: "{mainYear}년 일에서 움직이기 좋은 때와 버텨야 할 때를 나눠 짚었어. 네 강점은 [핵심 단어]야." },
    { id: "ca-young", when: { age: ["u30", "30s"] }, text: "배우고 시험해 보기 좋은 결이 네게 있어. 그 중심은 [핵심 단어]야." },
    { id: "ca-senior", when: { age: ["50s", "60p"] }, text: "오래 쌓아 온 경험을 어디에 쓸지가 중요한 시기야. 네 경험의 중심은 [핵심 단어]야." },
    { id: "ca-0", text: "맞는 일의 결, 성취가 붙는 시기, 조심할 점을 짚었어. 네 일의 키워드는 [핵심 단어]야." },
  ],
  love: [
    { id: "lo-s-0", when: { marital: ["single"] }, text: "네가 사람에게 마음을 여는 방식은 [핵심 단어]야. 인연이 움직이기 좋은 해도 짚어 뒀어." },
    { id: "lo-u-0", when: { marital: ["unknown"] }, text: "곁에 누가 있든 없든, 네가 사람을 대하는 방식은 [핵심 단어]야. 지금 상황에 맞춰 읽을 수 있게 풀어 놨어." },
    { id: "lo-m-0", when: { marital: ["married"] }, text: "배우자와의 관계에서 네가 가장 아끼는 건 [핵심 단어]야. 서로 편해지는 방식도 짚어 뒀어." },
    { id: "lo-d-0", when: { marital: ["divorced"] }, text: "예전 관계에서 배운 것이 지금 사람을 고르는 기준이 돼. 네 기준의 중심은 [핵심 단어]야." },
    { id: "lo-w-1", when: { marital: ["widowed"] }, text: "소중한 사람을 보낸 뒤의 마음을 조심스럽게 읽었어. 지금 네게 위로가 되는 건 [핵심 단어]야." },
    { id: "lo-w-2", when: { marital: ["widowed"] }, text: "새로운 동반자를 생각한다면 서두르지 않는 흐름이 맞아. 마음이 편해지는 순서는 [핵심 단어]부터야." },
  ],
  marriage: [
    { id: "ma-s-0", when: { marital: ["single"] }, text: "결혼은 서두른다고 되는 게 아니라 네 기준이 먼저야. 함께 사는 삶에서 네가 놓치기 싫은 건 [핵심 단어]야." },
    { id: "ma-u-0", when: { marital: ["unknown"] }, text: "결혼 여부와 상관없이 네가 함께 사는 삶에서 중요하게 여기는 건 [핵심 단어]야. 지금 상황에 맞춰 읽을 수 있게 써 뒀어." },
    { id: "ma-m-0", when: { marital: ["married"] }, text: "가정에서 서로 지켜야 할 기준을 짚었어. 네가 가장 중요하게 여기는 건 [핵심 단어]야." },
    { id: "ma-d-0", when: { marital: ["divorced"] }, text: "다시 함께 사는 삶을 생각한다면 기준이 먼저야. 새 동반자 관점에서 네가 놓치지 말아야 할 건 [핵심 단어]야." },
    { id: "ma-d-1", when: { marital: ["divorced"] }, text: "혼자 꾸리는 생활의 안정이 먼저야. 그 안정은 [핵심 단어]에서 시작돼." },
    { id: "ma-w-0", when: { marital: ["widowed"] }, text: "혼자 꾸리는 삶의 리듬을 [핵심 단어]부터 다시 세우면 한결 편해져. 새 인연을 생각한다면 그 기준도 함께 짚어 뒀어." },
    { id: "ma-w-1", when: { marital: ["widowed"] }, text: "가정의 빈자리를 채우는 방식은 사람마다 달라. 네게 맞는 방식의 중심은 [핵심 단어]야." },
  ],
  health: [
    { id: "he-3", text: "컨디션이 무너지기 전에 보내는 신호를 생활 리듬으로 짚었어. 먼저 챙길 건 [핵심 단어]야." },
    { id: "he-1", text: "네 컨디션이 오르내리는 결과 관리하기 좋은 때를 생활 리듬으로 풀었어. 컨디션 신호는 [핵심 단어]에서 먼저 드러나기 쉬워." },
    { id: "he-2", text: "무리하기 쉬운 시간대와 회복하기 좋은 습관을 짚었어. 네게 맞는 쉬는 방식은 [핵심 단어]야." },
  ],
  people: [
    { id: "pe-a", text: "{mainYear}년에 가까이할 사람과 거리를 둘 사람의 결을 짚었어. 네게 힘이 되는 쪽은 [핵심 단어]야." },
    { id: "pe-1", text: "네게 힘이 되는 사람의 유형은 [핵심 단어]야. 반대로 에너지를 빼앗기 쉬운 관계도 짚어 뒀어." },
    { id: "pe-2", text: "사람 때문에 지치지 않는 법은 [핵심 단어]에서 시작해. {mainYear}년에 가까이할 사람의 결도 써 뒀어." },
  ],
  gaewoon: [
    { id: "ga-1", text: "네 운을 북돋는 색과 방향, 계절이 따로 있어. 핵심은 [핵심 단어] 기운을 채우는 거야." },
    { id: "ga-2", text: "오늘부터 할 수 있는 작은 습관 하나가 네 {mainYear}년에 도움이 돼. 그 시작은 [핵심 단어]야." },
    { id: "ga-3", text: "네게 맞는 색은 [핵심 단어]이고, 힘을 얻는 방향은 [핵심 단어]야." },
  ],
  answer: [
    { id: "an-q1", when: { question: true }, text: "네가 물어본 일에는 해와 달로 답을 달아 뒀어. 가장 좋은 때는 [연도] [월] 쪽이야." },
    { id: "an-q2", when: { question: true }, text: "네 질문의 답은 [핵심 단어]에 달려 있어. 서둘지 말고 [월]까지 준비해 두면 편해." },
    { id: "an-q3", when: { question: true }, text: "질문을 읽고 사주를 한 번 더 짚었어. 답이 되는 해는 [연도]야." },
    { id: "an-n1", when: { question: false }, text: "{concern} 쪽 고민을 중심으로 {mainYear}년에 짚어 둘 한 가지를 정했어. 그 한 가지의 이름은 [핵심 단어]야." },
    { id: "an-n2", when: { question: false }, text: "질문을 따로 적지 않아도 {concern} 고민을 읽어 뒀어. {mainYear}년에 가장 먼저 챙길 건 [핵심 단어]야." },
    { id: "an-n3", when: { question: false }, text: "고른 고민을 사주에 비춰 봤어. 가장 먼저 풀어야 할 건 [핵심 단어]야." },
  ],
  futureLetters: [
    { id: "fl-1", text: "{mainYear}년 말의 네가 지금의 너에게 편지를 보내와. 첫 줄은 [핵심 단어] 고맙다는 말이야." },
    { id: "fl-2", text: "그해 마지막 날의 네가 쓴 편지야. 한 해를 돌아보며 가장 먼저 꺼내는 건 [핵심 단어]야." },
    { id: "fl-q", when: { question: true }, text: "편지 속의 너는 [월]을 가장 또렷하게 기억해. 그 기억의 이유도 적혀 있어." },
  ],
};

function fnv(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193) >>> 0;
  return h;
}

/** 조건이 맞는 후보 */
export function eligibleTeasers(id: string, ctx: TeaserCtx): Teaser[] {
  return (CHAPTER_TEASERS[id] ?? []).filter((t) => matches(t.when, ctx));
}

function fill(text: string, ctx: TeaserCtx): string {
  return text.replaceAll("{reviewYear}", String(ctx.reviewYear)).replaceAll("{mainYear}", String(ctx.mainYear)).replaceAll("{concern}", ctx.concern);
}

/** 입력값 해시(seed)로 한 문장을 고른다. 같은 seed·ctx면 같은 문장 */
export function pickTeaser(id: string, ctx: TeaserCtx, seed: string): Teaser | null {
  const list = eligibleTeasers(id, ctx);
  if (!list.length) return null;
  const t = list[fnv(`${seed}:${id}`) % list.length];
  return { ...t, text: fill(t.text, ctx) };
}

