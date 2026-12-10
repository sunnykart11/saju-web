import type { El, Group, HiddenRole, Palace, Source, TenGod } from "./tables";

type PillarIn = { stem: string; branch: string };

/** 해석 엔진 입력. ChartFacts에서 `inputFromChart`로 만들거나, 테스트에서는 간지 문자로 직접 만든다. */
export type AnalysisInput = {
  gender: "M" | "F";
  pillars: { year: PillarIn; month: PillarIn; day: PillarIn; hour: PillarIn | null };
  /** getReportYears() 결과 */
  reviewYear: number;
  mainYear: number;
  daewoon?: { stem: string; branch: string; startYear: number }[];
  /** 리포트 2년 12개월의 월건 */
  monthly?: { ym: string; stem: string; branch: string }[];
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
  /** 신강/신약 경계에 가까움(점수 2 또는 |도움−소모| < 0.8) */
  borderline: boolean;
  /** 일간 뿌리가 없고 비겁·인성이 거의 없는 종격 후보 */
  jonggyeokCandidate: boolean;
  /** 한 기운에 크게 쏠린 전왕(비겁만)·종강(인성 포함) */
  special?: "전왕" | "종강";
  yongshin: Yongshin;
};

export type GyeokResult = {
  name: string;
  basis: { stem: string; tenGod: TenGod; role: HiddenRole; revealed: boolean };
};

export type RelKind = "천간합" | "천간충" | "육합" | "삼합" | "반합" | "방합" | "육충" | "삼형" | "형(일부)" | "상형" | "자형" | "파" | "해";

export type Item = { slot: string; src: Source; char: string; type: "stem" | "branch" };

export type Rel = {
  kind: RelKind;
  chars: string[];
  items: Item[];
  /** 합이 만드는 오행(합화는 판정하지 않고 참고만) */
  element?: El;
  complete: boolean;
  /** 파·해는 false(참고용) */
  bodyUse: boolean;
  /** 원국 안에서 떨어진 자리끼리(년-일, 월-시, 년-시)이면 true */
  far?: boolean;
};

export type SinsalName = "도화" | "역마" | "화개" | "천을귀인" | "문창귀인" | "양인" | "괴강" | "귀문관살" | "홍염";

export type SinsalHit = {
  name: SinsalName;
  /** 기준: 도화·역마·화개는 일지/년지, 귀인·문창·양인·홍염은 일간, 괴강은 일주, 귀문관살은 일지 */
  basis: "일지" | "년지" | "일간" | "일주";
  /** 찾은 글자 */
  target: string;
  where: Palace[];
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
  /** 원국(세운·월운은 그 해 대운 포함)과 새로 생기는 관계 */
  relations: Rel[];
  sinsal: { name: SinsalName; basis: SinsalHit["basis"]; target: string }[];
};

export type ChartAnalysis = {
  input: AnalysisInput;
  positions: Position[];
  strength: StrengthResult;
  gyeok: GyeokResult;
  relations: Rel[];
  sinsal: SinsalHit[];
  daeun: (LuckEffect & { startYear: number; index: number })[];
  seun: (LuckEffect & { year: number })[];
  wolun: (LuckEffect & { ym: string })[];
};
