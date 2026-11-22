import profiles from "../../../data/ilju.json";

export type IljuProfile = {
  ilju: string;
  oneLine: string;
  outside: string;
  inside: string;
  strengths: string[];
  weakness: string[];
  loveStyle: string;
  workStyle: string;
  hookLines: string[];
};

const STEM_KO: Record<string, string> = {
  甲: "갑",
  乙: "을",
  丙: "병",
  丁: "정",
  戊: "무",
  己: "기",
  庚: "경",
  辛: "신",
  壬: "임",
  癸: "계",
};

const BRANCH_KO: Record<string, string> = {
  子: "자",
  丑: "축",
  寅: "인",
  卯: "묘",
  辰: "진",
  巳: "사",
  午: "오",
  未: "미",
  申: "신",
  酉: "유",
  戌: "술",
  亥: "해",
};

const list = profiles as IljuProfile[];

const byIlju = new Map(list.map((profile) => [profile.ilju, profile]));

/** computeChart의 ilju는 한글(예: 병자)이다. 한자로 들어오면 한글로 바꿔 찾는다. */
function toHangulIlju(dayPillar: string): string {
  return [...dayPillar].map((char) => STEM_KO[char] ?? BRANCH_KO[char] ?? char).join("");
}

export function getIljuProfile(dayPillar: string): IljuProfile {
  const profile = byIlju.get(toHangulIlju(dayPillar));
  if (!profile) throw new Error(`일주 데이터를 찾지 못했습니다: ${dayPillar}`);
  return profile;
}
