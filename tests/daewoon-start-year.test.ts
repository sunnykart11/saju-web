import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fixDaewoonStartYears } from "../src/lib/ai/code-fixes";
import { computeChart } from "../src/lib/saju/compute";

// 합성 입력(1960-11-26 06:15 여): 대운 시작 날짜 1967·1977·…·2017·2027(01-23)·2037
const input = (asOf: string) =>
  ({ name: "합성", gender: "F", calendar: "solar", year: 1960, month: 11, day: 26, hour: 6, minute: 15, concern: "사랑", question: null, maritalStatus: "widowed", asOf }) as never;

describe("대운 시작 연도는 시작 날짜 하나", () => {
  it("startYear는 startDate의 해와 같다(모든 대운)", () => {
    const c = computeChart(input("2027-04-12T12:00:00+09:00"));
    for (const d of c.daewoon) assert.equal(d.startYear, Number(d.startDate!.slice(0, 4)));
  });
  it("결제일이 대운 시작일 직전이면 이전 대운, 직후면 새 대운", () => {
    const before = computeChart(input("2027-01-22T12:00:00+09:00"));
    const after = computeChart(input("2027-01-24T12:00:00+09:00"));
    assert.equal(before.daewoon[before.currentDaewoonIndex].startDate, "2017-01-23");
    assert.equal(after.daewoon[after.currentDaewoonIndex].startDate, "2027-01-23");
    assert.equal(after.currentDaewoonIndex, before.currentDaewoonIndex + 1);
  });
  it("과거·현재·미래 대운 구분(결제일 2027-04-12)", () => {
    const c = computeChart(input("2027-04-12T12:00:00+09:00"));
    assert.equal(c.daewoon[c.currentDaewoonIndex].startDate, "2027-01-23");
    assert.equal(c.daewoon[c.currentDaewoonIndex - 1].startDate, "2017-01-23");
    assert.equal(c.daewoon[c.currentDaewoonIndex + 1].startDate, "2037-01-23");
  });
});

describe("fixDaewoonStartYears", () => {
  const c = computeChart(input("2027-04-12T12:00:00+09:00"));
  const fix = (t: string) => fixDaewoonStartYears(t, c.daewoon, c.currentDaewoonIndex);
  it("1년 어긋난 연도는 대운표 값으로", () => {
    assert.equal(fix("지금 지나는 대운은 2026년에 시작해 2037년까지 가는데, 부담도 커."), "지금 지나는 대운은 2027년에 시작해 2037년까지 가는데, 부담도 커.");
    assert.equal(fix("1966년부터 시작한 어린 시절 구간은 도움이 컸어."), "1967년부터 시작한 어린 시절 구간은 도움이 컸어.");
  });
  it("맞는 연도는 그대로", () => {
    const t = "2027년에 시작한 대운은 책임을 요구해. 2037년에 시작하는 다음 대운은 달라.";
    assert.equal(fix(t), t);
  });
  it("멀리 어긋나면 문맥(지금/다음/지난)으로 정하고, 못 정하면 연도를 뺀다", () => {
    assert.equal(fix("지금 지나는 2020년에 시작한 대운은 무거워."), "지금 지나는 2027년에 시작한 대운은 무거워.");
    assert.equal(fix("다음 대운은 2041년에 시작해."), "다음 대운은 2037년에 시작해.");
    assert.equal(fix("2020년에 시작한 대운은 무거워."), "대운은 무거워.");
  });
  it("대운·구간이 없는 문장과 제목·근거 줄은 건드리지 않는다", () => {
    const t = "2026년에 시작한 연애는 좋았어.\n## 2026년에 시작한 대운\n📜 2026년에 시작한 대운";
    assert.equal(fix(t), t);
  });
});

describe("fixDaewoonStartYears: 9번 사례(현재 대운 2024-11-25 시작)", () => {
  const dw = [1974, 1984, 1994, 2004, 2014, 2024, 2034, 2044].map((y) => ({ startYear: y, startDate: `${y}-11-25` }));
  const fix = (t: string) => fixDaewoonStartYears(t, dw, 5);
  it("'N년은 대운이 바뀌는 때'·'대운이 바뀌는 건 N년이야'·'N년부터 이어진 구간'을 대운표 값으로", () => {
    assert.equal(fix("2025년은 대운이 바뀌는 때와 맞물려 달라졌어."), "2024년은 대운이 바뀌는 때와 맞물려 달라졌어.");
    assert.equal(fix("대운이 크게 바뀌는 건 2035년이야."), "대운이 크게 바뀌는 건 2034년이야.");
    assert.equal(fix("1985년부터 이어진 구간은 도움이 컸어."), "1984년부터 이어진 구간은 도움이 컸어.");
  });
});
