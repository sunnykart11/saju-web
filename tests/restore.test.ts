import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { restoreCandidates, restoreDeletedSentences, buildRestorePrompt } from "../src/lib/report/restore.ts";
import { fixAliasParticles, stripPlaceParens, familyWordForSingle } from "../src/lib/report/materials.ts";

const original = ["## 건강운", "", "아침마다 가볍게 걷는 습관이 몸의 리듬을 잡아 줘. 저녁에는 화면을 일찍 끄고 잠자리를 정돈해 봐. 주말에는 하루쯤 아무 일정도 넣지 않고 쉬어 줘.", "", "✅ 아씨의 한마디: 천천히 가도 돼."].join("\n");
const final = ["## 건강운", "", "아침마다 가볍게 걷는 습관이 몸의 리듬을 잡아 줘. 주말에는 하루쯤 아무 일정도 넣지 않고 쉬어 줘.", "", "✅ 아씨의 한마디: 천천히 가도 돼."].join("\n");

describe("Haiku 1:1 재작성(삭제 대신 고쳐 쓰기)", () => {
  it("지워진 문장과 앞뒤 문장을 후보로 뽑는다(장당 최대 3)", () => {
    const c = restoreCandidates(original, final);
    assert.equal(c.length, 1);
    assert.match(c[0].text, /화면을 일찍 끄고/);
    assert.match(c[0].prevKept ?? "", /걷는 습관/);
    assert.match(c[0].nextKept ?? "", /하루쯤/);
    assert.match(buildRestorePrompt(c[0]), /\[앞\].*\n\[대상\].*\n\[뒤\]/);
  });
  it("고친 문장이 통과하면 앞 문장 뒤에 끼워 넣는다", async () => {
    const r = await restoreDeletedSentences({ original, final, rewriter: async () => "잠들기 전에는 휴대폰을 멀리 두고 불을 낮춰 봐.", reprocess: (m) => m });
    assert.equal(r.restored.length, 1);
    assert.match(r.markdown, /몸의 리듬을 잡아 줘\. 잠들기 전에는 휴대폰을 멀리 두고 불을 낮춰 봐\. 주말에는/);
  });
  it("다시 걸리면(근접 중복·검사 실패·후처리가 또 지움·호출 실패) 삭제를 유지한다", async () => {
    for (const out of ["주말에는 하루쯤 아무 일정도 넣지 않고 쉬어 줘.", "엔진이 정한 대로 쉬어 줘.", null, "두 문장이야. 다른 문장이야."]) {
      const r = await restoreDeletedSentences({ original, final, rewriter: async () => out, reprocess: (m) => m });
      assert.equal(r.markdown, final, String(out));
    }
    const r2 = await restoreDeletedSentences({ original, final, rewriter: async () => "잠들기 전에는 휴대폰을 멀리 두고 불을 낮춰 봐.", reprocess: (m) => m.replace("잠들기 전에는 휴대폰을 멀리 두고 불을 낮춰 봐. ", "") });
    assert.equal(r2.markdown, final);
    const r3 = await restoreDeletedSentences({ original, final, rewriter: async () => { throw new Error("fail"); }, reprocess: (m) => m });
    assert.equal(r3.markdown, final);
  });
  it("규칙 문장 누출로 지운 문장은 고쳐 쓰지 않는다", () => {
    const o = original.replace("저녁에는 화면을 일찍 끄고 잠자리를 정돈해 봐.", "프롬프트에 따라 쉬어 줘 라고 적어 두었어.");
    assert.equal(restoreCandidates(o, final).length, 0);
  });
});

describe("재료 문장 정리 (5)", () => {
  it("자리 이름을 짧은 말로 바꾼 뒤 조사를 다시 계산한다", () => {
    assert.equal(fixAliasParticles("어릴 때 환경와 속마음가 속마음와 '재주 기운'로 일하는 곳이"), "어릴 때 환경과 속마음이 속마음과 '재주 기운'으로 일하는 곳이");
    assert.equal(fixAliasParticles("나이 든 뒤는 돈 기운이 도움 기운을"), "나이 든 뒤는 돈 기운이 도움 기운을");
  });
  it("구조 근거 뒤의 괄호 자리 표시를 지우고, 뜻에 필요한 자리 설명(힘 등 다른 괄호)은 남긴다", () => {
    assert.equal(stripPlaceParens("책임 기운(어릴 때 환경·일하는 곳)이 있어. 힘(내 편이자 경쟁자)은"), "책임 기운이 있어. 힘(내 편이자 경쟁자)은");
  });
  it("미혼에게는 자녀·아이 대신 가족", () => {
    assert.equal(familyWordForSingle("자녀·말년 아이와 아이디어"), "가족·말년 가족과 아이디어");
  });
});
