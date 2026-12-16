import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeErrorCode, trackCtaClick } from "../src/lib/analytics-events.ts";

describe("safeErrorCode", () => {
  it("토스 오류 코드 형태는 그대로", () => {
    assert.equal(safeErrorCode("PAY_PROCESS_CANCELED"), "PAY_PROCESS_CANCELED");
    assert.equal(safeErrorCode("USER_CANCEL"), "USER_CANCEL");
    assert.equal(safeErrorCode("toss"), "toss");
  });
  it("코드 형태가 아니면 UNKNOWN(문장·이메일·빈 값 등이 속성으로 새지 않게)", () => {
    assert.equal(safeErrorCode("a@b.com"), "UNKNOWN");
    assert.equal(safeErrorCode("카드 거절"), "UNKNOWN");
    assert.equal(safeErrorCode(""), "UNKNOWN");
    assert.equal(safeErrorCode(undefined), "UNKNOWN");
    assert.equal(safeErrorCode("X".repeat(65)), "UNKNOWN");
  });
});

describe("cta_click", () => {
  it("세션당 한 번만, 속성 없이 보낸다", () => {
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { va: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackCtaClick();
      trackCtaClick();
      assert.deepEqual(sent, [["event", { name: "cta_click", options: undefined }]]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
  });
});
