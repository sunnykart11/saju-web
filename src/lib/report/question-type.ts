/**
 * 질문 유형 분류(코드) — 질문 시기 문구를 질문에 맞게 만든다.
 * 질문이 이직이 아닌데 "이직이나 일의 방향을 바꾸는 시기"가 고정으로 나오는 문제를 막는다.
 */
export type QuestionType = "career" | "money" | "love" | "marriage" | "child" | "health" | "family" | "move" | "exam" | "direction";

const RULES: [QuestionType, RegExp][] = [
  ["child", /자녀|임신|출산|아기|아이(?!디어)|태교|난임|산후|2세/],
  ["marriage", /결혼|혼인|배우자|이혼|신혼|프러포즈|상견례/],
  ["love", /연애|사랑|썸|이별|재회|애인|남자\s*친구|여자\s*친구|소개팅|짝/],
  ["health", /건강|아프|병원|수술|체력|다이어트|컨디션|검진|통증/],
  ["family", /가족|부모|자녀|아이|임신|출산|형제|자매|시댁|처가|효도/],
  ["exam", /시험|합격|수능|자격증|입시|고시|공부|유학/],
  ["move", /이사|이주|입주|전세|월세|집s*옮/],
  ["career", /이직|퇴사|직장|회사|취업|승진|창업|사업|일자리|커리어|직업|전직|면접|연봉|부서|발령/],
  ["money", /돈|재물|투자|주식|코인|부동산|빚|대출|월급|수입|저축|재테크|지출|적금|청약|집\s*사|매수|매도/],
];

const FROM_CONCERN: Record<string, QuestionType> = {
  돈: "money",
  일: "career",
  사랑: "love",
  건강: "health",
  가족: "family",
  방향: "direction",
};

export function classifyQuestion(question: string | null | undefined, concern: string | null | undefined): QuestionType {
  const q = (question ?? "").trim();
  if (q) {
    for (const [type, re] of RULES) if (re.test(q)) return type;
  }
  return FROM_CONCERN[(concern ?? "").trim()] ?? "direction";
}

/** 질문 시기 문구("…를 묻는다면, 가장 좋은 때는 …")에 쓰는 말 */
export const QUESTION_FOCUS: Record<QuestionType, string> = {
  career: "이직이나 일의 방향을 바꾸는 시기",
  money: "돈을 크게 쓰거나 새로 벌 일을 벌이는 시기",
  love: "인연을 만나거나 관계를 정하는 시기",
  marriage: "결혼이나 관계의 큰 결정을 하는 시기",
  health: "몸을 돌보고 생활 습관을 바로잡기 좋은 시기",
  child: "부부가 가족 계획을 이야기하기 좋은 시기",
  family: "가족과 큰 이야기를 나누거나 결정하는 시기",
  move: "사는 곳을 옮기는 일을 의논하기 좋은 시기",
  exam: "공부와 시험 준비에 힘을 모으기 좋은 시기",
  direction: "큰 결정을 내리고 방향을 정하는 시기",
};

export function questionFocus(type: QuestionType): string {
  return QUESTION_FOCUS[type];
}

/** 이직·퇴사 이야기를 해도 되는 유형 */
export function allowsJobChangeTalk(type: QuestionType): boolean {
  return type === "career" || type === "direction";
}

/**
 * 자녀를 전제로 쓸 수 있는가(2026-12-04 사용자 결정): 입력에서 자녀가 "있음"이거나 고객이 질문에 자녀·임신을 직접 말했을 때만.
 * 기혼이어도 자녀 유무는 모른다(말하지 않을래가 기본). 이 값이 false이면 어느 장·달에서도 "아이 쪽에서"처럼 자녀가 있다고 단정하지 않는다.
 */
export function childPremise(chart: { children?: string; question: string | null; concern: string }): boolean {
  return chart.children === "yes" || classifyQuestion(chart.question, chart.concern) === "child" || /자녀|아이|임신|출산|아들|딸/.test(chart.question ?? "");
}
