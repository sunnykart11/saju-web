import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { fixYearAgePairs } from "../src/lib/ai/code-fixes.ts";
import { ensureNoQuestionOpener } from "../src/lib/ai/code-fixes.ts";
import { findOrdinalGaps } from "../src/lib/report/broken-sentence.ts";

// 사람이 읽고 치명을 찾은 5번(60대 남성·미혼 입력·질문 없음)의 원본 생성 결과. 덮어쓰지 않는다(C11).
const dir = "tests/fixtures/d142e33d-original";
const read = (f: string) => fs.readFileSync(`${dir}/${f}`, "utf8");

describe("원본 5번 fixture: 사람이 찾은 문제를 지금 코드가 잡고 고친다", () => {
  it("원본이 그대로 있다(15개 파일)", () => {
    assert.ok(fs.readdirSync(dir).length >= 15);
    assert.match(read("intro_letter.md"), /57살 무렵/, "원본의 어긋난 나이가 그대로 남아 있다");
  });
  it("연도·나이 쌍: 원본의 '2022년, 57살'은 연도 − 출생 연도(1964)인 58살로 고쳐진다", () => {
    const fixed = fixYearAgePairs(read("intro_letter.md"), 1964, 2026, 2027);
    assert.match(fixed, /2022년, 58살 무렵/);
    assert.ok(!/57살 무렵/.test(fixed));
    for (const f of ["love.md", "marriage.md", "health.md", "answer_futureLetters.md"]) {
      const out = fixYearAgePairs(read(f), 1964, 2026, 2027);
      for (const m of out.matchAll(/(20\d{2})년[(,]?\s*(\d{2})살 무렵/g)) assert.equal(Number(m[2]), Number(m[1]) - 1964, `${f}: ${m[0]}`);
    }
  });
  it("번호 건너뜀: 원본 최종 본문(after.md)의 섞인 번호 표지를 감사가 3곳 잡는다", () => {
    assert.ok(findOrdinalGaps(read("after.md")).length >= 3);
  });
  it("질문 없음 첫 문장: 원본 질문 장에는 고른 고민 분야가 없고, 코드가 고쳐 붙인다", () => {
    const fixed = ensureNoQuestionOpener(read("answer_futureLetters.md"), "방향");
    assert.match(fixed, /방향/);
  });
});
