import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  isOverLengthBudget,
  SECTION_OUTLINES,
} from "../src/lib/ai/section-outlines.ts";
import { SECTION_CONTINUE_MAX_TOKENS, SECTION_JOBS, SECTION_MAX_TOKENS_CEILING } from "../src/lib/ai/sections.ts";

describe("section outlines · max_tokens 안전선", () => {
  it("모든 장 outline이 있고 글자 합이 min/max와 같다", () => {
    for (const job of SECTION_JOBS) {
      const o = SECTION_OUTLINES[job.jobId];
      assert.ok(o, job.jobId);
      const min = o.items.reduce((s, i) => s + i.minChars, 0);
      const max = o.items.reduce((s, i) => s + i.maxChars, 0);
      assert.equal(o.targetCharsMin, min);
      assert.equal(o.targetCharsMax, max);
      assert.equal(job.maxTokens, SECTION_MAX_TOKENS_CEILING);
    }
  });

  it("이어쓰기 max_tokens는 본문 안전선보다 훨씬 작다", () => {
    assert.equal(SECTION_CONTINUE_MAX_TOKENS, 800);
    assert.ok(SECTION_CONTINUE_MAX_TOKENS < SECTION_MAX_TOKENS_CEILING);
  });

  it("목표 상한 1.2배 초과를 잡는다", () => {
    const o = SECTION_OUTLINES.money;
    assert.equal(
      isOverLengthBudget({ outline: o, outputTokens: o.targetTokensMax, charCount: 0 }),
      false,
    );
    assert.equal(
      isOverLengthBudget({
        outline: o,
        outputTokens: Math.floor(o.targetTokensMax * 1.2) + 1,
        charCount: 0,
      }),
      true,
    );
  });
});
