import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { findOrdinalGaps, renumberOrdinals } from "../src/lib/report/broken-sentence";

// 실제 배치(6·8번)에서 번호 정리를 빠져나간 세 사례. 원인: "첫 번째로"·"첫째로"·"네 첫째 강점은"이 번호 표지로 세어지지 않았다.
describe("번호 중복이 정리를 빠져나가던 사례", () => {
  it("6번 재물운: 첫 번째로 새는 길은 → 첫 번째는", () => {
    const md = "### 돈이 새는 길\n첫 번째로 새는 길은 욕심이 아니라 기회를 다 받는 데서 생겨.\n\n첫 번째는 챙길 게 많은 탓에 생기는 작은 지출이야.\n\n두 번째는 기준 없는 인정이야.";
    assert.equal(findOrdinalGaps(md).length, 1);
    const out = renumberOrdinals(md);
    assert.equal(findOrdinalGaps(out).length, 0);
    assert.ok(out.includes("두 번째는 챙길 게"));
    assert.ok(out.includes("세 번째는 기준"));
  });
  it("8번 강점: 네 첫째 강점은 → 첫째는 → 둘째는", () => {
    const md = "### 강점\n네 첫째 강점은 반듯함이야. 약속을 지켜.\n\n첫째는 흔들리지 않는 중심이야.\n\n둘째는 도움을 끌어당기는 힘이야.";
    assert.equal(findOrdinalGaps(md).length, 1);
    const out = renumberOrdinals(md);
    assert.equal(findOrdinalGaps(out).length, 0);
    assert.ok(out.includes("네 첫째 강점은"));
    assert.ok(out.includes("둘째는 흔들리지"));
    assert.ok(out.includes("셋째는 도움"));
  });
  it("8번 돈이 새는 길: 첫째로 → 첫째는 → 둘째는", () => {
    const md = "### 돈이 새는 길\n첫째로 새는 곳은 크게 벌리는 일이야.\n\n첫째는 기준 없는 인정이야.\n\n둘째는 가계부를 안 보는 밤이야.";
    assert.equal(findOrdinalGaps(md).length, 1);
    const out = renumberOrdinals(md);
    assert.equal(findOrdinalGaps(out).length, 0);
    assert.ok(out.includes("둘째는 기준"));
    assert.ok(out.includes("셋째는 가계부"));
  });
  it("순위 말('두 번째로 알맞은 달')은 여전히 번호가 아니다", () => {
    const md = "### 달\n두 번째로 알맞은 달은 3월이야. 첫 번째 달을 놓쳤다면 이 달에 해.";
    assert.equal(findOrdinalGaps(md).length, 0);
  });
});

describe("거짓 양성 정리", () => {
  it("첫째·둘째·셋째 목록 뒤의 '하나는'은 새 번호가 아니다", () => {
    const md = "### 첫마디\n첫째는 묵직함이야. 둘째는 큰 판이야. 셋째는 책임이야. 하나는 꼭 기억해 둬.";
    assert.equal(findOrdinalGaps(md).length, 0);
  });
});
