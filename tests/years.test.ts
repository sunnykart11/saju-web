import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { CHAPTER_GUIDE, chapterWhat } from "../src/config/chapter-guide.ts";
import { CHAPTER_TEASERS } from "../src/config/chapter-teasers.ts";
import { buildDataTable } from "../src/lib/report-v2/data-table.ts";
import { chapterSpecs } from "../src/lib/report-v2/outline.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { buildPrePay } from "../src/lib/saju/pre-pay.ts";
import { getReportYears, yearWord } from "../src/lib/years.ts";

function seoul(isoLocal: string): Date {
  return new Date(`${isoLocal}+09:00`);
}

describe("getReportYears", () => {
  const cases: { at: Date; review: number; main: number; label: string }[] = [
    { label: "2026-11-18", at: seoul("2026-11-18T12:00:00"), review: 2026, main: 2027 },
    { label: "2027-01-01", at: seoul("2027-01-01T00:00:00"), review: 2026, main: 2027 },
    { label: "2027-06-30", at: seoul("2027-06-30T12:00:00"), review: 2026, main: 2027 },
    { label: "2027-06-30 23:59:59", at: seoul("2027-06-30T23:59:59"), review: 2026, main: 2027 },
    { label: "2027-07-01 00:00:00", at: seoul("2027-07-01T00:00:00"), review: 2027, main: 2028 },
    { label: "2028-01-01", at: seoul("2028-01-01T00:00:00"), review: 2027, main: 2028 },
    {
      label: "2027-06-30T15:00:00Z (한국 7월 1일 0시)",
      at: new Date("2027-06-30T15:00:00Z"),
      review: 2027,
      main: 2028,
    },
  ];

  for (const c of cases) {
    it(c.label, () => {
      assert.deepEqual(getReportYears(c.at), {
        review: c.review,
        main: c.main,
      });
    });
  }
});

describe("해가 바뀌는 순간의 '올해·내년·작년'(2026-12-31)", () => {
  const before = seoul("2026-12-31T23:59:59");
  const after = seoul("2027-01-01T00:00:00");
  const chartAt = (at: Date, question: string | null = null) =>
    computeChart({ name: "가명", gender: "F", calendar: "solar", year: 1993, month: 5, day: 12, hour: 14, minute: 20, concern: "돈", question, maritalStatus: "single", asOf: at.toISOString() });

  it("한국 시각 0시에 바로 바뀐다", () => {
    assert.deepEqual([2026, 2027, 2028].map((y) => yearWord(y, before)), ["올해", "내년", "2028년"]);
    assert.deepEqual([2026, 2027, 2028].map((y) => yearWord(y, after)), ["작년", "올해", "내년"]);
  });
  it("명식 데이터 표가 해를 부르는 말을 정해 준다", () => {
    const line = (at: Date) => buildDataTable(chartAt(at), at).split("\n").find((l) => l.startsWith("- 해를 부르는 말"));
    assert.equal(line(before), "- 해를 부르는 말: 올해=2026년, 내년=2027년. 해가 바뀐 뒤에도 읽는 글이라 '올해·내년' 대신 2026년·2027년으로 쓴다");
    assert.equal(line(after), "- 해를 부르는 말: 올해=2027년, 작년=2026년 (서로 바꿔 부르지 않는다)");
    assert.equal(line(seoul("2027-06-30T23:59:59")), line(after));
    assert.match(line(seoul("2027-07-01T00:00:00")) ?? "", /올해=2027년, 내년=2028년/);
  });
  it("리포트 지시문의 연도 보기도 그 리포트의 신년을 따른다(지난 해를 보기로 들지 않는다)", () => {
    const guides = (at: Date) => chapterSpecs(chartAt(at)).map((s) => s.guide).join("\n");
    for (const [at, main] of [[before, 2027], [after, 2027], [seoul("2027-07-01T00:00:00"), 2028]] as const) {
      assert.match(guides(at), new RegExp(`예: ${main}년 6월`));
      for (const m of guides(at).matchAll(/20\d\d(?=년)/g)) assert.equal(Number(m[0]), main);
    }
  });
  it("결제 직전 화면의 고정 문장은 숫자로만 해를 말한다", () => {
    const words = /올해|내년|작년|지난해|지난 한 해/;
    for (const [id, list] of Object.entries(CHAPTER_TEASERS)) for (const t of list) assert.doesNotMatch(t.text, words, `${id}/${t.id}`);
    for (const id of Object.keys(CHAPTER_GUIDE)) for (const q of [true, false]) {
      const what = chapterWhat(id, q, { review: 2026, main: 2027 }) ?? "";
      assert.doesNotMatch(what, words, id);
      assert.doesNotMatch(what, /[{}]/, id);
    }
    for (const at of [before, after]) for (let i = 0; i < 12; i++) for (const c of buildPrePay(chartAt(at), `s${i}`).chapters) assert.doesNotMatch(c.what + c.teaser, /[{}]/, c.id);
  });
});
