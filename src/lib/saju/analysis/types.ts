import type { ChapterId, El, Group, HiddenRole, Palace, Source, TenGod } from "./tables";
import type { MonthTagRow } from "./month-tags";
import type { FieldScores, YearFieldRow } from "./fields";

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
  daewoon?: { stem: string; branch: string; startYear: number; startAge?: number; startMonth?: number }[];
  currentDaewoonIndex?: number;
  /** 리포트 2년 12개월의 월건 */
  monthly?: { ym: string; stem: string; branch: string }[];
  /** 기혼이면 true. 미혼·선택 안 함은 false(미혼 경로) */
  married?: boolean;
  /** 리포트 이후로 더 계산할 해 수(기본 3: 신년 다음 해부터) */
  futureYears?: number;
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
  /** 보조로만 쓰는 장(주재료 장 수 한도에 넣지 않는다) */
  assist?: ChapterId[];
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
  stage: "조후" | "억부" | "종강";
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
  /** 신강/신약 경계에 가까움(점수 2 또는 |도움−소모| < 0.8) — 관계 희기를 중립으로 둔다 */
  borderline: boolean;
  /** 일간 뿌리가 없고 비겁·인성이 거의 없는 종격 후보(표시만, 희기는 중립으로 낮춘다) */
  jonggyeokCandidate: boolean;
  /** 한 기운에 크게 쏠린 전왕(비겁만)·종강(인성 포함) */
  special?: "전왕" | "종강";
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

/** 관계가 나에게 이로운지: 용신 쪽 글자가 기신 쪽을 누르면 이로움, 반대면 해로움 */
export type Judgement = {
  verdict: "이로움" | "해로움" | "중립" | "복합";
  /** 이로운 쪽·해로운 쪽 글자(slot) */
  good: string[];
  bad: string[];
  /** 쉬운 말 풀이가 붙는 대표 형태(예: 상관패인) */
  tag?: string;
  /** 육합·천간합에서 용신/희신/기신 쪽 글자가 합으로 묶였을 때(합거). 점수 감점·가점과 이유 문장이 같은 값을 읽는다 */
  bound?: "용신" | "희신" | "기신";
};

export type Rel = {
  kind: RelKind;
  chars: string[];
  items: Item[];
  /** 합이 만드는 오행(합화는 판정하지 않고 참고만) */
  element?: El;
  complete: boolean;
  /** false면 계산만 하고 본문에는 쓰지 않는다(파·해) */
  bodyUse: boolean;
  /** 원국 안에서 떨어진 자리끼리(년-일, 월-시, 년-시)이면 true — 강도를 한 단계 낮춘다 */
  far?: boolean;
  judge?: Judgement;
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
  /** 길흉 점수(3~15, 기존 별점·태그 규칙과 같은 눈금) */
  raw: number;
  /** 변동 강도(일지 충·삼형 완성·대운과의 충 등). 길흉과 별개 축 */
  volatility: number;
  /** 변동 강도가 높아 "움직임 큰 달"로 표시하는가(별점 최대 3) */
  moving: boolean;
  /** 쉬운 말 이유 — 가장 센 것 2개 */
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
  /** 그해의 나이(출생 연도를 알 때) */
  age: number | null;
  /** 가장 센 단일 신호 점수 — 동점일 때 먼저 */
  maxSignal: number;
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
  /** 보조로만 쓰는 근거 key */
  assistPlan: Record<ChapterId, string[]>;
  /** 월운 24개월(또는 입력된 달)의 상대 순위 달 이름·별점 */
  monthTags: MonthTagRow[];
  /** key → 근거 */
  evidenceIndex: Record<string, Evidence>;
  /** 리포트 2년 + 이후 3년의 분야별 점수·대표 분야·기회/주의 */
  years: YearFieldRow[];
  /** 월운(리포트 2년)의 분야별 점수 */
  monthFields: { ym: string; scores: FieldScores }[];
};
