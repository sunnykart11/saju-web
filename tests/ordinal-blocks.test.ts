import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findOrdinalGaps, renumberOrdinals } from "../src/lib/report/broken-sentence";

describe("서술형 번호 정리(첫째·첫 번째·하나는)", () => {
  it("'그다음으로 … 두 부류야. 하나는 …'은 건너뜀이 아니다", () => {
    const md = "### 끌리는 사람\n처음 끌리는 사람은 이래. 그다음으로 마음이 가는 사람은 두 부류야. 하나는 친구 같은 사람이야. 다른 하나는 재주가 빛나는 사람이야.";
    assert.equal(findOrdinalGaps(md).length, 0);
  });
  it("둘째부터 시작하거나 건너뛴 목록은 첫째부터 다시 매긴다", () => {
    const md = "### 조언\n첫째, 하나를 정해. 셋째, 쉬어 가.";
    assert.equal(renumberOrdinals(md), "### 조언\n첫째, 하나를 정해. 둘째, 쉬어 가.");
  });
  it("소제목마다 독립적으로 매긴다", () => {
    const md = "### 가\n첫째, 하나. 둘째, 둘.\n\n### 나\n첫째, 셋. 둘째, 넷.";
    assert.equal(findOrdinalGaps(md).length, 0);
    assert.equal(renumberOrdinals(md), md);
  });
  it("'첫 번째' 계열도 건너뜀을 고치고 새 중복이 생기지 않는다", () => {
    const md = "### 가\n첫 번째는 시작이야. 세 번째는 마무리야.";
    const out = renumberOrdinals(md);
    assert.equal(out, "### 가\n첫 번째는 시작이야. 두 번째는 마무리야.");
    assert.equal(renumberOrdinals(out), out);
  });
});
