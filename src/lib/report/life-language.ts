/**
 * 생활 언어 재료 — 열두 달·한 해·미래 연도·나이를 "이 시기에 일어나는 일 → 할 일·피할 일"로 코드가 만든다.
 * 엔진의 점수(분야별)만 읽고, 오행·자리 이름·십신 풀이 말·비유는 한 글자도 쓰지 않는다(열두 달 블록 금지어 0건 보증).
 * AI는 이 문장의 뜻을 자기 말로 풀어 쓴다. AI 호출 0회.
 */
import { yearDirectionsOf, yearSummaryLine } from "./year-tone";
import { questionMonthSignal } from "../saju/month-scores";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { FIELD_W, fieldLabel as rawFieldLabel, type FieldId, type FieldScores } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import { isPregnantQuestion, loveKindOf, lovePhraseOf, parseQuestionIntent, phraseForms, questionPhraseOf } from "./question-intent";
import { buildFixedCoreMonths, daewoonChangeYms, tenseOfMonth, monthTagToCustomerLabel, planQuestionTimingForChart } from "../saju/month-scores";
import { childPremise, classifyQuestion, type QuestionType } from "./question-type";
import { ageInYear } from "./timing-plan";
import { findLowestEnergyMonth } from "../saju/preview";
import { placeOfDomain, todoFor, signalsOf, type Domain, type PlaceCtx } from "./signals";
import { similarity } from "./deletions";
import { buildTimingPlan } from "./timing-plan";

export type Dir = "up" | "steady" | "down";

/** 생활 언어에서 쓰는 분야 이름: 자녀는 결혼·가정 장에서만 쓰므로 여기서는 "아이·가족"이라 부른다 */
function fieldLabel(f: FieldId, married: boolean, kids = false): string {
  return f === "child" ? (kids ? "아이·가족" : "가족") : rawFieldLabel(f, married);
}

/** 열두 달 블록이 쓰는 분야(일·돈·사람·몸·결정) */
const MONTH_FIELDS: FieldId[] = ["money", "work", "people", "bond", "health"];

/** 이 달에 일어나는 일 — 분야 × 방향 × 변형 */
const EVENT: Record<FieldId, Record<Dir, string[]>> = {
  money: {
    up: ["돈이 들어오거나 수입을 넓힐 기회가 생겨", "벌이를 키울 제안이나 돈 이야기가 오가", "미뤄 둔 돈 문제가 풀리면서 손에 쥐는 게 늘어", "새 수입원이나 거래가 눈에 띄게 늘어", "돈을 모을 계획이 현실이 돼"],
    steady: ["큰 변화 없이 돈이 꾸준히 오가", "수입과 지출이 안정된 선에서 돌아가", "돈은 새로 벌이기보다 정리할 일이 많아져", "한 번에 크게 늘기보다 차근차근 쌓여", "돈 흐름이 조용해서 점검하기 좋아"],
    down: ["지출이 늘거나 돈이 새", "갑작스러운 비용이나 빌려 달라는 부탁이 생겨", "돈 때문에 마음이 흔들리는 일이 생겨", "수입보다 나가는 돈이 앞서", "충동적인 소비나 계약 실수가 나와"],
  },
  work: {
    up: ["일에서 맡을 일이 늘고 인정받을 자리가 생겨", "일이 한 단계 올라서는 제안이나 평가가 와", "맡은 일의 성과가 눈에 띄게 드러나", "일하는 방식을 바꿀 좋은 계기가 생겨", "함께 일할 사람이나 기회가 열려"],
    steady: ["일이 큰 변화 없이 이어져", "하던 일을 다듬고 기반을 넓히게 돼", "일에서는 새 시작보다 마무리와 정리가 어울려", "업무 속도가 고르게 유지돼", "일의 방향을 차분히 확인하기 좋아"],
    down: ["일에서 부담과 요구가 한꺼번에 커져", "일정이 꼬이거나 책임질 일이 늘어", "일하는 사람들과 의견이 부딪혀", "성과가 기대만큼 안 보여 마음이 조급해져", "일을 그만두거나 바꾸고 싶은 마음이 올라와"],
  },
  people: {
    up: ["사람 덕을 보거나 모임·연락이 늘어", "도와줄 사람이 먼저 손을 내밀어", "오랜만의 연락이나 새로운 사람과 연결이 생겨", "주변에서 응원과 추천이 들어와", "사람들 사이에서 내 말의 힘이 커져"],
    steady: ["사람 관계가 무난하게 유지돼", "가까운 사람들과 안부를 나누며 지내", "새로 사람을 만나기보다 있던 사람을 돌볼 때야", "모임이나 연락이 평소 수준으로 이어져", "관계가 조용히 이어져"],
    down: ["사람 사이에서 말이 어긋나", "믿었던 사람과 오해가 생겨", "주변 부탁이 몰려 지쳐", "서운한 일이 쌓이거나 거리가 멀어져", "모임에서 괜한 말다툼이 생겨"],
  },
  bond: {
    up: ["새로운 만남이나 가까운 사이의 대화가 늘어", "마음이 가는 사람과 가까워질 계기가 생겨", "서로의 마음을 확인할 기회가 열려", "모임이나 지인 자리에서 눈에 띄는 사람을 만나", "가까운 사람과 따뜻한 시간이 늘어"],
    steady: ["가까운 사이가 큰 변화 없이 이어져", "관계는 서두르지 말고 지켜보는 게 어울려", "연락은 이어지지만 속도는 느려", "마음은 있지만 표현은 아끼게 돼", "가까운 사람과 일상을 나누며 지내"],
    down: ["가까운 사이에서 말이 엇갈려", "연락이 뜸해지거나 마음의 거리가 생겨", "작은 일에 예민해져 다퉈", "기대와 현실의 차이로 서운해져", "관계에서 결정을 서두르다 후회해"],
  },
  health: {
    up: ["몸의 컨디션이 안정되고 기운이 돌아", "운동이나 생활 습관을 바로잡기 좋아", "잠과 식사가 규칙을 되찾아", "피로가 풀리고 활력이 붙어", "몸을 돌보려는 마음이 행동으로 이어져"],
    steady: ["몸 컨디션이 평소 수준으로 이어져", "큰 탈 없이 무난하게 지나가", "몸은 평소대로지만 무리하면 바로 티가 나", "생활 리듬을 유지하는 것만으로 충분해", "컨디션이 잔잔하게 흘러가"],
    down: ["몸이 먼저 피곤 신호를 보내", "잠이 줄거나 소화가 불편해져", "무리한 일정 뒤에 한꺼번에 지쳐", "긴장이 쌓여 어깨나 목이 뻣뻣해져", "몸과 마음이 같이 처져"],
  },
  marriage: { up: [], steady: [], down: [] },
  child: { up: [], steady: [], down: [] },
};

/** 할 일 — 분야 × 방향 × 변형 */
const TODO: Record<FieldId, Record<Dir, string[]>> = {
  money: {
    up: ["미뤄 둔 제안이나 가격 이야기를 먼저 꺼내 봐", "수입을 늘릴 일 하나를 골라 바로 움직여 봐", "들어온 돈의 일부를 먼저 떼어 두는 게 좋아", "견적과 계획을 숫자로 정리해 두면 좋아", "믿을 만한 사람에게 협업을 제안해 봐"],
    steady: ["고정 지출을 한 번 점검해 봐", "가계부나 통장을 정리하며 기반을 다져 둬", "작은 저축 습관을 하나 만들어 봐", "계약서와 약정 내용을 다시 읽어 봐", "새 투자보다 있는 것을 지키는 쪽을 택해 봐"],
    down: ["큰 지출과 서명은 한 걸음 미뤄 둬", "빌려 주거나 보증 서는 일은 피해야 해", "결제 전에 하루를 두고 다시 생각해 봐", "지출 한도를 먼저 정해 두는 게 좋아", "충동적인 구매와 투자는 접어 둬"],
  },
  work: {
    up: ["내 성과를 눈에 보이게 정리해 보여 줘", "제안받은 일은 조건을 확인한 뒤 받아들여 봐", "미뤄 둔 일을 이 달에 하나 끝내 봐", "함께할 사람에게 먼저 연락해 봐", "새 역할에 필요한 준비를 지금 시작해 봐"],
    steady: ["하던 일의 기반을 하나 더 단단히 해 둬", "일의 순서와 우선순위를 다시 정리해 봐", "배울 거리를 하나 정해서 꾸준히 해 봐", "작은 개선을 하나씩 쌓아 가 봐", "서두르지 말고 마감만 지켜 봐"],
    down: ["큰 결정이나 사표는 한 걸음 미뤄 둬", "말과 서면 기록을 한 번 더 확인해 봐", "일을 혼자 끌어안지 말고 나눠 맡겨 봐", "다투더라도 결론은 며칠 뒤로 미뤄 둬", "무리한 약속은 줄이고 쉬는 시간을 먼저 넣어 둬"],
  },
  people: {
    up: ["도움을 주는 사람에게 먼저 고마움을 전해 봐", "모임이나 추천받은 자리에 한 번 나가 봐", "연락을 미뤄 둔 사람에게 먼저 안부를 건네 봐", "내 부탁도 솔직하게 꺼내 봐", "새 사람과는 가볍게 시작해 봐"],
    steady: ["가까운 사람에게 안부를 한 번 더 전해 봐", "관계에서 무리한 약속은 하지 않아도 돼", "오래 알던 사람과 시간을 보내 봐", "경계는 부드럽게 지키며 지내 봐", "말수를 줄이고 들어 주는 쪽이 좋아"],
    down: ["감정이 올라올 땐 대답을 하루 미뤄 봐", "험담이나 뒷말이 오가는 자리는 피해야 해", "부탁은 거절할 건 거절해도 괜찮아", "오해는 문자보다 직접 만나 풀어 봐", "믿고 맡길 일은 한 번 더 확인해 봐"],
  },
  bond: {
    up: ["마음이 가는 사람에게 먼저 연락해 봐", "만남 자리를 한 번 만들어 봐", "솔직한 마음을 부담 없이 표현해 봐", "지인이 권하는 자리는 가볍게 응해 봐", "가까운 사람과 둘만의 시간을 잡아 봐"],
    steady: ["서두르지 말고 대화를 이어 가 봐", "관계의 속도를 상대에게 맞춰 봐", "함께하는 일상을 하나 만들어 봐", "기대를 줄이고 있는 그대로 봐 줘", "표현을 아끼지 말고 짧게라도 전해 봐"],
    down: ["중요한 결정이나 확답은 미뤄 둬", "다툰 날은 결론을 내지 않는 게 좋아", "서운한 마음은 감정이 가라앉은 뒤에 말해 봐", "상대를 시험하는 말은 피해야 해", "혼자 오해하기 전에 한 번 물어봐"],
  },
  health: {
    up: ["좋아진 컨디션에 운동 습관을 하나 붙여 봐", "건강 검진이나 점검을 미뤄 뒀다면 이 달에 해 봐", "규칙적인 수면 시간을 정해 봐", "식사를 거르지 않고 챙겨 봐", "가벼운 걷기부터 시작해 봐"],
    steady: ["지금 리듬을 그대로 지켜 봐", "수면과 식사를 일정하게 유지해 봐", "물 마시기와 스트레칭을 챙겨 봐", "과로하지 않는 선에서 일정을 짜 봐", "작은 불편은 바로 쉬어 주는 게 좋아"],
    down: ["무리한 일정은 줄이고 쉬는 날을 먼저 넣어 둬", "늦은 밤 일과 과음은 피해야 해", "몸이 보내는 신호를 넘기지 말고 쉬어 줘", "불편이 이어지면 병원에서 확인받아 봐", "카페인과 야식을 줄여 봐"],
  },
  marriage: { up: [], steady: [], down: [] },
  child: { up: [], steady: [], down: [] },
};

const DIR_LABEL: Record<string, Dir> = { 기회: "up", 재물: "up", 귀인: "up", 연애: "up", 다지기: "steady", 휴식: "steady", 주의: "down" };

export type MonthLife = {
  ym: string;
  /** 코드가 정한 달 이름(좋은 달·다지기 달·쉬어 가는 달·조심할 달) */
  label: string;
  moving: boolean;
  /** 이 달에 일어나는 일(한 문장) */
  happen: string;
  /** 할 일과 피할 일(한 문장) */
  todo: string;
  field: FieldId;
  dir: Dir;
  /** 질문 시기 결론의 달이면 최적·차선(재료에 결론을 넣어 같은 방향으로 쓰게 한다) */
  question?: "최적" | "차선";
  /** 질문 달 순위(1=가장 좋은 달, 2=두 번째, 3=세 번째) */
  qRank?: 1 | 2 | 3;
  /** 같은 영역이 3개 달을 넘지 않게 세는 이름 */
  domain: string;
  /** 연애·결혼 장이 짚는 달이면 그 장(재료에 그 장의 결론을 넣어 같은 방향으로 쓰게 한다) */
  chapterConclusion?: "love" | "marriage";
  /** 결제일 이전(이미 지난·진행 중) 달 — 한 문장 과거형으로만 쓰고 할 일 추천을 붙이지 않는다 */
  past?: boolean;
  /** 결제일이 든 달('지금 달') — 현재형 한 문장 + 남은 날을 위한 가벼운 할 일 한 문장, 표식·추천 없음 */
  current?: boolean;
  /** 코드가 조립한 그 달 풀이 최종 문장(열두 달 블록에 그대로 들어간다. AI는 열두 달을 쓰지 않는다) */
  text: string;
  /** 열두 달 풀이 끝에 붙은 분야 표식 문장(질문·연애·결혼 달만. 장 재료에 같은 문장을 넘겨 설명이 표식과 같은 방향이 되게 한다) */
  marker?: string;
  /** 표식이 뜻하는 일(예: "원하는 생활 기준을 정리하기")과 순위(질문 달 1~3, 연애·결혼 달 null). 다듬을 때 표현은 바꿔도 이 뜻은 지킨다 */
  markerP?: string;
  markerRank?: 1 | 2 | 3 | null;
};

/** 신호 문장 변형이 다 쓰였을 때 쓰는 분야 없는 할 일(다른 분야 문장이 섞이지 않게 방향별로만) */
export const GENERIC_TODO: Record<Dir, string[]> = {
  down: [
    "일정을 느슨하게 잡고 큰 약속은 미뤄 둬",
    "중요한 말은 한 번 더 확인한 뒤에 전해",
    "피곤 신호를 무시하지 말고 쉬는 시간을 먼저 챙겨",
    "급한 결정은 하루 묵힌 뒤에 내려",
    "남의 부탁은 한꺼번에 받지 말고 하나씩 정리해",
    "기대를 낮추고 지금 할 수 있는 일부터 끝내",
    "감정이 큰 날에는 중요한 연락을 미뤄 둬",
    "돈이 나가는 일은 한 번 더 따져 보고 정해",
  ],
  steady: [
    "하던 일을 차분히 이어 가면서 한 가지만 더 다져 봐",
    "정리하지 못한 일 하나를 이 달에 끝내 봐",
    "새 계획은 종이에 적어 순서만 정해 둬",
    "무리하지 말고 내 속도로 한 걸음만 더 가 봐",
    "얻은 것을 한 줄로 기록해 둬",
    "일정에 여유를 한 칸 먼저 만들어 둬",
    "미뤄 둔 연락 하나를 정리해 둬",
    "지금 쥐고 있는 것부터 점검해 봐",
  ],
  up: [
    "생각해 둔 일을 작게 먼저 시작해 봐",
    "가까운 사람에게 안부를 먼저 전해 봐",
    "좋은 흐름이니 미뤄 둔 연락부터 해 봐",
    "해 보고 싶던 일 하나를 일정에 넣어 봐",
    "도움을 받을 수 있는 자리에 먼저 나가 봐",
    "이 달에 한 가지는 끝까지 마무리해 봐",
    "내 의견을 정리해 한 번 말해 봐",
    "작은 성공을 눈에 보이게 적어 둬",
  ],
};

/** 상황별 달 문장(질문 장 달에 쓴다): 이미 임신 중 / 지금 만나는 사람이 있음 / 이미 헤어짐 */
export const PREG = {
  event: ["몸이 가벼워지고 컨디션이 올라와", "피로가 풀리고 입맛과 잠이 안정돼", "몸이 한결 편안해져 일정 짜기가 수월해", "몸 상태가 안정돼 미뤄 둔 준비를 챙길 여유가 생겨", "컨디션이 오르면서 마음이 한결 느긋해져"],
  todo: ["규칙적인 수면 시간을 정해 두고 몸이 보내는 신호에 맞춰 일정을 줄여 봐", "가벼운 걷기로 몸을 풀고 아기 맞을 준비물을 하나씩 챙겨 봐", "정기 검진 일정을 미리 확인해 두고 필요한 준비를 해 둬", "필요한 준비를 목록으로 적어 우선순위부터 정해 봐", "쉬는 시간을 일정에 먼저 넣어 두고 무리하지 마"],
};
export const PARTNER = {
  event: ["지금 관계를 솔직하게 짚어 볼 기회가 와", "서로 하고 싶은 말을 꺼내기 좋은 흐름이 와", "둘 사이의 속도와 마음을 확인할 일이 생겨", "함께 앞으로를 이야기할 자리가 자연스럽게 열려", "상대의 마음과 내 마음의 거리를 가늠할 일이 생겨"],
  todo: ["답을 서두르지 말고 하고 싶은 말을 하나씩 꺼내 봐", "상대 얘기를 끝까지 들은 뒤에 내 마음을 정리해 봐", "둘이서 앞으로를 어떻게 그리는지 한 번 이야기해 봐", "서운했던 일은 감정이 가라앉은 날에 차분히 말해 봐", "이 관계에서 내가 바라는 것을 한 줄로 적어 봐"],
};
export const BROKE = {
  event: ["마음을 정리하고 다음을 준비할 힘이 생겨", "지난 관계를 담담하게 돌아볼 여유가 생겨", "미뤄 둔 마음의 매듭을 풀 계기가 와", "혼자 있는 시간이 오히려 편해지는 흐름이 와", "다음 사람을 보는 눈이 또렷해지는 일이 생겨"],
  todo: ["지난 일을 한 번만 글로 적어 정리해 봐", "연락할지 말지는 마음이 가라앉은 날에 정해", "다음 관계에서 내가 바라는 것을 정리해 봐", "혼자 즐길 수 있는 일정을 하나 먼저 잡아 봐", "지나간 사람 얘기는 가까운 사람에게 털어놓아 봐"],
};
/** 장소 영역(집안·직장·가까운 사이·진행 중인 일·일 전반)의 지난 달/지금 달 문장 */
export const PAST_UP = ["{P} 반가운 소식이나 기회가 따랐을 거야.", "{P} 일이 순조롭게 풀렸을 거야.", "{P} 마음이 놓이는 일이 있었을 거야."];
export const PAST_STEADY = ["{P} 큰 변화 없이 차분히 지나갔을 거야.", "{P} 하던 대로 이어 가며 지냈을 거야.", "{P} 눈에 띄는 일 없이 흘러갔을 거야."];
export const PAST_DOWN = ["{P} 마음 쓸 일이 쌓였을 거야.", "{P} 부담과 마찰이 있었을 거야.", "{P} 신경 쓸 일이 한꺼번에 몰렸을 거야."];
export const CUR_UP = ["요즘 {P} 좋은 흐름이 이어지고 있지.", "요즘 {P} 일이 무리 없이 풀리고 있지.", "요즘 {P} 마음이 놓이는 일이 이어지고 있지."];
export const CUR_STEADY = ["요즘 {P} 큰 변화 없이 차분하게 이어지고 있지.", "요즘 {P} 하던 대로 무난하게 지나가고 있지.", "요즘 {P} 눈에 띄는 일 없이 흘러가고 있지."];
export const CUR_DOWN = ["요즘 {P} 신경 쓸 일이 이어지고 있지.", "요즘 {P} 마음 쓸 일이 쌓이고 있지.", "요즘 {P} 부담이 조금씩 따라붙고 있지."];
/** 십신·분야 영역(돈·배움·말·함께 가는 사람·몸·사람 관계)은 자리 말 없이 그 주제 전용 문장 */
export const TOPIC_PAST: Record<string, { up: string[]; steady: string[]; down: string[] }> = {
  money: { up: ["돈 쪽으로 반가운 소식이 따랐을 거야.", "수입이 늘 만한 일이 있었을 거야."], steady: ["돈의 흐름은 큰 변화 없이 지나갔을 거야.", "수입과 지출이 평소대로 돌아갔을 거야."], down: ["돈 때문에 마음 쓸 일이 있었을 거야.", "나가는 돈이 신경 쓰였을 거야."] },
  study: { up: ["배울 거리와 도움이 따랐을 거야.", "도움받을 일이 반갑게 이어졌을 거야."], steady: ["배움과 도움은 하던 대로 이어졌을 거야.", "도움받는 일이 무난하게 지나갔을 거야."], down: ["기대한 도움이 더디게 왔을 거야.", "도움받을 일이 마음처럼 풀리지 않았을 거야."] },
  expr: { up: ["내 말과 결과물이 잘 받아들여졌을 거야.", "내놓은 솜씨가 인정받았을 거야."], steady: ["말과 결과물은 차분히 지나갔을 거야.", "내놓은 일이 큰 변화 없이 이어졌을 거야."], down: ["말 한마디로 마음 쓸 일이 있었을 거야.", "내놓은 결과물이 기대만큼 안 따라왔을 거야."] },
  rival: { up: ["함께하는 사람의 힘을 받았을 거야.", "내 편의 응원이 힘이 됐을 거야."], steady: ["함께하는 사람들과 무난히 지냈을 거야.", "주변 사람들과 큰일 없이 지냈을 거야."], down: ["나눠야 할 몫으로 마음 쓸 일이 있었을 거야.", "함께하는 사람과 몫을 두고 신경 쓰였을 거야."] },
  body: { up: ["몸 컨디션이 좋았을 거야.", "몸이 한결 가벼웠을 거야."], steady: ["몸은 평소대로 지나갔을 거야.", "큰 탈 없이 무난하게 지냈을 거야."], down: ["몸이 피곤 신호를 보냈을 거야.", "무리한 일정 뒤에 몸이 지쳤을 거야."] },
  people: { up: ["사람 덕을 본 일이 있었을 거야.", "도와줄 사람이 먼저 손을 내밀었을 거야."], steady: ["사람 관계가 무난했을 거야.", "가까운 사람들과 평소처럼 지냈을 거야."], down: ["사람 사이에서 마음 쓸 일이 있었을 거야.", "말이 어긋난 일이 있었을 거야."] },
};
export const TOPIC_CUR: Record<string, { up: string[]; steady: string[]; down: string[] }> = {
  money: { up: ["요즘 돈 쪽으로 반가운 흐름이 이어지고 있지."], steady: ["요즘 돈의 흐름은 큰 변화 없이 이어지고 있지."], down: ["요즘 나가는 돈이 신경 쓰이는 일이 이어지고 있지."] },
  study: { up: ["요즘 배울 거리와 도움이 따르고 있지."], steady: ["요즘 배움과 도움은 하던 대로 이어지고 있지."], down: ["요즘 기대한 도움이 더디게 오고 있지."] },
  expr: { up: ["요즘 내 말과 결과물이 잘 받아들여지고 있지."], steady: ["요즘 말과 결과물은 차분히 이어지고 있지."], down: ["요즘 말 한마디에 마음 쓸 일이 이어지고 있지."] },
  rival: { up: ["요즘 함께하는 사람의 힘을 받고 있지."], steady: ["요즘 함께하는 사람들과 무난히 지내고 있지."], down: ["요즘 나눠야 할 몫이 신경 쓰이고 있지."] },
  body: { up: ["요즘 몸 컨디션이 좋은 쪽으로 이어지고 있지."], steady: ["요즘 몸은 평소대로 이어지고 있지."], down: ["요즘 몸이 피곤 신호를 보내고 있지."] },
  people: { up: ["요즘 사람 덕을 보는 일이 이어지고 있지."], steady: ["요즘 사람 관계가 무난하게 이어지고 있지."], down: ["요즘 사람 사이에서 마음 쓸 일이 이어지고 있지."] },
};
/** 지금 달의 가벼운 할 일: 그 달의 분야(키)에 맞춘다 */
export const CUR_TODO: Record<string, { up: string[]; steady: string[]; down: string[] }> = {
  money: { up: ["미뤄 둔 돈 이야기를 하나만 정리해 봐"], steady: ["수입과 지출을 한 번 점검해 둬"], down: ["나가는 돈은 한 번 더 따져 보고 정해"] },
  study: { up: ["배울 거리 하나를 정해서 시작해 봐"], steady: ["하던 공부를 한 줄로 정리해 둬"], down: ["도움을 청할 사람을 미리 적어 둬"] },
  expr: { up: ["내놓을 결과물 하나를 다듬어 봐"], steady: ["내 결과물을 한 번 정리해 둬"], down: ["중요한 말은 한 번 더 확인한 뒤에 전해"] },
  rival: { up: ["함께하는 사람에게 먼저 고마움을 전해 봐"], steady: ["함께 나눌 몫을 한 번 정리해 둬"], down: ["나눌 몫 이야기는 감정이 가라앉은 날에 꺼내"] },
  body: { up: ["가벼운 걷기로 컨디션을 이어 가 봐"], steady: ["잠과 식사 리듬을 한 번 점검해 둬"], down: ["쉬는 시간을 일정에 먼저 넣어 둬"] },
  people: { up: ["가까운 사람에게 안부를 먼저 전해 봐"], steady: ["연락이 뜸했던 사람에게 안부를 전해 봐"], down: ["부탁은 한꺼번에 받지 말고 하나씩 정리해"] },
  family: { up: ["집안 어른께 안부를 먼저 전해 봐"], steady: ["집안 이야기는 서두르지 말고 들어 봐"], down: ["집안 일은 한꺼번에 정하지 말고 하나씩 정리해"] },
  work: { up: ["맡은 일 하나를 마무리해 봐"], steady: ["하던 일을 한 번 점검해 둬"], down: ["무리한 일정은 줄이고 하나만 먼저 끝내"] },
  close: { up: ["가까운 사람과 짧은 대화를 나눠 봐"], steady: ["가까운 사람의 얘기를 끝까지 들어 봐"], down: ["서운한 말은 하루 묵힌 뒤에 꺼내"] },
  plan: { up: ["진행 중인 계획을 한 번 점검해 봐"], steady: ["계획의 순서를 종이에 적어 둬"], down: ["새 계획은 미루고 하던 것부터 챙겨"] },
  multi: { up: ["하루 일정에 여유를 한 칸 만들어 봐"], steady: ["이번 주 할 것을 세 줄로 정리해 둬"], down: ["급한 결정은 하루 묵힌 뒤에 내려"] },
};
const PLACE_KEYS = new Set(["family", "work", "close", "plan", "multi"]);

/** 키 → 장소 말(장소 영역만). 임신 중이면 시주는 앞으로의 계획, 기혼·자녀 질문이면 아이 쪽 */
function placeForKey(key: string, ctx: PlaceCtx, seed: number): string {
  // 지난 달·지금 달 문장: 미래를 가리키는 말을 쓰지 않고, 사이 말은 쓰지 않는다(서술이 관계형인지 모르므로 장소형만)
  const p = PLACE_KEYS.has(key) ? placeOfDomain(key as Domain, { ...ctx, future: false }, seed, "thing") : "생활 전반에서";
  return p || "생활 전반에서";
}

type MonthParts = { label?: string; reason?: string; ym: string; mo: number; dir: Dir; happen: string; todo: string; key: string; tense: "past" | "current" | "future"; question?: "최적" | "차선"; qRank?: 1 | 2 | 3; chapterConc?: "love" | "marriage" };

/** 첫 문장 시작 변형(같은 문장 시작이 열두 달에 3번 넘게 나오지 않게 달마다 고른다) */
const START_FUTURE = ["", "이 달은 ", "이 달에는 "];
const START_PAST = ["", "그 달에는 ", "그때는 "];
/** 지난 달의 코드 신호(열두 달 이름) 한 구절: 과거형 서술만, 조언·권유 없음. 같은 문장 앞에 붙어 달끼리 구별되게 한다(문장 수는 그대로 한 문장) */
export const PAST_LABEL: Record<string, string[]> = {
  "좋은 달": ["흐름이 열려 있던 달이라 ", "기운이 받쳐 주던 달이라 "],
  "다지기 달": ["기반을 다지던 달이라 ", "바탕을 쌓던 달이라 "],
  "쉬어 가는 달": ["숨을 고르던 달이라 ", "속도를 늦추던 달이라 "],
  "조심할 달": ["조심스럽던 달이라 ", "신경이 곤두서던 달이라 "],
};

/**
 * 분야 표식 틀(한 문장). p는 "이직 이야기를 꺼내기"처럼 -기로 끝나는 말이고 "…기에/…기엔" 조사를 붙인다.
 * 같은 블록 안에서 표식 문장의 앞 세 어절이 같으면 감사 실패라서, 블록 단위로 겹치지 않게 틀을 배정한다(assignMarkers).
 * "만약"·"차선"·"올해"는 쓰지 않는다.
 */
export function markerFrames(p: string, rank: 1 | 2 | 3 | null): string[] {
  const f = phraseForms(p);
  if (rank == null) {
    return [`${p}에 잘 맞는 달이야.`, `${f.cond} 이 달을 눈여겨봐.`, `이 달엔 ${p} 좋은 흐름이 열려.`, `이 달은 ${p}에 알맞은 달이야.`, `${p}엔 이 달이 제격이야.`];
  }
  if (rank === 1) {
    return [`이 달은 ${p}에 가장 알맞아.`, `${f.cond} 이 달이 제일 좋아.`, `${p}엔 이 달만 한 때가 없어.`, `${p}에 첫손에 꼽을 달이야.`];
  }
  if (rank === 2) {
    return [`${p}에 두 번째로 좋은 때야.`, `첫 번째 달을 놓쳤다면 이 달에 ${f.imp}.`, "한 번 더 기회를 잡는다면 이 달이야."];
  }
  return [`${p}에 세 번째로 좋은 때야.`, "앞선 두 달이 어렵다면 이 달도 괜찮아."];
}
const markerKey3 = (s: string): string => s.replace(/[.,!?]/g, "").split(/\s+/).slice(0, 3).join(" ");

/** 표식이 필요한 달들(달력 순서)에 블록 안에서 앞 세 어절이 겹치지 않는 틀을 배정한다(되짚기). 불가능하면 앞쪽 틀로 채운다 */
export function assignMarkers(items: { p: string; rank: 1 | 2 | 3 | null }[]): string[] {
  const frames = items.map((it) => markerFrames(it.p, it.rank));
  const pick: number[] = [];
  const used = new Set<string>();
  const dfs = (i: number): boolean => {
    if (i === items.length) return true;
    for (let k = 0; k < frames[i].length; k++) {
      const key = markerKey3(frames[i][(k + i) % frames[i].length]);
      if (used.has(key)) continue;
      used.add(key);
      pick[i] = (k + i) % frames[i].length;
      if (dfs(i + 1)) return true;
      used.delete(key);
    }
    return false;
  };
  if (!dfs(0)) return frames.map((fr, i) => fr[i % fr.length]);
  return frames.map((fr, i) => fr[pick[i]]);
}

function monthTextOf(chart: ChartFacts, m: MonthParts, startIdx = 0, marker = ""): string {
  const married = chart.maritalStatus === "married";
  const kids = childPremise(chart);
  const ctx: PlaceCtx = { kids, pregnant: isPregnantQuestion(chart.question, chart.concern), married };
  const sentence = (tense: "past" | "current"): string => {
    const topic = tense === "past" ? TOPIC_PAST[m.key] : TOPIC_CUR[m.key];
    if (topic) {
      const pool = m.dir === "up" ? topic.up : m.dir === "down" ? topic.down : topic.steady;
      return pool[m.mo % pool.length];
    }
    let P = placeForKey(m.key, ctx, m.mo);
    const pool = tense === "past" ? (m.dir === "up" ? PAST_UP : m.dir === "down" ? PAST_DOWN : PAST_STEADY) : m.dir === "up" ? CUR_UP : m.dir === "down" ? CUR_DOWN : CUR_STEADY;
    const raw = pool[m.mo % pool.length];
    // 한 문장에 "일"이 두 번 나오지 않게: 자리 말에 "일"이 있으면(일터에서) 직장으로, 그래도 겹치면 생활 전반으로
    if ((raw.match(/일/g) ?? []).length + (P.match(/일/g) ?? []).length > 1) P = P.includes("일터") ? "직장에서" : "생활 전반에서";
    if ((raw.match(/일/g) ?? []).length + (P.match(/일/g) ?? []).length > 1) P = "생활 전반에서";
    return raw.replace("{P}", P);
  };
  if (m.tense === "past") {
    const lab = m.label ? PAST_LABEL[m.label] : undefined;
    return (lab ? lab[m.mo % lab.length] : START_PAST[startIdx % START_PAST.length]) + sentence("past");
  }
  if (m.tense === "current") {
    const td = CUR_TODO[m.key];
    const todo = td ? (m.dir === "up" ? td.up : m.dir === "down" ? td.down : td.steady)[m.mo % (m.dir === "up" ? td.up : m.dir === "down" ? td.down : td.steady).length] : m.todo;
    return `${sentence("current")} 남은 날에는 ${todo}.`;
  }
  const body = `${START_FUTURE[startIdx % START_FUTURE.length]}${m.happen}. ${m.reason ? `${m.reason}. ` : ""}${m.todo}.`;
  const mark = marker ? ` ${marker}` : "";
  return `${body}${mark}`;
}

/** 관계 신호 문장에 주어가 없으면(서로 …) 배우자·연인·가까운 사람 중 맞는 주어를 붙인다 */
function withSubject(s: string, subject: string): string {
  return /^(?:가까운|배우자|연인|부부|상대|마음이 가는|새로운|모임|오랜만|주변|둘)/.test(s) ? s : `${subject}${s}`;
}

/** 자녀 질문 달의 할 일(연애 말투가 섞이지 않게 전용) */
const CHILD_TODO = ["서로가 바라는 가족의 모습을 먼저 이야기해 봐", "생활비와 일정 같은 현실 계획을 함께 맞춰 봐", "가족 계획에 대한 각자의 속도를 솔직하게 나눠 봐"];

const QUESTION_MONTH_FIELD: Partial<Record<QuestionType, FieldId>> = {
  money: "money",
  career: "work",
  love: "bond",
  marriage: "bond",
  child: "bond",
  health: "health",
  family: "people",
  exam: "work",
};

/** 달의 대표 분야: 방향에 따라 기준 대비 가장 높은(또는 가장 낮은) 분야 */
function fieldRanking(scores: FieldScores, dir: Dir): FieldId[] {
  const delta = (f: FieldId) => scores[f].score - FIELD_W.base[f];
  return [...MONTH_FIELDS].sort((a, b) => (dir === "down" ? delta(a) - delta(b) : delta(b) - delta(a)) || MONTH_FIELDS.indexOf(a) - MONTH_FIELDS.indexOf(b));
}
function monthField(scores: FieldScores, dir: Dir): FieldId {
  return fieldRanking(scores, dir)[0];
}

/** 분야 점수 문장이 속하는 영역(같은 영역이 3개 달을 넘지 않게 세는 이름) */
const FIELD_DOMAIN_KEY = (f: FieldId): string => (f === "health" ? "body" : f === "people" ? "people" : f === "bond" ? "close" : f === "money" ? "money" : "work");

const MOVING_PREFIX = "크게 바뀌거나 흔들리는 달이라 ";
const DOMAIN_CAP = 3;
/** 이미 쓴 문장과 이 이상 비슷하면 쓰지 않는다(후처리의 근접 중복 기준 0.8보다 낮게) */
const SIM_MAX = 0.74;

/** 두 문장이 두 어절 이상 이어서 같은 말을 쓰는가(한 달 안에서 같은 말이 반복되는지 본다) */
export function sharesPhrase(a: string, b: string, n = 2): boolean {
  const w = (s: string) => s.replace(/[.,!?]/g, "").split(/\s+/).filter(Boolean);
  const A = w(a);
  const B = w(b);
  const grams = new Set<string>();
  for (let i = 0; i + n <= A.length; i++) grams.add(A.slice(i, i + n).join(" "));
  for (let i = 0; i + n <= B.length; i++) if (grams.has(B.slice(i, i + n).join(" "))) return true;
  return false;
}
/** 할 일 문장에서 영역 이름 앞부분을 뺀 행동 부분 */
const actionKey = (t: string): string => t.replace(/^.*?에서는?\s+/, "");

/** 기혼이면 인연·만남 말 대신 부부 사이 말을 쓴다 */
const BOND_MARRIED: { event: Record<Dir, string[]>; todo: Record<Dir, string[]> } = {
  event: {
    up: ["부부 사이에 대화와 웃음이 늘어", "배우자와 마음을 확인할 따뜻한 시간이 생겨", "서로에게 고마운 마음을 표현할 계기가 생겨", "함께하는 시간이 늘고 사이가 가까워져", "배우자와 오붓한 시간을 만들 기회가 생겨"],
    steady: ["부부 사이가 큰 변화 없이 이어져", "배우자와 일상을 나누며 지내", "서로 표현은 아껴도 마음은 잔잔하게 이어져", "특별한 일 없이 평온하게 흘러가", "배우자와 속도를 맞춰 지내"],
    down: ["부부 사이에 말이 엇갈려", "배우자와 마음의 거리가 생겨", "작은 일에 예민해져 다퉈", "기대와 현실의 차이로 서운해져", "배우자와 결정을 두고 의견이 갈려"],
  },
  todo: {
    up: ["배우자에게 먼저 고마움을 표현해 봐", "둘만의 시간을 하루 정해 봐", "솔직한 마음을 부담 없이 전해 봐", "함께할 일을 하나 정해 봐", "작은 선물이나 안부로 마음을 전해 봐"],
    steady: ["서두르지 말고 대화를 이어 가 봐", "배우자의 속도에 맞춰 봐", "함께하는 일상을 하나 만들어 봐", "기대를 줄이고 있는 그대로 봐 줘", "표현을 아끼지 말고 짧게라도 전해 봐"],
    down: ["중요한 결정은 서로 감정이 가라앉은 뒤로 미뤄 둬", "다툰 날은 결론을 내지 않는 게 좋아", "서운한 마음은 가라앉은 뒤에 차분히 말해 봐", "상대를 시험하는 말은 피해야 해", "혼자 오해하기 전에 한 번 물어봐"],
  },
};

/**
 * 이혼·사별·선택 안 함: 지금 배우자가 있는지 없는지(또는 새 사람을 원하는지) 알 수 없다.
 * 만남·결혼·부부를 전제하지 않고 "마음을 나눌 가까운 관계"로만 쓴다(새 사람을 권하거나 재촉하지 않는다).
 */
const BOND_OPEN: { event: Record<Dir, string[]>; todo: Record<Dir, string[]> } = {
  event: {
    up: ["가까운 사람과 마음을 나눌 시간이 늘어", "관계에서 대화가 깊어질 계기가 생겨", "마음 편한 사람과의 거리가 가까워져", "오랜 지인과 다시 가까워질 자리가 생겨", "서로의 마음을 확인할 기회가 열려"],
    steady: ["가까운 관계가 큰 변화 없이 이어져", "마음 나눌 사람과 일상을 나누며 지내", "관계는 서두르지 않는 쪽이 어울려", "표현은 아껴도 마음은 잔잔하게 이어져", "특별한 일 없이 평온하게 흘러가"],
    down: ["가까운 사이에서 말이 엇갈려", "마음의 거리가 생겨 서운해져", "작은 일에 예민해져 다퉈", "기대와 현실의 차이로 서운해져", "관계의 결정을 서두르다 후회해"],
  },
  todo: {
    up: ["가까운 사람에게 안부를 먼저 전해 봐", "편한 사람과 둘만의 시간을 잡아 봐", "솔직한 마음을 부담 없이 표현해 봐", "오랜만의 모임에 가볍게 응해 봐", "마음 나눌 시간을 하루 정해 봐"],
    steady: ["서두르지 말고 대화를 이어 가 봐", "관계의 속도를 편하게 맞춰 봐", "함께하는 일상을 하나 만들어 봐", "기대를 줄이고 있는 그대로 봐 줘", "짧게라도 마음을 전해 봐"],
    down: ["중요한 결정이나 확답은 미뤄 둬", "다툰 날은 결론을 내지 않는 게 좋아", "서운한 마음은 가라앉은 뒤에 말해 봐", "상대를 시험하는 말은 피해야 해", "혼자 오해하기 전에 한 번 물어봐"],
  },
};

/** 관계 말의 갈래: 기혼 / 열린(이혼·사별·선택 안 함) / 미혼 */
export function relKindOf(chart: { maritalStatus: string }): "married" | "open" | "single" {
  const s = chart.maritalStatus;
  return s === "married" ? "married" : s === "single" ? "single" : "open";
}

/** 결혼·가정 장이 짚는 달(미혼): 관계를 구체적으로 정하는 쪽의 좋은 문장 */
const MARRIAGE_UP = {
  event: ["관계를 구체적으로 정하는 이야기가 오가", "앞날을 함께 그려 보는 대화가 깊어져", "서로의 생각을 맞춰 보는 자리가 생겨"],
  todo: ["서로의 생각을 솔직히 나눠 봐", "앞으로의 계획을 함께 그려 봐", "가족에게 서로를 알리는 자리를 가볍게 생각해 봐"],
};

/**
 * 결혼·가정 장이 짚는 달(미혼 + 지금 만나는 사람 없음): 결혼 이야기를 꺼내거나 가족에게 알리는 것이 아니라
 * 원하는 생활 기준을 정리하는 쪽(결혼 장의 "만나는 해 전에는 결혼 준비 행동 금지" 규칙과 맞춘다)
 */
const MARRIAGE_STANDARD = {
  event: ["함께 살고 싶은 모습이 또렷해지는 시간이 생겨", "원하는 생활 방식을 곰곰이 정리하게 돼", "결혼에서 바라는 기준이 차분히 잡혀"],
  todo: ["바라는 결혼 모습을 종이에 적어 봐", "함께 살고 싶은 모습을 한 줄로 정리해 봐", "결혼에서 포기할 수 없는 것을 하나 골라 봐"],
};

/** 이혼·사별·선택 안 함의 결혼·가정 장이 짚는 달: 결혼 준비가 아니라 "마음 기댈 사람, 곁의 관계"로만 쓴다(새 사람·결혼을 권하지 않는다) */
const MARRIAGE_OPEN = {
  event: ["마음 기댈 수 있는 관계가 또렷해져", "곁에 두고 싶은 사람과의 거리를 차분히 돌아보게 돼", "편안히 기댈 관계의 기준이 차분히 잡혀"],
  todo: ["마음 기댈 수 있는 사람에게 안부를 먼저 전해 봐", "곁에 있는 편한 사람과 시간을 함께 보내 봐", "편안한 관계가 어떤 모습인지 한 줄로 정리해 봐"],
};

type Cand = { key: string; happen: string; todo: (variant: number) => string; rank: number; field: FieldId; qcap?: number };

/** 신년 열두 달의 생활 언어 재료. 그 달의 가장 센 엔진 신호 → 없으면 분야 점수 문장. 같은 영역은 최대 3개 달(센 신호부터 영역을 배정) */
export function monthLifeList(chart: ChartFacts): MonthLife[] {
  const a = analysisOf(chart);
  const married = chart.maritalStatus === "married";
  // 미혼이고 지금 만나는 사람이 없으면 결혼 달은 "생활 기준 정리"로(결혼 이야기·가족에게 알리기 금지)
  const noPartner = chart.maritalStatus === "single" && loveKindOf(chart.question, chart.concern, chart.maritalStatus) === "single";
  const openRel = relKindOf(chart) === "open";
  const usedHappen = new Set<string>();
  const usedTodo = new Set<string>();
  // 복기·신년 한 해와 무거운 달 재료에 쓴 문장과 똑같은 문장은 열두 달에서 되풀이하지 않는다(같은 장 안 똑같은 문장은 후처리가 지운다)
  const seed = new Set<string>();
  const heavyYm = `${chart.yearRoles.review}-${String(findLowestEnergyMonth(chart)).padStart(2, "0")}`;
  for (const t of [yearLifeText(chart, chart.yearRoles.review), yearLifeText(chart, chart.yearRoles.main), heavyMonthText(chart, heavyYm)]) {
    for (const sent of t.split(/(?<=\.)\s+/)) {
      const x = sent.replace(/\.$/, "").trim();
      if (x) seed.add(x);
    }
  }
  const domainCount = new Map<string, number>();
  const actionCount = new Map<string, number>();
  const hasQ = !!chart.question?.trim();
  const qPlan = hasQ ? planQuestionTimingForChart(chart, buildFixedCoreMonths(chart), daewoonChangeYms(chart)) : null;
  const pregnantQ = isPregnantQuestion(chart.question, chart.concern);
  const sit = parseQuestionIntent(chart.question, chart.concern)?.situation?.key;
  const partnerQ = sit === "has_partner";
  const brokeQ = sit === "broke_up";
  const qField = pregnantQ ? ("health" as FieldId) : QUESTION_MONTH_FIELD[classifyQuestion(chart.question, chart.concern)];
  const plan = buildTimingPlan(chart);
  const chapterOf = new Map<string, "love" | "marriage">();
  for (const c of ["love", "marriage"] as const) for (const ym of plan.chapters[c].months) chapterOf.set(ym, c);
  const open = relKindOf(chart) === "open";
  const eventOf = (f: FieldId, d: Dir) => (married && f === "bond" ? BOND_MARRIED.event[d] : open && f === "bond" ? BOND_OPEN.event[d] : EVENT[f][d]);
  const todoOf = (f: FieldId, d: Dir) => (married && f === "bond" ? BOND_MARRIED.todo[d] : open && f === "bond" ? BOND_OPEN.todo[d] : TODO[f][d]);

  type Plan = { t: (typeof a.monthTags)[number]; mo: number; question?: "최적" | "차선"; qRank?: 1 | 2 | 3; moving: boolean; dir: Dir; cands: Cand[]; chapterConc?: "love" | "marriage" };
  const plans: Plan[] = [];
  for (const t of a.monthTags.filter((x) => x.ym.startsWith(`${chart.yearRoles.main}-`))) {
    const mo = Number(t.ym.slice(5, 7));
    const question = qPlan?.best === t.ym ? ("최적" as const) : qPlan?.second.includes(t.ym) ? ("차선" as const) : undefined;
    const scores = a.monthFields.find((m) => m.ym === t.ym)!.scores;
    const eff = a.wolun.find((w) => w.id === `wolun:${t.ym}`)!;
    const qIdx = qPlan ? [qPlan.best, ...qPlan.second].indexOf(t.ym) : -1;
    const qRank = qIdx >= 0 ? ((qIdx + 1) as 1 | 2 | 3) : undefined;
    const chapterConc = question ? undefined : chapterOf.get(t.ym);
    // 움직임 큰 달 머리말은 조심할 달에만(쉬어 가는 달은 약한 신호만 쓴다)
    const moving = t.moving && !question && !chapterConc && t.tag === "주의";
    // 달 이름(태그)과 방향이 같아야 한다: 좋은 달·다지기 달은 긍정, 쉬어 가는 달·조심할 달은 주의. 움직임 큰 좋은 달(다지기로 낮춘 달)도 다지기 방향
    const posTag = ["기회", "재물", "귀인", "연애", "다지기"].includes(t.tag);
    const dir: Dir = question || chapterConc ? "up" : moving && !posTag ? "down" : (DIR_LABEL[t.tag] ?? "steady");
    const cands: Cand[] = [];
    // 상황별 문장: 이미 임신 중(건강 달) · 지금 만나는 사람이 있음/이미 헤어짐(인연 달)
    const subj = married ? "배우자와 " : partnerQ ? "연인과 " : "가까운 사람과 ";
    const sceneEv = (f: FieldId, d: Dir): string[] => (pregnantQ && f === "health" ? PREG.event : partnerQ && f === "bond" ? PARTNER.event : brokeQ && f === "bond" ? BROKE.event : eventOf(f, d)).map((s) => (f === "bond" ? withSubject(s, subj) : s));
    const sceneTd = (f: FieldId, d: Dir): string[] => (pregnantQ && f === "health" ? PREG.todo : partnerQ && f === "bond" ? PARTNER.todo : brokeQ && f === "bond" ? BROKE.todo : todoOf(f, d));
    const sceneOnly = pregnantQ || partnerQ || brokeQ;
    if (question) {
      // 질문 시기의 최적·차선 달은 그 분야의 좋은 쪽으로만 쓴다
      const f = qField ?? monthField(scores, "up");
      // 질문 분류 쪽 신호가 있으면 그 신호 문장을 먼저 쓴다(달마다 다른 말). 임신 중·연애 중·헤어진 뒤 질문은 상황 문장만 쓴다
      const isChildQ = classifyQuestion(chart.question, chart.concern) === "child" && !pregnantQ;
      const qsig = sceneOnly ? null : questionMonthSignal(chart, eff, classifyQuestion(chart.question, chart.concern), qIdx);
      if (qsig) cands.push({ key: "qsig", happen: qsig, todo: (v) => (isChildQ ? CHILD_TODO : todoOf(f, "up"))[(mo + v) % (isChildQ ? CHILD_TODO : todoOf(f, "up")).length], rank: -1, field: f, qcap: 3 });
      const evs = sceneEv(f, "up");
      for (let i = 0; i < evs.length; i++) cands.push({ key: FIELD_DOMAIN_KEY(f), happen: evs[(mo - 1 + i) % evs.length], todo: (v) => sceneTd(f, "up")[(mo + v) % sceneTd(f, "up").length], rank: 0, field: f, qcap: sceneOnly ? 3 : 2 });
      // 같은 영역이 많아지면 같은 좋은 방향의 다른 문장으로 바꾼다(상황 질문은 다른 분야 문장을 섞지 않는다)
      if (!sceneOnly) {
        for (const g of fieldRanking(scores, "up").filter((x) => x !== f)) {
          const ev2 = sceneEv(g, "up");
          for (let i = 0; i < ev2.length; i++) cands.push({ key: FIELD_DOMAIN_KEY(g), happen: ev2[(mo - 1 + i) % ev2.length], todo: (v) => todoOf(g, "up")[(mo + v) % todoOf(g, "up").length], rank: 8, field: g });
        }
      }
    } else if (chapterConc) {
      // 연애·결혼 장이 짚는 달: 그 장의 결론(좋은 방향)과 같은 쪽으로만. 좋은 쪽 신호(일간합 등)를 먼저
      for (const sig of signalsOf(chart, eff).filter((x) => x.pol === "pos" && x.cls === 1 && x.domain === "close")) {
        for (const clause of [sig.clause, ...(sig.alts ?? [])]) cands.push({ key: sig.domain, happen: clause, todo: (v) => todoFor(sig, v + mo), rank: sig.rank, field: "bond" });
      }
      const useMarriage = chapterConc === "marriage" && !married;
      const MARRIAGE_SRC = openRel ? MARRIAGE_OPEN : noPartner ? MARRIAGE_STANDARD : MARRIAGE_UP;
      const evs = useMarriage ? MARRIAGE_SRC.event : chapterConc === "love" ? sceneEv("bond", "up") : eventOf("bond", "up").map((s) => withSubject(s, subj));
      for (let i = 0; i < evs.length; i++) cands.push({ key: "close", happen: evs[(mo - 1 + i) % evs.length], todo: (v) => (useMarriage ? MARRIAGE_SRC.todo : chapterConc === "love" ? sceneTd("bond", "up") : todoOf("bond", "up"))[(mo + v) % 3], rank: 8, field: "bond" });
    } else {
      const fallbackField = monthField(scores, dir);
      const sigs = signalsOf(chart, eff);
      // 달 이름의 세기: 좋은 달=확실히 좋은 신호, 다지기=차분한 신호, 쉬어 가는 달=약한 신호(센 신호 금지), 조심할 달=센 신호 허용
      const tone = ["기회", "재물", "귀인", "연애"].includes(t.tag) ? "good" : t.tag === "다지기" ? "calm" : t.tag === "휴식" ? "rest" : "caution";
      for (const sig of sigs) {
        // 달 이름과 어긋나는 방향의 신호는 아예 쓰지 않는다(조심할 달에 "가까워지는 흐름"이 나오는 문제). 맞는 신호가 없으면 아래 태그별 기본 문장
        if ((posTag && sig.pol === "neg") || (!posTag && sig.pol === "pos")) continue;
        if (tone === "rest" && sig.hard) continue;
        const clauses = tone === "good" ? sig.strong ?? [sig.clause, ...(sig.alts ?? [])] : tone === "rest" ? sig.mild ?? (sig.cls === 5 ? [sig.clause] : []) : [sig.clause, ...(sig.alts ?? [])];
        for (const clause of clauses) cands.push({ key: sig.domain, happen: clause, todo: (v) => todoFor(sig, v + mo), rank: sig.rank, field: fallbackField });
      }
      cands.sort((x, y) => x.rank - y.rank);
      for (const f of fieldRanking(scores, dir)) {
        const evs = eventOf(f, dir).map((s) => (f === "bond" ? withSubject(s, subj) : s));
        for (let i = 0; i < evs.length; i++) cands.push({ key: FIELD_DOMAIN_KEY(f), happen: evs[(mo - 1 + i) % evs.length], todo: (v) => todoOf(f, dir)[(mo + v) % todoOf(f, dir).length], rank: 9, field: f });
      }
    }
    plans.push({ t, mo, question, qRank, moving, dir, cands, chapterConc });
  }
  // 센 신호를 가진 달부터 영역을 배정한다(질문 시기 달이 맨 먼저)
  const order = [...plans].sort((x, y) => (x.question || x.chapterConc ? 0 : 1) - (y.question || y.chapterConc ? 0 : 1) || x.cands[0].rank - y.cands[0].rank || x.mo - y.mo);
  const result = new Map<string, MonthLife>();
  const partsOf = new Map<string, MonthParts>();
  for (const pl of order) {
    const fresh = (c: Cand) => ![...seed].some((u) => similarity(u, c.happen) >= SIM_MAX) && ![...usedHappen].some((u) => u === c.happen || similarity(u, c.happen) >= SIM_MAX);
    const chosen = pl.cands.find((c) => (domainCount.get(c.key) ?? 0) < (c.qcap ?? DOMAIN_CAP) && fresh(c)) ?? pl.cands.find((c) => !usedHappen.has(c.happen)) ?? pl.cands[0];
    domainCount.set(chosen.key, (domainCount.get(chosen.key) ?? 0) + 1);
    usedHappen.add(chosen.happen);
    // 이미 쓴 할 일과 너무 비슷하지 않은 변형을 고른다(비슷하면 근접 중복으로 지워진다)
    let todo = chosen.todo(0);
    let bestScore = 99;
    // 변형 8종에 더해, 같은 영역·방향의 기본 할 일 문장도 후보로 둔다(다른 달과 똑같은 문장이 나오지 않게)
    const todoPool = [...Array.from({ length: 8 }, (_, v) => chosen.todo(v)), ...GENERIC_TODO[pl.dir]];
    for (const cand of todoPool) {
      const key = actionKey(cand);
      const sim = Math.max(0, ...[...seed, ...usedTodo, ...usedHappen].map((u) => (u === cand ? 1 : similarity(u, cand))));
      // 같은 할 일(영역 이름을 뺀 문장)은 두 달까지만
      const score = ((actionCount.get(key) ?? 0) >= 2 ? 10 : 0) + sim + (sharesPhrase(chosen.happen, cand) ? 5 : 0);
      if (score < bestScore) {
        bestScore = score;
        todo = cand;
      }
      if (score < SIM_MAX) break;
    }
    actionCount.set(actionKey(todo), (actionCount.get(actionKey(todo)) ?? 0) + 1);
    usedTodo.add(todo);
    // 표식 달(질문·연애·결혼 장이 짚는 달)은 이유 문장을 하나 더: 같은 방향의, 영역이 다른 신호 문장
    const reasonCand = (pl.question || pl.chapterConc) && tenseOfMonth(chart, pl.t.ym) === "future" ? pl.cands.find((c) => c !== chosen && c.key !== chosen.key && c.happen !== chosen.happen && (c.happen.match(/일/g) ?? []).length <= 1 && c.happen.split(" ")[0] !== chosen.happen.split(" ")[0] && c.happen.slice(0, 6) !== chosen.happen.slice(0, 6) && fresh(c)) : undefined;
    if (reasonCand) usedHappen.add(reasonCand.happen);
    partsOf.set(pl.t.ym, {
      reason: reasonCand?.happen,
      label: monthTagToCustomerLabel(pl.t.tag),
      ym: pl.t.ym,
      mo: pl.mo,
      dir: pl.dir,
      happen: pl.moving && !/크게|흔들|부딪|바뀌|엇갈|꼬이|뒤집|끊|불어|갑자기|한꺼번에/.test(chosen.happen) ? `${MOVING_PREFIX}${chosen.happen}` : chosen.happen,
      todo,
      key: chosen.key,
      tense: tenseOfMonth(chart, pl.t.ym),
      question: pl.question,
      qRank: pl.qRank,
      chapterConc: pl.chapterConc,
    });
    result.set(pl.t.ym, {
      ym: pl.t.ym,
      label: monthTagToCustomerLabel(pl.t.tag),
      moving: pl.t.moving,
      field: chosen.field,
      dir: pl.dir,
      question: pl.question,
      qRank: pl.qRank,
      chapterConclusion: pl.chapterConc,
      domain: chosen.key,
      ...(tenseOfMonth(chart, pl.t.ym) === "past" ? { past: true } : tenseOfMonth(chart, pl.t.ym) === "current" ? { current: true } : {}),
      happen: pl.moving && !/크게|흔들|부딪|바뀌|엇갈|꼬이|뒤집|끊|불어|갑자기|한꺼번에/.test(chosen.happen) ? `${MOVING_PREFIX}${chosen.happen}` : chosen.happen,
      todo,
      text: "",
    });
  }
  // 달력 순서로 풀이를 만든다: 문장 시작이 열두 달에 3번 넘게 겹치지 않게 첫 문장 시작 변형을 고르고, 분야 표식은 달마다 돌려 쓴다
  const startCount = new Map<string, number>();
  const keyOf = (s: string) => s.replace(/^\s+/, "").slice(0, 6);
  // 표식이 필요한 달들에 틀을 한 번에 배정한다(블록 안에서 앞 세 어절이 겹치지 않게)
  const markedPlans = plans.filter((pl) => partsOf.get(pl.t.ym)!.tense === "future" && (partsOf.get(pl.t.ym)!.question || partsOf.get(pl.t.ym)!.chapterConc));
  const markerOfYm = new Map<string, string>();
  const markerMetaOfYm = new Map<string, { p: string; rank: 1 | 2 | 3 | null }>();
  {
    const items = markedPlans.map((pl) => {
      const q = partsOf.get(pl.t.ym)!;
      return q.question ? { p: questionPhraseOf(chart.question, chart.concern, chart.maritalStatus), rank: (q.qRank ?? 1) as 1 | 2 | 3 } : { p: q.chapterConc === "love" ? lovePhraseOf(chart) : married ? "가정 이야기를 나누기" : openRel ? "마음 기댈 관계를 돌아보기" : noPartner ? "원하는 생활 기준을 정리하기" : "결혼 이야기를 꺼내기", rank: null };
    });
    assignMarkers(items).forEach((s, i) => {
      markerOfYm.set(markedPlans[i].t.ym, s);
      markerMetaOfYm.set(markedPlans[i].t.ym, items[i]);
    });
  }
  for (const pl of plans) {
    const parts = partsOf.get(pl.t.ym)!;
    const marker = markerOfYm.get(pl.t.ym) ?? "";
    let best: { text: string; cost: number; idx: number } | null = null;
    for (let s = 0; s < 3; s++) {
      const text = monthTextOf(chart, parts, s, marker);
      const sents = text.split(/(?<=[.!?])\s+/);
      const cost = Math.max(...sents.map((x) => (startCount.get(keyOf(x)) ?? 0) + 1)) * 10 + s;
      if (!best || cost < best.cost) best = { text, cost, idx: s };
    }
    for (const x of best!.text.split(/(?<=[.!?])\s+/)) startCount.set(keyOf(x), (startCount.get(keyOf(x)) ?? 0) + 1);
    result.get(pl.t.ym)!.text = best!.text;
    if (marker) {
      const r = result.get(pl.t.ym)!;
      r.marker = marker;
      r.markerP = markerMetaOfYm.get(pl.t.ym)?.p;
      r.markerRank = markerMetaOfYm.get(pl.t.ym)?.rank ?? null;
    }
  }
  return plans.map((pl) => result.get(pl.t.ym)!);
}

export function monthLife(chart: ChartFacts, ym: string): MonthLife | undefined {
  return monthLifeList(chart).find((m) => m.ym === ym);
}

/** 프롬프트용 열두 달 줄 — 달 이름은 이미 붙어 있고, 일어나는 일 한 가지와 할 일·피할 일 한 가지를 준다 */
export function monthLinesForPrompt(chart: ChartFacts): string[] {
  return monthLifeList(chart).map((m) =>
    m.past
      ? `- ${m.ym} · ${m.label} — 이미 지난 달(결제일 이전): 한 문장만, 일어난 일을 과거형(~였을 거야)으로. 일어났던 일 재료: ${m.happen} / 할 일·권유·미래형 금지`
      : `- ${m.ym} · ${m.label} — 일어나는 일: ${m.happen} / 할 일·피할 일: ${m.todo}${m.chapterConclusion ? ` / 결론: 이 달은 ${m.chapterConclusion === "love" ? "연애운(부부 애정운)" : "결혼·가정운"}에서 좋은 달로 짚는다. 이 결론과 같은 좋은 방향으로만 쓴다(막힌다·어긋난다·도움이 줄어든다는 말 금지)` : ""}${m.question ? ` / 결론: 이 달은 질문의 답이 되는 ${(["가장 좋은", "두 번째로 좋은", "세 번째로 좋은"] as const)[(m.qRank ?? (m.question === "최적" ? 1 : 2)) - 1]} 달이다. 이 결론과 같은 좋은 방향으로만 쓴다(속도가 안 난다·막힌다·미룬다는 말 금지)` : ""}`,
  );
}

/** 모의 본문용: 두 문장(①이 달에 일어나는 일 ②할 일과 피할 일) */
export function monthLifeText(m: MonthLife): string {
  return m.text;
}

/* ---------------------------------------------------------------- 한 해 */

/** 해의 분야 한 줄(좋은 쪽) */
const YEAR_UP: Record<FieldId, string> = {
  money: "수입과 모으는 힘이 커져",
  work: "자리를 넓히고 인정받아",
  bond: "새로운 인연이 들어와",
  marriage: "관계가 결혼 이야기로 이어져",
  child: "함께 꾸려 갈 이야기가 선명해져",
  health: "몸이 단단해지고 컨디션이 올라",
  people: "도움받을 일과 함께할 사람이 늘어",
};
/** 기혼의 인연·결혼 분야 한 줄 */
const YEAR_UP_MARRIED: Partial<Record<FieldId, string>> = {
  bond: "부부 사이가 한층 가까워져",
  marriage: "가정이 한층 편안하게 자리 잡아",
};
/** 이혼·사별·선택 안 함의 인연·결혼·자녀 분야 한 줄(만남·결혼·자녀를 전제하지 않는다) */
const YEAR_UP_OPEN: Partial<Record<FieldId, string>> = {
  bond: "마음을 나눌 관계가 한층 가까워져",
  marriage: "함께하는 생활을 생각해 볼 흐름이 생겨",
  child: "가족과 마음을 나누는 이야기가 편안해져",
};
const yearUp = (f: FieldId, married: boolean, open = false, kids = true): string => (f === "child" && !kids ? YEAR_UP_OPEN.child : married ? YEAR_UP_MARRIED[f] : open ? YEAR_UP_OPEN[f] : undefined) ?? YEAR_UP[f];
/** 한 해의 생활 언어 재료. 그해의 가장 센 신호 두 가지(영역이 다른 것)를 직설로 말하고, 신호가 없으면 분야 점수 문장 */
export function yearLifeText(chart: ChartFacts, year: number): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  const eff = a.seun.find((s) => s.id === `seun:${year}`);
  if (!row || !eff) return "";
  const married = chart.maritalStatus === "married";
  const lead = `${year}년(${agePhraseOf(chart, year)})은`;
  const picked: string[] = [];
  const domains = new Set<string>();
  // 연도 전체 톤(근거 줄 꼬리말·대운 장 연도 흐름·별점과 같은 값)에 맞춰 신호 순서를 정한다:
  // 기회 → 좋은 쪽 먼저, 조심 → 나쁜 쪽 먼저, 혼재 → 나쁜 쪽 하나 + 좋은 쪽 하나, 평온 → 십신 뜻·좋은 쪽 먼저
  const all = signalsOf(chart, eff);
  const dirs = yearDirectionsOf(chart, year)!;
  const tone = dirs.tone;
  const negs = all.filter((x) => x.pol === "neg" && x.cls < 5);
  const poss = all.filter((x) => x.pol === "pos" && x.cls < 5);
  const mids = all.filter((x) => x.cls === 5);
  const sigs =
    tone === "기회" ? [...poss, ...mids, ...negs]
    : tone === "조심" ? [...negs, ...mids, ...poss]
    : tone === "혼재" ? [...negs.slice(0, 1), ...poss.slice(0, 1), ...negs.slice(1), ...poss.slice(1), ...mids]
    : [...mids, ...poss, ...negs];
  for (const sig of sigs) {
    if (picked.length >= 2) break;
    if (domains.has(sig.domain)) continue;
    domains.add(sig.domain);
    picked.push(sig.clause);
  }
  const parts: string[] = [];
  if (picked.length) {
    parts.push(`${lead} 한 해 동안 ${picked[0]}`);
    if (picked[1]) parts.push(`또 ${picked[1]}`);
  } else {
    parts.push(`${lead} ${row.top.map((f) => fieldLabel(f, married, childPremise(chart))).join("·")} 쪽이 두드러져서 ${yearUp(row.top[0], married, relKindOf(chart) === "open", childPremise(chart))}`);
  }
  // 마지막 문장은 코드가 정한 분야별 방향(오르는 분야·부담 분야)을 그대로 따른다
  const nm = (fs: FieldId[]) => fs.map((f) => fieldLabel(f, married, childPremise(chart))).join("·");
  const pastYear = year < chart.yearRoles.main; // 복기 해는 지난 일이라 회고형으로 쓴다
  parts.push(
    pastYear
      ? dirs.up.length && dirs.down.length ? `${nm(dirs.up)} 쪽은 열렸고, ${nm(dirs.down)} 쪽은 부담이 따랐을 거야`
        : dirs.up.length ? `${nm(dirs.up)} 쪽에서 기회가 열렸을 거야`
        : dirs.down.length ? `${nm(dirs.down)} 쪽은 무리하지 않고 지켜야 했을 거야`
        : "큰 변화 없이 차분히 지나갔을 거야"
    : dirs.up.length && dirs.down.length ? `${nm(dirs.up)} 쪽은 준비해 둔 것부터 움직이고, ${nm(dirs.down)} 쪽은 무리하지 않고 지키는 쪽이 맞아`
    : dirs.up.length ? `${nm(dirs.up)} 쪽 기회가 보이면 준비해 둔 것부터 움직이는 쪽이 맞아`
    : dirs.down.length ? `${nm(dirs.down)} 쪽은 무리하게 벌이기보다 지키고 다지는 쪽이 맞아`
    : "서두르지 말고 하던 일을 차분히 이어 가는 쪽이 맞아",
  );
  return parts.join(". ") + ".";
}

/** 복기에서 특히 무거운 달의 생활 언어(그 달의 가장 센 신호, 없으면 가장 낮은 분야) */
export function heavyMonthText(chart: ChartFacts, ym: string): string {
  const a = analysisOf(chart);
  const eff = a.wolun.find((w) => w.id === `wolun:${ym}`);
  const sig = eff ? signalsOf(chart, eff).find((x) => x.pol === "neg") : undefined;
  if (sig) return `${sig.clause}. ${todoFor(sig, Number(ym.slice(5, 7)))}.`;
  const row = a.monthFields.find((m) => m.ym === ym);
  if (!row) return "";
  const f = monthField(row.scores, "down");
  const k = Number(ym.slice(5, 7)) % EVENT[f].down.length;
  return `${EVENT[f].down[k]}. ${TODO[f].down[k]}.`;
}

/* ---------------------------------------------------------------- 나이·미래 연도 */

/** 그해의 나이(그 해 생일이 지난 뒤의 만 나이)를 "25세가 되는 해"처럼 숫자로 된 완성 표현으로 */
export function agePhraseOf(chart: ChartFacts, year: number): string {
  const age = ageInYear(chart, year);
  return `${age}세가 되는 해`;
}

/** 분야 장이 짚는 미래 연도 문장(해마다 다른 변형: 같은 장에 두 해가 나와도 문장이 겹치지 않는다) */
const FUTURE_UP: Record<FieldId, [string, string, string]> = {
  money: ["돈이 크게 불어나고 수입 구조를 넓힐 기회가 열려", "모아 둔 돈이 자리를 잡고 벌이가 안정돼", "새로운 수입원이 생기거나 돈의 판이 커져"],
  work: ["일에서 큰 기회가 열리고 맡는 자리가 커져", "하던 일이 성과로 이어져 인정받아", "일의 방향을 바꿀 좋은 제안이 들어와"],
  bond: ["눈에 띄는 인연이 들어와", "마음이 가는 사람과 가까워질 계기가 생겨", "서로 마음을 확인하는 만남이 이어져"],
  marriage: ["관계가 결혼으로 이어질 이야기가 구체적으로 오가", "함께 살 모습을 그리는 대화가 깊어져", "두 사람의 약속을 정하기에 마음이 맞는 흐름이 생겨"],
  child: ["자녀 인연이 선명해져", "아이와 가족을 꾸리는 이야기가 구체적으로 나와", "가족이 늘어나는 일을 편안하게 생각해 볼 시기가 와"],
  health: ["생활 습관을 새로 만들고 체력을 붙이기 좋아", "운동과 수면 같은 건강 습관이 자리 잡아", "컨디션이 안정되어 꾸준한 관리가 몸에 배"],
  people: ["도와줄 사람과 함께할 사람이 한꺼번에 늘어", "믿을 만한 사람이 곁에 모이고 소개가 이어져", "사람 덕으로 막힌 일이 풀려"],
};
const FUTURE_DOWN: Record<FieldId, [string, string, string]> = {
  money: ["큰 지출과 새는 돈을 단속해야 해", "수입보다 나가는 돈이 앞서지 않게 살펴야 해", "돈 문제로 마음이 흔들리지 않게 기준을 세워야 해"],
  work: ["일에서 부담과 갈등이 커져", "맡은 일이 늘어 지치지 않게 조절해야 해", "일의 방향을 두고 부딪힐 일이 생겨"],
  bond: ["가까운 사이에서 마음이 엇갈려", "서운한 일이 쌓이지 않게 말을 먼저 꺼내야 해", "관계의 속도를 두고 의견이 갈려"],
  marriage: ["관계의 결정을 흔드는 일이 생겨", "서로의 기대 차이를 조율해야 해", "결정을 서두르면 마음이 흔들려"],
  child: ["아이 문제로 마음 쓸 일이 생겨", "가족 계획을 두고 생각이 달라져", "돌봄과 일의 균형을 다시 잡아야 해"],
  health: ["몸에 무리가 오는 신호가 있어 컨디션 관리에 더 신경 써야 해", "무리한 일정 뒤에 한꺼번에 지쳐 쉬는 시간을 먼저 정해 둬야 해", "생활 리듬이 흐트러지는 신호가 있어 미리 점검해 둬야 해"],
  people: ["사람 사이 오해를 풀어야 할 일이 생겨", "믿었던 사람과 거리가 생겨", "부탁이 몰려 지치지 않게 선을 그어야 해"],
};

/** 분야 장이 짚을 미래 연도 한 줄: 그 분야 점수가 높으면 기회, 낮으면 조심 */
export function futureYearLine(chart: ChartFacts, year: number, field: FieldId, pol: "good" | "caution" | "steady" = "good"): string {
  const k = (((year - chart.yearRoles.main - 1) % 3) + 3) % 3;
  const m = chart.maritalStatus === "married" && (field === "bond" || field === "marriage");
  const o = (relKindOf(chart) === "open" && (field === "bond" || field === "marriage" || field === "child")) || (field === "child" && !childPremise(chart));
  const body = o
    ? pol === "caution" ? FUTURE_DOWN_OPEN[field as "bond" | "marriage" | "child"][k] : pol === "good" ? FUTURE_UP_OPEN[field as "bond" | "marriage" | "child"][k] : FUTURE_STEADY_OPEN[field as "bond" | "marriage" | "child"]
    : m
    ? pol === "caution" ? FUTURE_DOWN_MARRIED[field as "bond" | "marriage"][k] : pol === "good" ? FUTURE_UP_MARRIED[field as "bond" | "marriage"][k] : FUTURE_STEADY_MARRIED[field as "bond" | "marriage"]
    : pol === "caution" ? FUTURE_DOWN[field][k] : pol === "good" ? FUTURE_UP[field][k] : FUTURE_STEADY[field];
  return `${year}년(${agePhraseOf(chart, year)}): ${body}`;
}

/** 이혼·사별·선택 안 함: 새 만남·결혼·자녀를 전제하지 않는 말 */
const FUTURE_UP_OPEN: Record<"bond" | "marriage" | "child", [string, string, string]> = {
  bond: ["가까운 관계에서 마음을 나눌 계기가 생겨", "편안한 사람과의 거리가 가까워지는 흐름이 와", "서로 마음을 확인할 자리가 이어져"],
  marriage: ["함께하는 생활을 생각해 볼 흐름이 생겨", "관계의 앞날을 차분히 이야기할 계기가 와", "서로의 생활 방식을 맞춰 볼 여유가 생겨"],
  child: ["가족과 마음을 나누는 이야기가 편안해져", "가족 이야기를 차분히 꺼내기 좋은 시기가 와", "가족과의 관계를 돌아볼 여유가 생겨"],
};
const FUTURE_DOWN_OPEN: Record<"bond" | "marriage" | "child", [string, string, string]> = {
  bond: ["가까운 사이에서 마음이 엇갈려", "서운한 일이 쌓이지 않게 말을 먼저 꺼내야 해", "관계의 속도를 두고 의견이 갈려"],
  marriage: ["관계의 결정을 흔드는 일이 생겨", "서로의 기대 차이를 조율해야 해", "결정을 서두르면 마음이 흔들려"],
  child: ["가족 문제로 마음 쓸 일이 생겨", "가족 일정을 두고 생각이 달라져", "돌봄과 일의 균형을 다시 잡아야 해"],
};
const FUTURE_STEADY_OPEN: Record<"bond" | "marriage" | "child", string> = { bond: "관계는 잔잔하게 이어져", marriage: "관계의 결정은 서두르지 않아도 되는 흐름이야", child: "가족 이야기는 천천히 흘러가" };

/** 기혼의 인연·결혼 분야: 만남·인연 말 대신 부부 사이·가정 말을 쓴다 */
const FUTURE_UP_MARRIED: Record<"bond" | "marriage", [string, string, string]> = {
  bond: ["부부 사이가 한층 가까워져", "배우자와 마음을 나눌 시간이 눈에 띄게 늘어", "서로에게 고마움을 표현할 계기가 이어져"],
  marriage: ["가정이 한층 편안하게 자리 잡아", "가정 안의 역할 분담이 부드럽게 맞춰져", "함께 꾸리는 살림과 계획이 안정돼"],
};
const FUTURE_DOWN_MARRIED: Record<"bond" | "marriage", [string, string, string]> = {
  bond: ["부부 사이에 말이 엇갈려 마음의 거리가 생겨", "서운한 일이 쌓이지 않게 배우자에게 먼저 말을 꺼내야 해", "배우자와 기대의 차이를 조율해야 해"],
  marriage: ["가정 안의 결정을 두고 의견이 갈려", "집안일과 돈 문제로 다투지 않게 기준을 세워야 해", "가족 사이에서 서로의 몫을 두고 조율할 일이 생겨"],
};
const FUTURE_STEADY_MARRIED: Record<"bond" | "marriage", string> = { bond: "부부 사이는 잔잔하게 이어져", marriage: "가정은 큰 변화 없이 안정적으로 이어져" };

const FUTURE_STEADY: Record<FieldId, string> = {
  money: "돈은 큰 변화 없이 차분히 이어져",
  work: "일은 급한 변화 없이 하던 쪽으로 이어져",
  bond: "관계는 잔잔하게 이어져",
  marriage: "관계의 결정은 서두르지 않아도 되는 흐름여",
  child: "가족 이야기는 천천히 흘러가",
  health: "컨디션은 평소 수준으로 이어져",
  people: "사람 관계는 무난하게 이어져",
};

/** 편지가 끝에서 기대하는 해의 대표 분야 한 줄 */
export function letterHopeLine(chart: ChartFacts, year: number, fields: FieldId[]): string {
  const married = chart.maritalStatus === "married";
  return `${year}년은 ${fields.map((f) => fieldLabel(f, married, childPremise(chart))).join("·")} 쪽이 두드러져서 ${yearUp(fields[0], married, relKindOf(chart) === "open", childPremise(chart))}`;
}

/** 해마다 대표 분야 요약(대운 장이 2026~2030 흐름을 짚을 때) */
export function yearFlowLine(chart: ChartFacts, year: number, withAge = true): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  if (!row) return "";
  const married = chart.maritalStatus === "married";
  const label = row.top.map((f) => fieldLabel(f, married, childPremise(chart))).join("·");
  void label;
  const sum = yearSummaryLine(chart, year);
  return withAge ? `${year}년(${agePhraseOf(chart, year)}): ${sum}` : `${year}년: ${sum}`;
}
