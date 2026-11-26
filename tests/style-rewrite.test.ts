import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { deduplicateSentences, inspectSectionIssues } from "../src/lib/ai/postprocess.ts";
import {
  applySentenceRewrites,
  buildStyleRewriteUserPrompt,
  collectCorrectableSentences,
  isAcceptableRewrite,
  parseStyleRewriteResponse,
  sentenceHasCorrectableIssue,
} from "../src/lib/ai/style-rewrite.ts";

describe("style-rewrite", () => {
  it("순수 간지 한자만 있는 근거 줄·제목은 교정 후보에서 빼고, 일간·십신·신살 근거 줄과 본문 위반 문장을 고른다 (element_hanja는 코드 치환이라 교정 제외)", () => {
    const md = [
      "## 재물운",
      "작년에 상관이 세게 들어왔을 거야.",
      "지금은 흐름이 잔잔해.",
      "",
      "📜 근거: 일주 庚辰, 월지 辛巳의 흐름",
      "📜 근거: 일간 庚辰, 월지 辛巳 겁재가 겹침",
      "📜 근거: 화개 기운이 있어",
      "📜 근거: 庚(쇠)과 巳(불)이 겹침",
    ].join("\n");
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 3);
    assert.match(sentences[0].text, /상관/);
    assert.equal(sentences[0].next, "지금은 흐름이 잔잔해.");
    assert.equal(sentences[1].isEvidence, true);
    assert.match(sentences[1].text, /겁재/);
    assert.equal(sentences[2].isEvidence, true);
    assert.match(sentences[2].text, /화개/);
    assert.ok(!sentences.some((s) => s.text.includes("일주 庚辰, 월지 辛巳의 흐름")));
    assert.ok(!sentences.some((s) => s.text.includes("庚(쇠)")));

    // 근거 줄 교정: 간지 한자(庚辰, 辛巳)는 유지하고 일간·십신만 쉬운 말로 바꾸면 통과
    assert.equal(
      isAcceptableRewrite(
        "📜 근거: 일간 庚辰, 월지 辛巳 겁재가 겹침",
        "📜 근거: 타고난 庚辰과 월지 辛巳의 같은 쇠 기운이 겹침",
        "",
      ),
      true,
    );
    // 근거 줄에 십신이 남으면 거부
    assert.equal(
      isAcceptableRewrite(
        "📜 근거: 일간 庚辰, 월지 辛巳 겁재가 겹침",
        "📜 근거: 타고난 庚辰, 월지 辛巳 겁재가 겹침",
        "",
      ),
      false,
    );

    // 회귀(order 85616d57 마지막 말 L888): 교정기가 앞 문장(prev)을 그대로 복사(甲申→갑신)하면 거부
    const prev =
      "2017년 8월 31일에 27세 대운이 甲申으로 들어왔고, 그때부터 이어진 10년이 이제 끝을 향해 가고 있어.";
    const before = "그 10년 동안 하고 싶은 말을 삼킨 날도, 맞서다 지친 날도 있었을 거야.";
    const copiedPrev =
      "2017년 8월 31일에 27세 대운이 갑신으로 들어왔고, 그때부터 이어진 10년이 이제 끝을 향해 가고 있어.";
    assert.equal(isAcceptableRewrite(before, copiedPrev, "", prev), false);
  });

  it("내부 장 이름·신살·주의 달 충돌(month_conflict) 문장도 교정 후보에 포함한다", () => {
    const md = [
      "자세한 이야기는 질문 답 장에서 이어서 볼게.",
      "화개 기운이 강해서 혼자 생각할 시간이 많아.",
      "차선은 6~7월로 잡으면 좋아.",
    ].join("\n");
    const sentences = collectCorrectableSentences(md, { cautionYms: ["2027-06"] });
    assert.equal(sentences.length, 3);
    assert.match(sentences[0].text, /질문 답 장/);
    assert.match(sentences[1].text, /화개/);
    assert.match(sentences[2].text, /6~7월/);
  });

  it("프롬프트에 규칙·앞뒤 문맥이 들어간다", () => {
    const sentences = collectCorrectableSentences(
      "작년은 달궈지는 한 해였을 거야. 지금은 잔잔해.",
    );
    assert.equal(sentences.length, 1);
    const prompt = buildStyleRewriteUserPrompt(sentences);
    assert.match(prompt, /였을 수 있어/);
    assert.match(prompt, /할 필요가 있는 달이야/);
    assert.match(prompt, /하는 편이 좋은 달이야/);
    assert.match(prompt, /앞:/);
    assert.match(prompt, /뒤:/);
    assert.match(prompt, /대상:/);
    assert.match(prompt, /지금은 잔잔해/);
  });

  it("JSON 응답을 적용하고 재검사하면 경고가 줄어든다", () => {
    const md = "작년은 달궈지는 한 해였을 거야.\n3월에 이직할 거야.";
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 2);
    const raw = JSON.stringify({
      fixes: [
        { id: 0, text: "작년은 달궈지는 한 해였을 수 있어." },
        { id: 1, text: "3월에 이직하기 좋은 흐름이 강해." },
      ],
    });
    const fixes = parseStyleRewriteResponse(
      raw,
      sentences.map((s) => s.id),
    );
    const { markdown, rewrites } = applySentenceRewrites(md, sentences, fixes);
    assert.equal(rewrites.length, 2);
    assert.equal(inspectSectionIssues(markdown).length, 0);
    assert.ok(!sentenceHasCorrectableIssue(markdown.split("\n")[0]));
  });

  it("코드펜스·잡문이 있어도 JSON을 파싱한다", () => {
    const map = parseStyleRewriteResponse(
      '여기 JSON:\n```json\n{"fixes":[{"id":1,"text":"고친 문장이야."}]}\n```\n끝',
      [1],
    );
    assert.equal(map.get(1), "고친 문장이야.");
  });

  it("문장이 늘거나 다음 문장을 끌어오면 교정을 버린다", () => {
    const before = "시련이 유독 많았을 거야.";
    const badDup = "시련이 유독 많았을 수도 있어. 시련이 유독 많았을 거야.";
    const next = "그래도 너는 버텼어.";
    assert.equal(isAcceptableRewrite(before, badDup, next), false);
    assert.equal(
      isAcceptableRewrite(before, "시련이 유독 많았을 수도 있어. 그래도 너는 버텼어.", next),
      false,
    );
    assert.equal(isAcceptableRewrite(before, "시련이 유독 많았을 수도 있어.", next), true);

    const md = before;
    const sentences = collectCorrectableSentences(md);
    const { rewrites } = applySentenceRewrites(
      md,
      sentences,
      new Map([[0, badDup]]),
    );
    assert.equal(rewrites.length, 0);
  });

  it("마크다운 서식을 깨거나 새 단정·금지 용어가 남으면 원문 유지", () => {
    const bold = "**상관이 세게 들어왔어.**";
    assert.equal(isAcceptableRewrite(bold, "상관이 세게 들어왔어.", ""), false);
    assert.equal(
      isAcceptableRewrite(bold, "**표현력이 세게 들어왔어.**", ""),
      true,
    );
    assert.equal(
      isAcceptableRewrite("3월 흐름이 잔잔해.", "3월에 기회가 오는 달이야.", ""),
      false,
    );
    assert.equal(
      isAcceptableRewrite("상관이 세게 들어왔어.", "식신이 세게 들어왔어.", ""),
      false,
    );
    const md = "4월에 날짜를 잡아. 4월에 날짜를 잡아.";
    const sentences = collectCorrectableSentences("상관이 세게 들어왔어.");
    const { markdown, rewrites } = applySentenceRewrites(
      "상관이 세게 들어왔어.",
      sentences,
      new Map([[0, "식신이 세게 들어왔어."]]),
    );
    assert.equal(rewrites.length, 0);
    assert.equal(markdown, "상관이 세게 들어왔어.");
    assert.ok(md.includes("4월에 날짜를 잡아."));
  });

  it("뒤 문장과 같은 설명을 반복하면 버린다", () => {
    const before = "아직 늦지 않았을 거야.";
    const next = "아직 늦지 않았어. 지금 움직여.";
    assert.equal(
      isAcceptableRewrite(before, "아직 늦지 않았어.", next),
      false,
    );
  });

  it("확대된 교정 대상(internal_name·d_day·meta_rule·일간·definitive_review)을 수집하고 meta_rule은 통째 삭제 허용", () => {
    const md = [
      "너는 경금 일간이라 단단해.",
      "미리보기의 D-278은 이날을 가리켰어.",
      "CORE 기준으로 이직이 좋아.",
      "달별 흐름을 보자. 지나간 달은 회고로, 앞으로 올 달은 흐름으로 읽어 줘.",
      "집에 오면 지치는 날이 있었을 거야.",
    ].join("\n");
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 5);
    assert.equal(isAcceptableRewrite("지나간 달은 회고로 읽어 줘.", "", ""), true);
    assert.equal(isAcceptableRewrite("너는 경금 일간이라 단단해.", "", ""), false);

    const raw = JSON.stringify({
      fixes: [
        { id: 0, text: "너는 타고난 경금 기운이라 단단해." },
        { id: 1, text: "2027년 8월 31일에 큰 물길이 바뀌어." },
        { id: 2, text: "흐름상 이직을 준비하기 좋아." },
        { id: 3, text: "" },
        { id: 4, text: "집에 오면 지치는 날이 있었을 수 있어." },
      ],
    });
    const fixes = parseStyleRewriteResponse(
      raw,
      sentences.map((s) => s.id),
    );
    const { markdown, rewrites } = applySentenceRewrites(md, sentences, fixes);
    assert.equal(rewrites.length, 5);
    assert.equal(markdown.includes("읽어 줘"), false);
    assert.ok(markdown.includes("달별 흐름을 보자."));
    assert.equal(inspectSectionIssues(markdown).length, 0);
  });

  it("모델이 id 순서를 바꿔 돌려주거나 개수가 다르면 원문을 유지한다", () => {
    const md = "작년은 달궈지는 한 해였을 거야.\n17세 무렵 흔들렸을 거야.";
    const sentences = collectCorrectableSentences(md);
    assert.equal(sentences.length, 2);
    const ids = sentences.map((s) => s.id); // [0, 1]

    // 1) 순서를 바꿔 돌려준 경우 ([1, 0]) → 원문 유지
    const swappedRaw = JSON.stringify({
      fixes: [
        { id: 1, text: "17세 무렵 흔들렸을 수 있어." },
        { id: 0, text: "작년은 달궈지는 한 해였을 수 있어." },
      ],
    });
    const swappedFixes = parseStyleRewriteResponse(swappedRaw, ids);
    assert.equal(swappedFixes.size, 0);
    const swappedRes = applySentenceRewrites(md, sentences, swappedFixes);
    assert.equal(swappedRes.rewrites.length, 0);
    assert.equal(swappedRes.markdown, md);

    // 2) 개수가 부족한 경우 (1개만 반환) → 원문 유지
    const missingRaw = JSON.stringify({
      fixes: [{ id: 0, text: "작년은 달궈지는 한 해였을 수 있어." }],
    });
    const missingFixes = parseStyleRewriteResponse(missingRaw, ids);
    assert.equal(missingFixes.size, 0);
    assert.equal(applySentenceRewrites(md, sentences, missingFixes).markdown, md);

    // 3) 개수가 초과한 경우 (3개 반환) → 원문 유지
    const extraRaw = JSON.stringify({
      fixes: [
        { id: 0, text: "작년은 달궈지는 한 해였을 수 있어." },
        { id: 1, text: "17세 무렵 흔들렸을 수 있어." },
        { id: 2, text: "맥락 없는 추가 문장이야." },
      ],
    });
    const extraFixes = parseStyleRewriteResponse(extraRaw, ids);
    assert.equal(extraFixes.size, 0);
    assert.equal(applySentenceRewrites(md, sentences, extraFixes).markdown, md);
  });

  it("교정 후 같은 문장이 2번 이상 나오면 duplicate_sentence 경고를 내고 중복을 지운다", () => {
    const dupMd = [
      "2027년 8월 31일에 큰 물길이 한 번 크게 바뀌어.",
      "이 시기에는 준비한 만큼 자리가 잡혀.",
      "2027년 8월 31일에 큰 물길이 한 번 크게 바뀌어.",
    ].join("\n");
    const preIssues = inspectSectionIssues(dupMd);
    assert.ok(preIssues.some((i) => i.kind === "duplicate_sentence"));

    const { markdown, removed } = deduplicateSentences(dupMd);
    assert.equal(removed.length, 1);
    assert.equal(removed[0].kind, "duplicate_sentence");
    assert.equal(
      markdown.split("2027년 8월 31일에 큰 물길이 한 번 크게 바뀌어.").length - 1,
      1,
    );
    assert.equal(inspectSectionIssues(markdown).some((i) => i.kind === "duplicate_sentence"), false);
  });
});

