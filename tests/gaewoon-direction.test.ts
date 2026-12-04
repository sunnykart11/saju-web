import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { lineHasStandaloneTerm } from "../src/lib/report/audit-checks";
import { replaceScoreIdioms } from "../src/lib/ai/code-fixes";

describe("감사 거짓 양성(2026-12-04 사람 판정)", () => {
  it("북동쪽·남서쪽 안의 동쪽·서쪽은 단독 방향이 아니다", () => {
    assert.equal(lineHasStandaloneTerm("방향은 남서쪽이나 북동쪽을 등지지 말고", "동쪽"), false);
    assert.equal(lineHasStandaloneTerm("방향은 남서쪽이나 북동쪽을 등지지 말고", "서쪽"), false);
    assert.equal(lineHasStandaloneTerm("동쪽 창을 열어 둬", "동쪽"), true);
  });
  it("점수를 후하게 주는 편 같은 관용구는 말로 바꾼다", () => {
    assert.ok(!/점수/.test(replaceScoreIdioms("같이 오래 걸을 수 있는 사람에게 점수를 후하게 주는 편이야.")));
  });
});

describe("십신 이름 거짓 양성: '큰 편인 건'", () => {
  it("'돈 기운이 큰 편인 건'의 편인은 십신이 아니다", async () => {
    const { findBodyJargon } = await import("../src/lib/ai/forbidden-phrases");
    assert.equal((findBodyJargon("돈 기운이 이렇게 큰 편인 건 네 바탕이 타고난 것이라 어디서 일하든 따라다녀.") as unknown[]).length, 0);
  });
});
