import type { ChapterId, El, Group, HiddenRole, Palace, Source, TenGod } from "./tables";

export type PillarIn = { stem: string; branch: string };

/** 해석 엔진 입력. ChartFacts에서 `inputFromChart`로 만들거나, 테스트에서는 간지 문자로 직접 만든다. */
export type AnalysisInput = {
  gender: "M" | "F";
  pillars: { year: PillarIn; month: PillarIn; day: PillarIn; hour: PillarIn | null };
  /** getReportYears() 결과 */
  reviewYear: number;
  mainYear: number;
  /** 출생 연도(대략). 있으면 만 8세 이전은 과거 연도 스캔에서 뺀다 */
  birthYear?: number;
  daewoon?: { stem: string; branch: string; startYear: number; startAge?: number }[];
  currentDaewoonIndex?: number;
  /** 리포트 2년 12개월의 월건 */
  monthly?: { ym: string; stem: string; branch: string }[];
};

/** 근거 항목 — 모든 해석 문단은 이것 하나 이상을 딛고 선다 */
export type Evidence = {
  key: string;
  kind: "position" | "palace" | "strength" | "gyeok" | "structure" | "relation" | "sinsal" | "element" | "luck" | "pastYear" | "spouse" | "kin";
  /** 걸려 있는 자리 */
  where: Source[];
  /** 고객용 쉬운 말 한 줄(현재형). 전문 용어 없음 */
  plain: string;
  /** 이 근거를 주재료로 쓰는 장 (최대 2개, 첫째가 담당) */
  chapters: ChapterId[];
  strength: 1 | 2 | 3;
  /** 감사가 본문 반영 여부를 볼 때 쓰는 낱말 */
  keywords: string[];
  /** 글자(한자) — 근거 줄 전용, 본문에는 쓰지 않는다 */
  chars?: string[];
};

export type PositionHidden = {
  stem: string;
  role: HiddenRole;
  tenGod: TenGod;
  group: Group;
  /** 같은 글자가 다른 천간에 드러나 있는가(투출) */
  revealed: boolean;
};

export type Position = {
  slot: string;
  palace: Palace;
  type: "stem" | "branch";
  char: string;
  element: El;
  /** 일간 자신이면 null */
  tenGod: TenGod | null;
  group: Group | null;
  isDayMaster: boolean;
  /** 지지일 때만 */
  hidden: PositionHidden[];
};

export type Yongshin = {
  element: El;
  stage: "조후" | "억부";
  /** 억부일 때 용신 십성 묶음 */
  group: Group | null;
  /** 오행별 등급: +2 용신, +1 희신, 0 한신, -1 구신, -2 기신 */
  tier: Record<El, -2 | -1 | 0 | 1 | 2>;
  hee: El[];
  gi: El[];
  note: string;
};

export type StrengthResult = {
  verdict: "신강" | "신약";
  /** 득령·득지·득세 */
  deukryeong: boolean;
  deukji: boolean;
  deukse: boolean;
  /** 득령 2 + 득지 1 + 득세 1 (0~4) */
  points: number;
  /** 도움(비겁+인성) − 소모(식상+재성+관성), 가중 합 */
  balance: number;
  /** 십성 묶음별 가중 합 */
  weights: Record<Group, number>;
  /** 천간·지지 본기 개수 (일간 제외) */
  counts: Record<Group, number>;
  neutralish: boolean;
  yongshin: Yongshin;
};

export type GyeokResult = {
  name: string;
  basis: { stem: string; tenGod: TenGod; role: HiddenRole; revealed: boolean };
  evidence: Evidence;
};

export type RelKind =
  | "천간합"
  | "천간충"
  | "육합"
  | "삼합"
  | "반합"
  | "방합"
  | "육충"
  | "삼형"
  | "형(일부)"
  | "상형"
  | "자형"
  | "파"
  | "해";

export type Item = { slot: string; src: Source; char: string; type: "stem" | "branch" };

export type Rel = {
  kind: RelKind;
  chars: string[];
  items: Item[];
  /** 합이 만드는 오행(합화는 판정하지 않고 참고만) */
  element?: El;
  complete: boolean;
  /** false면 계산만 하고 본문에는 쓰지 않는다(파·해) */
  bodyUse: boolean;
};

export type SinsalName = "도화" | "역마" | "화개" | "천을귀인" | "문창귀인" | "양인" | "괴강";

export type SinsalHit = {
  name: SinsalName;
  /** 기준: 도화·역마·화개는 일지/년지, 귀인·문창·양인은 일간, 괴강은 일주 */
  basis: "일지" | "년지" | "일간" | "일주";
  /** 찾은 글자 */
  target: string;
  where: Palace[];
  /** 본문에 쓸 때 조건이 붙는 신살 */
  conditional: boolean;
};

export type LuckEffect = {
  id: string;
  src: "daeun" | "seun" | "wolun";
  stem: string;
  branch: string;
  stemGod: TenGod;
  /** 지지 본기 십신 */
  branchGod: TenGod;
  stemTier: number;
  branchTier: number;
  relations: Rel[];
  /** 원국에서 영향받는 궁위 */
  palaces: Palace[];
  sinsal: { name: SinsalName; basis: SinsalHit["basis"]; target: string }[];
  /** 월운 점수(3~15, 기존 별점·태그 규칙과 같은 눈금) */
  raw: number;
  /** 쉬운 말 이유 */
  reasons: string[];
};

export type PastYearLabel = "이동·생활" | "일" | "돈" | "몸" | "관계";

export type PastYearScore = {
  year: number;
  stem: string;
  branch: string;
  score: number;
  signals: { code: string; points: number; note: string }[];
  labels: PastYearLabel[];
  good: boolean;
};

export type ChartAnalysis = {
  input: AnalysisInput;
  positions: Position[];
  strength: StrengthResult;
  gyeok: GyeokResult;
  structures: Evidence[];
  relations: { rels: Rel[]; evidence: Evidence[] };
  sinsal: { hits: SinsalHit[]; evidence: Evidence[] };
  /** 궁위·오행·배우자 별·친족 등 장별 보조 근거 */
  facets: Evidence[];
  daeun: (LuckEffect & { startYear: number; index: number })[];
  seun: LuckEffect[];
  wolun: LuckEffect[];
  pastScan: PastYearScore[];
  pastYears: Evidence[];
  /** 장별 배정 근거 key */
  chapterPlan: Record<ChapterId, string[]>;
  /** key → 근거 */
  evidenceIndex: Record<string, Evidence>;
};
