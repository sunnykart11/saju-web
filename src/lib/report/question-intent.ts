/**
 * 질문 의도 파악(코드): 분류(type) 안에서 '상황'(이미 임신 중·이미 결혼·이직 확정 등)과 '묻는 대상'(시기·성별·기질·결정 여부 등)을 뽑는다.
 * 질문 장 재료·지시에 넣고, 질문 장 첫 문단이 그 상황을 전제로 그 대상에 답했는지 감사한다. 순수 함수(AI 호출 없음).
 */
import { classifyQuestion, questionFocus, type QuestionType } from "./question-type";

export type SituationKey = "pregnant" | "already_married" | "job_confirmed" | "already_changed" | "has_partner" | "broke_up";
export type TargetKey = "timing" | "gender" | "temperament" | "decision" | "adaptation" | "compat" | "general";

export type Situation = { key: SituationKey; label: string; premise: string; words: RegExp };
export type Target = { key: TargetKey; label: string; guide: string; words: RegExp };

export type QuestionIntent = {
  type: QuestionType;
  situation: Situation | null;
  target: Target;
  /** 태아 성별을 묻는 질문 */
  genderAsk: boolean;
};

const SITUATIONS: Record<SituationKey, { label: string; premise: string; words: RegExp; ask: Partial<Record<QuestionType, RegExp>> }> = {
  pregnant: {
    label: "이미 임신 중",
    premise: "질문자는 이미 임신 중이다. 임신 계획·시기를 묻는 질문이 아니다",
    words: /임신|뱃속|배\s*속|품고|품은|기다리|곧\s*(?:만나|태어)|태어날|출산|새\s*식구|아이가\s*(?:오|태어)/,
    ask: { child: /임신(?:했|중|한|을\s*했|해서|인데)|임신\s*\d+\s*(?:주|개월)|배\s*속|뱃속|태아|입덧|출산\s*(?:예정|앞|이\s*얼마)|태어날\s*아이|산달/ },
  },
  already_married: {
    label: "이미 결혼한 상태",
    premise: "질문자는 이미 결혼해 함께 살고 있다. 결혼을 준비하는 질문이 아니다",
    words: /결혼|부부|남편|아내|배우자|함께\s*(?:산|살|지낸)|같이\s*(?:산|살)|가정/,
    ask: { marriage: /이혼|별거|남편|아내|결혼\s*생활|결혼했|결혼한|부부\s*(?:사이|관계)|배우자(?:와|랑|가)/ },
  },
  job_confirmed: {
    label: "이직 확정(합격·제안)",
    premise: "질문자는 새 일터가 이미 정해졌다(합격·제안·입사 확정). 이직할지 말지를 묻는 질문이 아니다",
    words: /이직|합격|입사|옮기|새\s*(?:회사|직장|일터|일)|확정|제안/,
    ask: { career: /합격(?:했|해서|한)|(?:오퍼|제안)(?:을|를)?\s*받|입사(?:가|를)?\s*(?:확정|결정|하기로)|이직(?:이|을)?\s*(?:확정|결정)|옮기기로|(?:다음|새)\s*(?:회사|직장)(?:이|에)?\s*(?:정해|확정)/ },
  },
  already_changed: {
    label: "이미 이직한 뒤",
    premise: "질문자는 이미 새 일터로 옮겨 다니고 있다. 이직 여부를 묻는 질문이 아니다",
    words: /이직|옮겼|새\s*(?:회사|직장|일터)|지금\s*(?:회사|직장)|다니(?:는|고)|적응/,
    ask: { career: /(?:이직|입사)(?:했|한)(?:는데|후|뒤|지)|옮겼(?:는데|어)|새\s*(?:회사|직장)에\s*(?:다니|들어왔|출근)|출근\s*(?:한\s*지|하고\s*있)/ },
  },
  has_partner: {
    label: "지금 만나는 상대가 있음",
    premise: "질문자는 지금 만나는 사람이 있다. 새 인연을 찾는 질문이 아니다",
    words: /만나는|사귀|남자\s*친구|여자\s*친구|남친|여친|애인|연인|상대|그\s*사람/,
    ask: { love: /남자\s*친구|여자\s*친구|남친|여친|애인|사귀는|사귀고|만나는\s*(?:사람|중)|썸\s*타는/ },
  },
  broke_up: {
    label: "이미 헤어진 뒤",
    premise: "질문자는 이미 헤어진 상태다. 새 연애 시기를 묻는 질문이 아니다",
    words: /헤어|이별|재회|전\s*(?:남친|여친|애인)|그\s*사람|다시/,
    ask: { love: /헤어졌|이별(?:했|한)|전\s*(?:남친|여친|애인)|재회/ },
  },
};

const TARGETS: Record<TargetKey, { label: string; guide: string; words: RegExp; ask: RegExp | null }> = {
  gender: {
    label: "성별",
    guide: "성별은 짚지 않는다(아들·딸 예측·암시 금지). 이미 임신 중인 전제에서 '이 아이가 어떤 아이로 오는지'(기질)를 확신 있게 답한다",
    words: /아이|기질|성격|태어/,
    ask: /딸|아들|성별|(?:남자|여자)\s*아이|공주|왕자/,
  },
  temperament: {
    label: "기질",
    guide: "아이(또는 상대)가 어떤 기질로 오는지/어떤 사람인지를 확신 있게 답한다",
    words: /기질|성격|아이|사람|결/,
    ask: /기질|성격|어떤\s*(?:아이|애|사람)|닮/,
  },
  adaptation: {
    label: "적응",
    guide: "새 환경에 어떻게 자리 잡는지(적응 시기·관계·주의할 때)를 답한다",
    words: /적응|자리\s*잡|처음|첫|문화|동료|관계|새\s*(?:회사|직장|일터)/,
    ask: /적응|잘\s*(?:지낼|해낼|다닐|할\s*수)|문화|동료/,
  },
  decision: {
    label: "결정 여부",
    guide: "그 결정을 해도 되는지/계속할지에 대해 분명한 방향(그리고 그 방향이 맞는 때)을 답한다",
    words: /이혼|계속|유지|정리|선택|결정|갈림|헤어|해도|가도|옮겨도|좋/,
    ask: /이혼|헤어질|계속\s*(?:살|가야|만나|다녀)|그만|해도\s*(?:될|돼|괜찮)|할까\s*말까|해야\s*(?:할|하나)|옮겨도|가도\s*(?:될|돼)|(?:ㄹ|을)까\s*(?:말까|\?)/,
  },
  compat: {
    label: "궁합·맞는지",
    guide: "그 상대와 맞는 점·부딪히는 점과 맞춰 가는 방법을 답한다",
    words: /맞|궁합|결|부딪|상대/,
    ask: /궁합|잘\s*맞|맞는\s*(?:사람|상대)|어울/,
  },
  timing: {
    label: "시기",
    guide: "구체적인 해와 달(결제일 이후의 달)로 답한다",
    words: /언제|시기|때|해|월/,
    ask: /언제|시기|몇\s*월|어느\s*(?:때|해|달)|때가/,
  },
  general: { label: "일반", guide: "질문에 직접 답한다", words: /./, ask: null },
};

/** 분류별 기본 어휘(첫 문단이 질문 주제를 말하는지 볼 때) */
const TYPE_WORDS: Partial<Record<QuestionType, RegExp>> = {
  money: /돈|재물|수입|모으|투자|재산|벌/,
  career: /이직|직장|일|커리어|회사|자리|옮/,
  love: /연애|인연|사랑|만남|사람|상대/,
  marriage: /결혼|배우자|인연|부부|이혼/,
  child: /아이|자녀|임신|출산|가족/,
  health: /건강|몸|컨디션|체력/,
  family: /가족|부모|형제|집안/,
  move: /이사|집|옮|살/,
  exam: /시험|합격|공부|준비/,
};

export function parseQuestionIntent(question: string | null | undefined, concern: string | null | undefined): QuestionIntent | null {
  const q = (question ?? "").trim();
  if (!q) return null;
  const type = classifyQuestion(question, concern);
  // 상황: 분류에서 자주 나오는 상황을 순서대로(먼저 맞는 것)
  let situation: Situation | null = null;
  for (const key of Object.keys(SITUATIONS) as SituationKey[]) {
    const s = SITUATIONS[key];
    const re = s.ask[type];
    if (re && re.test(q)) {
      situation = { key, label: s.label, premise: s.premise, words: s.words };
      break;
    }
  }
  // 이직 확정은 '이미 이직한 뒤'보다 먼저 보되, 둘 다 안 맞으면 null
  // 대상: 질문이 가장 직접 묻는 것. 성별 > 기질 > 적응 > 결정 > 궁합 > 시기 > 일반
  const order: TargetKey[] = ["gender", "temperament", "adaptation", "decision", "compat", "timing"];
  let tk: TargetKey = "general";
  for (const k of order) {
    if (TARGETS[k].ask?.test(q)) {
      tk = k;
      break;
    }
  }
  const t = TARGETS[tk];
  return { type, situation, target: { key: tk, label: t.label, guide: t.guide, words: t.words }, genderAsk: tk === "gender" };
}

/** 이미 임신 중인 질문인가(시기 달을 '가족 계획'이 아니라 '엄마가 챙길 시기'로 고른다) */
export function isPregnantQuestion(question: string | null | undefined, concern: string | null | undefined): boolean {
  return parseQuestionIntent(question, concern)?.situation?.key === "pregnant";
}

/** 질문 시기 문구에 쓰는 말(임신 중이면 엄마 몸·출산 준비 시기) */
export function questionFocusFor(question: string | null | undefined, concern: string | null | undefined): string {
  if (isPregnantQuestion(question, concern)) return "몸을 챙기며 출산 준비하기 좋은 시기";
  return questionFocus(classifyQuestion(question, concern));
}

/** 첫 문단 첫 두 문장 안에서 상황을 짚는 쉬운 말 예시 */
const SITUATION_PHRASE: Record<SituationKey, string> = {
  pregnant: "이미 아이를 품고 있는 지금이니",
  already_married: "이미 결혼해서 함께 살고 있으니",
  job_confirmed: "새 일터가 이미 정해졌으니",
  already_changed: "이미 새 일터로 옮겼으니",
  has_partner: "지금 만나는 사람이 있으니",
  broke_up: "이미 헤어졌으니",
};

/** 질문 장 프롬프트에 붙는 '상황·대상' 규칙 줄 */
export function intentRuleLines(intent: QuestionIntent): string[] {
  const lines = ["", "[질문 의도 — 상황과 묻는 대상]"];
  lines.push(`- 질문 분류: ${intent.type}. 상황(전제): ${intent.situation ? `${intent.situation.label} — ${intent.situation.premise}` : "특별한 전제 없음"}. 묻는 대상: ${intent.target.label} — ${intent.target.guide}.`);
  lines.push("- 이 장의 첫 문단은 반드시 그 상황을 전제로 시작해, 물은 대상에 대한 답을 먼저 말한다. 질문을 되풀이하거나 '궁금해하셨죠' 같은 되묻기·메타 문장으로 시작하지 않는다.");
  if (intent.situation) {
    lines.push(
      `- 첫 문단의 **첫 두 문장 안에** 질문 상황("${intent.situation.label}")을 쉬운 말로 딱 한 번 짚는다. 예: "${SITUATION_PHRASE[intent.situation.key]}" 처럼 고객이 처한 상황을 그대로 이어받는 말이다. "이 사람"·"그 관계"처럼 가리키는 말만 쓰면 상황을 짚은 것이 아니다. '전제로 말할게' 같은 메타 말은 쓰지 않는다.`,
    );
  }
  if (intent.genderAsk) {
    lines.push(
      "- 태아 성별 질문 정책: 성별(아들·딸)은 짚지 않는다. 사주로 성별을 예측하거나 암시하는 문장도 쓰지 않는다(예: '아들일 가능성', '딸 쪽', '남자아이 기운').",
      "- 첫 문장은 자연스럽게 넘어간다. 예: \"성별은 곧 확인하게 될 테니, 아씨는 이 아이가 어떤 아이로 오는지를 짚어 줄게.\" '병원이 알려 주는 일이니' 같은 회피성 문장은 쓰지 않는다.",
      "- 고객이 실제로 쓸 수 있는 것을 확신 있게 답한다: ① 들어오는 아이의 기질(출산 예정 해의 흐름, 부모 사주의 자녀 별과 시주로 '어떤 아이로 오는지') ② 아이가 태어나는 해의 흐름과 그해 가정에 생기는 변화 ③ 첫째와 둘째의 관계, 아이가 늘어난 뒤 부부·가정의 리듬 ④ 몸을 챙기며 출산 준비할 시기(출산 시기를 가정하지 않는다)(배정된 달에서만).",
      "- 출산 예정 연도를 알 수 없으면 리포트 연도 안에서 태어난다고 보고 쓰되, 연도를 단정하지 말고 '아이가 태어나는 해'로 쓴다.",
    );
  }
  return lines;
}

/** MOCK·보정용: 상황을 전제로 대상에 답하는 첫 문장 */
export function intentOpening(intent: QuestionIntent, focus = ""): string {
  const s = intent.situation?.key;
  if (intent.genderAsk) return "성별은 곧 확인하게 될 테니, 아씨는 이 아이가 어떤 아이로 오는지를 짚어 줄게. 이미 품고 있는 아이의 기질과 태어나는 해의 흐름이 먼저 보여.";
  if (s === "pregnant") return "이미 임신 중이라는 걸 전제로 말할게. 아이가 태어나는 해의 흐름과 엄마가 챙길 시기를 먼저 짚어 줄게.";
  if (s === "already_married" && intent.target.key === "decision") return "이미 결혼해서 함께 살고 있다는 걸 전제로 말할게. 이 결혼을 계속 이어 갈지에 대한 방향부터 짚어 줄게.";
  if (s === "job_confirmed" || s === "already_changed") return "새 일터가 이미 정해졌다는 걸 전제로 말할게. 이직할지가 아니라 새 일터에 어떻게 자리 잡는지부터 짚어 줄게.";
  if (!s) {
    const phrase: Record<TargetKey, string> = {
      timing: "언제가 좋은지 시기부터 짚어 줄게.",
      gender: "어떤 아이로 오는지부터 짚어 줄게.",
      temperament: "어떤 기질인지부터 짚어 줄게.",
      decision: "해도 되는지에 대한 방향과 그 방향이 맞는 때부터 짚어 줄게.",
      adaptation: "새 환경에 자리 잡는 과정부터 짚어 줄게.",
      compat: "맞는 점과 부딪히는 점부터 짚어 줄게.",
      general: "그 답부터 짚어 줄게.",
    };
    return focus ? `${focus}를 묻는 질문이니, ${phrase[intent.target.key]}` : "";
  }
  if (s === "has_partner") return "지금 만나는 사람이 있다는 걸 전제로 말할게. 새 인연이 아니라 이 관계의 방향부터 짚어 줄게.";
  if (s === "broke_up") return "이미 헤어졌다는 걸 전제로 말할게. 새 연애 시기가 아니라 이 관계의 끝맺음과 다음 인연부터 짚어 줄게.";
  return "";
}

/**
 * 질문 장 첫 문단 감사: 상황 단어와 대상 단어(상황이 없으면 분류 어휘)가 첫 문단에 있어야 한다.
 * 반환: 빠진 것들(비어 있으면 통과)
 */
export function missingIntentWords(intent: QuestionIntent, firstParagraph: string, firstTwoSentences?: string): string[] {
  const missing: string[] = [];
  if (intent.situation && !intent.situation.words.test(firstTwoSentences ?? firstParagraph)) missing.push(`상황(${intent.situation.label})`);
  // 대상 어휘 사전에 없어도 질문 분류의 주제 어휘(돈·이직·아이 …)로 답하면 통과한다(성별 질문은 아이·기질을 요구)
  const tw = intent.target.key === "general" ? TYPE_WORDS[intent.type] : intent.target.words;
  const typeWords = intent.target.key === "gender" ? null : TYPE_WORDS[intent.type];
  if (tw && !tw.test(firstParagraph) && !(typeWords && typeWords.test(firstParagraph))) missing.push(`대상(${intent.target.label})`);
  return missing;
}

/** 태아 성별 예측·암시·회피 문장 */
export const GENDER_HINT_RE = [
  /(?:아들|딸)(?:일|이)?\s*(?:것|거|가능|확률|쪽|인\s*것|이야|일\s*거|이\s*될|로\s*(?:오|태어))/,
  /(?:아들|딸)(?:을|를)?\s*(?:낳|맞|얻|품)/,
  /성별(?:은|이|을)?\s*[^.!?]{0,14}(?:아들|딸|남자|여자)/,
  /(?:남자|여자|사내)\s*아이(?:일|야|가|로)/,
  /(?:아들|딸)\s*(?:기운|운|별|복)/,
  /병원(?:이|에서)\s*(?:알려|확인|말해)/,
];

/** 문장 하나가 성별을 예측·암시하거나 회피성 문장이면 그 표현 */
export function genderHintOf(sentence: string): string | null {
  for (const re of GENDER_HINT_RE) {
    const m = re.exec(sentence);
    if (m) return m[0];
  }
  return null;
}

/** 연애 질문의 관계 상태: 만나는 사람이 있음 / 이미 헤어짐 / 기혼 / 미혼 */
export function loveKindOf(question: string | null | undefined, concern: string | null | undefined, maritalStatus: string): "partner" | "broke" | "married" | "single" {
  const s = parseQuestionIntent(question, concern)?.situation?.key;
  if (s === "has_partner") return "partner";
  if (s === "broke_up") return "broke";
  return maritalStatus === "married" ? "married" : "single";
}

/** 이혼·사별·선택 안 함의 연애 장 달 표식 */
const OPEN_BOND_PHRASE = "마음 나눌 관계를 가까이하기";

/** 연애 장이 짚는 달의 표식 말(미혼·연애 중·기혼) */
export function lovePhraseOf(chart: { question: string | null; concern: string; maritalStatus: string }): string {
  const k = loveKindOf(chart.question, chart.concern, chart.maritalStatus);
  if (k === "single" && chart.maritalStatus !== "single") return OPEN_BOND_PHRASE; // 이혼·사별·선택 안 함은 새 만남을 전제하지 않는다
  return k === "partner" ? "둘 사이를 솔직하게 짚어 보기" : k === "broke" ? "마음을 정리하고 다음을 준비하기" : k === "married" ? "부부 사이를 가까이하기" : "인연을 만나기";
}

const QUESTION_PHRASE: Record<string, string> = {
  career: "이직 이야기를 꺼내기",
  money: "돈 이야기를 꺼내기",
  love: "인연을 만나기",
  marriage: "결혼 이야기를 꺼내기",
  child: "가족 계획을 이야기하기",
  health: "몸을 챙기기",
  family: "가족과 큰 이야기를 나누기",
  move: "이사를 의논하기",
  exam: "시험 준비에 힘을 모으기",
  direction: "큰 결정을 내리기",
};

/** 질문 달을 말할 때 붙이는 분야 문구(-기). 상황(임신 중·연애 중·이직 확정 등)을 반영한다. 시기를 가정하지 않는다 */
export function questionPhraseOf(question: string | null | undefined, concern: string | null | undefined, maritalStatus: string): string {
  const intent = parseQuestionIntent(question, concern);
  const s = intent?.situation?.key;
  if (s === "pregnant") return "몸을 챙기며 출산 준비하기";
  if (s === "has_partner") return "둘 사이를 솔직하게 짚어 보기";
  if (s === "broke_up") return "마음을 정리하고 다음을 준비하기";
  if (s === "already_married") return "부부 사이의 답을 천천히 정하기";
  if (s === "job_confirmed" || s === "already_changed") return "새 일터에서 자리 잡을 준비를 하기";
  const type = classifyQuestion(question, concern);
  if (type === "love" && maritalStatus === "married") return "부부 사이를 솔직하게 나누기";
  if (type === "love" && maritalStatus !== "single") return OPEN_BOND_PHRASE;
  return QUESTION_PHRASE[type] ?? "큰 결정을 내리기";
}

const PHRASE_IMP: Record<string, string> = {
  "이직 이야기를 꺼내기": "이직 이야기를 꺼내 봐",
  "돈 이야기를 꺼내기": "돈 이야기를 꺼내 봐",
  "인연을 만나기": "인연을 만나 봐",
  "결혼 이야기를 꺼내기": "결혼 이야기를 꺼내 봐",
  "가족 계획을 이야기하기": "가족 계획을 이야기해 봐",
  "몸을 챙기기": "몸을 챙겨 봐",
  "가족과 큰 이야기를 나누기": "가족과 큰 이야기를 나눠 봐",
  "이사를 의논하기": "이사를 의논해 봐",
  "시험 준비에 힘을 모으기": "시험 준비에 힘을 모아 봐",
  "큰 결정을 내리기": "큰 결정을 내려 봐",
  "몸을 챙기며 출산 준비하기": "몸을 챙기며 출산 준비를 해 봐",
  "둘 사이를 솔직하게 짚어 보기": "둘 사이를 솔직하게 짚어 봐",
  "마음을 정리하고 다음을 준비하기": "마음을 정리하고 다음을 준비해 봐",
  "부부 사이의 답을 천천히 정하기": "부부 사이의 답을 천천히 정해 봐",
  "새 일터에서 자리 잡을 준비를 하기": "새 일터에서 자리 잡을 준비를 해 봐",
  "부부 사이를 솔직하게 나누기": "부부 사이를 솔직하게 나눠 봐",
  "부부 사이를 가까이하기": "부부 사이를 가까이해 봐",
  "마음 나눌 관계를 가까이하기": "마음 나눌 관계를 가까이해 봐",
  "가정 이야기를 나누기": "가정 이야기를 나눠 봐",
};
/** 표식 문구("…하기")의 활용형: 조건형(…려면)과 권유형(…해 봐) */
export function phraseForms(ger: string): { ger: string; cond: string; imp: string } {
  return { ger, cond: ger.replace(/기$/, "려면"), imp: PHRASE_IMP[ger] ?? ger.replace(/기$/, "해 봐") };
}

/**
 * 질문 상황(연애 중·헤어진 뒤·이미 결혼·임신 중 …)을 연애·결혼·편지 장 재료에도 같은 문장으로 넘긴다.
 * 질문 장만 상황을 알고 다른 장이 모르면 장끼리 어긋난다(연애 중인데 새 인연 이야기, 임신 중인데 자녀를 앞으로 갖는 이야기).
 */
export function situationLinesFor(chart: { question: string | null; concern: string; maritalStatus: string }, chapter: string): string[] {
  const intent = parseQuestionIntent(chart.question, chart.concern);
  const s = intent?.situation?.key;
  if (!s || !["love", "marriage", "futureLetters"].includes(chapter)) return [];
  const out = [`- 질문 상황(전제): ${intent!.situation!.premise}. 이 장도 같은 전제로 쓴다.`];
  if (chapter === "love") {
    if (s === "has_partner") out.push("- 이 장의 기준은 새 인연이 아니라 지금 만나는 사람과의 사이다. '누군가 나타난다·새 인연이 들어온다' 같은 말은 쓰지 않고, 이 관계에서 끌리는 점·부딪히는 점·솔직하게 나눌 시기를 쓴다.");
    if (s === "broke_up") out.push("- 이 장의 기준은 이미 헤어진 뒤다. 지금 만나는 상대를 가정하지 않고, 마음을 정리하는 방식과 다음 인연을 준비하는 흐름을 쓴다.");
  }
  if (chapter === "marriage") {
    if (s === "has_partner") out.push("- 결혼은 지금 만나는 사람과의 관계를 기준으로 쓴다(만나는 해 = 이 관계가 깊어지는 해).");
    if (s === "broke_up") out.push("- 헤어진 뒤이므로 결혼은 다음 인연 기준으로 쓰고, 헤어진 상대와의 결혼을 말하지 않는다.");
    if (s === "pregnant") out.push("- 자녀 항목은 이미 품고 있는 아이와 이후 가정의 변화 기준으로 쓴다(자녀를 새로 갖는 시기가 아니다).");
  }
  if (chapter === "futureLetters") out.push("- 편지도 이 전제를 따른다(연애 중이면 지금 관계, 임신 중이면 아이를 품은 시간, 헤어진 뒤면 마음을 정리한 시간).");
  return out;
}
