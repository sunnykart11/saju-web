/**
 * 본문(📜 근거 줄 제외) 검사용 금지·주의 표현 목록.
 * body_jargon·element_hanja·definitive_* 는 Haiku 1회 교정 후 재검사.
 * 그 외는 경고만 (또는 교정 실패로 원문 유지).
 */

/** 신살: 해석 엔진이 계산한 것만 본문 허용(계산 없는 신살 언급은 감사 치명). 양인·괴강은 조건부 */
export const ALLOWED_SINSAL = ["화개", "역마", "도화", "양인", "귀인", "천을귀인", "문창귀인", "괴강"] as const;
/** 신살 중 어떤 경우에도 본문·근거 줄 금지 */
export const FORBIDDEN_SINSAL = ["백호", "공망"] as const;
export const SINSAL_TERMS = [...ALLOWED_SINSAL, ...FORBIDDEN_SINSAL] as const;

/** 십신·용신·신살·묶음 용어 — 본문 금지 */
export const BODY_JARGON = [
  "십신",
  "용신",
  "원국",
  "일주론",
  "일간",
  "비견",
  "겁재",
  "식신",
  "상관",
  "편재",
  "정재",
  "편관",
  "정관",
  "편인",
  "정인",
  ...FORBIDDEN_SINSAL,
  "관성",
  "인성",
  "재성",
  "식상",
  "비겁",
] as const;

/** 📜 근거 줄에서도 금지되는 용어 — 순수 간지 한자(庚辰 등)는 허용, 일간·십신·신살·오행결합(庚金 등)은 금지 */
export const EVIDENCE_JARGON = [
  "일간",
  "비견",
  "겁재",
  "식신",
  "상관",
  "편재",
  "정재",
  "편관",
  "정관",
  "편인",
  "정인",
  ...FORBIDDEN_SINSAL,
] as const;

/** 오행 한자+오행 표기 (巳火, 癸水). 반만 바뀐 庚금 포함. 월 이름(계사월)은 허용 */
export const ELEMENT_HANJA =
  /[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥](?:[木火土金水]|[금목수화토])/g;

/**
 * 내부 점수·score·별점 노출.
 * "점수" 단어 자체 금지 (점수만 보면 / 점수로 치면 등 우회 포함).
 */
export const SCORE_LEAK = [
  /점수(?!표|판)/g,
  /score\s*[:=]?\s*\d+/gi,
  /\bscore\b/gi,
  /\b[1-5]\s*점(?!\s*만점)/g,
  /별점\s*[1-5]/g,
];

/** 내부 필드명·프롬프트 용어·내부 장 이름 노출 */
export const INTERNAL_NAME_LEAK = [
  /elementCount/g,
  /\bCHART\b/g,
  /\bCORE\b/g,
  /ChartFacts/g,
  /CoreInsight/g,
  /FIXED_MONTHS/g,
  /기회\s*태그/g,
  /월\s*태그/g,
  /질문\s*답\s*장/g,
  /개운\s*장/g,
  /복기\s*장/g,
  /신년\s*장/g,
  /분야\s*장/g,
  /대운\s*장/g,
  /명식\s*장/g,
  /미래\s*편지\s*장/g,
];

/** 리포트 본문 D-day·상대 시간 (조사 없는 단독 올해/내년/작년은 교정 대상) */
export const D_DAY_LEAK = [
  /D-\s*\d+/gi,
  /디\s*데이/g,
  /오늘이/g,
  /\d+\s*개월쯤\s*남았/g,
  /지금\s*\d{1,2}\s*월/g,
  /남은\s*한\s*달/g,
  /올해는\s*이미/g,
  /올여름/g,
  /올겨울/g,
  /지난달/g,
  /이번\s*달/g,
  /(?<![가-힣])이달(?![가-힣]*\s*달)/g,
  /(?<![「『"'가-힣])(?:올해|내년|작년)(?:에는|에서|으로|부터|까지|[은는이가을를의도에와과로만])?(?![가-힣0-9])/g,
];

/** 존댓말 어미 (반말 리포트) */
export const HONORIFIC_LEAK = [/[습옵]니다/g, /세요(?=[.。!?\s]|$)/g, /요\.(?=\s|$)/g];

/**
 * 엔진 내부 재료 표현이 본문에 그대로 나온 것. 고객에게는 이 사람의 생활 말로 풀어 써야 한다.
 * (근거 재료 문장의 판정 투를 베끼면 "해로운 쪽이 풀리는 방향이야" 같은 말이 새어 나온다)
 */
export const ENGINE_LEAK = [
  /해로운\s*쪽/g,
  /이로운\s*쪽/g,
  /풀리는\s*방향/g,
  /균형을\s*깨(?:서|기|는|뜨)/g,
  /제\s*힘을\s*쓰기/g,
  /이\s*두\s*자리가\s*걸린/g,
  // 12차: 작성 규칙·내부 재료를 말하는 표현
  /코드가/g,
  /엔진/g,
  // "재료"는 비유("너를 움직이는 재료가 돼")로 써도 출시 기준 A6(작성 지시 누출)에서 불합격이라 그대로 센다(판정 에이전트 기준)
  /재료(?!로\s*(?:삼|쓰|두)|를\s*(?:사|들|구|고르|준비))/g,
  /태그/g,
  /근거로\s*보면/g,
  /이\s*장에서는[^.!?。\n]{0,40}(?:말할게|짚지\s*않|다루지\s*않)/g,
  /\(그해\s*만\s*\d+\s*세\)/g,
  // 결제 시점 표현은 "지금·현재"로 쓴다
  /결제\s*(?:시점|일|한\s*지금|한\s*날)/g,
];

/**
 * 열두 달 블록(각 달 풀이)에서 쓰지 않는 말. 코드가 만든 재료 단계에서부터 이 말이 없고, 감사가 치명으로 센다.
 * 어린 시절·말년·자녀, 궁위 이름(○○ 자리), 십신 풀이 말, 오행 이름, 비유 표현.
 */
export const MONTH_BLOCK_BAN: { label: string; re: RegExp }[] = [
  { label: "어린 시절·말년·자녀", re: /어린\s*시절|말년|자녀/g },
  { label: "궁위 이름(○○ 자리)", re: /(?:어린\s*시절|일터|속마음|말년|집안|부모|배우자|결과)\s*자리|[가-힣]{1,6}(?<![이가을를은는에도와과의히])\s*자리(?=[가-힣\s]*(?:기운|힘))/g },
  { label: "십신 풀이 말", re: /책임\s*기운|재주\s*기운|도움\s*기운|돈\s*기운|내\s*편\s*기운|경쟁자/g },
  { label: "오행 이름", re: /(?:물|불|쇠|나무|흙)\s*기운/g },
  { label: "비유 표현", re: /물길|바람이\s*(?:불|분|부)|얼어붙|꽃이\s*피|파도|폭풍|씨앗|열쇠|나침반|봄날|새싹|서리/g },
];

/**
 * 다른 장을 가리키거나 "이 장에서 시기를 짚지 않겠다"고 말하는 메타 문장(코드가 문장째 삭제한다).
 * 예: "이 장에서 짚을 수 있는 시기는 2029년이야", "2027년과 2026년의 흐름은 복기·신년운에서 다루니", "이 장에서 시기를 따로 짚지 않을게"
 */
export const META_SECTION_POINTER = [
  /이\s*장에서\s*(?:짚을|다룰|말할|볼)\s*수\s*있는/g,
  /이\s*장에서\s*[^.!?\n]{0,24}(?:시기|달|해|흐름)[^.!?\n]{0,20}(?:짚|다루|다뤄|말)/g,
  /(?:복기[·\s]*신년운?|질문\s*장|[가-힣]{2,8}\s*장)에서\s*(?:자세히\s*|따로\s*|깊이\s*)?(?:다루|다뤘|다뤄|짚|말해)/g,
  /시기[를은는]?\s*(?:여기서\s*)?따로\s*짚지\s*(?:않|말)/g,
  /이\s*장에서\s*[^.!?\n]{0,20}(?:짚지|다루지|말하지|잡지|특정하지)\s*않/g,
  /이\s*장(?:은|에서는)?\s*[^.!?\n]{0,40}(?:않고|않을게|않을 거야|특정하지|짚지 않)/g,
];

/** 규칙을 설명하는 메타 문장 */
export const META_RULE_LEAK = [
  ...META_SECTION_POINTER,
  /로\s*읽어\s*줘/g,
  /단정할\s*수\s*없어/g,
  /지도로만\s*써\s*줘/g,
  /단정하지\s*말고/g,
  /프롬프트/g,
  /한\s*문단만/g,
  /이\s*장에서\s*기억할\s*건/g,
  /여기서\s+[^.!?。\n]{1,25}짚을게/g,
  // 15차: 작성 규칙(연도 평가·단정 방식)을 설명하는 문장이 본문으로 새는 것
  /평가를?\s*덧붙이지/g,
  /사실만\s*말할게/g,
  /좋은\s*쪽으로\s*말해도/g,
  /조심\s*쪽으로\s*(?:읽|말)/g,
  /좋다[·\s]*나쁘다로\s*(?:가르|평가)/g,
  /이\s*분야에서/g,
  /못\s*박기보다/g,
  /단정하기보다는/g,
  // 작성 지시가 본문으로 새는 말(다른 장을 가리키거나 분량을 말하는 문장)
  /다른\s*장에서\s*(?:더\s*)?(?:깊이|자세히|길게|따로)\s*(?:다루|짚|이야기|풀)/g,
  /여기서는\s*(?:짧게|간단히|가볍게|살짝)(?:만)?/g,
  /이\s*장에서는/g,
  // 질문 장과 분야 장이 서로를 가리키는 말
  /자세한\s*(?:시기|내용)는\s*[^.!?\n]{0,16}(?:질문|아씨에게\s*물은)/g,
  /질문\s*장에서/g,
  // 프롬프트 자료 이름이 고객 문장으로 새는 표현
  // 미리보기 티저 문장이 본문으로 새는 것(개수를 단정하지만 실제 조심할 달 수와 다를 수 있다)
  /그런데\s*조심해야\s*할\s*달이\s*(?:하나|한\s*개)?\s*있어/g,
  /현재\s*이후\s*처음/g,
  /포함\s*여부/g,
  /(?:나무|불|흙|쇠|물)(?:이|가)?\s*포함되는\s*구간/g,
  // 미리보기 티저·작성 지시가 본문으로 새는 문구
  /(?:둘\s*다\s*)?여기에\s*적어\s*(?:뒀|두었)[다어]/g,
  /['‘’“"]?아씨에게\s*물은\s*한\s*가지['’”"]?에서\s*(?:따로\s*)?(?:짚|다뤘|답)/g,
];

/** 한글 음절의 받침이 ㅆ(종성 인덱스 20)인지 유니코드로 판별 */
export function hasSsangSiotBatchim(ch: string): boolean {
  if (!ch) return false;
  const code = ch.charCodeAt(0);
  if (code < 0xac00 || code > 0xd7a3) return false;
  return (code - 0xac00) % 28 === 20;
}

/**
 * 과거 단정: 확신형 어투("~였을 거야")는 허용한다. 100%를 못 박는 말("반드시 ~했다")만 잡는다.
 */
export const DEFINITIVE_REVIEW = [/(?:반드시|100\s*%|무조건|틀림없이)[^.!?]{0,24}?(?:았|었|였|했|졌|왔)(?:다|어|지)(?![가-힣])/g];

export function findDefinitiveReviewMatches(text: string): string[] {
  const matches: string[] = [];
  for (const re of DEFINITIVE_REVIEW) {
    re.lastIndex = 0;
    for (const m of text.matchAll(re)) matches.push(m[0]);
  }
  return matches;
}

/** 미래 단정 교정은 없앴다(확신형 어투). 호환용으로 빈 목록을 둔다 */
export const DEFINITIVE_FUTURE: RegExp[] = [];

export type StyleIssueKind =
  | "body_jargon"
  | "evidence_jargon"
  | "element_hanja"
  | "score_leak"
  | "internal_name"
  | "daewoon_mismatch"
  | "daewoon_age_mismatch"
  | "gaewoon_mismatch"
  | "month_conflict"
  | "d_day"
  | "definitive_review"
  | "definitive_future"
  | "honorific"
  | "meta_rule"
  | "engine_leak"
  | "name_overuse"
  | "cross_section_overuse"
  | "timing_overuse"
  | "duplicate_sentence"
  | "near_duplicate"
  | "cross_section_repeat";

export type StyleIssue = { kind: StyleIssueKind; match: string; line: number };

/**
 * 일상어 속에 우연히 들어 있는 전문어 글자(습관성의 "관성", 상관없다의 "상관")는 전문어로 보지 않는다.
 */
const JARGON_FALSE_POSITIVES = /일관성|습관성|낯설기|(?<=한\s)편인(?=\s*(?:네|내|너|사람|나|우리))|상관(?=없|있|이\s*없|이\s*있|하지|할\s*|\s*안)|편인(?=데|지|걸)|(?<=[가-힣]\s)편인(?=\s*(?:건|걸|거|것|데|지|도|은|이라|이야|이고|이니|이지)(?![가-힣]))|(?<=(?:네|내|우리|니)\s)편인(?=\s*(?:사람|이야|이니|이라))/g;

/** 본문 한 줄/문장에서 실제로 노출된 전문어 목록 (일상어 오탐 제외) */
export function findBodyJargon(text: string): string[] {
  // 십신 이름은 쉬운 말 뒤 괄호 안에서만 허용한다("꾸준히 쌓는 돈(정재)")
  const cleaned = text.replace(JARGON_FALSE_POSITIVES, "").replace(/\((?:비견|겁재|식신|상관|편재|정재|편관|정관|편인|정인)\)/g, "");
  return BODY_JARGON.filter((t) => (SIPSIN_TWO.has(t) ? new RegExp("(?<![가-힣])" + t).test(cleaned) : cleaned.includes(t)));
}

/** 십신 이름(두 글자)은 앞에 한글이 붙어 있으면 다른 낱말의 일부다("우정인지"의 정인, "사정인데"의 정인) */
const SIPSIN_TWO: ReadonlySet<string> = new Set(["비견", "겁재", "식신", "상관", "편재", "정재", "편관", "정관", "편인", "정인"]);
