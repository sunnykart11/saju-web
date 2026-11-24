import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockSectionMarkdown } from "../src/lib/ai/mock.ts";
import {
  assembleTocSections,
  findDisplayLeaks,
  sectionMarker,
  splitJobMarkdown,
} from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { SECTION_ORDER } from "../src/lib/saju/preview.ts";
import { computeChart } from "../src/lib/saju/compute.ts";

const sampleInput = {
  name: "테스트",
  gender: "M" as const,
  calendar: "solar" as const,
  year: 1990,
  month: 5,
  day: 15,
  hour: 10,
  minute: 30,
  concern: "방향",
  question: "이직?",
  maritalStatus: "single" as const,
  asOf: "2026-11-18T03:00:00.000Z",
};

describe("section-split · 14목차 분할", () => {
  it("표식으로 intro/letter·people/gaewoon·answer/letters를 나눈다", () => {
    const md = [
      sectionMarker("intro"),
      "## 혜안아씨의 첫마디",
      "첫마디만의 고유 문단 A.",
      sectionMarker("letter"),
      "## 혜안아씨의 마지막 말",
      "마지막 말만의 고유 문단 B.",
    ].join("\n");
    const job = SECTION_JOBS.find((j) => j.jobId === "intro_letter")!;
    const parts = splitJobMarkdown(job, md);
    assert.match(parts.intro, /고유 문단 A/);
    assert.match(parts.letter, /고유 문단 B/);
    assert.equal(parts.intro.includes("고유 문단 B"), false);
    assert.equal(parts.letter.includes("고유 문단 A"), false);
    assert.equal(parts.intro.includes("<<<SAJU:"), false);
  });

  it("표식 없는 multi-section은 통째 복제하지 않는다", () => {
    const job = SECTION_JOBS.find((j) => j.jobId === "people_gaewoon")!;
    const parts = splitJobMarkdown(job, "## 인간관계\n본문만");
    assert.equal(parts.people, "");
    assert.equal(parts.gaewoon, "");
  });

  it("mock 11장 → 14목차 모두 비어 있지 않고 중복·작업문구 없음", async () => {
    process.env.MOCK_AI_FAST = "1";
    const chart = computeChart(sampleInput);
    const stored: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      stored[sectionStorageKey(job)] = await mockSectionMarkdown(chart, job);
    }
    const sections = assembleTocSections(stored, chart.yearRoles.main);
    assert.equal(SECTION_ORDER.length, 14);
    for (const id of SECTION_ORDER) {
      const text = sections[id] ?? "";
      assert.ok(text.trim().length > 40, `empty: ${id}`);
      assert.equal(findDisplayLeaks(text).length, 0, `leaks in ${id}: ${findDisplayLeaks(text)}`);
    }
    // 같은 고유 문단이 두 장에 중복되지 않음 (multi)
    assert.ok(sections.intro.includes("[intro]"));
    assert.ok(sections.letter.includes("[letter]"));
    assert.equal(sections.intro.includes("[letter]"), false);
    assert.equal(sections.letter.includes("[intro]"), false);
    assert.ok(sections.people.includes("[people]"));
    assert.ok(sections.gaewoon.includes("[gaewoon]"));
    assert.equal(sections.people.includes("[gaewoon]"), false);
    assert.ok(sections.answer.includes("[answer]"));
    assert.ok(sections.futureLetters.includes("[futureLetters]"));
    assert.equal(sections.answer.includes("[futureLetters]"), false);
  });
});
