/** 음력 생일은 한국 달력으로 양력이 된다. 기대값은 한국천문연구원 월별 음양력(astro.kasi.re.kr/life/pageView/5)에서 2026-12-31에 옮겼다 */
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { koreanLunarToSolar } from "../src/lib/saju/korean-lunar.ts";

/**
 * 양력 날짜 · 그날인 음력 달의 1일(L은 윤달) · 일진.
 * 1920~2026년에서 중국 음력과 초하루가 다른 달, 윤달과 그다음 달, 신월이 자정 앞뒤 5분인 달을 모두 담았다
 */
const OFFICIAL = `
1920-11-11 1920-10 癸酉|1922-06-25 1922-L5 甲子|1922-07-24 1922-6 癸巳|1923-11-09 1923-10 丙戌|1924-03-06 1924-2 甲申|1925-05-23 1925-L4 丁未|1925-06-21 1925-5 丙子|
1927-10-26 1927-10 癸巳|1928-03-22 1928-L2 辛酉|1928-04-20 1928-3 庚寅|1928-10-14 1928-9 丁亥|1930-07-26 1930-L6 丁丑|1930-08-24 1930-7 丙午|
1931-05-18 1931-4 癸酉|1932-10-29 1932-10 癸亥|1933-06-23 1933-L5 庚申|1933-07-23 1933-6 庚寅|1934-10-09 1934-9 癸丑|1936-04-21 1936-L3 癸酉|
1936-05-21 1936-4 癸卯|1936-07-19 1936-6 壬寅|1938-08-25 1938-L7 己丑|1938-09-24 1938-8 己未|1941-07-24 1941-L6 癸酉|1941-08-23 1941-7 癸卯|
1942-09-11 1942-8 丁卯|1942-11-09 1942-10 丙寅|1943-11-28 1943-11 庚寅|1944-01-26 1944-1 己丑|1944-05-22 1944-L4 丙戌|1944-06-21 1944-5 丙辰|
1947-03-23 1947-L2 辛丑|1947-04-21 1947-3 庚午|1949-03-30 1949-3 己未|1949-08-24 1949-L7 丙戌|1949-09-22 1949-8 乙卯|1950-03-19 1950-2 癸丑|
1950-06-16 1950-5 壬午|1952-06-22 1952-L5 己亥|1952-07-22 1952-6 己巳|1952-08-21 1952-7 己亥|1954-02-04 1954-1 辛卯|1955-02-23 1955-2 乙卯|
1955-04-22 1955-L3 癸丑|1955-05-22 1955-4 癸未|1957-09-24 1957-L8 己亥|1957-10-23 1957-9 戊辰|1958-02-19 1958-1 丁卯|1960-07-24 1960-L6 癸丑|
1960-08-22 1960-7 壬午|1963-05-23 1963-L4 丙寅|1963-06-21 1963-5 乙未|1966-01-22 1966-1 辛巳|1966-04-21 1966-L3 庚戌|1966-05-20 1966-4 己卯|
1967-05-09 1967-4 癸酉|1968-04-28 1968-4 戊辰|1968-08-24 1968-L7 丙寅|1968-09-22 1968-8 乙未|1970-07-04 1970-6 乙酉|1971-06-23 1971-L5 己卯|
1971-07-22 1971-6 戊申|1973-01-05 1972-12 辛丑|1973-12-25 1973-12 乙未|1974-05-22 1974-L4 癸亥|1974-06-20 1974-5 壬辰|1976-09-24 1976-L8 己卯|
1976-10-23 1976-9 戊申|1976-11-22 1976-10 戊寅|1978-04-08 1978-3 庚子|1979-07-24 1979-L6 壬辰|1979-08-23 1979-7 壬戌|1982-05-23 1982-L4 丙午|
1982-06-21 1982-5 乙亥|1982-11-16 1982-10 癸卯|1984-11-23 1984-L10 辛酉|1984-12-22 1984-11 庚寅|1987-05-28 1987-5 丁丑|1987-07-26 1987-L6 丙子|
1987-08-24 1987-7 乙巳|1988-02-18 1988-1 癸卯|1989-10-30 1989-10 癸亥|1990-06-23 1990-L5 己未|1990-07-22 1990-6 戊子|1990-10-19 1990-9 丁巳|
1993-04-22 1993-L3 癸酉|1993-05-21 1993-4 壬寅|1995-07-28 1995-7 庚申|1995-09-25 1995-L8 己未|1995-10-24 1995-9 戊子|1995-11-23 1995-10 戊午|
1997-02-08 1997-1 辛巳|1998-06-24 1998-L5 壬寅|1998-07-23 1998-6 辛未|1999-01-18 1998-12 庚午|2001-04-24 2001-4 丁巳|2001-05-23 2001-L4 丙戌|
2001-06-21 2001-5 乙卯|2004-03-21 2004-L2 己亥|2004-04-19 2004-3 戊辰|2005-12-02 2005-11 庚申|2006-08-24 2006-L7 乙酉|2006-09-22 2006-8 甲寅|
2009-06-23 2009-L5 己亥|2009-07-22 2009-6 戊辰|2012-04-21 2012-L3 壬子|2012-05-21 2012-4 壬午|2012-06-20 2012-5 壬子|2012-08-18 2012-7 辛亥|
2013-06-09 2013-5 丙午|2014-10-24 2014-L9 戊辰|2014-11-22 2014-10 丁酉|2017-02-26 2017-2 甲申|2017-06-24 2017-L5 壬午|2017-07-23 2017-6 辛亥|
2019-11-27 2019-11 戊辰|2020-02-24 2020-2 丁酉|2020-05-23 2020-L4 丙寅|2020-06-21 2020-5 乙未|2023-03-22 2023-L2 己卯|2023-04-20 2023-3 戊申|
2023-05-20 2023-4 戊寅|2025-07-25 2025-L6 乙未|2025-08-23 2025-7 甲子|2026-10-11 2026-9 戊午`
  .split("|")
  .map((row) => {
    const [solar, lunar, ganji] = row.trim().split(" ");
    const [, y, leap, m] = /^(\d+)-(L?)(\d+)$/.exec(lunar)!;
    return { solar, year: Number(y), month: Number(m), leap: leap === "L", ganji };
  });

const base = { name: "가명", gender: "F" as const, hour: 12, minute: 0, concern: "일", question: null, maritalStatus: "unknown" as const, asOf: "2026-12-31T12:00:00+09:00" };
const lunarChart = (year: number, month: number, day: number, isLeapMonth = false) => computeChart({ ...base, calendar: "lunar", year, month, day, isLeapMonth });
const solarChart = (iso: string) => {
  const [year, month, day] = iso.split("-").map(Number);
  return computeChart({ ...base, calendar: "solar", year, month, day } satisfies ComputeInput);
};
const dayOf = (c: ReturnType<typeof computeChart>) => c.pillars.day.stem + c.pillars.day.branch;
const isoOf = (d: { year: number; month: number; day: number } | null) => (d ? `${d.year}-${String(d.month).padStart(2, "0")}-${String(d.day).padStart(2, "0")}` : null);

describe("음력 생일은 한국 달력 기준(천문연구원)", () => {
  it("중국과 다른 달·윤달·자정에 걸친 달 125개가 천문연구원 날짜·일진과 같다", () => {
    assert.equal(OFFICIAL.length, 125);
    for (const o of OFFICIAL) {
      assert.equal(isoOf(koreanLunarToSolar(o.year, o.month, 1, o.leap)), o.solar);
      assert.equal(dayOf(lunarChart(o.year, o.month, 1, o.leap)), o.ganji, o.solar);
    }
  });

  it("음력으로 넣은 명식이 같은 날 양력으로 넣은 명식과 네 기둥·대운까지 같다", () => {
    for (const o of OFFICIAL.filter((_, i) => i % 6 === 0)) {
      const a = lunarChart(o.year, o.month, 1, o.leap);
      const b = solarChart(o.solar);
      assert.deepEqual(a.pillars, b.pillars, o.solar);
      assert.deepEqual(a.daewoon, b.daewoon, o.solar);
      assert.equal(a.age, b.age, o.solar);
    }
  });

  it("한국에만 있는 30일을 받는다(중국 달력으로는 29일까지라 오류가 났다)", () => {
    // 천문연구원: 1997-02-07 = 음력 1996-12-30 庚辰, 2012-04-20 = 음력 2012-03-30 辛亥
    assert.equal(isoOf(koreanLunarToSolar(1996, 12, 30, false)), "1997-02-07");
    assert.equal(dayOf(lunarChart(1996, 12, 30)), "庚辰");
    assert.equal(isoOf(koreanLunarToSolar(2012, 3, 30, false)), "2012-04-20");
    assert.equal(dayOf(lunarChart(2012, 3, 30)), "辛亥");
  });

  it("없는 윤달·없는 30일은 던지고, 메시지에 생년월일을 넣지 않는다(로그에 남는다)", () => {
    for (const bad of [
      () => lunarChart(1997, 3, 1, true),
      () => lunarChart(2012, 4, 1, true),
      () => lunarChart(1997, 1, 30),
    ])
      assert.throws(bad, (e: Error) => /없는 음력 날짜/.test(e.message) && !/\d/.test(e.message));
  });

  it("표가 끊기지 않는다: 1920~2049년 섣달그믐 다음 날이 이듬해 설날", () => {
    const next = (iso: string) => new Date(Date.parse(`${iso}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10);
    for (let y = 1920; y < 2050; y++) {
      let last: string | null = null;
      for (const day of [29, 30]) {
        try {
          last = isoOf(koreanLunarToSolar(y, 12, day, false));
        } catch {
          // 29일까지인 달
        }
      }
      assert.equal(next(last!), isoOf(koreanLunarToSolar(y + 1, 1, 1, false)), String(y));
    }
  });

  it("표에 없는 해(1920년 전·2050년 뒤)는 지금처럼 라이브러리로 계산한다", () => {
    assert.equal(koreanLunarToSolar(1919, 1, 1, false), null);
    assert.equal(koreanLunarToSolar(2051, 1, 1, false), null);
    assert.equal(dayOf(lunarChart(1910, 1, 1)), dayOf(solarChart("1910-02-10")));
  });
});
