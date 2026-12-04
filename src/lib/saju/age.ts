/**
 * 나이 규칙은 이 모듈 하나다(2026-12-04 사용자 결정).
 * - 지금 나이 = 결제일 기준 정확한 만 나이 ("지금 만 N세") → chart.age
 * - 연도별 나이 = 그 해 생일이 지난 뒤의 만 나이 = 연도 − 출생 연도, 표기 "N세가 되는 해"
 * - 대운 시작 나이 = 시작 날짜 기준 정확한 만 나이 → chart.daewoon[].startAge
 */
export type BirthYearSource = {
  birthYear?: number;
  asOf: string;
  age: number;
  daewoon?: { startYear: number; classicStartAge?: number }[];
};

/** 정확한 만 나이(생일이 지났으면 +1) */
export function exactManAge(birth: { year: number; month: number; day: number }, at: { year: number; month: number; day: number }): number {
  let age = at.year - birth.year;
  if (at.month < birth.month || (at.month === birth.month && at.day < birth.day)) age -= 1;
  return age;
}

/** 출생 연도. 예전에 저장된 차트(birthYear 없음)는 대운 시작 해 − 만세력식 대운수로 되살린다 */
export function chartBirthYear(c: BirthYearSource): number {
  if (typeof c.birthYear === "number") return c.birthYear;
  const d0 = c.daewoon?.[0];
  if (d0 && typeof d0.classicStartAge === "number") return d0.startYear - d0.classicStartAge;
  return Number(c.asOf.slice(0, 4)) - c.age;
}

/** 그 해 생일이 지난 뒤의 만 나이(= 연도 − 출생 연도) */
export function ageTurningInYear(c: BirthYearSource, year: number): number {
  return year - chartBirthYear(c);
}

/** 후처리용 나이→연도 기준: 출생 연도 + 대운 시작 나이별 시작 해 */
export function ageYearMapOf(c: BirthYearSource & { daewoon: { startAge: number; startYear: number; startDate?: string }[] }): {
  birthYear: number;
  startYears: Record<number, number>;
} {
  const startYears: Record<number, number> = {};
  for (const d of c.daewoon) startYears[d.startAge] = d.startDate ? Number(d.startDate.slice(0, 4)) : d.startYear;
  return { birthYear: chartBirthYear(c), startYears };
}
