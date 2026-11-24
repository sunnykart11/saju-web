import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { hasBatchim, nameWithAYa } from "../src/lib/saju/name.ts";

describe("이름 호칭 아/야", () => {
  it("받침 있으면 아, 없으면 야", () => {
    assert.equal(hasBatchim("준"), true);
    assert.equal(hasBatchim("수"), false);
    assert.equal(nameWithAYa("민준"), "민준아");
    assert.equal(nameWithAYa("지수"), "지수야");
    assert.equal(nameWithAYa("서연"), "서연아");
    assert.equal(nameWithAYa("하윤"), "하윤아");
    assert.equal(nameWithAYa("지우"), "지우야");
  });
});
