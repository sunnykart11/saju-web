/**
 * 질문 분류별 규칙: 어떤 점수로 시기를 고르고, 어떤 재료를 쓰고, 무엇을 금지하는가.
 * 분류가 '기타'(direction·move)일 때 돈 질문 시기를 쓰지 않는다. 순수 함수(AI 호출 없음).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChartFacts } from "../saju/compute";
import { classifyQuestion, type QuestionType } from "./question-type";
import { buildTimingPlan } from "./timing-plan";

export type QuestionRule = {
  label: string;
  /** 질문 분야 장(목차). 없으면 null */
  chapter: string | null;
  /** 달을 고르는 점수 */
  monthScore: string;
  /** 연도 전망에 쓰는 점수 */
  yearScore: string;
  material: string;
  ban: string;
};

export const QUESTION_RULES: Record<QuestionType, QuestionRule> = {
  money: { label: "돈", chapter: "재물운", monthScore: "재성이 움직이고 감당할 힘이 있는 달(typedMonthScore money)", yearScore: "돈 점수(점수가 평평하면 다음 재성 대운 시작 해)", material: "재성 위치·구조·돈 라벨 연도", ban: "투자 종목 권유, 이직 이야기" },
  career: { label: "일·이직", chapter: "직업·성취운", monthScore: "관성·인성 달(typedMonthScore career)", yearScore: "일 점수(평평하면 다음 관성 대운 시작 해)", material: "관성·인성·식상·역마·문창", ban: "돈 벌 방법, 연애 이야기" },
  love: { label: "연애", chapter: "연애운", monthScore: "배우자 별·일지 합·일간 합 달(typedMonthScore love)", yearScore: "인연 점수", material: "끌리는 사람·만나는 방식·인연 시기", ban: "배우자상·결혼 후 생활" },
  marriage: { label: "결혼", chapter: "결혼·가정운(기혼은 부부·가정운)", monthScore: "배우자 별·일지 합·일간 합 달(typedMonthScore marriage)", yearScore: "결혼 점수(만나는 해→이어지는 해)", material: "배우자상·결혼 시기·가정", ban: "연애 패턴, 이직" },
  child: { label: "자녀·임신", chapter: "결혼·가정운(기혼은 부부·가정운)의 자녀 항목", monthScore: "부부·가정(결혼) 월 점수", yearScore: "자녀 점수 6.0 이상인 해만(없으면 해를 짚지 않고 '서두르지 않아도 되는 흐름') + 부부·가정 점수 1위 해('가족 계획을 함께 그리기 좋은 해')", material: "자녀 별(여성 식상·남성 관성) 위치·상태, 시주 궁위, 일지·시지 관계, 부부 관계 근거, 자녀와의 관계 스타일", ban: "임신 가능성·확률 단정, 특정 달 임신 암시, 의학 조언, 돈·일·건강 조언" },
  health: { label: "건강", chapter: "건강운", monthScore: "충·형이 겹치지 않고 기운이 센 달(피할 달 제외)", yearScore: "건강 점수(위험 신호 해 1 + 습관 해 1)", material: "가장 약한 기운·충형 걸린 자리·몸 라벨 연도", ban: "병명·진단·치료·약, 수술·질병 예측" },
  family: { label: "가족·부모·형제", chapter: "인간관계(재료는 사람 점수)", monthScore: "사람 월 점수", yearScore: "사람 점수", material: "년주·월주 궁위(부모·형제)·사람 구조", ban: "돈·일·연애 조언, 부모 단정(60대 이상)" },
  move: { label: "이사", chapter: "없음(질문 장만)", monthScore: "분야 점수 없음 — 신년 열두 달 별점(좋은 달·다지기 달, 대운 교체 달 제외)", yearScore: "없음", material: "일지(집)·년주 궁위·일반 근거", ban: "부동산 매수 권유, 돈 질문 달 재사용" },
  exam: { label: "시험·공부", chapter: "직업·성취운", monthScore: "일(성취) 월 점수", yearScore: "일 점수", material: "인성·관성·식상·문창", ban: "합격 단정, 돈·연애 조언" },
  direction: { label: "방향(기타)", chapter: "없음(질문 장만)", monthScore: "신년 열두 달 별점(좋은 달·다지기 달, 대운 교체 달 제외). 돈 질문 점수는 쓰지 않는다", yearScore: "없음", material: "일반 근거(첫마디 재료)", ban: "특정 분야로 단정, 이직·돈 이야기" },
};

export const typeOfChart = (chart: ChartFacts): QuestionType => classifyQuestion(chart.question, chart.concern);

/** 질문 장 조언에 다른 분야 키워드가 있으면 치명 */
const KW = {
  money: /수입원|지출|목돈|투자|저축|가격표|견적|포트폴리오|결과물|재주[^.\n]{0,10}(?:밖|내놓|꺼내)|벌이/,
  career: /이직|직장|상사|윗사람|성과|승진|커리어|면접|이력서/,
  love: /소개팅|썸|연애|짝을?\s*찾|인연을?\s*(?:만나|찾)/,
  health: /수면|잠드는|운동|걷는|건강검진|컨디션\s*관리/,
} as const;
type KwField = keyof typeof KW;
const ALLOWED_KW: Record<QuestionType, KwField[]> = {
  money: ["money"],
  career: ["career"],
  exam: ["career"],
  love: ["love"],
  marriage: ["love"],
  child: [],
  health: ["health"],
  family: [],
  move: [],
  direction: ["money", "career", "love", "health"],
};

/** 질문 장의 '지금 할 일'·한마디에서 질문과 다른 분야 키워드(분야명 목록) */
export function foreignAdviceFields(type: QuestionType, adviceText: string): { field: string; word: string }[] {
  const allowed = new Set(ALLOWED_KW[type]);
  const out: { field: string; word: string }[] = [];
  for (const f of Object.keys(KW) as KwField[]) {
    if (allowed.has(f)) continue;
    const m = KW[f].exec(adviceText);
    if (m) out.push({ field: f, word: m[0] });
  }
  return out;
}

/** 임신 단정·달 암시·의학 조언(자녀 질문뿐 아니라 모든 장에서 금지) */
export const PREGNANCY_BAN = /임신(?:할|이|도)?\s*(?:가능성|확률)|(?:몸과\s*마음이\s*(?:가장\s*)?(?:잘\s*)?맞아떨어|임신이\s*(?:되|돼|잘\s*돼|잘\s*되)|임신하기\s*(?:쉬|좋)|임신\s*달|아이가\s*(?:생기|들어서)기\s*쉬운\s*달|아이가\s*찾아오기\s*쉬운\s*달)/;

/** 자녀 질문에서 첫 문단에 정직한 직답이 있어야 한다 */
export const HONEST_ANSWER_RE = /(?:짚을|정할|알|말할|맞힐)\s*수\s*(?:는\s*)?(?:없|어렵)|짚어\s*낼\s*수\s*(?:는\s*)?없/;

const QWORD: Record<string, string> = { 식상: "재주·표현 기운", 관성: "책임 기운", 인성: "도움·배움 기운", 재성: "돈 기운", 비겁: "내 편 기운" };
const CHILD_STYLE: Record<string, string> = {
  식상: "표현이 자유롭고 말이 잘 통하는 관계",
  재성: "현실과 살림을 함께 챙기는 관계",
  관성: "규칙과 책임을 함께 배워 가는 관계",
  인성: "가르치고 돌보는 마음이 큰 관계",
  비겁: "친구처럼 가깝고 서로 지지 않으려는 관계",
};
const PLACE: Record<string, string> = { year: "어릴 때 환경", month: "일하는 곳", day: "속마음", hour: "나이 든 뒤" };

/** 자녀 질문 전용 재료(십신 이름 없이 쉬운 말) */
export function childQuestionMaterials(chart: ChartFacts): string[] {
  const a = analysisOf(chart);
  const married = chart.maritalStatus === "married";
  const childGroup = chart.gender === "F" ? "식상" : "관성";
  const lines: string[] = [];
  // ① 자녀 별 위치·상태
  const where = a.positions.filter((p) => !p.isDayMaster && p.group === childGroup);
  const hid = a.positions.filter((p) => p.type === "branch").flatMap((p) => p.hidden.filter((h) => h.group === childGroup).map((h) => ({ palace: p.palace, revealed: h.revealed })));
  const shown = [...new Set(where.map((p) => PLACE[p.palace]))];
  const hidden = [...new Set(hid.map((h) => PLACE[h.palace]))].filter((x) => !shown.includes(x));
  lines.push(
    `- 자녀 인연을 보여 주는 ${QWORD[childGroup]}: ${shown.length ? `겉으로 ${shown.join("·")}에 드러나 있다` : "겉으로는 드러나 있지 않다"}${hidden.length ? `, 속에는 ${hidden.join("·")}에 숨어 있다` : ""}.`,
  );
  lines.push(`- 자녀 별이 ${QWORD[childGroup]}이라, 자녀와의 관계의 바탕은 ${CHILD_STYLE[childGroup]}이다.`);
  // ② 시주 궁위
  const hs = a.positions.find((p) => p.slot === "hourStem");
  const hb = a.positions.find((p) => p.slot === "hourBranch");
  if (hs?.group && hb?.group) {
    const styles = [...new Set([hs.group, hb.group])].map((g) => CHILD_STYLE[g]);
    lines.push(`- 자녀·말년 자리(시주)에는 ${[...new Set([hs.group, hb.group])].map((g) => QWORD[g]).join("과 ")}이 앉아 있어, 자녀와는 ${styles.join(" · ")}로 풀리기 쉽다.`);
  } else {
    lines.push("- 출생 시각이 없어 자녀·말년 자리(시주)는 말하지 않는다.");
  }
  // ③ 일지·시지 관계, ④ 부부 관계 근거
  for (const [k, e] of Object.entries(a.evidenceIndex)) {
    if ((k.startsWith("rel:") && k.includes("dayBranch+hourBranch")) || k === "spouse:day-state" || k === "spouse:star") lines.push(`- ${e.plain}`);
  }
  // ⑤ 점수 방향(코드가 정한 해)
  const cp = buildTimingPlan(chart).chapters.answer.childPlan;
  if (cp) {
    lines.push(
      cp.childYear != null ? `- 자녀 인연이 밝아지기 쉬운 해: ${cp.childYear}년(점수 기준 이상). 이 해만 짚는다.` : "- 자녀 인연 점수가 기준(6.0)에 못 미치는 흐름이라 해를 짚지 않고 '서두르지 않아도 되는 흐름'으로 쓴다.",
    );
    if (cp.familyYear != null) lines.push(`- 부부·가정 흐름이 가장 좋은 해: ${cp.familyYear}년 — '가족 계획을 함께 그리기 좋은 해'로 쓸 수 있다.`);
  }
  return married ? lines : lines.map((l) => l.replace(/자녀와는/g, "가족과는"));
}

/** 질문 장(answer) 프롬프트에 붙는 질문 분류별 규칙 줄 */
export function questionRuleLines(chart: ChartFacts): string[] {
  if (!chart.question?.trim()) return [];
  const t = typeOfChart(chart);
  const r = QUESTION_RULES[t];
  const lines = ["", `[질문 분류 규칙 — ${r.label}]`, `- 질문 분류: ${r.label}. 시기 달은 ${r.monthScore}로 정해져 있다. 다른 분야(돈 질문 등)의 달을 쓰지 않는다.`, `- 이 장의 '지금 할 일'과 ✅ 한마디는 질문 주제에서만 나온다. 질문과 다른 분야 조언(돈 벌기·직장·건강 습관 등)은 쓰지 않는다.`, `- 금지: ${r.ban}.`];
  if (t === "child") {
    lines.push(
      "- 첫 문단에서 정직하게 직답한다: 사주로 임신 시기나 달을 짚을 수는 없고, 자녀 인연의 흐름과 부부가 준비하기 좋은 때를 말해 준다는 것.",
      "- 달은 임신 달이 아니라 '부부가 계획을 이야기하기 좋은 달'로만 쓴다(배정된 달에서만). 아이가 생기기 쉬운 달·몸과 마음이 맞아떨어지는 달이라고 쓰지 않는다.",
      "- 임신 가능성·확률 단정, 의학적 조언은 하지 않는다. 마지막에 '준비 중이라면 전문의와 상담해 보는 것도 함께' 한 줄만 허용한다.",
      "",
      "[자녀 질문 전용 재료 — 사실]",
      ...childQuestionMaterials(chart),
    );
  }
  return lines;
}
