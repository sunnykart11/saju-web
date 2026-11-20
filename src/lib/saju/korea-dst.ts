/** 한국 출생 시각 보정. 각 항목은 독립적으로 켜고 끌 수 있다. */
export const KOREA_CORRECTIONS = {
  dst: true,
  utc830: true,
  /** 서울 경도 보정. 켜면 동경 135도(UTC+9) 시계에서 30분을 빼 자시가 23:30~01:29가 된다. */
  longitudeMinutes: 30,
} as const;

export type CorrectionFlags = {
  dst: boolean;
  utc830: boolean;
  longitudeMinutes: number;
};

export type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
};

type Span = { start: WallTime; end: WallTime };

/** 한국표준연력(KISTI) 기준. 끝 시각은 기록된 시계로, 그 시각은 포함하지 않는다. */
const DST_PERIODS: Span[] = [
  span(1948, 6, 1, 0, 0, 1948, 9, 13, 0, 0),
  span(1949, 4, 3, 0, 0, 1949, 9, 11, 0, 0),
  span(1950, 4, 1, 0, 0, 1950, 9, 11, 0, 0),
  span(1951, 5, 6, 0, 0, 1951, 9, 8, 0, 0),
  span(1955, 5, 5, 0, 0, 1955, 9, 8, 0, 0),
  span(1956, 5, 20, 0, 0, 1956, 9, 29, 0, 0),
  span(1957, 5, 5, 0, 0, 1957, 9, 22, 0, 0),
  span(1958, 5, 4, 0, 0, 1958, 9, 21, 0, 0),
  span(1959, 5, 3, 0, 0, 1959, 9, 20, 0, 0),
  span(1960, 5, 1, 0, 0, 1960, 9, 18, 0, 0),
  span(1987, 5, 10, 2, 0, 1987, 10, 11, 3, 0),
  span(1988, 5, 8, 2, 0, 1988, 10, 9, 3, 0),
];

const UTC830_START = wall(1954, 3, 21, 0, 0);
const UTC830_END = wall(1961, 8, 10, 0, 0);

function wall(year: number, month: number, day: number, hour: number, minute: number): WallTime {
  return { year, month, day, hour, minute };
}

function span(
  y1: number, m1: number, d1: number, h1: number, min1: number,
  y2: number, m2: number, d2: number, h2: number, min2: number,
): Span {
  return { start: wall(y1, m1, d1, h1, min1), end: wall(y2, m2, d2, h2, min2) };
}

function cmp(a: WallTime, b: WallTime): number {
  return (
    a.year - b.year ||
    a.month - b.month ||
    a.day - b.day ||
    a.hour - b.hour ||
    a.minute - b.minute
  );
}

export function addMinutes(w: WallTime, minutes: number): WallTime {
  const ms = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute) + minutes * 60_000;
  const d = new Date(ms);
  return {
    year: d.getUTCFullYear(),
    month: d.getUTCMonth() + 1,
    day: d.getUTCDate(),
    hour: d.getUTCHours(),
    minute: d.getUTCMinutes(),
  };
}

export function isInDst(w: WallTime): boolean {
  return DST_PERIODS.some((p) => cmp(w, p.start) >= 0 && cmp(w, p.end) < 0);
}

/** 1954-03-21 00:00 이상, 1961-08-10 00:00 미만. 기록된 시계 기준. */
export function isUtc830Period(w: WallTime): boolean {
  return cmp(w, UTC830_START) >= 0 && cmp(w, UTC830_END) < 0;
}

export type BirthClocks = {
  /** DST만 되돌린 그 시대의 표준시 시계 */
  standard: WallTime;
  /** 시주·일주(23시 다음날 처리)에 쓰는 경도 보정 시계 */
  hour: WallTime;
  /** 절기 비교용. lunar-javascript 절기표는 중국 표준시(UTC+8) 시계다. */
  cst: WallTime;
};

/**
 * 호적에 적힌 시각을 만세력용 시계로 나눈다.
 * DST면 1시간을 뺀다. UTC+9 시대만 경도 분만큼 더 빼 시주를 잡는다.
 * UTC+8:30 시대는 시계가 이미 한반도 기준이라 경도를 다시 빼지 않는다.
 */
export function birthClocks(recorded: WallTime, flags: CorrectionFlags = KOREA_CORRECTIONS): BirthClocks {
  const in830 = flags.utc830 && isUtc830Period(recorded);
  const standard = flags.dst && isInDst(recorded) ? addMinutes(recorded, -60) : { ...recorded };
  const hour =
    !in830 && flags.longitudeMinutes !== 0 ? addMinutes(standard, -flags.longitudeMinutes) : standard;
  const cst = addMinutes(standard, in830 ? -30 : -60);
  return { standard, hour, cst };
}
