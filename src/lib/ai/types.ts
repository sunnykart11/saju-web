export type CoreInsight = {
  oneLine: string;
  keywords: [string, string, string];
  strength: "strong" | "weak" | "balanced";
  usefulElement: string;
  yearThemes: { year: number; keyword: string; score: 1 | 2 | 3 | 4 | 5 }[];
  /** 복기·신년 × 12개월 = 24. ym·score·tag만 */
  months: {
    ym: string;
    score: 1 | 2 | 3 | 4 | 5;
    tag: "기회" | "귀인" | "재물" | "연애" | "주의" | "휴식" | "다지기";
  }[];
  peakMoneyYm: string;
  cautionYms: string[];
  luckyColor: string;
  luckyNumber: number;
  luckyDirection: string;
};

export const HAIKU_MODEL = "claude-haiku-5-5";
export const SONNET_MODEL = "claude-sonnet-5-5";
