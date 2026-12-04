import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropAdjacentSimilarSentences } from "../src/lib/ai/code-fixes.ts";
import { generateCore, generateSection } from "../src/lib/ai/generate.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { computeChart } from "../src/lib/saju/compute.ts";

const IN = { name: "x", gender: "M", calendar: "solar", year: 1964, month: 4, day: 17, hour: null, minute: null, question: null, concern: "방향", maritalStatus: "single" };

describe("결제 달 전용 문구 '남은 날에는'은 결제일이 든 달 블록에만 붙는다(2027년 1월 블록 사례)", () => {
  for (const [asOf, payYm] of [
    ["2026-12-04T12:00:00+09:00", null], // 결제일이 신년 이전: 신년 열두 달 어느 블록에도 없다(2027년 1월은 아직 오지 않은 달)
    ["2027-01-05T12:00:00+09:00", "2027년 1월"],
    ["2027-02-20T12:00:00+09:00", "2027년 2월"],
  ] as const) {
    it(`결제일 ${asOf.slice(0, 10)}: ${payYm ?? "신년 블록에는 없음"}`, async () => {
      process.env.MOCK_AI = "1";
      process.env.MOCK_AI_FAST = "1";
      const chart = computeChart({ ...IN, asOf } as never);
      const { core } = await generateCore({ chart, ilju: getIljuProfile(chart.ilju), previewText: "" });
      const job = SECTION_JOBS.find((j) => j.jobId === "threeYears")!;
      const r = await generateSection({ chart, core, ilju: getIljuProfile(chart.ilju), previewText: "", job });
      const blocks = r.markdown.split(/\n(?=\*\*\d{4}년 \d+월)/).filter((b) => /^\*\*\d{4}년 \d+월/.test(b));
      const withPhrase = blocks.filter((b) => b.includes("남은 날에는")).map((b) => /^\*\*(\d{4}년 \d+월)/.exec(b)![1]);
      assert.deepEqual(withPhrase, payYm ? [payYm] : []);
    });
  }
});

describe("이어지는 문단 사이의 거의 같은 문장은 합친다", () => {
  it("문단을 건너도 앞 문장과 거의 같으면 뒤 문장을 뺀다", () => {
    const md = "### 주의할 점\n밤늦은 카페인은 줄이고 잠자리는 너무 덥지 않게 맞춰 둬.\n\n밤에는 카페인을 피하고 잠자리를 시원하게 맞춰서 푹 자 봐.\n\n식사 시간은 일정하게 지켜.";
    const out = dropAdjacentSimilarSentences(md);
    assert.ok(!out.includes("밤에는 카페인을 피하고"), out);
    assert.ok(out.includes("식사 시간은 일정하게 지켜."), out);
  });
  it("굵은 달 머리가 바뀌면 앞 달 문장과 비교하지 않는다", () => {
    const md = "**2027년 1월 · 조심할 달**\n맡은 일이 늘어 어깨가 무거워져. 큰 결정은 한 걸음 미뤄 둬.\n\n**2027년 2월 · 쉬어 가는 달**\n맡은 일이 늘어 어깨가 무거워져. 큰 결정은 한 걸음 미뤄 둬.";
    assert.equal(dropAdjacentSimilarSentences(md), md);
  });
});
