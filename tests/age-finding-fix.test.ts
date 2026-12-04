import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { dropAgePhrase, fixAgeFindings } from "../src/lib/report/finding-fixes";

describe("나이 불일치는 코드가 그 문장만 고친다", () => {
  it("연도 없는 나이는 확인할 수 없으니 표현만 뺀다", () => {
    assert.equal(dropAgePhrase("22세 때 이미 배웠던 그 감각을 다시 꺼내 쓴 해였어.", 22), "이미 배웠던 그 감각을 다시 꺼내 쓴 해였어.");
    assert.equal(dropAgePhrase("흔들리는 환경 속에서도 22세 때 이미 배웠던 감각이 남아 있어.", 22), "흔들리는 환경 속에서도 이미 배웠던 감각이 남아 있어.");
  });
  it("연도가 있는 나이는 코드 나이로 바꾼다", () => {
    const s = "2022년에 57살이 되던 해는 흔들렸어.";
    const md = `앞 문장이야. ${s}`;
    const out = fixAgeFindings(md, [{ sev: "F", code: "나이 불일치", section: "answer", line: 1, snippet: s, note: "2022년의 코드 나이는 60살(문장의 57)" }]);
    assert.equal(out, "앞 문장이야. 2022년에 60살이 되던 해는 흔들렸어.");
  });
  it("관계없는 감사 항목은 건드리지 않는다", () => {
    const md = "그대로 둬.";
    assert.equal(fixAgeFindings(md, [{ sev: "F", code: "중복 문장", section: "x", line: 1, snippet: "그대로 둬." }]), md);
  });
});
