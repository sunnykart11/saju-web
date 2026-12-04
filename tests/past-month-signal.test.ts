import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { monthLifeList, PAST_LABEL } from "../src/lib/report/life-language";
import { RECO_TENSE } from "../src/lib/ai/code-fixes";

// 합성 입력(9번 사례 형태): 결제일 2027-05-18, 1~4월은 지난 달
const chart = computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1972, month: 5, day: 29, hour: 12, minute: 0, concern: "돈", question: "노후 자금을 어떻게 만들면 좋을까?", maritalStatus: "unknown", asOf: "2027-05-18T12:00:00+09:00" } as never);

describe("지난 달 풀이는 그 달의 코드 신호(열두 달 이름) 한 구절을 넣어 달끼리 구별된다", () => {
  const past = monthLifeList(chart).filter((m) => m.past);
  it("지난 달이 있고 모두 한 문장 과거형, 조언·권유 없음", () => {
    assert.ok(past.length >= 3);
    for (const m of past) {
      assert.equal(m.text.split(/(?<=[.!?])\s+/).filter(Boolean).length, 1, m.text);
      assert.ok(/(?:거야|어|지)\.$/.test(m.text), m.text);
      assert.ok(!RECO_TENSE.test(m.text), m.text);
    }
  });
  it("달 이름(좋은·다지기·쉬어 가는·조심할)에 맞는 구절이 앞에 붙는다", () => {
    for (const m of past) assert.ok(PAST_LABEL[m.label]?.some((p) => m.text.startsWith(p)), `${m.label}: ${m.text}`);
  });
  it("같은 문장이 지난 달끼리 되풀이되지 않는다", () => {
    const texts = past.map((m) => m.text);
    assert.equal(new Set(texts).size, texts.length);
  });
});
