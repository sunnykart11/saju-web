import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { mockSectionMarkdown } from "../src/lib/ai/mock.ts";
import {
  assembleTocSections,
  findDisplayLeaks,
  findMissingDisplaySections,
  sectionMarker,
  splitJobMarkdown,
  stripDisallowedMarkers,
  stripSectionMarkers,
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

describe("section-split · 13목차 분할", () => {
  it("표식으로 people/gaewoon·answer/letters를 나누고, 첫마디는 단일 장이다", () => {
    const intro = SECTION_JOBS.find((j) => j.jobId === "intro_letter")!;
    assert.deepEqual([...intro.sectionIds], ["intro"]);
    const introParts = splitJobMarkdown(intro, `${sectionMarker("intro")}\n## 혜안아씨의 첫마디\n첫마디 문단.`);
    assert.match(introParts.intro, /첫마디 문단/);
    assert.equal(introParts.intro.includes("<<<SAJU:"), false);

    const md = [
      sectionMarker("people"),
      "## 인간관계",
      "인간관계만의 고유 문단 A.",
      sectionMarker("gaewoon"),
      "## 개운법",
      "개운법만의 고유 문단 B.",
    ].join("\n");
    const job = SECTION_JOBS.find((j) => j.jobId === "people_gaewoon")!;
    const parts = splitJobMarkdown(job, md);
    assert.match(parts.people, /고유 문단 A/);
    assert.match(parts.gaewoon, /고유 문단 B/);
    assert.equal(parts.people.includes("고유 문단 B"), false);
    assert.equal(parts.gaewoon.includes("고유 문단 A"), false);
    assert.equal(parts.people.includes("<<<SAJU:"), false);
  });

  it("표식 없는 multi-section은 제목 폴백만 쓰고 통째 복제하지 않는다", () => {
    const job = SECTION_JOBS.find((j) => j.jobId === "people_gaewoon")!;
    const parts = splitJobMarkdown(job, "## 인간관계\n본문만");
    assert.match(parts.people, /인간관계/);
    assert.equal(parts.gaewoon, "");
    assert.equal(parts.people.includes("개운"), false);
  });

  it("단일 장: 표식이 끝에 있거나 엉뚱해도 본문이 비지 않는다", () => {
    const three = SECTION_JOBS.find((j) => j.jobId === "threeYears")!;
    const money = SECTION_JOBS.find((j) => j.jobId === "money")!;
    const body = "## 복기·신년운\n\n".padEnd(200, "본문 ") + "끝.";
    const atEnd = `${body}\n${sectionMarker("threeYears")}\n`;
    const wrong = `${sectionMarker("intro")}\n${body}`;
    assert.match(splitJobMarkdown(three, atEnd).threeYears, /본문/);
    assert.match(splitJobMarkdown(three, wrong).threeYears, /본문/);
    assert.match(
      splitJobMarkdown(money, `${sectionMarker("money")}\n## 재물운\n재물 본문이야.`).money,
      /재물 본문/,
    );
  });

  it("완료된 장이 화면에 하나라도 안 나오면 missingDisplay에 잡힌다", () => {
    const stored: Record<string, string | undefined> = {
      threeYears: "## 복기·신년운\n본문",
      money: "",
    };
    const assembled = { threeYears: "## 복기·신년운\n본문" };
    const missing = findMissingDisplaySections(stored, assembled);
    assert.ok(!missing.includes("threeYears"));
    // money 저장이 비면 missing이 아님(미완료). 저장은 있는데 조립만 빈 경우:
    const stored2 = { money: "## 재물운\n긴 본문".padEnd(100, "가") };
    const missing2 = findMissingDisplaySections(stored2, {});
    assert.ok(missing2.includes("money"));
  });

  it("mock 11장 → 13목차 모두 비어 있지 않고 중복·작업문구 없음", async () => {
    process.env.MOCK_AI_FAST = "1";
    const chart = computeChart(sampleInput);
    const stored: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      stored[sectionStorageKey(job)] = await mockSectionMarkdown(chart, job);
    }
    const sections = assembleTocSections(stored, chart.yearRoles.main);
    assert.equal(SECTION_ORDER.length, 13);
    for (const id of SECTION_ORDER) {
      const text = sections[id] ?? "";
      assert.ok(text.trim().length > 40, `empty: ${id}`);
      assert.equal(findDisplayLeaks(text).length, 0, `leaks in ${id}: ${findDisplayLeaks(text)}`);
    }
    // 같은 고유 문단이 두 장에 중복되지 않음 (multi)
    assert.ok(sections.intro.includes("[intro]"));
    assert.equal("letter" in sections, false);
    assert.ok(sections.people.includes("[people]"));
    assert.ok(sections.gaewoon.includes("[gaewoon]"));
    assert.equal(sections.people.includes("[gaewoon]"), false);
    assert.ok(sections.answer.includes("[answer]"));
    assert.ok(sections.futureLetters.includes("[futureLetters]"));
    assert.equal(sections.answer.includes("[futureLetters]"), false);

    const missing = findMissingDisplaySections(stored, sections);
    assert.deepEqual(missing, [], `completed but not displayed: ${missing.join(",")}`);
  });

  it("한글 표식(<<<SAJU:사주명식풀이>>>)과 잔여 <<<, >>>를 저장·렌더링 전에 완전히 제거한다", () => {
    const raw = "## 사주명식풀이\n\n<<<SAJU:사주명식풀이>>>\n\n본문이야. <<<이상한표식>>> 끝 >>>";
    const singleStored = stripDisallowedMarkers(raw, ["myeongsik"]);
    assert.equal(singleStored.includes("<<<"), false);
    assert.equal(singleStored.includes(">>>"), false);
    assert.match(singleStored, /본문이야/);

    const multiRaw = [
      "<<<SAJU:people>>>",
      "## 인간관계",
      "<<<SAJU:한글오표식>>>",
      "인간관계 본문",
      "<<<SAJU:gaewoon>>>",
      "## 개운법",
      "개운법 본문",
    ].join("\n");
    const multiStored = stripDisallowedMarkers(multiRaw, ["people", "gaewoon"]);
    assert.ok(multiStored.includes("<<<SAJU:people>>>"));
    assert.ok(multiStored.includes("<<<SAJU:gaewoon>>>"));
    assert.equal(multiStored.includes("한글오표식"), false);

    const rendered = stripSectionMarkers(multiStored);
    assert.equal(/<<<|>>>/.test(rendered), false);
    assert.ok(findDisplayLeaks("<<<SAJU:사주명식풀이>>>").includes("section_marker"));
    assert.ok(findDisplayLeaks("앞 <<< 뒤").includes("section_marker"));
    assert.ok(findDisplayLeaks("앞 >>> 뒤").includes("section_marker"));
  });
});
