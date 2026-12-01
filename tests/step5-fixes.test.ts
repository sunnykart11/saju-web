import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { postprocessSection, replaceRelativeYears } from "../src/lib/ai/postprocess.ts";
import { assembleTocSections, stripBalanceForJob, stripEvidenceForJob, stripEvidenceLines } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { SECTION_ORDER } from "../src/lib/saju/preview.ts";
import { isBalanceSentence } from "../src/lib/report/audit-checks.ts";
import { formatBriefForPrompt, NO_EVIDENCE_SECTION_IDS, SECTION_BRIEFS } from "../src/lib/report/briefs.ts";

// 결제일 2026-11-18 → 복기 2026 / 신년 2027
const asOf = "2026-11-18T03:00:00.000Z";

describe("상대 연도 치환이 같은 연도를 겹쳐 쓰지 않는다", () => {
  it("연도가 이미 옆에 있으면 상대 표현만 지운다", () => {
    assert.equal(replaceRelativeYears("내년인 2027년은 중요해.", asOf), "2027년은 중요해.");
    assert.equal(replaceRelativeYears("올해(2026년)는 길었어.", asOf), "2026년은 길었어.");
    assert.equal(replaceRelativeYears("2027년(내년)은 달라.", asOf), "2027년은 달라.");
    assert.equal(replaceRelativeYears("2027년인 내년은 달라.", asOf), "2027년은 달라.");
    assert.equal(replaceRelativeYears("내년 2027년이 열려.", asOf), "2027년이 열려.");
  });

  it("결과에 '같은 연도 연속' 패턴이 남지 않는다", () => {
    const samples = [
      "내년인 2027년은 좋아. 올해(2026년)도 있었고 2027년인 내년에 움직여.",
      "작년 2025년과 올해 2026년, 내년 2027년.",
      "2026년(올해)를 돌아보면, 내년에는 달라.",
    ];
    for (const s of samples) {
      const out = replaceRelativeYears(s, asOf);
      assert.equal(/(\d{4})년(?:은|는|이|가|의|인|이란|이라는)?\s*\(?\s*\1년/.test(out), false, out);
    }
  });

  it("연도가 옆에 없는 상대 표현은 지금처럼 연도로 바꾼다", () => {
    assert.equal(replaceRelativeYears("올해는 쉬고 내년에 움직여.", asOf), "2026년은 쉬고 2027년에 움직여.");
  });
});

describe("근거 줄을 쓰지 않는 장", () => {
  it("stripEvidenceLines: 근거 줄과 줄 중간의 근거만 지운다", () => {
    const md = "### 소제목\n본문 한 줄.\n📜 근거: 庚辰월\n✅ 아씨의 한마디: 쉬어 가.\n뒤에 붙은 줄 📜 근거: 甲辰";
    const out = stripEvidenceLines(md);
    assert.equal(out.includes("📜"), false);
    assert.ok(out.includes("본문 한 줄."));
    assert.ok(out.includes("✅ 아씨의 한마디"));
    assert.ok(out.includes("뒤에 붙은 줄"));
  });

  it("후처리가 재물·직업·연애·결혼·건강 장의 근거 줄을 지운다", () => {
    for (const jobId of ["money", "career", "love", "marriage", "health"]) {
      const { markdown } = postprocessSection("본문이야.\n📜 근거: 庚辰월, 재물 기운\n✅ 아씨의 한마디: 천천히 가.", 36, { jobId });
      assert.equal(markdown.includes("📜"), false, jobId);
      assert.ok(markdown.includes("✅"), jobId);
    }
  });

  it("후처리가 명식·대운·개운법 장의 근거 줄은 유지한다", () => {
    for (const jobId of ["myeongsik", "daewoon"]) {
      const { markdown } = postprocessSection("본문이야.\n📜 근거: 庚辰월", 36, { jobId });
      assert.ok(markdown.includes("📜 근거"), jobId);
    }
  });

  it("인간관계·개운법 한 잡: 인간관계 구간만 근거 줄을 지운다", () => {
    const md = [
      "<<<SAJU:people>>>",
      "## 인간관계",
      "관계 본문.",
      "📜 근거: 甲辰",
      "<<<SAJU:gaewoon>>>",
      "## 개운법",
      "개운 본문.",
      "📜 근거: 乙巳",
    ].join("\n");
    const out = stripEvidenceForJob(md, ["people", "gaewoon"]);
    assert.equal(out.includes("甲辰"), false);
    assert.ok(out.includes("📜 근거: 乙巳"));
  });

  it("조립 단계가 저장본에 근거 줄이 남아 있어도 해당 장에서 지운다", () => {
    const stored = {
      money: "## 재물운\n본문\n📜 근거: 庚辰월",
      myeongsik: "## 사주명식풀이\n본문\n📜 근거: 庚辰월",
      people_gaewoon: "<<<SAJU:people>>>\n## 인간관계\n관계\n📜 근거: 甲辰\n<<<SAJU:gaewoon>>>\n## 개운법\n개운\n📜 근거: 乙巳",
    };
    const s = assembleTocSections(stored, 2027);
    assert.equal(s.money.includes("📜"), false);
    assert.equal(s.people.includes("📜"), false);
    assert.ok(s.myeongsik.includes("📜"));
    assert.ok(s.gaewoon.includes("📜"));
  });

  it("브리프가 근거 줄 금지를 프롬프트에 넣는다", () => {
    for (const id of ["money", "career", "love", "marriage", "health", "people_gaewoon"]) {
      assert.match(formatBriefForPrompt(id), /📜 근거 줄을 쓰지 마라/);
    }
    assert.equal(/📜 근거 줄을 쓰지 마라/.test(formatBriefForPrompt("myeongsik")), false);
    for (const id of NO_EVIDENCE_SECTION_IDS) assert.ok(SECTION_ORDER.includes(id as never));
  });
});

describe("오행 균형·약점은 사주명식풀이 전담", () => {
  it("isBalanceSentence: 균형 설명을 찾고 일반 조언은 통과시킨다", () => {
    assert.equal(isBalanceSentence("네 명식에는 쇠·불 기운이 많고 물이 없어."), true);
    assert.equal(isBalanceSentence("타고난 사주에 물 기운이 부족해서 마음이 건조해지기 쉬워."), true);
    assert.equal(isBalanceSentence("쇠 기운과 불 기운이 부딪히며 많이 흔들려."), true);
    assert.equal(isBalanceSentence("2027년은 불 기운이 강한 해야."), false);
    assert.equal(isBalanceSentence("물건이 많아서 정리가 필요해."), false);
    assert.equal(isBalanceSentence("물 기운을 채우면 좋아."), true);
    assert.equal(isBalanceSentence("재물 기운이 들어오는 달이야."), false);
  });

  it("myeongsik 외 모든 브리프에 전담 안내가 들어가고, 개운법은 한 문장만 허용한다", () => {
    for (const id of Object.keys(SECTION_BRIEFS).filter((k) => k !== "myeongsik")) {
      const t = formatBriefForPrompt(id);
      assert.match(t, /사주명식풀이/);
    }
    assert.match(formatBriefForPrompt("people_gaewoon"), /딱 한 문장/);
    assert.match(formatBriefForPrompt("money"), /아예 쓰지 말고/);
    assert.match(formatBriefForPrompt("myeongsik"), /전담한다/);
  });
});

describe("연애운과 결혼·가정운 주제 분리", () => {
  it("브리프 주제가 겹치지 않고 서로를 다른 장 담당으로 적는다", () => {
    const love = SECTION_BRIEFS.love;
    const marriage = SECTION_BRIEFS.marriage;
    assert.deepEqual(love.topics.slice(0, 4), ["끌리는 사람", "만나는 방식", "연애할 때의 패턴", "인연이 들어오는 시기"]);
    assert.deepEqual(marriage.topics.slice(0, 6), ["배우자 상", "결혼 상대를 만나기 쉬운 해", "결혼으로 이어지기 쉬운 해", "결혼 후 생활", "자녀", "가족 관계와 집·살림"]);
    for (const t of love.topics.filter((x) => x !== "지금 할 일")) assert.equal(marriage.topics.includes(t), false, t);
    assert.ok(love.otherChapterTopics.some((t) => t.includes("'결혼·가정운'")));
    assert.ok(marriage.otherChapterTopics.some((t) => t.includes("'연애운'")));
  });
});

describe("마지막 말 장 삭제", () => {
  it("목차·잡·브리프 어디에도 letter가 없고 편지가 마지막이다", () => {
    assert.equal((SECTION_ORDER as readonly string[]).includes("letter"), false);
    assert.equal(SECTION_ORDER[SECTION_ORDER.length - 1], "futureLetters");
    assert.equal(SECTION_ORDER.length, 13);
    assert.equal(SECTION_JOBS.some((j) => j.sectionIds.includes("letter")), false);
    assert.equal(SECTION_JOBS.length, 11);
    for (const b of Object.values(SECTION_BRIEFS)) {
      assert.equal(JSON.stringify(b).includes("마지막 말"), false, b.jobId);
    }
  });
});

describe("균형 설명 문장 코드 제거", () => {
  const body = "관계 본문이야. 네 사주는 열을 식혀 줄 물 기운을 채워야 균형이 잡히는 쪽이야. 천천히 가 봐.\n✅ 아씨의 한마디: 쉬어 가.";
  it("담당이 아닌 장은 균형 설명 문장을 지우고 나머지는 남긴다", () => {
    const { markdown } = postprocessSection(body, 36, { jobId: "money" });
    assert.equal(markdown.includes("균형이 잡히는"), false);
    assert.ok(markdown.includes("관계 본문이야."));
    assert.ok(markdown.includes("천천히 가 봐."));
    assert.ok(markdown.includes("✅"));
  });

  it("사주명식풀이는 그대로 둔다", () => {
    const { markdown } = postprocessSection(body, 36, { jobId: "myeongsik" });
    assert.ok(markdown.includes("균형이 잡히는"));
  });

  it("개운법은 첫 문장만 남기고 인간관계는 모두 지운다", () => {
    const md = [
      "<<<SAJU:people>>>",
      "## 인간관계",
      "네 사주에는 물 기운이 부족해. 사람 얘기야.",
      "<<<SAJU:gaewoon>>>",
      "## 개운법",
      "네 사주에는 물 기운이 부족해서 채우는 게 좋아. 또 네 명식에 쇠 기운이 많아. 색은 검정이야.",
    ].join("\n");
    const out = stripBalanceForJob(md, ["people", "gaewoon"]);
    const [people, gaewoon] = out.split("<<<SAJU:gaewoon>>>");
    assert.equal(people.includes("부족해"), false);
    assert.ok(people.includes("사람 얘기야."));
    assert.ok(gaewoon.includes("물 기운이 부족해서"));
    assert.equal(gaewoon.includes("쇠 기운이 많아"), false);
    assert.ok(gaewoon.includes("색은 검정이야."));
  });
});
