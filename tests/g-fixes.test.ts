import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findBodyJargon } from "../src/lib/ai/forbidden-phrases.ts";
import { normalizeMonthLabels, postprocessSection } from "../src/lib/ai/postprocess.ts";
import { dedupeAcrossSections } from "../src/lib/ai/section-split.ts";
import { replaceTermWithJosa } from "../src/lib/ko-particle.ts";

describe("G단계 코드 보정", () => {
  it("replaceTermWithJosa: 바꾼 말의 받침에 맞춰 조사를 고친다", () => {
    assert.equal(replaceTermWithJosa("일간이 강해", "일간", "중심 글자"), "중심 글자가 강해");
    assert.equal(replaceTermWithJosa("원국에 없어", "원국", "타고난 명식"), "타고난 명식에 없어");
    assert.equal(replaceTermWithJosa("원국은 단단해", "원국", "타고난 명식"), "타고난 명식은 단단해");
    assert.equal(replaceTermWithJosa("일간을 보면", "일간", "중심 글자"), "중심 글자를 보면");
    // 조사 뒤에 한글이 이어지면 조사로 보지 않는다
    assert.equal(replaceTermWithJosa("일간이라 단단해", "일간", "중심 글자"), "중심 글자이라 단단해");
  });

  it("normalizeMonthLabels: 기회·귀인·재물·연애 달은 '좋은 달'로, 겹친 '좋은 좋은 달'은 하나로", () => {
    assert.equal(normalizeMonthLabels("재물 달로 잡힌 7월이야. 기회 달과 귀인 달, 연애 달이 와."), "좋은 달로 잡힌 7월이야. 좋은 달과 좋은 달, 좋은 달이 와.");
    assert.equal(normalizeMonthLabels("재물 기운이 가장 좋은 재물 달이야"), "재물 기운이 가장 좋은 좋은 달이야".replace("좋은 좋은", "좋은"));
    assert.equal(normalizeMonthLabels("주의 달과 휴식 달"), "조심할 달과 쉬어 가는 달");
  });

  it("postprocessSection: 근거 줄의 '일간'도 코드가 바꿔 body·evidence 전문어 경고가 남지 않는다", () => {
    const { markdown, styleIssues } = postprocessSection("본문이야.\n📜 근거: 庚(쇠) 일간이 불이 많은 곳에 있어.", 36);
    assert.ok(markdown.includes("중심 글자가"));
    assert.ok(!styleIssues.some((i) => i.match === "일간"));
  });

  it("findBodyJargon: 습관성·상관없다 같은 일상어는 전문어로 보지 않는다", () => {
    assert.deepEqual(findBodyJargon("습관성 지출을 줄여. 상관없는 일이야."), []);
    assert.ok(findBodyJargon("관성이 강해").includes("관성"));
    assert.ok(findBodyJargon("상관이 들어와").includes("상관"));
  });

  it("dedupeAcrossSections: 장 사이 같은 긴 문장은 먼저 나온 장에만 남기고, 편지 여는 문장은 예외", () => {
    const dup = "원칙이 강한 건 좋은데, 의견이 다른 사람까지 적으로 만들진 마.";
    const opener = "2027년 12월 31일의 내가 지금의 나에게 편지를 써.";
    const out = dedupeAcrossSections(
      {
        intro: `## 첫마디\n첫 문장이야. ${dup} 끝이야.`,
        myeongsik: `## 사주명식풀이\n${dup} 다른 문장이야.\n✅ 아씨의 한마디: ${dup}`,
        futureLetters: `## 편지\n${opener}\n${opener}`,
      },
      2027,
    );
    assert.ok(out.intro.includes(dup));
    assert.ok(!out.myeongsik.split("\n")[1].includes("원칙이 강한 건"));
    assert.ok(out.myeongsik.includes("다른 문장이야."));
    assert.ok(out.myeongsik.includes(`✅ 아씨의 한마디: ${dup}`)); // ✅ 줄은 건드리지 않는다
    assert.equal((out.futureLetters.match(/편지를 써/g) ?? []).length, 2);
  });
});
