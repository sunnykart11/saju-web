import assert from "node:assert/strict";
import { describe, it } from "node:test";
import bank from "../src/config/first-words-bank.json" with { type: "json" };
import { auditBankEntry, bridgeOf, introPrefixOf, FIXED_LEAD, type BankFile } from "../src/lib/saju/first-words-bank.ts";
import { STEM_KO, BRANCH_KO } from "../src/lib/saju/analysis/tables.ts";

const yr = { review: 2026, main: 2027 };

describe("첫마디 문장 은행", () => {
  it("60 일주가 모두 있고 점검을 통과한다", () => {
    assert.equal(Object.keys(bank).length, 60);
    for (let n = 0; n < 60; n++) {
      const ilju = `${STEM_KO[n % 10]}${BRANCH_KO[n % 12]}`;
      const e = (bank as BankFile)[ilju];
      assert.ok(e, ilju);
      assert.deepEqual(auditBankEntry(e), [], ilju);
    }
  });
});

describe("노란 다리 문장", () => {
  it("질문이 있으면 '네가 물어본 것'을 짚고, 신년 분야 판정은 말하지 않는다", () => {
    const b = bridgeOf({ concern: "돈", question: "이직해도 될까?", yearRoles: yr });
    assert.match(b, /네가 물어본 것/);
    assert.doesNotMatch(b, /쪽에서 흐름|열리|조심/);
  });
  it("질문이 없으면 고른 고민 분야를 짚는다", () => {
    assert.match(bridgeOf({ concern: "돈", question: null, yearRoles: yr }), /네가 신경 쓰는 돈 문제는 말이야/);
    assert.match(bridgeOf({ concern: "사랑", question: "  ", yearRoles: yr }), /사랑은 말이야/);
  });
  it("결제 후 첫마디 앞부분 = 고정 멘트 + 은행 본문 + 다리", () => {
    const p = introPrefixOf({ ilju: "경진", concern: "방향", question: null, yearRoles: yr });
    assert.ok(p.startsWith(FIXED_LEAD));
    assert.ok(p.endsWith("말이야…"));
  });
});
