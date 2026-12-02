/**
 * 질문 분류별 규칙: 어떤 점수로 시기를 고르고, 어떤 재료를 쓰고, 무엇을 금지하는가.
 * 분류가 '기타'(direction·move)일 때 돈 질문 시기를 쓰지 않는다. 순수 함수(AI 호출 없음).
 */
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChartFacts } from "../saju/compute";
import { classifyQuestion, type QuestionType } from "./question-type";
import { buildTimingPlan } from "./timing-plan";
import { futureYearLine, monthLifeList, yearLifeText } from "./life-language";
import { groupOfGod } from "../saju/analysis/tables";
import { intentRuleLines, parseQuestionIntent } from "./question-intent";
import type { Evidence, ChapterId } from "../saju/analysis";
import type { FieldId } from "../saju/analysis/fields";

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
    child: { label: "자녀·임신", chapter: "결혼·가정운(기혼은 부부·가정운)의 자녀 항목", monthScore: "자녀 월 점수(분야 점수)", yearScore: "2028~2030 중 자녀 점수 1위 해(기준 미달이어도 가장 높은 해를 확신 있게 짚는다) + 부부·가정 점수 1위 해", material: "자녀 별(여성 식상·남성 관성) 위치·상태, 시주 궁위, 일지·시지 관계, 부부 관계 근거, 자녀와의 관계 스타일", ban: "돈·일·건강 조언, 병원·치료를 대신하거나 말리는 말, 앞으로의 질병·수술·죽음 예언" },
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
export type KwField = keyof typeof KW;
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
export function foreignAdviceFields(type: QuestionType, adviceText: string, extraAllowed: KwField[] = []): { field: string; word: string }[] {
  const allowed = new Set([...ALLOWED_KW[type], ...extraAllowed]);
  const out: { field: string; word: string }[] = [];
  for (const f of Object.keys(KW) as KwField[]) {
    if (allowed.has(f)) continue;
    const m = KW[f].exec(adviceText);
    if (m) out.push({ field: f, word: m[0] });
  }
  return out;
}

/** 병원·치료를 대신하거나 말리는 말(모든 장에서 치명). 앞으로의 질병·수술·사고·죽음 예언은 audit-depth의 HEALTH_FUTURE가 잡는다 */
export const MEDICAL_BAN = /병원(?:에)?\s*(?:갈\s*필요(?:가)?\s*없|가지\s*마|안\s*가도|대신)|치료(?:를)?\s*(?:받지\s*마|안\s*받아도|대신|하지\s*마)|약(?:을)?\s*(?:먹지\s*마|끊어)|수술(?:을)?\s*(?:받지\s*마|하지\s*마)|검진(?:을)?\s*(?:받지\s*마|안\s*받아도)/;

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
    `- 자녀 인연을 보여 주는 ${QWORD[childGroup]}: ${shown.length ? `겉으로 ${shown.join("·")}에 드러나 있어` : "겉으로는 드러나 있지 않아"}${hidden.length ? `, 속에는 ${hidden.join("·")}에 숨어 있어` : ""}.`,
  );
  lines.push(`- 자녀 별이 ${QWORD[childGroup]}이라, 자녀와의 관계의 바탕은 ${CHILD_STYLE[childGroup]}야.`);
  // ② 시주 궁위
  const hs = a.positions.find((p) => p.slot === "hourStem");
  const hb = a.positions.find((p) => p.slot === "hourBranch");
  if (hs?.group && hb?.group) {
    const styles = [...new Set([hs.group, hb.group])].map((g) => CHILD_STYLE[g]);
    lines.push(`- 자녀·말년 자리(시주)에는 ${[...new Set([hs.group, hb.group])].map((g) => QWORD[g]).join("과 ")}이 앉아 있어, 자녀와는 ${styles.join(" · ")}로 풀려.`);
  } else {
    lines.push("- 출생 시각이 없어 자녀·말년 자리(시주)는 말하지 마.");
  }
  // ③ 일지·시지 관계, ④ 부부 관계 근거
  for (const [k, e] of Object.entries(a.evidenceIndex)) {
    if ((k.startsWith("rel:") && k.includes("dayBranch+hourBranch")) || k === "spouse:day-state" || k === "spouse:star") lines.push(`- ${e.plain}`);
  }
  // ⑤ 점수 방향(코드가 정한 해)
  const cp = buildTimingPlan(chart).chapters.answer.childPlan;
  if (cp) {
    lines.push(
      cp.childYear != null ? `- 자녀 인연이 들어오는 해: ${cp.childYear}년(자녀 점수 1위). 이 해를 확신 있게 짚는다.` : "- 자녀 인연이 들어오는 해는 2028~2030 중 가장 높은 해로 짚는다.",
    );
    if (cp.familyYear != null) lines.push(`- 부부·가정 흐름이 가장 좋은 해: ${cp.familyYear}년 — '가족 계획을 함께 그리기 좋은 해'로 쓴다.`);
  }
  return married ? lines : lines.map((l) => l.replace(/자녀와는/g, "가족과는"));
}

/** 질문 달을 말할 때 붙이는 분야 문구("이직에 가장 맞는 달") */
const FOCUS_PHRASE: Partial<Record<QuestionType, string>> = {
  career: "이직 이야기를 꺼내기", money: "돈 이야기를 꺼내기", love: "인연을 만나기", marriage: "결혼 이야기를 꺼내기", child: "가족 계획을 이야기하기",
  health: "몸을 챙기기", family: "가족과 큰 이야기를 나누기", move: "이사를 의논하기", exam: "시험 준비에 힘을 모으기", direction: "큰 결정을 내리기",
};

/** 태어나는 해의 세운 십성 묶음 → 들어오는 아이의 기질(쉬운 말) */
const TEMPER: Record<string, string> = {
  식상: "표현이 풍부하고 재주가 일찍 드러나는 아이",
  재성: "현실 감각이 빠르고 야무지게 챙기는 아이",
  관성: "반듯하고 책임감이 일찍 자리 잡는 아이",
  인성: "배우고 따르는 걸 좋아하고 감수성이 깊은 아이",
  비겁: "주관이 뚜렷하고 지지 않으려는 힘이 있는 아이",
};
const SIBLING: Record<string, string> = {
  식상: "말이 잘 통하고 서로 장난치며 크는 사이",
  재성: "각자 몫을 챙기며 현실적으로 맞춰 가는 사이",
  관성: "규칙과 순서를 배우며 서로 기대는 사이",
  인성: "서로 돌보고 배우는 사이",
  비겁: "친구처럼 가깝지만 서로 지지 않으려는 사이",
};

/**
 * 이미 임신 중인 질문(특히 성별 질문)의 질문 장 재료: 아이의 기질 · 태어나는 해의 흐름 · 첫째와 둘째/부부 리듬 · 엄마가 챙길 시기.
 * 성별은 재료에 넣지 않는다.
 */
export function pregnancyEvidence(chart: ChartFacts): Evidence[] {
  const a = analysisOf(chart);
  const main = chart.yearRoles.main;
  const eff = a.seun.find((s) => s.id === `seun:${main}`);
  const items: Evidence[] = [];
  const mk = (key: string, plain: string, strength: 1 | 2 | 3): Evidence => ({ key, kind: "kin", where: [], plain, chapters: ["answer"], strength, keywords: [] });
  const groups = eff ? [...new Set([groupOfGod(eff.stemGod), groupOfGod(eff.branchGod)])] : [];
  const own = childQuestionMaterials(chart).slice(0, 3).map((l) => l.replace(/^- /, ""));
  items.push(
    mk(
      "q:preg:temper",
      `아이의 기질: 태어나는 해의 흐름은 ${groups.length ? groups.map((g) => TEMPER[g]).join(", 그리고 ") : "차분히 이어지는 아이"}를 보여 줘. ${own.join(" ")}`,
      3,
    ),
  );
  const flow = yearLifeText(chart, main).replace(/^\d{4}년\([^)]*\)은\s*/, "");
  if (flow) items.push(mk("q:preg:year", `아이가 태어나는 해의 흐름과 그해 가정에 생기는 변화(연도를 출산 연도로 단정하지 않는다): ${flow}`, 3));
  items.push(
    mk(
      "q:preg:siblings",
      `첫째와 둘째, 아이가 늘어난 뒤 부부·가정의 리듬: 두 아이는 ${groups.length ? SIBLING[groups[0]] : "서로 맞춰 가는 사이"}로 자라고, 부부는 역할을 나눠 ${futureYearLine(chart, main, "child", "steady")}`,
      2,
    ),
  );
  return items;
}

/** 질문 분류 → 질문 분야 장이 쓰는 점수 분야(연도 전망) */
const QUESTION_FIELD: Partial<Record<QuestionType, FieldId>> = { money: "money", career: "work", exam: "work", love: "bond", marriage: "marriage", child: "child", health: "health", family: "people" };

const MAPPED_CHAPTER: Partial<Record<QuestionType, ChapterId>> = { money: "money", career: "career", exam: "career", love: "love", marriage: "marriage", child: "marriage", health: "health", family: "people" };

/**
 * 질문 장의 주재료: 질문 주제 전용 재료(자녀면 자녀 별·시주·관계 스타일) + 질문 달의 신호 + 연도 전망 + 분야 장 근거 맥락용 최대 1개.
 * 분야 장과 같은 근거 key는 최대 1개만 공유한다(질문 장 = 시기와 직답, 분야 장 = 구조·관리).
 */
export function answerEvidence(chart: ChartFacts): Evidence[] | null {
  if (!chart.question?.trim()) return null;
  const t = typeOfChart(chart);
  const a = analysisOf(chart);
  const plan = buildTimingPlan(chart);
  const items: Evidence[] = [];
  const mk = (key: string, kind: Evidence["kind"], plain: string, strength: 1 | 2 | 3): Evidence => ({ key, kind, where: [], plain, chapters: ["answer"], strength, keywords: [], });
  const preg = t === "child" && parseQuestionIntent(chart.question, chart.concern)?.situation?.key === "pregnant";
  if (t === "child" && !preg) {
    const lines = childQuestionMaterials(chart).slice(0, 3).map((l) => l.replace(/^- /, ""));
    ["star", "style", "palace"].forEach((k, i) => lines[i] && items.push(mk(`q:child:${k}`, "kin", lines[i], 3)));
  }
  const list = monthLifeList(chart);
  plan.questionMonths.slice(0, 3).forEach((ym, i) => {
    const m = list.find((x) => x.ym === ym);
    if (!m) return;
    const ord = ["가장 맞는", "두 번째로 맞는", "세 번째로 맞는"][i];
    const focus = FOCUS_PHRASE[t] ?? "큰 결정을 내리기";
    const tag = preg ? (i === 0 ? "엄마가 몸과 일정을 챙기기 가장 맞는 달" : `엄마가 몸과 일정을 챙기기 ${ord} 달`) : t === "child" ? (i === 0 ? "부부가 계획을 이야기하기 가장 좋은 달" : `부부가 계획을 이야기하기 ${ord} 달`) : `${focus} ${ord} 달`;
    items.push(mk(`q:month:${ym}`, "luck", `${ym.slice(0, 4)}년 ${Number(ym.slice(5, 7))}월(${tag}) — 일어나는 일: ${m.happen} / 할 일·피할 일: ${m.todo}`, i === 0 ? 3 : 2));
  });
  const f = preg ? undefined : QUESTION_FIELD[t];
  const years = new Set<number>();
  const cp = plan.chapters.answer.childPlan;
  if (cp?.childYear != null) years.add(cp.childYear);
  if (plan.chapters.answer.outlook) years.add(plan.chapters.answer.outlook.year);
  if (cp?.familyYear != null) years.add(cp.familyYear);
  if (f) {
    for (const y of years) {
      const pol = plan.chapters.answer.futureNotes?.[y] ?? "good";
      const body = t === "child" && y === cp?.childYear ? `자녀 인연이 들어오는 해. ${futureYearLine(chart, y, "child", "good")}` : y === cp?.familyYear && t === "child" ? `가족 계획을 함께 그리기 좋은 해. ${futureYearLine(chart, y, "marriage", "good")}` : futureYearLine(chart, y, f, pol);
      items.push(mk(`q:year:${y}`, "luck", `${y}년: ${body}`, 2));
    }
  }
  const intent0 = parseQuestionIntent(chart.question, chart.concern);
  if (t === "child" && intent0?.situation?.key === "pregnant") items.push(...pregnancyEvidence(chart));
  const mapped = MAPPED_CHAPTER[t];
  const ctxKeys = (mapped ? a.chapterPlan[mapped] : a.chapterPlan.intro).filter((k) => !/^(wolun|seun|daeun|past):/.test(k));
  const ctx = ctxKeys.map((k) => a.evidenceIndex[k]).filter(Boolean).sort((x, y) => y.strength - x.strength)[0];
  if (ctx) items.push({ ...ctx, strength: 1 });
  return items;
}

/** 질문 장(answer) 프롬프트에 붙는 질문 분류별 규칙 줄 */
export function questionRuleLines(chart: ChartFacts): string[] {
  if (!chart.question?.trim()) {
    // 질문 없음 경로: 고민 칩 값(예: "방향")을 고객이 남긴 말처럼 인용하지 않는다. 주제 힌트로만 쓴다
    return [
      "",
      "[질문 없음 — 이 장의 주제]",
      `- 고객은 질문을 남기지 않았다. 고민 칩 값('${chart.concern}')은 고객이 쓴 말이 아니라 고른 선택 항목이다. 따옴표로 인용하거나 \"네가 남긴 건 한 단어\", \"질문이 아니라 한 단어\" 같은 문장을 쓰지 않는다.`,
      "- 질문이 없으니 '앞으로의 큰 방향'을 주제로 자연스럽게 쓴다: 타고난 결이 가장 잘 쓰이는 길, 지금 흐름에서 힘을 실을 것, 조심할 것. 고민 칩 값은 어느 쪽에 무게를 둘지 정하는 힌트로만 쓴다.",
    ];
  }
  const t = typeOfChart(chart);
  const r = QUESTION_RULES[t];
  const lines = ["", `[질문 분류 규칙 — ${r.label}]`, `- 질문 분류: ${r.label}. 시기 달은 ${r.monthScore}로 정해져 있다. 다른 분야(돈 질문 등)의 달을 쓰지 않는다.`, `- 이 장의 '지금 할 일'과 ✅ 한마디는 질문 주제에서만 나온다. 질문과 다른 분야 조언(돈 벌기·직장·건강 습관 등)은 쓰지 않는다.`, `- 금지: ${r.ban}.`,
    "- 이 장은 시기와 질문 직답이 중심이다. 근거 재료는 질문 전용 재료(달·해 신호 포함)와 맥락용 근거 1개뿐이다. 분야 장이 맡은 구조·관리 설명을 되풀이하지 않는다.",
  ];
  const intent = parseQuestionIntent(chart.question, chart.concern);
  if (intent) lines.push(...intentRuleLines(intent));
  lines.push("- 질문 달을 '가장 좋은 달/때'라고만 쓰지 않는다. 분야를 붙여 쓴다(예: '이직 이야기를 꺼내기 가장 맞는 달', '이직에 가장 맞는 달'). 분야 없는 '가장 좋은 달'은 열두 달 태그가 좋은 달인 달에만 쓸 수 있다.");
  if (t === "child" && intent?.situation?.key === "pregnant") {
    lines.push(
      "- 이 질문은 이미 임신 중이다. '자녀 인연이 들어오는 해'·'가족 계획을 이야기하기 좋은 달'은 쓰지 않는다. 배정된 달은 '출산 전후로 엄마가 몸과 일정을 챙기기 좋은 달'로 쓴다.",
    );
  } else if (t === "child") {
    lines.push(
      "- 자녀 인연이 들어오는 해와 가장 맞는 달(가족 계획을 이야기하기)을 확신 있게 말한다(\"서두르지 마\"로 끝내지 말고, 언제 들어오는지 짚는다). 달은 아래 배정된 달에서만 고른다.",
      "- 나쁜 쪽은 \"자녀 인연이 없다\"가 아니라 \"○년은 서두르지 말고, ○년에 들어오는 인연을 잡아\"처럼 쓴다.",
    );
  }
  return lines;
}
