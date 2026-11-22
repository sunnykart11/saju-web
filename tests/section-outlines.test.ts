import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  CORE_EFFORT,
  CORE_THINKING,
  SECTION_EFFORT,
  SECTION_THINKING,
} from "../src/lib/ai/anthropic-thinking.ts";
import {
  formatOutlineForPrompt,
  lengthBudgetStatus,
  SECTION_OUTLINES,
} from "../src/lib/ai/section-outlines.ts";
import {
  SECTION_CONTINUE_MAX_TOKENS,
  SECTION_JOBS,
} from "../src/lib/ai/sections.ts";

describe("section outlines · 글자 목표 · thinking", () => {
  it("실제 목표 합 ≈ 5만 자 · 프롬프트는 30% 상향", () => {
    let sum = 0;
    for (const job of SECTION_JOBS) {
      sum += job.targetChars;
      const o = SECTION_OUTLINES[job.jobId];
      assert.equal(job.targetChars, o.targetChars);
      assert.equal(o.targetCharsMin, o.items.reduce((s, i) => s + i.minChars, 0));
      assert.equal(o.targetCharsMax, o.items.reduce((s, i) => s + i.maxChars, 0));
      if (job.targetChars === 5000) assert.equal(o.promptChars, 6500);
      else assert.equal(o.promptChars, 5200);
      const prompt = formatOutlineForPrompt(o);
      assert.match(prompt, new RegExp(`약 ${o.promptChars}자`));
      assert.doesNotMatch(prompt, new RegExp(`약 ${o.targetChars}자 \\(`));
    }
    assert.equal(sum, 7 * 4000 + 4 * 5000);
  });

  it("max_tokens: 4천자 장 6k · 5천자 장 8k", () => {
    for (const job of SECTION_JOBS) {
      if (job.targetChars === 5000) assert.equal(job.maxTokens, 8000);
      else assert.equal(job.maxTokens, 6000);
    }
    assert.equal(SECTION_CONTINUE_MAX_TOKENS, 800);
  });

  it("분량 경고는 실제 목표 글자 ±20%", () => {
    assert.equal(lengthBudgetStatus(4000, 4000), "ok");
    assert.equal(lengthBudgetStatus(4800, 4000), "ok");
    assert.equal(lengthBudgetStatus(4801, 4000), "over");
    assert.equal(lengthBudgetStatus(3200, 4000), "ok");
    assert.equal(lengthBudgetStatus(3199, 4000), "under");
  });

  it("thinking 상수: Sonnet between_tools · Haiku disabled · effort ≤ high", () => {
    assert.equal(SECTION_THINKING.type, "between_tools");
    assert.equal(CORE_THINKING.type, "disabled");
    assert.ok(["low", "medium", "high"].includes(SECTION_EFFORT));
    assert.ok(["low", "medium", "high"].includes(CORE_EFFORT));
  });
});
