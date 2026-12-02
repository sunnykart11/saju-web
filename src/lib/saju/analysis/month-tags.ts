/**
 * 월운 달 이름·별점. 그 사람의 24개월 안에서 상대 순위로 매긴다.
 * 좋은 달 25% · 다지기 달 25% · 쉬어 가는 달 30% · 조심할 달 20%.
 * "움직임 큰 달"(변동 강도 높음)은 별점 최대 3 — 좋은 달 자리에 들어가도 다지기 달로 낮춘다(상한이 우선).
 */

export type MonthTag = "기회" | "귀인" | "재물" | "연애" | "주의" | "휴식" | "다지기";

export type MonthTagRow = {
  ym: string;
  raw: number;
  volatility: number;
  moving: boolean;
  tag: MonthTag;
  star: 1 | 2 | 3 | 4 | 5;
  /** 상대 순위(1이 가장 좋음) */
  rank: number;
  /** 순위로는 좋은 달이었지만 움직임이 커서 낮춘 달 */
  capped: boolean;
  /** 순위로는 좋은 달이었지만 필요한 기운(용신)이 합으로 묶여(합거) 다지기 달로 낮춘 달 */
  boundDown?: boolean;
};

/**
 * 별 개수는 달 이름(태그)과 맞춘다: 조심할 달 1개 < 쉬어 가는 달 2개 < 다지기 달 3개 < 좋은 달 4개 이상(기회이면서 월 점수 13 이상이면 5개).
 * 5개의 기준: 월 점수 13 이상은 전체 달의 약 상위 4%(표본 1,823개월 중 69개월)다. 한 블록 안에서 별 수가 이름 순서를 어기지 않는다.
 * (기존 month-scores.starForTag 규칙 그대로. month-scores는 이 함수를 다시 내보낸다.)
 */
export function starForTag(tag: MonthTag, raw: number): 1 | 2 | 3 | 4 | 5 {
  switch (tag) {
    case "기회":
      return raw >= 13 ? 5 : 4;
    case "재물":
    case "귀인":
    case "연애":
      return 4;
    case "다지기":
      return 3;
    case "휴식":
      return 2;
    default:
      return 1;
  }
}

export const MONTH_SHARE = { good: 0.25, steady: 0.25, rest: 0.3, caution: 0.2 } as const;

export function assignMonthTags(
  months: { ym: string; raw: number; volatility: number; moving: boolean; yongBound?: boolean }[],
): MonthTagRow[] {
  const n = months.length;
  const good = Math.round(n * MONTH_SHARE.good);
  const steady = Math.round(n * MONTH_SHARE.steady);
  const rest = Math.round(n * MONTH_SHARE.rest);
  // 점수 높은 순, 같으면 조용한 달 먼저, 그다음 이른 달
  const order = [...months].sort((a, b) => b.raw - a.raw || a.volatility - b.volatility || a.ym.localeCompare(b.ym));
  const rows = new Map<string, MonthTagRow>();
  order.forEach((m, i) => {
    let tag: MonthTag;
    let capped = false;
    let boundDown = false;
    if (i < good) {
      // 좋은 달 안에서도 앞쪽 절반은 기회, 나머지는 재물(기존 두 이름 모두 고객에게는 "좋은 달")
      tag = i < Math.ceil(good / 2) ? "기회" : "재물";
      if (m.moving) {
        tag = "다지기";
        capped = true;
      } else if (m.yongBound) {
        // 이유 문장이 "필요한 기운이 묶여 힘을 못 써"인 달이 좋은 달 이름을 달면 안 된다
        tag = "다지기";
        boundDown = true;
      }
    } else if (i < good + steady) tag = "다지기";
    else if (i < good + steady + rest) tag = "휴식";
    else tag = "주의";
    rows.set(m.ym, { ym: m.ym, raw: m.raw, volatility: m.volatility, moving: m.moving, tag, star: starForTag(tag, m.raw), rank: i + 1, capped, ...(boundDown ? { boundDown } : {}) });
  });
  return months.map((m) => rows.get(m.ym)!);
}
