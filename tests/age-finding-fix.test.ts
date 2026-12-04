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

describe("문장 수리는 이웃 문장과 같은 문장을 만들지 않는다(10번 사례)", () => {
  it("다시 쓴 문장이 앞 문장과 거의 같으면 적용하지 않는다", async () => {
    const { applyRepairs } = await import("../src/lib/report/sentence-repair");
    const a = "일에서 변동이 생긴 해에 큰 결정을 얹으면 흔들림이 두 배가 돼.";
    const sent = "대신 2028년은 사람 쪽이 두드러지는 해라서 도움받을 일이 늘어.";
    const md = `돈이나 결혼 같은 큰 결정은 지키는 쪽이 맞아. ${a} ${sent} 그러니까 틀을 잡아 둬.`;
    const t = { id: 1, line: 1, code: "배정 밖 미래 연도", sentence: sent, before: a, after: "그러니까 틀을 잡아 둬.", fact: "" };
    const same = applyRepairs(md, [t], new Map([[1, a]]));
    assert.equal(same.applied, 0);
    assert.equal(same.markdown, md);
    const ok = applyRepairs(md, [t], new Map([[1, "사람 쪽에서 도움받을 일이 서서히 늘어나는 흐름이야."]]));
    assert.equal(ok.applied, 1);
  });
});
