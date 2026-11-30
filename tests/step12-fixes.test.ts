import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { postprocessSection } from "../src/lib/ai/postprocess.ts";
import { dropPrunedFragments, isolatedParagraphs } from "../src/lib/report/fragments.ts";
import { dayElementWord, fixSameElementWord, stripVagueAgeSentences, VAGUE_AGE_RE, wrongSameElement } from "../src/lib/report/typos.ts";
import { applyTypoFix, buildTypoFixPrompt, isMinorTypoEdit, parseProofIssues } from "../src/lib/ai/proofread.ts";
import { SCORE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";

describe("12차: 조각 문단·같은 기운·대운 어림말·오타 교정", () => {
  const P = "돈은 천천히 쌓여. 월급날마다 일부를 따로 떼어 둬. 충동구매는 하루 미뤄 봐. 가계부는 주말에 정리해.";

  it("문장 삭제로 한두 문장만 남은 문단은 지우고, 원래 짧던 문단은 둔다", () => {
    const before = `${P}\n\n그래서 마음이 편해. 그런데 조심해야 할 달이 있어. 이어서 말하면 괜찮아.\n\n짧은 원래 문단이야.`;
    const after = `${P}\n\n그래서 마음이 편해. 이어서 말하면 괜찮아.\n\n짧은 원래 문단이야.`;
    const out = dropPrunedFragments(before, after);
    assert.equal(out.includes("그래서 마음이 편해"), false);
    assert.ok(out.includes("짧은 원래 문단이야."));
    assert.ok(out.startsWith("돈은 천천히 쌓여."));
    const b2 = "하나야. 둘이야. 셋이야. 넷이야.";
    assert.equal(dropPrunedFragments(b2, "하나야. 둘이야. 셋이야."), "하나야. 둘이야. 셋이야.");
  });

  it("후처리: 균형 설명 문장을 지운 뒤 조각이 된 문단은 통째로 사라진다", () => {
    const md = `${P}\n\n네 사주에는 물 기운이 부족해. 그래서 식히는 게 좋아. 쉬어 가.`;
    const out = postprocessSection(md, 36, { jobId: "money" }).markdown;
    assert.equal(out.includes("식히는 게 좋아"), false);
    assert.ok(out.includes("돈은 천천히 쌓여."));
  });

  it("감사 참고: 한 문장짜리 고립 문단을 찾는다(소제목 바로 아래는 제외)", () => {
    const md = "### 한 줄로 보면\n한 줄이야.\n\n본문 하나야. 본문 둘이야.\n\n고립된 한 문장이야.\n\n✅ 아씨의 한마디: 끝.";
    const found = isolatedParagraphs(md);
    assert.equal(found.length, 1);
    assert.equal(found[0].text, "고립된 한 문장이야.");
  });

  it("일간과 다른 오행을 '같은 X 기운'이라 부르지 않는다", () => {
    const dayWord = dayElementWord("수");
    assert.equal(dayWord, "물");
    assert.equal(fixSameElementWord("📜 근거: 癸 물이 약해 같은 쇠 기운인 庚申이 받쳐 줘.", dayWord), "📜 근거: 癸 물이 약해 쇠 기운인 庚申이 받쳐 줘.");
    assert.equal(fixSameElementWord("같은 물 기운이 도와.", dayWord), "같은 물 기운이 도와.");
    assert.deepEqual(wrongSameElement("같은 쇠 기운과 같은 물 기운", dayWord), ["같은 쇠 기운"]);
    const out = postprocessSection("📜 근거: 癸 물이 약해 같은 쇠 기운인 庚申이 받쳐 줘.", 36, { jobId: "gaewoon", dayElementWord: "물" }).markdown;
    assert.equal(out.includes("같은 쇠"), false);
  });

  it("대운 장의 나이 어림말 문장('어릴 때부터 서른 후반까지')은 지운다", () => {
    assert.ok(VAGUE_AGE_RE.test("너는 어릴 때부터 서른 후반까지 받쳐 주는 손이 붙었어."));
    assert.equal(VAGUE_AGE_RE.test("12~21세 구간이야."), false);
    const out = stripVagueAgeSentences("앞 문장이야. 너는 어릴 때부터 서른 후반까지 받쳐 주는 손이 붙었어. 뒤 문장이야.");
    assert.equal(out.includes("서른 후반"), false);
    assert.ok(out.includes("앞 문장이야.") && out.includes("뒤 문장이야."));
  });

  it("'점수표' 같은 일상 비유는 내부 점수 노출이 아니다", () => {
    const hit = (s: string) => SCORE_LEAK.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.equal(hit("마음속에 점수표를 들고 있어."), false);
    assert.ok(hit("점수가 낮다."));
  });

  it("proofread: 확실한 오타만 1:1로 작게 고친다", () => {
    const issues = parseProofIssues(
      '{"issues":[{"sentence":"2027년 2월과 4월은 조조급하게 판단하기 쉬운 때야.","reason":"글자 중복","kind":"typo"},{"sentence":"어색한 문장이야.","reason":"어색","kind":"awkward"}]}',
      "love",
    );
    assert.deepEqual(issues.map((i) => i.kind), ["typo", "awkward"]);
    assert.ok(buildTypoFixPrompt([{ id: 0, sentence: "조조급하게", reason: "글자 중복" }]).includes("id=0"));
    assert.ok(isMinorTypoEdit("2027년 2월과 4월은 조조급하게 판단하기 쉬운 때야.", "2027년 2월과 4월은 조급하게 판단하기 쉬운 때야."));
    assert.equal(isMinorTypoEdit("2027년 2월은 쉬어.", "2027년 3월은 쉬어."), false);
    assert.equal(isMinorTypoEdit("짧은 문장이야.", "전혀 다른 긴 문장으로 다시 쓴 결과야. 그리고 한 문장 더."), false);
    const r = applyTypoFix("앞이야. 조조급하게 해. 뒤야.", "조조급하게 해.", "조급하게 해.");
    assert.equal(r.markdown, "앞이야. 조급하게 해. 뒤야.");
    assert.equal(r.applied, true);
    assert.equal(applyTypoFix("없어.", "다른 문장.", "x").applied, false);
  });
});
