/**
 * 결제 직전 화면의 장별 "보여 주기용 고정 맛보기 문장"(AI 0회). 노출 문장은 전부 여기에 모은다.
 * - 장마다 후보 3개 이상. 입력값 해시(seed)로 후보를 골라 같은 고객은 새로고침해도 같은 문장을 본다.
 * - 후보마다 쓸 수 있는 조건(when)이 있고, 코드 값(TeaserCtx)이 맞는 후보만 뽑는다(틀린 말 금지).
 *   장마다 조건 없는 후보(주장이 없는 안내 문장)를 하나 두어 어떤 고객에게도 후보가 비지 않는다.
 * - [월]·[연도]·[분야]·[핵심 단어]는 가림 자리다. 실제 값은 어디에도 보내지 않고 화면은 가짜 글자(■)로만 그린다.
 *   한 문장 묶음에 가림 자리는 최대 2개. {mainYear}·{concern}은 서버가 평문으로 채운다.
 * - "반드시·100%·만나게 돼" 같은 확정 표현과 건강 예측은 쓰지 않는다("~하기 좋은 때"·"~쪽으로 흐르기 쉬워" 흐름으로).
 * - 월 문장은 "열두 달 표의 좋은 달·조심할 달"처럼 표에 실제로 있는 것만 가리킨다(재물·직업 장은 달을 따로 배정받지 않는다).
 */
import type { FieldId } from "../lib/saju/analysis/fields";

export type Marital = "single" | "married" | "divorced" | "widowed" | "unknown";
export type AgeBand = "u30" | "30s" | "40s" | "50s" | "60p";

/** 서버가 chart에서 뽑은 순수 값(이름·생일·질문 원문 없음) */
export type TeaserCtx = {
  mainYear: number;
  /** 고른 고민 칩(돈·일·사랑·건강·가족·방향) */
  concern: string;
  marital: Marital;
  hasQuestion: boolean;
  birthTimeKnown: boolean;
  ageBand: AgeBand;
  /** 신년(year-tone)의 열리는 분야 / 조심할 분야 */
  up: FieldId[];
  down: FieldId[];
  /** 열두 달 표에 지난 달이 아닌 좋은 달 / 조심할 달이 있는지 */
  hasGoodMonth: boolean;
  hasCautionMonth: boolean;
  hasCurrentDaewoon: boolean;
  hasNextDaewoon: boolean;
  /** 아직 첫 대운이 시작되기 전 */
  beforeFirstDaewoon: boolean;
  powerStrong: boolean;
  noAllies: boolean;
};

export type When = {
  marital?: Marital[];
  question?: boolean;
  birthTime?: boolean;
  age?: AgeBand[];
  /** 그 분야가 신년에 열리는 분야 */
  up?: FieldId;
  /** 그 분야가 신년에 조심할 분야 */
  down?: FieldId;
  /** 그 분야가 열리지도 조심하지도 않는 분야 */
  steady?: FieldId;
  /** 신년에 열리는 분야가 하나라도 있음 / 조심할 분야가 하나라도 있음 */
  anyUp?: true;
  anyDown?: true;
  goodMonth?: true;
  cautionMonth?: true;
  currentDaewoon?: true;
  nextDaewoon?: true;
  beforeFirstDaewoon?: true;
  powerStrong?: boolean;
  noAllies?: true;
};

export type Teaser = { id: string; text: string; when?: When };

export function matches(w: When | undefined, c: TeaserCtx): boolean {
  if (!w) return true;
  if (w.marital && !w.marital.includes(c.marital)) return false;
  if (w.question !== undefined && w.question !== c.hasQuestion) return false;
  if (w.birthTime !== undefined && w.birthTime !== c.birthTimeKnown) return false;
  if (w.age && !w.age.includes(c.ageBand)) return false;
  if (w.up && !c.up.includes(w.up)) return false;
  if (w.down && !c.down.includes(w.down)) return false;
  if (w.steady && (c.up.includes(w.steady) || c.down.includes(w.steady))) return false;
  if (w.anyUp && !c.up.length) return false;
  if (w.anyDown && !c.down.length) return false;
  if (w.goodMonth && !c.hasGoodMonth) return false;
  if (w.cautionMonth && !c.hasCautionMonth) return false;
  if (w.currentDaewoon && !c.hasCurrentDaewoon) return false;
  if (w.nextDaewoon && !c.hasNextDaewoon) return false;
  if (w.beforeFirstDaewoon && !c.beforeFirstDaewoon) return false;
  if (w.powerStrong !== undefined && w.powerStrong !== c.powerStrong) return false;
  if (w.noAllies && !c.noAllies) return false;
  return true;
}

const FIELD_NAME: Record<FieldId, string> = { money: "돈", work: "일", bond: "인연", marriage: "결혼·가정", child: "자녀", health: "건강", people: "사람" };
const MARITAL_NAME: Record<Marital, string> = { single: "미혼", married: "기혼", divorced: "이혼", widowed: "사별", unknown: "선택 안 함" };
const AGE_NAME: Record<AgeBand, string> = { u30: "20대 이하", "30s": "30대", "40s": "40대", "50s": "50대", "60p": "60대 이상" };

/** 조건을 사람이 읽는 말로(teasers.md용) */
export function describeWhen(w: When | undefined): string {
  if (!w) return "조건 없음";
  const p: string[] = [];
  if (w.marital) p.push(`혼인: ${w.marital.map((m) => MARITAL_NAME[m]).join("·")}`);
  if (w.question !== undefined) p.push(w.question ? "질문 있음" : "질문 없음");
  if (w.birthTime !== undefined) p.push(w.birthTime ? "출생시간 앎" : "출생시간 모름");
  if (w.age) p.push(`나이대: ${w.age.map((a) => AGE_NAME[a]).join("·")}`);
  if (w.up) p.push(`신년 ${FIELD_NAME[w.up]} 열림`);
  if (w.down) p.push(`신년 ${FIELD_NAME[w.down]} 조심`);
  if (w.steady) p.push(`신년 ${FIELD_NAME[w.steady]} 평온(열림·조심 아님)`);
  if (w.anyUp) p.push("신년 열리는 분야 있음");
  if (w.anyDown) p.push("신년 조심할 분야 있음");
  if (w.goodMonth) p.push("좋은 달 있음");
  if (w.cautionMonth) p.push("조심할 달 있음");
  if (w.currentDaewoon) p.push("현재 대운 있음");
  if (w.nextDaewoon) p.push("다음 대운 있음");
  if (w.beforeFirstDaewoon) p.push("첫 대운 전");
  if (w.powerStrong !== undefined) p.push(w.powerStrong ? "힘이 센 편" : "힘이 약한 편");
  if (w.noAllies) p.push("내 편(같은 기운) 없음");
  return p.join(" + ") || "조건 없음";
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
    { id: "ms-1", text: "여덟 글자 한가운데 [핵심 단어] 기운이 자리 잡고 있어. 그래서 너는 속으로 [핵심 단어]를 가장 먼저 따져." },
    { id: "ms-strong", when: { powerStrong: true }, text: "타고난 힘이 센 쪽이라 [핵심 단어]를 스스로 밀고 가는 편이야. 다만 [핵심 단어]만은 혼자 쥐지 않는 게 좋아." },
    { id: "ms-weak", when: { powerStrong: false }, text: "타고난 힘이 여린 쪽이라 사람의 도움이 크게 작용해. 네 약점은 [핵심 단어]에서 드러나기 쉬워." },
    { id: "ms-notime", when: { birthTime: false }, text: "태어난 시간을 몰라도 여섯 글자만으로 [핵심 단어]는 또렷하게 읽혀. 그 위에 네 과제를 얹어 놨어." },
    { id: "ms-alone", when: { noAllies: true }, text: "나와 같은 기운이 곁에 없어서 [핵심 단어]를 혼자 감당하는 순간이 많아. 그래서 더 필요한 게 있어." },
  ],
  daewoon: [
    { id: "dw-1", when: { currentDaewoon: true, nextDaewoon: true }, text: "지금 너는 [핵심 단어] 구간 한가운데 있어. 다음 전환점은 [연도]에 와." },
    { id: "dw-2", when: { currentDaewoon: true, nextDaewoon: true }, text: "10년 단위로 보면 지금은 [핵심 단어]의 시간이야. 결이 바뀌는 해는 [연도]야." },
    { id: "dw-3", when: { currentDaewoon: true }, text: "지금 네가 지나는 10년의 결은 [핵심 단어] 쪽이야. 이 구간 안에서 힘이 붙는 해도 따로 짚어 뒀어." },
    { id: "dw-4", when: { beforeFirstDaewoon: true }, text: "아직 첫 큰 흐름이 열리기 전이야. 그 문이 열리는 해는 [연도]고, 그때부터 [핵심 단어]가 달라져." },
    { id: "dw-0", text: "10년 단위 큰 흐름을 나이별로 쭉 펼쳐 놨어. 네게 가장 중요한 구간은 [핵심 단어]야." },
  ],
  threeYears: [
    { id: "ty-1", text: "지난해를 돌아보고 올해와 내년을 한눈에 비교해 놨어. {mainYear}년의 키워드는 [핵심 단어]야." },
    { id: "ty-ud", when: { anyUp: true, anyDown: true }, text: "{mainYear}년은 [분야] 쪽에서 흐름이 트이기 쉬운 해야. 반대로 [분야] 쪽은 한 박자 쉬어 가는 게 좋아." },
    { id: "ty-up", text: "{mainYear}년엔 [분야] 쪽이 열리는 흐름이야. 열두 달 표에서 가장 좋은 달인 [월]도 짚어 뒀어.", when: { anyUp: true, goodMonth: true } },
    { id: "ty-down", text: "{mainYear}년엔 [분야] 쪽은 조심하며 다지는 게 좋아. 열두 달 표의 조심할 달은 [월]이야.", when: { anyDown: true, cautionMonth: true } },
  ],
  money: [
    { id: "mo-up", when: { up: "money", goodMonth: true, cautionMonth: true }, text: "네 돈은 [핵심 단어] 쪽으로 들어오는 사주야. 열두 달 표의 좋은 달 [월] 쪽에서 돈 문이 열리기 쉽고, 조심할 달엔 지갑을 단단히 닫는 게 좋아." },
    { id: "mo-down", when: { down: "money", cautionMonth: true }, text: "{mainYear}년 돈은 들어오는 것보다 지키는 쪽이 먼저야. 새는 곳은 [핵심 단어]고, 조심할 달인 [월]엔 지갑을 단단히 닫는 게 좋아." },
    { id: "mo-steady", when: { steady: "money" }, text: "{mainYear}년 돈은 큰 출렁임 없이 이어지기 쉬워. 그래도 [핵심 단어]에서만큼은 새지 않게 챙겨 두는 게 좋아." },
    { id: "mo-0", text: "돈이 들어오는 길과 새는 길을 따로 짚었어. 네 돈 감각의 중심은 [핵심 단어]야." },
  ],
  career: [
    { id: "ca-up", when: { up: "work" }, text: "네가 가장 빛나는 자리는 [핵심 단어]야. {mainYear}년은 일 쪽 문이 열리는 해라 움직이기 좋은 때를 짚어 뒀어." },
    { id: "ca-down", when: { down: "work" }, text: "{mainYear}년 일은 넓히기보다 다지는 쪽이 유리해. 네 강점인 [핵심 단어]를 무기로 삼아 봐." },
    { id: "ca-steady", when: { steady: "work" }, text: "{mainYear}년 일은 큰 변화 없이 이어지기 쉬워. 네가 오래 버틸 일의 결은 [핵심 단어]야." },
    { id: "ca-young", when: { age: ["u30", "30s"] }, text: "배우고 시험해 보기 좋은 결이 네게 있어. 그 중심은 [핵심 단어]야." },
    { id: "ca-senior", when: { age: ["50s", "60p"] }, text: "오래 쌓아 온 경험을 어디에 쓸지가 중요한 시기야. 네 경험의 중심은 [핵심 단어]야." },
    { id: "ca-0", text: "맞는 일의 결, 성취가 붙는 시기, 조심할 점을 짚었어. 네 일의 키워드는 [핵심 단어]야." },
  ],
  love: [
    { id: "lo-s-up", when: { marital: ["single"], up: "bond" }, text: "{mainYear}년엔 인연의 흐름이 열리기 쉬워. 네가 마음을 여는 순서는 [핵심 단어]부터야." },
    { id: "lo-s-down", when: { marital: ["single"], down: "bond" }, text: "{mainYear}년 인연은 서두르기보다 천천히 다지는 흐름이야. 네가 상처받기 쉬운 지점은 [핵심 단어]야." },
    { id: "lo-s-0", when: { marital: ["single"] }, text: "네가 사람에게 마음을 여는 방식은 [핵심 단어]야. 인연이 움직이기 좋은 해도 짚어 뒀어." },
    { id: "lo-u-up", when: { marital: ["unknown"], up: "bond" }, text: "{mainYear}년엔 인연·애정 쪽 흐름이 열리기 쉬워. 마음 가는 사람이 있다면 [핵심 단어]를 먼저 살펴 봐." },
    { id: "lo-u-0", when: { marital: ["unknown"] }, text: "곁에 누가 있든 없든, 네가 사람을 대하는 방식은 [핵심 단어]야. 지금 상황에 맞춰 읽을 수 있게 풀어 놨어." },
    { id: "lo-m-up", when: { marital: ["married"], goodMonth: true }, text: "{mainYear}년 부부 사이의 결은 [핵심 단어]야. 마음을 전하기 좋은 때는 열두 달 표의 [월] 쪽이야." },
    { id: "lo-m-down", when: { marital: ["married"], down: "bond" }, text: "{mainYear}년엔 부부 사이에 말이 엇갈리기 쉬운 때가 있어. 그때 풀어내는 열쇠는 [핵심 단어]야." },
    { id: "lo-m-0", when: { marital: ["married"] }, text: "배우자와의 관계에서 네가 가장 아끼는 건 [핵심 단어]야. 서로 편해지는 방식도 짚어 뒀어." },
    { id: "lo-d-up", when: { marital: ["divorced"], up: "bond" }, text: "{mainYear}년엔 마음을 다시 여는 흐름이 생기기 쉬워. 새 동반자를 생각한다면 [핵심 단어]를 기준으로 삼아 봐." },
    { id: "lo-d-0", when: { marital: ["divorced"] }, text: "예전 관계에서 배운 것이 지금 사람을 고르는 기준이 돼. 네 기준의 중심은 [핵심 단어]야." },
    { id: "lo-w-1", when: { marital: ["widowed"] }, text: "소중한 사람을 보낸 뒤의 마음을 조심스럽게 읽었어. 지금 네게 위로가 되는 건 [핵심 단어]야." },
    { id: "lo-w-2", when: { marital: ["widowed"] }, text: "새로운 동반자를 생각한다면 서두르지 않는 흐름이 맞아. 마음이 편해지는 순서는 [핵심 단어]부터야." },
  ],
  marriage: [
    { id: "ma-s-up", when: { marital: ["single"], up: "marriage" }, text: "{mainYear}년엔 함께하는 삶을 구체적으로 그려 보기 좋은 흐름이야. 그 기준의 중심은 [핵심 단어]야." },
    { id: "ma-s-0", when: { marital: ["single"] }, text: "결혼은 서두른다고 되는 게 아니라 네 기준이 먼저야. 함께 사는 삶에서 네가 놓치기 싫은 건 [핵심 단어]야." },
    { id: "ma-u-0", when: { marital: ["unknown"] }, text: "결혼 여부와 상관없이 네가 함께 사는 삶에서 중요하게 여기는 건 [핵심 단어]야. 지금 상황에 맞춰 읽을 수 있게 써 뒀어." },
    { id: "ma-m-up", when: { marital: ["married"], up: "marriage", goodMonth: true }, text: "{mainYear}년엔 가정 쪽 흐름이 열려. 함께 계획을 세우기 좋은 때는 열두 달 표의 [월] 쪽이야." },
    { id: "ma-m-down", when: { marital: ["married"], down: "marriage" }, text: "{mainYear}년엔 가정 쪽에서 서로 한 박자 쉬어 가는 게 좋아. 갈등을 줄이는 열쇠는 [핵심 단어]야." },
    { id: "ma-m-steady", when: { marital: ["married"], steady: "marriage" }, text: "{mainYear}년 가정 쪽은 큰 변화 없이 이어지기 쉬워. 가정의 중심을 잡아 주는 건 [핵심 단어]야." },
    { id: "ma-m-0", when: { marital: ["married"] }, text: "가정에서 서로 지켜야 할 기준을 짚었어. 네가 가장 중요하게 여기는 건 [핵심 단어]야." },
    { id: "ma-d-0", when: { marital: ["divorced"] }, text: "다시 함께 사는 삶을 생각한다면 기준이 먼저야. 새 동반자 관점에서 네가 놓치지 말아야 할 건 [핵심 단어]야." },
    { id: "ma-d-1", when: { marital: ["divorced"] }, text: "혼자 꾸리는 생활의 안정이 먼저야. 그 안정은 [핵심 단어]에서 시작돼." },
    { id: "ma-w-0", when: { marital: ["widowed"] }, text: "혼자 꾸리는 삶의 리듬을 [핵심 단어]부터 다시 세우면 한결 편해져. 새 인연을 생각한다면 그 기준도 함께 짚어 뒀어." },
    { id: "ma-w-1", when: { marital: ["widowed"] }, text: "가정의 빈자리를 채우는 방식은 사람마다 달라. 네게 맞는 방식의 중심은 [핵심 단어]야." },
  ],
  health: [
    { id: "he-up", when: { up: "health" }, text: "{mainYear}년엔 컨디션이 비교적 안정적으로 이어지기 쉬워. 그래도 [핵심 단어]를 챙기면 훨씬 가벼워져." },
    { id: "he-down", when: { down: "health", cautionMonth: true }, text: "{mainYear}년엔 컨디션 관리에 신경 쓸 때가 있어. 열두 달 표의 조심할 달엔 일정을 헐렁하게 두고, 먼저 챙길 건 [핵심 단어]야." },
    { id: "he-1", text: "네 컨디션이 오르내리는 결과 관리하기 좋은 때를 생활 리듬으로 풀었어. 컨디션 신호는 [핵심 단어]에서 먼저 드러나기 쉬워." },
    { id: "he-2", text: "무리하기 쉬운 시간대와 회복하기 좋은 습관을 짚었어. 네게 맞는 쉬는 방식은 [핵심 단어]야." },
  ],
  people: [
    { id: "pe-up", when: { up: "people" }, text: "{mainYear}년엔 사람 쪽 흐름이 열려서 귀인과 닿기 좋은 때야. 네게 힘이 되는 사람의 결은 [핵심 단어]야." },
    { id: "pe-down", when: { down: "people" }, text: "{mainYear}년엔 사람 사이에서 거리 조절이 필요한 때가 있어. 부딪히기 쉬운 상대의 결은 [핵심 단어]야." },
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
    { id: "an-n1", when: { question: false }, text: "{concern} 쪽 고민을 중심으로 올해 짚어 둘 한 가지를 정했어. 그 한 가지의 이름은 [핵심 단어]야." },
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
  return text.replaceAll("{mainYear}", String(ctx.mainYear)).replaceAll("{concern}", ctx.concern);
}

/** 입력값 해시(seed)로 한 문장을 고른다. 같은 seed·ctx면 같은 문장 */
export function pickTeaser(id: string, ctx: TeaserCtx, seed: string): Teaser | null {
  const list = eligibleTeasers(id, ctx);
  if (!list.length) return null;
  const t = list[fnv(`${seed}:${id}`) % list.length];
  return { ...t, text: fill(t.text, ctx) };
}

/** 열두 달 표 한 줄 맛보기(별점이 가장 높은 달·가장 낮은 달에만) */
export const MONTH_TEASERS = {
  best: "이 달은 [분야] 쪽 문이 열려.",
  warm: "이 달은 [분야] 쪽부터 다져 두기 좋아.",
  worst: "이 달은 [분야] 쪽에서 한 박자 쉬어 가는 게 좋아.",
} as const;
