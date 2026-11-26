import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  deduplicateSentences,
  inspectSectionIssues,
  limitNameVocative,
  postprocessSection,
  splitEvidenceLines,
  splitInlineEvidence,
  stripInternalNames,
  stripMetaRuleSentences,
} from "../src/lib/ai/postprocess.ts";

describe("postprocessSection — 문장 규칙 검사(경고만)", () => {
  it("근거 줄은 검사에서 빼고 본문의 십신·한자 오행을 잡는다", () => {
    const raw = [
      "본문에 巳火가 들어와 상관으로 흔들릴 수 있어.",
      "",
      "📜 근거: 일간 丙火, 월지 子水 정관, 巳火",
      "",
      "✅ 아씨의 한마디: 천천히.",
    ].join("\n");
    const { body, evidence } = splitEvidenceLines(raw);
    assert.match(evidence[0] ?? "", /巳火/);
    assert.equal(body.includes("📜"), false);
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "element_hanja" && i.match === "巳火"));
    assert.ok(issues.some((i) => i.kind === "body_jargon" && i.match === "상관"));
    // 자동 수정하지 않음
    const { markdown, styleIssues } = postprocessSection(raw, 30);
    assert.match(markdown, /巳火/);
    assert.ok(styleIssues.length >= 2);
  });

  it("점수 노출·복기/미래 단정을 잡는다", () => {
    const raw = "작년은 달궈지는 한 해였을 거야. 3월에 이직할 거야. 점수 1.";
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "definitive_review"));
    assert.ok(issues.some((i) => i.kind === "definitive_future"));
    assert.ok(issues.some((i) => i.kind === "score_leak"));
    const { markdown } = postprocessSection(raw, 30);
    assert.match(markdown, /였을 거야/);
    assert.match(markdown, /할 거야/);
  });

  it("나이 치환과 기존 금지는 여전히 고친다", () => {
    const { markdown } = postprocessSection("썸이 오고 반드시 일어난다", 45);
    assert.match(markdown, /인연/);
    assert.match(markdown, /가능성이 크다/);
  });

  it("점수만 보면·점수로 치면도 점수 누출로 잡는다", () => {
    for (const phrase of ["점수만 보면", "점수로 치면", "점수가 낮다"] as const) {
      const issues = inspectSectionIssues(`${phrase} 괜찮아.`);
      assert.ok(issues.some((i) => i.kind === "score_leak" && i.match.includes("점수")), phrase);
    }
  });

  it("내부 필드명·기회 태그를 잡는다", () => {
    const raw = "elementCount를 보면 CHART와 CoreInsight, 기회 태그가 보여.";
    const issues = inspectSectionIssues(raw);
    assert.ok(issues.some((i) => i.kind === "internal_name" && i.match === "elementCount"));
    assert.ok(issues.some((i) => i.kind === "internal_name" && i.match === "CHART"));
    assert.ok(issues.some((i) => i.kind === "internal_name" && i.match === "CoreInsight"));
    assert.ok(issues.some((i) => i.kind === "internal_name" && /기회/.test(i.match)));
  });

  it("대운이 갑으로 바뀌 — 다음 대운이 乙酉면 mismatch", () => {
    const daewoon = [
      { stem: "甲", branch: "申" },
      { stem: "乙", branch: "酉" },
    ];
    const issues = inspectSectionIssues("대운이 갑으로 바뀌어 숨통이 트여.", {
      daewoon,
      currentDaewoonIndex: 0,
    });
    assert.ok(issues.some((i) => i.kind === "daewoon_mismatch"));
    const ok = inspectSectionIssues("대운이 을로 바뀌어 숨통이 트여.", {
      daewoon,
      currentDaewoonIndex: 0,
    });
    assert.equal(ok.some((i) => i.kind === "daewoon_mismatch"), false);
  });

  it("개운 추천 문장·개운법 장에서만 gaewoon_mismatch", () => {
    const gaewoon = {
      element: "수" as const,
      colors: ["검정", "남색"] as const,
      directions: ["북쪽"] as const,
      numbers: [1, 6] as const,
      season: "겨울",
    };
    const bad = inspectSectionIssues("초록·동쪽을 쓰면 좋아.", { gaewoon });
    assert.ok(bad.some((i) => i.kind === "gaewoon_mismatch" && i.match === "초록"));
    assert.ok(bad.some((i) => i.kind === "gaewoon_mismatch" && i.match === "동쪽"));
    // 시기 서술만 있으면 통과
    const timing = inspectSectionIssues("2027년 봄에 이동하고, 한여름에는 열이 올라.", {
      gaewoon,
    });
    assert.equal(timing.some((i) => i.kind === "gaewoon_mismatch"), false);
    // 붉은색 안의 '은색' 오탐 방지
    const red = inspectSectionIssues("반대로 붉은색이나 화려한 색은 피해.", { gaewoon });
    assert.equal(red.some((i) => i.kind === "gaewoon_mismatch" && i.match === "은색"), false);
    const ok = inspectSectionIssues("검정·남색과 북쪽을 쓰면 좋아.", { gaewoon });
    assert.equal(ok.some((i) => i.kind === "gaewoon_mismatch"), false);
  });

  it("조언 표현은 definitive_future가 아니다", () => {
    for (const phrase of [
      "이직해야 하는 달이야.",
      "이직하기 좋은 달이야.",
      "신중히 하는 편이 좋은 달이야.",
    ] as const) {
      const issues = inspectSectionIssues(phrase);
      assert.equal(issues.some((i) => i.kind === "definitive_future"), false, phrase);
    }
    assert.ok(
      inspectSectionIssues("기회가 오는 달이야.").some((i) => i.kind === "definitive_future"),
    );
  });

  it("같은 줄에 붙은 📜 근거는 줄을 나누고, 검사기는 📜 뒤를 근거로 뺀다", () => {
    const raw =
      "**1월** 다지기 달이야. 이력을 정돈해. 📜 근거: 辛丑월, 겁재·정인, 원국 巳火가 들어와.";
    // 검사기만 직접 돌려도 📜 뒤는 본문 검사에서 제외된다
    const issues = inspectSectionIssues(raw);
    assert.equal(issues.some((i) => i.kind === "body_jargon" || i.kind === "element_hanja"), false);

    // 후처리에서 줄 분리
    const separated = splitInlineEvidence(raw);
    assert.equal(separated.split("\n").length, 2);
    assert.match(separated.split("\n")[1]!, /^📜 근거:/);
  });

  it("출력에 남은 CORE·CHART 등 내부 이름을 후처리에서 지운다", () => {
    const raw =
      "📜 근거: 용신 수와 목·수 0의 결핍. CORE 이직 최적 2027년 4월 전후, CHART 기준.";
    const cleaned = stripInternalNames(raw);
    assert.equal(/\bCORE\b|\bCHART\b/.test(cleaned), false);
    assert.match(cleaned, /이직 최적 2027년 4월 전후/);
  });

  it('"~로 읽어 줘" 같은 규칙 설명 문장은 고치지 말고 통째로 삭제한다', () => {
    const raw =
      "달별로 몸의 컨디션이 어떻게 움직이는지 짚어 줄게. 지나간 달은 회고로, 앞으로 올 달은 흐름으로 읽어 줘.";
    const cleaned = stripMetaRuleSentences(raw);
    assert.equal(cleaned, "달별로 몸의 컨디션이 어떻게 움직이는지 짚어 줄게.");
    assert.equal(inspectSectionIssues(cleaned).length, 0);
  });

  it("이름 호칭은 처음 2번만 남기고 3번째부터 호칭만 자연스럽게 지운다", () => {
    const raw = [
      "테스트야, 첫 번째 문장이야.",
      "테스트야, 두 번째 문장이야.",
      "테스트야, 그러니 결론은 이래.",
      "2027년은 자리 잡기의 해야, 테스트야.",
      "방향이 막막하니까, 테스트야, 네가 진짜 묻고 싶었던 건 이거야.",
      "✅ 아씨의 한마디: 테스트야, 내일 아침 물 한 잔 마셔 봐.",
      "📜 근거: 테스트야는 근거 줄에 있어도 건드리지 않음.",
    ].join("\n");
    const cleaned = limitNameVocative(raw, "테스트", 2);
    const lines = cleaned.split("\n");
    assert.equal(lines[0], "테스트야, 첫 번째 문장이야.");
    assert.equal(lines[1], "테스트야, 두 번째 문장이야.");
    assert.equal(lines[2], "그러니 결론은 이래.");
    assert.equal(lines[3], "2027년은 자리 잡기의 해야.");
    assert.equal(lines[4], "방향이 막막하니까, 네가 진짜 묻고 싶었던 건 이거야.");
    assert.equal(lines[5], "✅ 아씨의 한마디: 내일 아침 물 한 잔 마셔 봐.");
    assert.match(lines[6]!, /테스트야/);
    assert.equal(
      inspectSectionIssues(cleaned, { name: "테스트" }).some((i) => i.kind === "name_overuse"),
      false,
    );
  });

  it("definitive_review 확장 패턴과 상대 시간 표현을 잡는다", () => {
    for (const phrase of [
      "그때 크게 받았을 거야.",
      "삶이 바뀌었을 거야.",
      "마음이 흔들렸을 거야.",
      "부담이 커졌을 거야.",
      "큰 변화가 왔을 거야.",
      "그 고비를 넘겼을 거야.",
    ]) {
      const issues = inspectSectionIssues(phrase);
      assert.ok(issues.some((i) => i.kind === "definitive_review"), phrase);
    }
    for (const rel of [
      "지금 11월이라 서두르기 쉬워.",
      "남은 한 달은 정리만 해.",
      "올해는 이미 거의 지나갔어.",
    ]) {
      const issues = inspectSectionIssues(rel);
      assert.ok(issues.some((i) => i.kind === "d_day"), rel);
    }
  });

  it("📜 근거 줄에서는 간지 한자는 허용하고 일간·십신 이름은 evidence_jargon으로 잡는다", () => {
    const okEv = "📜 근거: 庚辰·辛巳의 같은 쇠 기운과 불 기운이 겹치는 구조.";
    assert.equal(inspectSectionIssues(okEv).length, 0);

    const badEv = "📜 근거: 일간 庚辰, 월지 辛巳 비견·겁재·정관이 겹침.";
    const issues = inspectSectionIssues(badEv);
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "일간"));
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "비견"));
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "겁재"));
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "정관"));
    assert.equal(issues.some((i) => i.kind === "element_hanja"), false);
  });

  it("deduplicateSentences가 중복 문장을 제거하고 경고를 반환한다", () => {
    const md = "같은 문장이 여기서 한 번 나왔어. 다른 문장이 이어져. 같은 문장이 여기서 한 번 나왔어.";
    const { markdown, removed } = deduplicateSentences(md);
    assert.equal(removed.length, 1);
    assert.equal(removed[0].kind, "duplicate_sentence");
    assert.equal(markdown, "같은 문장이 여기서 한 번 나왔어. 다른 문장이 이어져.");
  });
});
