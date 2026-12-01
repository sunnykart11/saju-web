/**
 * 생활 언어 재료 — 열두 달·한 해·미래 연도·나이를 "이 시기에 일어나기 쉬운 일 → 할 일·피할 일"로 코드가 만든다.
 * 엔진의 점수(분야별)만 읽고, 오행·자리 이름·십신 풀이 말·비유는 한 글자도 쓰지 않는다(열두 달 블록 금지어 0건 보증).
 * AI는 이 문장의 뜻을 자기 말로 풀어 쓴다. AI 호출 0회.
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import { FIELD_W, fieldLabel as rawFieldLabel, type FieldId, type FieldScores } from "../saju/analysis/fields";
import type { ChartFacts } from "../saju/compute";
import { buildFixedCoreMonths, daewoonChangeYms, monthTagToCustomerLabel, planQuestionTimingForChart } from "../saju/month-scores";
import { classifyQuestion, type QuestionType } from "./question-type";
import { ageInYear } from "./timing-plan";

export type Dir = "up" | "steady" | "down";

/** 생활 언어에서 쓰는 분야 이름: 자녀는 결혼·가정 장에서만 쓰므로 여기서는 "아이·가족"이라 부른다 */
function fieldLabel(f: FieldId, married: boolean): string {
  return f === "child" ? "아이·가족" : rawFieldLabel(f, married);
}

/** 열두 달 블록이 쓰는 분야(일·돈·사람·몸·결정) */
const MONTH_FIELDS: FieldId[] = ["money", "work", "people", "bond", "health"];

/** 이 달에 일어나기 쉬운 일 — 분야 × 방향 × 변형 */
const EVENT: Record<FieldId, Record<Dir, string[]>> = {
  money: {
    up: ["돈이 들어오거나 수입을 넓힐 기회가 생기기 쉬워", "벌이를 키울 제안이나 돈 이야기가 오가기 쉬워", "미뤄 둔 돈 문제가 풀리면서 손에 쥐는 게 늘기 쉬워", "새 수입원이나 거래가 눈에 띄게 늘기 쉬워", "돈을 모을 계획이 현실이 되기 쉬워"],
    steady: ["큰 변화 없이 돈이 꾸준히 오가기 쉬워", "수입과 지출이 안정된 선에서 돌아가기 쉬워", "돈은 새로 벌이기보다 정리하는 쪽으로 흘러가기 쉬워", "한 번에 크게 늘기보다 차근차근 쌓이는 쪽이기 쉬워", "돈 흐름이 조용해서 점검하기 좋은 쪽이기 쉬워"],
    down: ["지출이 늘거나 돈이 새기 쉬워", "갑작스러운 비용이나 빌려 달라는 부탁이 생기기 쉬워", "돈 때문에 마음이 흔들리는 일이 생기기 쉬워", "수입보다 나가는 돈이 앞서기 쉬워", "충동적인 소비나 계약 실수가 나오기 쉬워"],
  },
  work: {
    up: ["일에서 맡을 일이 늘고 인정받을 자리가 생기기 쉬워", "일이 한 단계 올라서는 제안이나 평가가 오기 쉬워", "맡은 일의 성과가 눈에 띄게 드러나기 쉬워", "일하는 방식을 바꿀 좋은 계기가 생기기 쉬워", "함께 일할 사람이나 기회가 열리기 쉬워"],
    steady: ["일이 큰 변화 없이 이어지기 쉬워", "하던 일을 다듬고 기반을 넓히는 쪽으로 흘러가기 쉬워", "일에서는 새 시작보다 마무리와 정리가 어울리기 쉬워", "업무 속도가 고르게 유지되기 쉬워", "일의 방향을 차분히 확인하기 좋은 쪽이기 쉬워"],
    down: ["일에서 부담과 요구가 한꺼번에 커지기 쉬워", "일정이 꼬이거나 책임질 일이 늘기 쉬워", "일하는 사람들과 의견이 부딪히기 쉬워", "성과가 기대만큼 안 보여 마음이 조급해지기 쉬워", "일을 그만두거나 바꾸고 싶은 마음이 올라오기 쉬워"],
  },
  people: {
    up: ["사람 덕을 보거나 모임·연락이 늘기 쉬워", "도와줄 사람이 먼저 손을 내밀기 쉬워", "오랜만의 연락이나 새로운 사람과의 만남이 이어지기 쉬워", "주변에서 응원과 소개가 들어오기 쉬워", "사람들 사이에서 내 말의 힘이 커지기 쉬워"],
    steady: ["사람 관계가 무난하게 유지되기 쉬워", "가까운 사람들과 안부를 나누며 지내기 쉬워", "새 인연보다 있던 인연을 돌보는 쪽이기 쉬워", "모임이나 연락이 평소 수준으로 이어지기 쉬워", "관계가 조용히 이어지는 쪽이기 쉬워"],
    down: ["사람 사이에서 말이 어긋나기 쉬워", "믿었던 사람과 오해가 생기기 쉬워", "주변 부탁이 몰려 지치기 쉬워", "서운한 일이 쌓이거나 거리가 멀어지기 쉬워", "모임에서 괜한 말다툼이 생기기 쉬워"],
  },
  bond: {
    up: ["새로운 만남이나 가까운 사이의 대화가 늘기 쉬워", "마음이 가는 사람과 가까워질 계기가 생기기 쉬워", "서로의 마음을 확인할 기회가 열리기 쉬워", "소개나 모임에서 눈에 띄는 인연을 만나기 쉬워", "가까운 사람과 따뜻한 시간이 늘기 쉬워"],
    steady: ["가까운 사이가 큰 변화 없이 이어지기 쉬워", "관계를 서두르기보다 지켜보는 쪽이 어울리기 쉬워", "연락은 이어지지만 속도는 느리기 쉬워", "마음은 있지만 표현은 아끼게 되기 쉬워", "가까운 사람과 일상을 나누며 지내기 쉬워"],
    down: ["가까운 사이에서 말이 엇갈리기 쉬워", "연락이 뜸해지거나 마음의 거리가 생기기 쉬워", "작은 일에 예민해져 다투기 쉬워", "기대와 현실의 차이로 서운해지기 쉬워", "관계에서 결정을 서두르다 후회하기 쉬워"],
  },
  health: {
    up: ["몸의 컨디션이 안정되고 기운이 도는 쪽이기 쉬워", "운동이나 생활 습관을 바로잡기 좋은 쪽이기 쉬워", "잠과 식사가 규칙을 되찾기 쉬워", "피로가 풀리고 활력이 붙기 쉬워", "몸을 돌보려는 마음이 행동으로 이어지기 쉬워"],
    steady: ["몸 컨디션이 평소 수준으로 이어지기 쉬워", "큰 탈 없이 무난하게 지나가기 쉬워", "몸은 평소대로지만 무리하면 바로 티가 나기 쉬워", "생활 리듬을 유지하는 것만으로 충분하기 쉬워", "컨디션이 잔잔하게 흘러가기 쉬워"],
    down: ["몸이 먼저 피곤 신호를 보내기 쉬워", "잠이 줄거나 소화가 불편해지기 쉬워", "무리한 일정 뒤에 한꺼번에 지치기 쉬워", "긴장이 쌓여 어깨나 목이 뻣뻣해지기 쉬워", "몸과 마음이 같이 처지기 쉬워"],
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
    up: ["도움을 주는 사람에게 먼저 고마움을 전해 봐", "모임이나 소개 자리에 한 번 나가 봐", "연락을 미뤄 둔 사람에게 먼저 안부를 건네 봐", "내 부탁도 솔직하게 꺼내 봐", "새 사람과는 가볍게 시작해 봐"],
    steady: ["가까운 사람에게 안부를 한 번 더 전해 봐", "관계에서 무리한 약속은 하지 않아도 돼", "오래 알던 사람과 시간을 보내 봐", "경계는 부드럽게 지키며 지내 봐", "말수를 줄이고 들어 주는 쪽이 좋아"],
    down: ["감정이 올라올 땐 대답을 하루 미뤄 봐", "험담이나 뒷말이 오가는 자리는 피해야 해", "부탁은 거절할 건 거절해도 괜찮아", "오해는 문자보다 직접 만나 풀어 봐", "믿고 맡길 일은 한 번 더 확인해 봐"],
  },
  bond: {
    up: ["마음이 가는 사람에게 먼저 연락해 봐", "만남 자리를 한 번 만들어 봐", "솔직한 마음을 부담 없이 표현해 봐", "소개받는 자리는 가볍게 응해 봐", "가까운 사람과 둘만의 시간을 잡아 봐"],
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

/** 움직임 큰 달: 방향과 상관없이 흔들림 쪽 문장을 쓴다 */
const MOVING_EVENT: Partial<Record<FieldId, string>> = {
  money: "돈이 오가는 일정이 갑자기 바뀌고 큰 변동이 생기기 쉬워",
  work: "일의 일정과 맡는 역할이 갑자기 바뀌기 쉬워",
  people: "사람과의 약속과 만남이 자주 바뀌기 쉬워",
  bond: "가까운 사이의 관계 모양이 갑자기 달라지기 쉬워",
  health: "생활 리듬이 흔들리고 몸이 쉽게 피곤해지기 쉬워",
};

const DIR_LABEL: Record<string, Dir> = { 기회: "up", 재물: "up", 귀인: "up", 연애: "up", 다지기: "steady", 휴식: "steady", 주의: "down" };

export type MonthLife = {
  ym: string;
  /** 코드가 정한 달 이름(좋은 달·다지기 달·쉬어 가는 달·조심할 달) */
  label: string;
  moving: boolean;
  /** 이 달에 일어나기 쉬운 일(한 문장) */
  happen: string;
  /** 할 일과 피할 일(한 문장) */
  todo: string;
  field: FieldId;
  dir: Dir;
  /** 질문 시기 결론의 달이면 최적·차선(재료에 결론을 넣어 같은 방향으로 쓰게 한다) */
  question?: "최적" | "차선";
};

const QUESTION_MONTH_FIELD: Partial<Record<QuestionType, FieldId>> = {
  money: "money",
  career: "work",
  love: "bond",
  marriage: "bond",
  health: "health",
  family: "people",
};

/** 달의 대표 분야: 방향에 따라 기준 대비 가장 높은(또는 가장 낮은) 분야 */
function monthField(scores: FieldScores, dir: Dir): FieldId {
  const delta = (f: FieldId) => scores[f].score - FIELD_W.base[f];
  const ranked = [...MONTH_FIELDS].sort((a, b) => (dir === "down" ? delta(a) - delta(b) : delta(b) - delta(a)) || MONTH_FIELDS.indexOf(a) - MONTH_FIELDS.indexOf(b));
  return ranked[0];
}

/** 신년 열두 달의 생활 언어 재료. 같은 문장이 두 달에 나오지 않게 변형을 돌려 쓴다 */
export function monthLifeList(chart: ChartFacts): MonthLife[] {
  const a = analysisOf(chart);
  const used = new Set<string>();
  const out: MonthLife[] = [];
  const hasQ = !!chart.question?.trim();
  const qPlan = hasQ ? planQuestionTimingForChart(chart, buildFixedCoreMonths(chart), daewoonChangeYms(chart)) : null;
  const qField = QUESTION_MONTH_FIELD[classifyQuestion(chart.question, chart.concern)];
  for (const t of a.monthTags.filter((x) => x.ym.startsWith(`${chart.yearRoles.main}-`))) {
    const question = qPlan?.best === t.ym ? ("최적" as const) : qPlan?.second.includes(t.ym) ? ("차선" as const) : undefined;
    // 질문 시기의 최적·차선 달은 그 분야의 좋은 쪽으로만 쓴다(결론과 같은 방향)
    const dir: Dir = question ? "up" : (DIR_LABEL[t.tag] ?? "steady");
    const scores = a.monthFields.find((m) => m.ym === t.ym)!.scores;
    const field = question && qField ? qField : monthField(scores, dir);
    const moving = t.moving && !question;
    const events = moving && MOVING_EVENT[field] ? [MOVING_EVENT[field]!] : EVENT[field][dir];
    const todos = TODO[field][moving ? "down" : dir];
    const base = (Number(t.ym.slice(5, 7)) - 1) % events.length;
    let k = base;
    for (let i = 0; i < events.length; i++) {
      k = (base + i) % events.length;
      if (!used.has(events[k])) break;
    }
    if (used.has(events[k]) && moving) {
      // 같은 분야의 움직임 큰 달이 겹치면 달 번호를 앞에 붙여 구별한다
      events[k] = `${Number(t.ym.slice(5, 7))}월에는 ${events[k]}`;
    }
    used.add(events[k]);
    const move = "";
    out.push({
      ym: t.ym,
      label: monthTagToCustomerLabel(t.tag),
      moving: t.moving,
      field,
      dir,
      question,
      happen: `${move}${events[k]}`,
      todo: todos[(Number(t.ym.slice(5, 7)) + 1) % todos.length],
    });
  }
  return out;
}

export function monthLife(chart: ChartFacts, ym: string): MonthLife | undefined {
  return monthLifeList(chart).find((m) => m.ym === ym);
}

/** 프롬프트용 열두 달 줄 — 달 이름은 코드가 정했고, 일어나기 쉬운 일 한 가지와 할 일·피할 일 한 가지를 준다 */
export function monthLinesForPrompt(chart: ChartFacts): string[] {
  return monthLifeList(chart).map(
    (m) =>
      `- ${m.ym} · ${m.label} — 일어나기 쉬운 일: ${m.happen} / 할 일·피할 일: ${m.todo}${m.question ? ` / 결론: 고객이 물은 일의 ${m.question} 달이다. 이 달은 이 결론과 같은 좋은 방향으로만 쓴다(속도가 안 난다·막힌다·미룬다는 말 금지)` : ""}`,
  );
}

/** 모의 본문용: 두 문장(①이 달에 일어나기 쉬운 일 ②할 일과 피할 일) */
export function monthLifeText(m: MonthLife): string {
  return `${m.happen}. ${m.todo}.`;
}

/* ---------------------------------------------------------------- 한 해 */

/** 해의 분야 한 줄(좋은 쪽) */
const YEAR_UP: Record<FieldId, string> = {
  money: "수입과 모으는 힘이 커지기 쉬워",
  work: "자리를 넓히고 인정받기 쉬워",
  bond: "새로운 인연이 들어오기 쉬워",
  marriage: "관계가 결혼 이야기로 이어지기 쉬워",
  child: "함께 꾸려 갈 이야기가 선명해지기 쉬워",
  health: "몸이 단단해지고 컨디션이 오르기 쉬워",
  people: "도움받을 일과 함께할 사람이 늘기 쉬워",
};
/** 해의 분야 한 줄(조심할 쪽) */
const YEAR_DOWN: Record<FieldId, string> = {
  money: "큰 지출이 몰리거나 돈이 새기 쉬워",
  work: "부담이 커지고 부딪힐 일이 생기기 쉬워",
  bond: "말이 엇갈리기 쉬워",
  marriage: "결정을 서두르면 흔들리기 쉬워",
  child: "마음 쓸 일이 생기기 쉬워",
  health: "먼저 지치기 쉬워",
  people: "오해와 서운함이 생기기 쉬워",
};

/** 한 해의 생활 언어 재료(두 문장 안팎). 나이는 코드가 만 나이로 계산해 완성된 표현으로 준다 */
export function yearLifeText(chart: ChartFacts, year: number): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  if (!row) return "";
  const married = chart.maritalStatus === "married";
  const top = row.top;
  const parts: string[] = [];
  const age = agePhraseOf(chart, year);
  const lead = `${year}년(${age})은`;
  if (row.verdict === "주의") {
    const f = (row.cautionFields.find((x) => x !== top[0]) ?? row.cautionFields[0] ?? top[0]) as FieldId;
    parts.push(`${lead} ${fieldLabel(top[0], married)} 쪽에 기회가 있어도 ${fieldLabel(f, married)} 쪽은 ${YEAR_DOWN[f]}`);
    parts.push("무리하게 벌이기보다 지키고 다지는 쪽이 맞아");
  } else {
    parts.push(`${lead} ${top.map((f) => fieldLabel(f, married)).join("·")} 쪽이 두드러져서 ${YEAR_UP[top[0]]}`);
    if (top[1]) parts.push(`${fieldLabel(top[1], married)} 쪽도 ${YEAR_UP[top[1]]}`);
    if (row.cautionFields.length) parts.push(`다만 ${fieldLabel(row.cautionFields[0], married)} 쪽은 ${YEAR_DOWN[row.cautionFields[0]]}`);
  }
  return parts.join(". ") + ".";
}

/** 복기에서 특히 무거운 달의 생활 언어(그 달의 가장 낮은 분야) */
export function heavyMonthText(chart: ChartFacts, ym: string): string {
  const a = analysisOf(chart);
  const row = a.monthFields.find((m) => m.ym === ym);
  if (!row) return "";
  const f = monthField(row.scores, "down");
  const k = Number(ym.slice(5, 7)) % EVENT[f].down.length;
  return `${EVENT[f].down[k]}. ${TODO[f].down[k]}.`;
}

/* ---------------------------------------------------------------- 나이·미래 연도 */

/** 그해의 만 나이를 "25살 무렵"처럼 숫자로 된 완성 표현으로 */
export function agePhraseOf(chart: ChartFacts, year: number): string {
  const age = ageInYear(chart, year);
  return `${age}살 무렵`;
}

/** 분야 장이 짚는 미래 연도 문장(해마다 다른 변형: 같은 장에 두 해가 나와도 문장이 겹치지 않는다) */
const FUTURE_UP: Record<FieldId, [string, string, string]> = {
  money: ["돈이 크게 불어나고 수입 구조를 넓힐 기회가 열리기 쉬워", "모아 둔 돈이 자리를 잡고 벌이가 안정되기 쉬워", "새로운 수입원이 생기거나 돈의 판이 커지기 쉬워"],
  work: ["일에서 큰 기회가 열리고 맡는 자리가 커지기 쉬워", "하던 일이 성과로 이어져 인정받기 쉬워", "일의 방향을 바꿀 좋은 제안이 들어오기 쉬워"],
  bond: ["눈에 띄는 인연이 들어오기 쉬워", "마음이 가는 사람과 가까워질 계기가 생기기 쉬워", "서로 마음을 확인하는 만남이 이어지기 쉬워"],
  marriage: ["관계가 결혼으로 이어질 이야기가 구체적으로 오가기 쉬워", "함께 살 모습을 그리는 대화가 깊어지기 쉬워", "두 사람의 약속을 정하기에 마음이 맞는 흐름이 생기기 쉬워"],
  child: ["자녀 인연이 선명해지기 쉬워", "아이와 가족을 꾸리는 이야기가 구체적으로 나오기 쉬워", "가족이 늘어나는 일을 편안하게 생각해 볼 시기가 오기 쉬워"],
  health: ["몸과 생활 리듬이 눈에 띄게 좋아지기 쉬워", "체력이 붙고 컨디션이 안정되기 쉬워", "건강 습관이 자리 잡고 활력이 돌아오기 쉬워"],
  people: ["도와줄 사람과 함께할 사람이 한꺼번에 늘기 쉬워", "믿을 만한 사람이 곁에 모이고 소개가 이어지기 쉬워", "사람 덕으로 막힌 일이 풀리기 쉬워"],
};
const FUTURE_DOWN: Record<FieldId, [string, string, string]> = {
  money: ["큰 지출과 새는 돈을 단속해야 하기 쉬워", "수입보다 나가는 돈이 앞서지 않게 살펴야 하기 쉬워", "돈 문제로 마음이 흔들리지 않게 기준을 세워야 하기 쉬워"],
  work: ["일에서 부담과 갈등이 커지기 쉬워", "맡은 일이 늘어 지치지 않게 조절해야 하기 쉬워", "일의 방향을 두고 부딪힐 일이 생기기 쉬워"],
  bond: ["가까운 사이에서 마음이 엇갈리기 쉬워", "서운한 일이 쌓이지 않게 말을 먼저 꺼내야 하기 쉬워", "관계의 속도를 두고 의견이 갈리기 쉬워"],
  marriage: ["관계의 결정을 흔드는 일이 생기기 쉬워", "서로의 기대 차이를 조율해야 하기 쉬워", "결정을 서두르면 마음이 흔들리기 쉬워"],
  child: ["아이 문제로 마음 쓸 일이 생기기 쉬워", "가족 계획을 두고 생각이 달라지기 쉬워", "돌봄과 일의 균형을 다시 잡아야 하기 쉬워"],
  health: ["몸 관리에 더 신경 써야 하기 쉬워", "무리한 일정 뒤에 한꺼번에 지치기 쉬워", "생활 리듬이 흐트러지지 않게 챙겨야 하기 쉬워"],
  people: ["사람 사이 오해를 풀어야 할 일이 생기기 쉬워", "믿었던 사람과 거리가 생기기 쉬워", "부탁이 몰려 지치지 않게 선을 그어야 하기 쉬워"],
};

/** 분야 장이 짚을 미래 연도 한 줄: 그 분야 점수가 높으면 기회, 낮으면 조심 */
export function futureYearLine(chart: ChartFacts, year: number, field: FieldId): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  if (!row) return "";
  const s = row.scores[field].score;
  const good = s >= FIELD_W.base[field] + 1.5 || row.top.includes(field);
  const k = (((year - chart.yearRoles.main - 1) % 3) + 3) % 3;
  return `${year}년(${agePhraseOf(chart, year)}): ${(good ? FUTURE_UP : FUTURE_DOWN)[field][k]}`;
}

/** 편지가 끝에서 기대하는 해의 대표 분야 한 줄 */
export function letterHopeLine(chart: ChartFacts, year: number, fields: FieldId[]): string {
  const married = chart.maritalStatus === "married";
  return `${year}년은 ${fields.map((f) => fieldLabel(f, married)).join("·")} 쪽이 두드러져서 ${YEAR_UP[fields[0]]}`;
}

/** 해마다 대표 분야 요약(대운 장이 2026~2030 흐름을 짚을 때) */
export function yearFlowLine(chart: ChartFacts, year: number): string {
  const a = analysisOf(chart);
  const row = a.years.find((y) => y.year === year);
  if (!row) return "";
  const married = chart.maritalStatus === "married";
  const label = row.top.map((f) => fieldLabel(f, married)).join("·");
  const note = row.verdict === "주의" ? "조심하며 다지는 해" : row.verdict === "기회" ? "기회가 열리기 쉬운 해" : "차분히 이어지는 해";
  return `${year}년(${agePhraseOf(chart, year)}): ${label} 쪽이 두드러지고 ${note}`;
}
