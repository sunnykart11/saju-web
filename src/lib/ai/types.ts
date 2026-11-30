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
  /**
   * 사용자 질문(또는 concern)에 대한 시기 결론 한 줄.
   * 모든 본문 장이 이 문장을 그대로 따른다.
   * 예: "이동 최적 2027년 4월 전후, 차선 6~7월, 8월 결정 금지"
   */
  questionTiming: string;
  /** 코드가 질문·고민으로 분류한 질문 유형(career/money/love/marriage/health/family/direction) */
  questionType?: string;
  /** 질문 시기 문구에 쓰는 말(예: "이직이나 일의 방향을 바꾸는 시기") */
  questionFocus?: string;
  luckyColor: string;
  luckyNumber: number;
  luckyDirection: string;
};

export const HAIKU_MODEL = "claude-haiku-5-5";
export const SONNET_MODEL = "claude-sonnet-5-5";
