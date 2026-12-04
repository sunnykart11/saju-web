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
