import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart, type ComputeInput } from "../src/lib/saju/compute.ts";
import { buildPreview } from "../src/lib/saju/preview.ts";
import { sectionTitle } from "../src/lib/report-v2/outline.ts";

const base: ComputeInput = { name: "테스트", gender: "F", calendar: "solar", year: 1995, month: 3, day: 15, hour: 14, minute: 30, concern: "돈", question: "지금 이직해도 될까?", maritalStatus: "single", asOf: "2026-11-18T12:00:00+09:00" };

describe("결제 전 공개 값", () => {
  it("명식 표와 연도만 보낸다(해석 문장·월운·대운 원본 없음)", () => {
    const p = buildPreview(computeChart(base));
    assert.deepEqual(Object.keys(p).sort(), ["chart", "years"]);
    assert.deepEqual(Object.keys(p.chart).sort(), ["birthTimeKnown", "dayMaster", "elementCount", "ilju", "pillars"]);
  });
  it("시간 모름이어도 만들어진다", () => {
    const p = buildPreview(computeChart({ ...base, hour: null, minute: null }));
    assert.equal(p.chart.pillars.hour, null);
    assert.equal(p.chart.birthTimeKnown, false);
  });
});

describe("장 제목(혼인 상태·질문 유무)", () => {
  it("기혼·이혼·사별·선택 안 함은 연애·결혼 장 제목이 바뀐다", () => {
    assert.equal(sectionTitle("love", 2027, "married"), "부부 애정운");
    assert.equal(sectionTitle("marriage", 2027, "widowed"), "함께하는 삶·가정운");
    assert.equal(sectionTitle("love", 2027, "divorced"), "새 인연운");
    assert.equal(sectionTitle("marriage", 2027, "single"), "결혼·가정운");
  });
  it("질문이 없으면 질문 장 제목은 '짚어 주는 한 가지'", () => {
    assert.equal(sectionTitle("answer", 2027, "single", true), "아씨가 짚어 주는 2027년의 한 가지");
    assert.equal(sectionTitle("futureLetters", 2027, "single"), "2027년 12월 31일의 나에게서 온 편지");
  });
});
