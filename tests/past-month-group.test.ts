import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeChart } from "../src/lib/saju/compute";
import { monthLifeList } from "../src/lib/report/life-language";
import { groupPastMonths } from "../src/lib/report/three-years";
import { pastOnlyYmsOf } from "../src/lib/saju/month-scores";
import { RECO_TENSE } from "../src/lib/ai/code-fixes";

const mk = (asOf: string) => computeChart({ name: "합성", gender: "M", calendar: "solar", year: 1962, month: 8, day: 3, hour: 10, minute: 20, concern: "방향", question: null, maritalStatus: "married", asOf } as never);

describe("지난 달은 한 단락으로 묶는다", () => {
  it("4개 지난 달 → 머리 하나 + 문장 4개, 조언·권유 없음, 남은 달은 그대로", () => {
    const chart = mk("2027-05-18T12:00:00+09:00");
    const months = monthLifeList(chart).map((m) => ({ ym: m.ym, text: m.text }));
    const past = new Set(pastOnlyYmsOf(chart));
    const blocks = groupPastMonths(months, past, 2027, (m) => `**${m.ym}**\n${m.text}`);
    assert.equal(blocks.length, 12 - 4 + 1);
    const g = blocks[0];
    assert.match(g, /^\*\*2027년 1월~4월 · 지나온 달\*\*\n/);
    const body = g.split("\n")[1];
    const sents = body.split(/(?<=[.!?])\s+/);
    assert.equal(sents.length, 4);
    assert.ok(/^1월은 /.test(sents[0]) && /^4월은 /.test(sents[3]));
    assert.ok(!RECO_TENSE.test(body), body);
  });
  it("지난 달이 7개여도 문장은 5개까지(고르게 고른다)", () => {
    const months = Array.from({ length: 12 }, (_, i) => ({ ym: `2027-${String(i + 1).padStart(2, "0")}`, text: `바탕을 쌓던 달이라 일${i}이 무난하게 지나갔을 거야.` }));
    const past = new Set(months.slice(0, 7).map((m) => m.ym));
    const blocks = groupPastMonths(months, past, 2027, (m) => m.text);
    assert.equal(blocks.length, 6);
    const g = blocks[0];
    assert.ok(g.startsWith("**2027년 1월~7월 · 지나온 달**"+String.fromCharCode(10)));
    const sents = g.split(String.fromCharCode(10))[1].split(/(?<=[.!?])\s+/);
    assert.equal(sents.length, 5);
    assert.ok(/^1월은 /.test(sents[0]) && /^7월은 /.test(sents[4]));
  });
  it("지난 달이 1개면 묶지 않는다", () => {
    const chart = mk("2027-02-18T12:00:00+09:00");
    const months = monthLifeList(chart).map((m) => ({ ym: m.ym, text: m.text }));
    const blocks = groupPastMonths(months, new Set(pastOnlyYmsOf(chart)), 2027, (m) => m.ym);
    assert.equal(blocks.length, 12);
  });
});
