/**
 * 본문(📜 근거 줄 제외) 검사용 금지·주의 표현 목록.
 * body_jargon·element_hanja·definitive_* 는 Haiku 1회 교정 후 재검사.
 * score_leak·d_day 는 경고만.
 */

/** 십신·용신·신살 등 — 근거 줄에만 허용. 본문·소제목 금지 */
export const BODY_JARGON = [
  "십신",
  "용신",
  "원국",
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
  "화개",
  "역마",
  "도화",
  "천을귀인",
  "공망",
  "괴강",
] as const;

/** 오행 한자+오행 표기 (巳火, 癸水). 반만 바뀐 庚금 포함. 월 이름(계사월)은 허용 */
export const ELEMENT_HANJA =
  /[甲乙丙丁戊己庚辛壬癸子丑寅卯辰巳午未申酉戌亥](?:[木火土金水]|[금목수화토])/g;

/** 내부 점수 노출 */
export const SCORE_LEAK = [
  /점수\s*\d+/g,
  /score\s*[:=]?\s*\d+/gi,
  /\b[1-5]\s*점(?!\s*만점)/g,
  /별점\s*[1-5]/g,
  /점수가\s*(?:낮|높)/g,
  /기운\s*점수/g,
  /내부\s*점수/g,
];

/** 리포트 본문 D-day 숫자 (미리보기 카드 전용) */
export const D_DAY_LEAK = [/D-\s*\d+/gi, /디\s*데이/g];

/** 복기 단정 */
export const DEFINITIVE_REVIEW = [
  /였을\s*거야/g,
  /했을\s*거야/g,
  /있었을\s*거야/g,
  /흘렀을\s*거야/g,
];

/** 미래 단정 */
export const DEFINITIVE_FUTURE = [
  /할\s*거야/g,
  /될\s*거야/g,
  /오는\s*달이야/g,
  /하는\s*달이야/g,
  /터지는\s*달이야/g,
  /바뀌는\s*달이야/g,
  /맞는\s*달이야/g,
  /끼워져/g,
];

export type StyleIssueKind =
  | "body_jargon"
  | "element_hanja"
  | "score_leak"
  | "d_day"
  | "definitive_review"
  | "definitive_future";

export type StyleIssue = { kind: StyleIssueKind; match: string; line: number };
