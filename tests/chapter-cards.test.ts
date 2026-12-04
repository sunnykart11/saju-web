import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { auditCards, cardLinesForPrompt, cardsOf } from "../src/lib/report/chapter-cards";
import type { ChapterId } from "../src/lib/saju/analysis";

const chart = computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus: "married", asOf: "2027-02-10T12:00:00+09:00" } as never);
const OWNERS: ChapterId[] = ["myeongsik", "money", "career", "love", "marriage", "health", "people"];

describe("장별 고유 근거 카드", () => {
  it("각 장은 카드를 2개 이상 받고, 카드 id는 장마다 겹치지 않는다", () => {
    const ids = new Set<string>();
    for (const ch of OWNERS) {
      const cs = cardsOf(chart, ch);
      assert.ok(cs.length >= 2, ch);
      for (const k of cs) {
        assert.ok(!ids.has(k.id), k.id);
        ids.add(k.id);
        assert.ok(k.fact.length > 5);
      }
    }
  });
  it("프롬프트에 '근거 → 생활 속 해석' 지시와 카드 사실이 들어간다", () => {
    const t = cardLinesForPrompt(chart, ["money"]).join("\n");
    assert.match(t, /이 장 전용 명식 근거 카드/);
    assert.match(t, /근거.*생활 속 해석/);
    assert.ok(t.includes(cardsOf(chart, "money")[0].fact));
  });
  it("감사는 자기 카드 낱말이 없으면 기록하고, 있으면 기록하지 않는다", () => {
    const miss = auditCards(chart, { money: "돈 이야기는 별로 없어." });
    assert.ok(miss.some((f) => f.code === "장 전용 카드 미반영" && f.section === "money"));
    const k = cardsOf(chart, "money");
    const ok = auditCards(chart, { money: `${k[0].keywords.join(" ")} ${k[1].keywords.join(" ")}` });
    assert.equal(ok.filter((f) => f.code === "장 전용 카드 미반영").length, 0);
  });
});
