import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildPrePay, hookOf } from "../src/lib/saju/pre-pay.ts";
import { buildFirstWords } from "../src/lib/saju/first-words.ts";
import { coreTraitsOf } from "../src/lib/report/core-traits.ts";
import { SECTION_ORDER } from "../src/lib/saju/preview.ts";
import { inputHash } from "../src/lib/prepay-cache.ts";
import { isMetricEvent, isMetricMode, metricKey } from "../src/lib/metrics.ts";

const base: ComputeInput = { name: "가명", gender: "F", calendar: "solar", year: 1990, month: 5, day: 5, hour: 10, minute: 0, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-04T03:00:00.000Z" };
const cases: ComputeInput[] = [
  base,
  { ...base, year: 1975, gender: "M", maritalStatus: "married", question: "올해 이직해도 될까?" },
  { ...base, year: 1962, hour: null, minute: null, maritalStatus: "unknown", concern: "건강" },
  { ...base, year: 2001, month: 11, day: 20, concern: "사랑" },
];
const BANNED = /반드시|100%|무조건|사망|죽|수술|암에|(?<!알)아들|딸|남편|아내/;

describe("결제 직전 화면 데이터", () => {
  for (const [i, c] of cases.entries()) {
    const chart = computeChart(c);
    const p = buildPrePay(chart);
    it(`후킹·오행·열두 달·13개 장 (${i})`, () => {
      assert.match(p.hook, /사람$/);
      assert.equal(p.hook, hookOf(coreTraitsOf(chart)));
      assert.doesNotMatch(p.hook, BANNED);
      assert.equal(p.elements.length, 5);
      assert.equal(p.elements.reduce((a, e) => a + e.n, 0), Object.values(chart.elementCount).reduce((a, n) => a + n, 0));
      assert.equal(p.months.length, 12);
      assert.deepEqual(p.chapters.map((x) => x.id), [...SECTION_ORDER]);
      for (const ch of p.chapters) {
        assert.ok(ch.locked.length > 0, `${ch.id} 잠금 목록`);
        assert.ok(ch.open.length <= 2);
        for (const t of [ch.what, ...ch.open]) assert.doesNotMatch(t, BANNED, `${ch.id}: ${t}`);
      }
      // 결혼·자녀는 미혼 화면에서 확정 표현으로 나오지 않는다
      if (chart.maritalStatus !== "married") for (const ch of p.chapters) for (const t of ch.open) assert.doesNotMatch(t, /자녀/);
    });
    it(`첫마디 9~10문장·다리·mode (${i})`, () => {
      const f = buildFirstWords(chart);
      assert.ok(f.sentences.length >= 9 && f.sentences.length <= 10, `${f.sentences.length}문장`);
      assert.equal(f.mode, "code");
      assert.equal(f.hook, p.hook);
      assert.match(f.bridge, /^근데 진짜 이야기는 여기서부터야\. 네 2027년에는/);
      for (const s of [...f.sentences, f.bridge]) assert.doesNotMatch(s, BANNED, s);
    });
  }
  it("시간 모름이면 시주가 없다", () => {
    assert.equal(computeChart(cases[2]).pillars.hour, null);
  });
  it("지난 달은 별점 없이 '지난 달'로 표시한다", () => {
    const p = buildPrePay(computeChart({ ...base, asOf: "2027-05-10T03:00:00.000Z" }));
    const past = p.months.filter((m) => m.label === "지난 달");
    assert.ok(past.length >= 1);
    assert.ok(past.every((m) => m.star === null));
  });
});

describe("입력 해시·측정", () => {
  it("asOf가 달라도 같은 입력은 같은 해시, 입력이 바뀌면 다른 해시", () => {
    const a = { name: "가", year: 1990, asOf: "2026-12-04T00:00:00Z" };
    assert.equal(inputHash(a), inputHash({ ...a, asOf: "2026-12-05T00:00:00Z" }));
    assert.notEqual(inputHash(a), inputHash({ ...a, year: 1991 }));
    assert.equal(inputHash({ year: 1990, name: "가" }), inputHash({ name: "가", year: 1990 }));
  });
  it("측정 이벤트는 허용된 이름·mode만 받는다", () => {
    for (const e of ["preview_view", "chapters_scroll", "pay_click", "pay_complete"]) assert.ok(isMetricEvent(e));
    assert.ok(!isMetricEvent("name"));
    assert.ok(isMetricMode("code") && isMetricMode("ai") && !isMetricMode("x"));
    assert.match(metricKey(new Date("2026-12-04T03:00:00Z")), /^metric:2026-12-04$/);
  });
});
