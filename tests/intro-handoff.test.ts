import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isHandoffSentence } from "../src/lib/report/intro";

describe("첫마디 마지막 문장(다음 장으로 넘기는 말)", () => {
  it("긴 넘김 문장도 넘김으로 본다(7번 사례)", () => {
    assert.equal(isHandoffSentence("이제 네가 왜 이런 사람인지, 명식 안에서 어떤 글자들이 서로 당기고 부딪히는지를 하나씩 풀어 볼게."), true);
    assert.equal(isHandoffSentence("이제 네 사주를 하나씩 풀어 볼게."), true);
  });
  it("넘김이 아닌 문장은 그대로 아니다", () => {
    assert.equal(isHandoffSentence("너는 끝까지 해내는 사람이야."), false);
  });
});
