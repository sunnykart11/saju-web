import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { inventedQuestionQuote } from "../src/lib/ai/code-fixes";

describe("질문 지어내기 판정(고객에게 질문을 갖다 붙인 것만)", () => {
  it("제3자의 말 장면은 지어낸 질문이 아니다", () => {
    assert.equal(inventedQuestionQuote('나중에 "이거 정리해 둔 사람 누구였지?" 하고 찾게 되는 사람, 그게 너야.'), null);
  });
  it("고객이 물었다고 쓰거나 인용문만 있는 문장은 잡는다", () => {
    assert.ok(inventedQuestionQuote('네가 "지금부터 내 힘을 어디에 실어야 하나"라고 물었지.'));
    assert.ok(inventedQuestionQuote('"지금부터 내 힘을 어디에 실어야 하나?"'));
    assert.ok(inventedQuestionQuote('질문은 "언제쯤 돈을 크게 벌 수 있을까"였어.'));
  });
});
