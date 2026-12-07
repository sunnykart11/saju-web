/**
 * 기둥별 보조 계산: 납음, 십이운성(일간 기준), 12신살(년지·일지 기준), 공망(일주·연주 기준). 문장 없음.
 * 규칙: 십이운성은 양간 순행·음간 역행이고 戊는 丙, 己는 丁과 같은 자리에서 장생한다(화토동법).
 */
import { BRANCHES, branchIdx, stemIdx } from "./tables";

/** 60갑자 순번(甲子=0 … 癸亥=59) */
function sexagenaryIndex(stem: string, branch: string): number {
  const s = stemIdx(stem);
  const b = branchIdx(branch);
  for (let n = s; n < 60; n += 10) if (n % 12 === b) return n;
  throw new Error(`invalid ganzhi: ${stem}${branch}`);
}

const NAEUM: [string, string][] = [
  ["海中金", "해중금"], ["爐中火", "노중화"], ["大林木", "대림목"], ["路傍土", "노방토"], ["劍鋒金", "검봉금"],
  ["山頭火", "산두화"], ["澗下水", "간하수"], ["城頭土", "성두토"], ["白蠟金", "백랍금"], ["楊柳木", "양류목"],
  ["泉中水", "천중수"], ["屋上土", "옥상토"], ["霹靂火", "벽력화"], ["松柏木", "송백목"], ["長流水", "장류수"],
  ["沙中金", "사중금"], ["山下火", "산하화"], ["平地木", "평지목"], ["壁上土", "벽상토"], ["金箔金", "금박금"],
  ["覆燈火", "복등화"], ["天河水", "천하수"], ["大驛土", "대역토"], ["釵釧金", "차천금"], ["桑柘木", "상자목"],
  ["大溪水", "대계수"], ["沙中土", "사중토"], ["天上火", "천상화"], ["石榴木", "석류목"], ["大海水", "대해수"],
];

export function naeumOf(stem: string, branch: string): { hanja: string; ko: string } {
  const [hanja, ko] = NAEUM[Math.floor(sexagenaryIndex(stem, branch) / 2)];
  return { hanja, ko };
}

const TWELVE_STAGES = ["장생", "목욕", "관대", "건록", "제왕", "쇠", "병", "사", "묘", "절", "태", "양"] as const;
type TwelveStage = (typeof TWELVE_STAGES)[number];

/** 일간별 장생 지지 */
const CHANGSAENG: Record<string, string> = { 甲: "亥", 丙: "寅", 戊: "寅", 庚: "巳", 壬: "申", 乙: "午", 丁: "酉", 己: "酉", 辛: "子", 癸: "卯" };

export function twelveStageOf(dayStem: string, branch: string): TwelveStage {
  const start = branchIdx(CHANGSAENG[dayStem]);
  const b = branchIdx(branch);
  const yang = stemIdx(dayStem) % 2 === 0;
  const step = yang ? (b - start + 12) % 12 : (start - b + 12) % 12;
  return TWELVE_STAGES[step];
}

const TWELVE_SINSAL = ["겁살", "재살", "천살", "지살", "연살", "월살", "망신", "장성", "반안", "역마", "육해", "화개"] as const;
type TwelveSinsal = (typeof TWELVE_SINSAL)[number];

/** 삼합 그룹의 생지(지살 자리) */
const SAENGJI: Record<string, string> = { 寅: "寅", 午: "寅", 戌: "寅", 巳: "巳", 酉: "巳", 丑: "巳", 申: "申", 子: "申", 辰: "申", 亥: "亥", 卯: "亥", 未: "亥" };

/** 기준 지지(년지 또는 일지)로 본 target 지지의 12신살. 겁살은 생지 세 칸 앞에서 시작한다 */
export function twelveSinsalOf(basisBranch: string, target: string): TwelveSinsal {
  const geop = (branchIdx(SAENGJI[basisBranch]) - 3 + 12) % 12;
  return TWELVE_SINSAL[(branchIdx(target) - geop + 12) % 12];
}

/** 순중공망: 그 기둥이 속한 순(旬)에서 짝이 없는 두 지지 */
export function gongmangOf(stem: string, branch: string): [string, string] {
  const n = sexagenaryIndex(stem, branch);
  const xunStart = n - (n % 10);
  return [BRANCHES[(xunStart + 10) % 12], BRANCHES[(xunStart + 11) % 12]];
}

