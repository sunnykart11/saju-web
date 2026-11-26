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
import { getBrief } from "../src/lib/report/briefs.ts";
import {
  SECTION_CONTINUE_MAX_TOKENS,
  SECTION_JOBS,
} from "../src/lib/ai/sections.ts";

describe("section outlines · 글자 목표 · thinking", () => {
  it("실제 목표 합 ≈ 3.8만 자 · 프롬프트 목표는 브리프 값", () => {
    let sum = 0;
    for (const job of SECTION_JOBS) {
      sum += job.targetChars;
      const o = SECTION_OUTLINES[job.jobId];
      assert.equal(job.targetChars, o.targetChars);
      assert.equal(o.promptChars, getBrief(job.jobId).promptChars);
      const prompt = formatOutlineForPrompt(o);
      assert.match(prompt, new RegExp(`약 ${o.promptChars}자`));
      assert.doesNotMatch(prompt, /\(약\s*\d+\s*자\)/);
      for (const it of o.items) {
        assert.doesNotMatch(it.heading, /본문|직답·근거|약\s*\d+\s*자|~\d+자/);
      }
    }
    assert.ok(sum >= 37_000 && sum <= 39_000, String(sum));
  });

  it("max_tokens는 브리프 값(목표 토큰의 약 1.35배 안전선) · 이어쓰기 800", () => {
    for (const job of SECTION_JOBS) {
      assert.equal(job.maxTokens, getBrief(job.jobId).maxTokens);
      assert.ok(job.maxTokens >= job.targetChars * 1.07, job.jobId);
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
