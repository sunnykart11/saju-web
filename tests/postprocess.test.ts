import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  inspectDaewoonAgeMismatches,
  inspectDaewoonLabelAgeMismatches,
  inspectDaewoonMismatches,
  inspectGaewoonMismatches,
  inspectReportMonthConflicts,
  inspectSectionMonthConflicts,
} from "../src/lib/report/audit-checks.ts";
import { adjustParticle } from "../src/lib/ko-particle.ts";
import {
  cleanInlineScrollPrefix,
  deduplicateNearSentences,
  deduplicateSentences,
  fixBrokenYearParticles,
  inspectCrossSectionOveruse,
  inspectCrossSectionRepeats,
  inspectNearDuplicateSentences,
  inspectQuestionTimingOveruse,
  inspectSectionIssues,
  limitNameVocative,
  normalizeElementHanja,
  normalizeMonthLabels,
  postprocessSection,
  replaceRelativeYears,
  rewriteEvidenceTenGods,
  splitEvidenceLines,
  splitInlineEvidence,
  stripInternalNames,
  stripMetaRuleSentences,
} from "../src/lib/ai/postprocess.ts";

describe("postprocessSection — 문장 규칙 검사(경고만)", () => {
  it("근거 줄은 코드 치환하고 본문의 십신·한자 오행을 잡는다", () => {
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
    // postprocessSection은 오행 한자와 근거 줄 십신을 코드로 치환하고, 본문 십신(상관)은 교정 대상으로 남긴다
    const { markdown, styleIssues } = postprocessSection(raw, 30);
    assert.match(markdown, /巳\(불\)/);
    assert.match(markdown, /책임·자리 기운/);
    assert.ok(styleIssues.some((i) => i.kind === "body_jargon" && i.match === "상관"));
  });

  it("점수 노출·복기/미래 단정을 잡는다", () => {
    const raw = "작년은 달궈지는 한 해였을 거야. 3월에 이직할 거야. 점수 1.";
    const issues = inspectSectionIssues(raw);
    // 확신형 어투는 교정 대상이 아니다
    assert.ok(!issues.some((i) => i.kind === "definitive_review"));
    assert.ok(!issues.some((i) => i.kind === "definitive_future"));
    assert.ok(inspectSectionIssues("반드시 이직했다.").some((i) => i.kind === "definitive_review"));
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
    // E2: 대운 검사는 런타임 후처리가 아니라 감사 모듈(audit-checks)이 한다
    const issues = inspectDaewoonMismatches("대운이 갑으로 바뀌어 숨통이 트여.", daewoon, {
      currentDaewoonIndex: 0,
    });
    assert.ok(issues.some((i) => i.kind === "daewoon_mismatch"));
    const ok = inspectDaewoonMismatches("대운이 을로 바뀌어 숨통이 트여.", daewoon, {
      currentDaewoonIndex: 0,
    });
    assert.equal(ok.some((i) => i.kind === "daewoon_mismatch"), false);
    // 런타임 후처리는 더 이상 이 검사를 하지 않는다
    assert.equal(
      inspectSectionIssues("대운이 갑으로 바뀌어 숨통이 트여.", { daewoon, currentDaewoonIndex: 0 }).some(
        (i) => i.kind === "daewoon_mismatch",
      ),
      false,
    );
  });

  it("개운 추천 문장·개운법 장에서만 gaewoon_mismatch", () => {
    const gaewoon = {
      element: "수" as const,
      colors: ["검정", "남색"] as const,
      directions: ["북쪽"] as const,
      numbers: [1, 6] as const,
      season: "겨울",
    };
    const bad = inspectGaewoonMismatches("초록·동쪽을 쓰면 좋아.", gaewoon);
    assert.ok(bad.some((i) => i.kind === "gaewoon_mismatch" && i.match === "초록"));
    assert.ok(bad.some((i) => i.kind === "gaewoon_mismatch" && i.match === "동쪽"));
    // 시기 서술만 있으면 통과
    const timing = inspectGaewoonMismatches("2027년 봄에 이동하고, 한여름에는 열이 올라.", gaewoon);
    assert.equal(timing.some((i) => i.kind === "gaewoon_mismatch"), false);
    // 붉은색 안의 '은색' 오탐 방지
    const red = inspectGaewoonMismatches("반대로 붉은색이나 화려한 색은 피해.", gaewoon);
    assert.equal(red.some((i) => i.kind === "gaewoon_mismatch" && i.match === "은색"), false);
    const ok = inspectGaewoonMismatches("검정·남색과 북쪽을 쓰면 좋아.", gaewoon);
    assert.equal(ok.some((i) => i.kind === "gaewoon_mismatch"), false);
  });

  it("확신형 미래 표현은 교정 대상이 아니다", () => {
    for (const phrase of [
      "이직해야 하는 달이야.",
      "이직하기 좋은 달이야.",
      "신중히 하는 편이 좋은 달이야.",
    ] as const) {
      const issues = inspectSectionIssues(phrase);
      assert.equal(issues.some((i) => i.kind === "definitive_future"), false, phrase);
    }
    assert.ok(
      !inspectSectionIssues("기회가 오는 달이야.").some((i) => i.kind === "definitive_future"),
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

  it("확신형 과거 표현은 통과하고, 100%를 못 박는 말과 상대 시간 표현을 잡는다", () => {
    for (const phrase of ["그때 크게 받았을 거야.", "삶이 바뀌었을 거야.", "마음이 흔들렸을 거야."]) {
      assert.ok(!inspectSectionIssues(phrase).some((i) => i.kind === "definitive_review"), phrase);
    }
    for (const phrase of ["반드시 크게 받았다.", "무조건 삶이 바뀌었어."]) {
      assert.ok(inspectSectionIssues(phrase).some((i) => i.kind === "definitive_review"), phrase);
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

  it("replaceRelativeYears가 올해/내년/작년을 조사까지 맞춰 치환하고 조사 없는 단독 표현도 연도로 바꾼다(「」 원문 제외)", () => {
    const asOf2026Nov = "2026-11-18T12:00:00+09:00";
    const input =
      "작년은 다지는 해였고, 올해는 정리하는 해야. 올해가 가기 전에 올해를 돌아보고 올해와 내년을 이어 봐. 올해로 마무리하고 올해의 기록, 올해도, 올해만, 올해부터. 올해 흐름을 지나 내년에는 자리 잡는다. 「올해 이직해도 될까?」";
    const out = replaceRelativeYears(input, asOf2026Nov);
    assert.match(out, /2025년은 다지는 해/);
    assert.match(out, /2026년은 정리하는 해야/);
    assert.match(out, /2026년이 가기 전에 2026년을 돌아보고 2026년과 2027년을 이어 봐/);
    assert.match(out, /2026년으로 마무리하고 2026년의 기록, 2026년도, 2026년만, 2026년부터/);
    // 조사 없는 단독 "올해"도 연도로 바꾼다
    assert.match(out, /2026년 흐름을 지나 2027년에는/);
    assert.doesNotMatch(out.replace(/「[^」]*」/g, ""), /올해|내년|작년/);
    // 「」 고객 질문 원문 보존
    assert.match(out, /「올해 이직해도 될까\?」/);
    assert.doesNotMatch(out, /2026년\s*\(2026년\)/);

    // 이미 생긴 깨진 조사 정리
    assert.equal(
      fixBrokenYearParticles("2026년는 정리의 해, 2026년가 가고 2026년를 보내며 2026년와 2027년로."),
      "2026년은 정리의 해, 2026년이 가고 2026년을 보내며 2026년과 2027년으로.",
    );

    // 올여름·올겨울·지난달·이번 달 + 코드가 못 바꾼 단독 올해/내년은 d_day 검사에 걸림 (「」 안은 제외)
    for (const phrase of [
      "올여름은 특히 더웠어.",
      "올겨울은 쉬어 가.",
      "지난달에 흔들렸어.",
      "이번 달은 정리해.",
      "올해 이직해도 괜찮아.",
      "내년 상반기에 움직여.",
    ]) {
      assert.ok(
        inspectSectionIssues(phrase).some((i) => i.kind === "d_day"),
        phrase,
      );
    }
    assert.equal(
      inspectSectionIssues("질문은 「올해 이직해도 될까?」였어.").some((i) => i.kind === "d_day"),
      false,
    );
  });

  it("stripMetaRuleSentences가 '한 문단만', '이 장에서 기억할 건', '여기서 … 짚을게' 패턴을 지운다", () => {
    const raw = [
      "이 장에서 기억할 건 딱 두 가지야. 한 문단만 짧게 정리해 볼게.",
      "여기서 핵심만 짚을게. 네 중심 기운은 단단해.",
    ].join("\n");
    const cleaned = stripMetaRuleSentences(raw);
    assert.doesNotMatch(cleaned, /한 문단만/);
    assert.doesNotMatch(cleaned, /이 장에서 기억할 건/);
    assert.doesNotMatch(cleaned, /여기서 핵심만 짚을게/);
    assert.match(cleaned, /네 중심 기운은 단단해\./);
  });

  it("대운 장에서 대운 시작 나이나 현재 나이와 다른 'N세'는 daewoon_age_mismatch 경고", () => {
    const daewoon = [
      { stem: "甲", branch: "申", startAge: 27 },
      { stem: "乙", branch: "酉", startAge: 37 },
      { stem: "丁", branch: "亥", startAge: 57 },
    ];
    const ok = inspectDaewoonAgeMismatches("지금 36세이고, 37세와 57세에 큰 물길이 바뀌어.", daewoon, 36);
    assert.equal(ok.length, 0);

    const bad = inspectDaewoonAgeMismatches("48세 무렵에 물 기운이 들어와.", daewoon, 36);
    assert.equal(bad.length, 1);
    assert.equal(bad[0].kind, "daewoon_age_mismatch");
    assert.equal(bad[0].match, "48세");
  });

  it("리포트 전체 month_conflict 및 단일 장 cautionYms 충돌을 감지한다", () => {
    const reportConflicts = inspectReportMonthConflicts({
      threeYears: "2027년 6월은 결정이나 계약을 피해 가는 게 좋아.",
      daewoon: "이직 최적은 4월 전후, 차선은 6~7월로 잡아도 좋아.",
    });
    assert.ok(reportConflicts.some((c) => c.sectionId === "daewoon" && c.issue.match === "6월"));

    const singleConflicts = inspectSectionMonthConflicts("차선은 6~7월로 움직여도 좋아.", ["2027-06"]);
    assert.ok(singleConflicts.some((i) => i.kind === "month_conflict" && i.match === "6월"));
  });

  it("금지 신살 이름(백호·공망)과 근거 줄 오행 결합 한자('庚金')·내부 장 이름을 감지한다", () => {
    const md = [
      "백호와 공망이 겹쳐서 이동이 잦아.",
      "자세한 내용은 질문 답 장과 개운 장에서 볼게.",
      "📜 근거: 庚金과 巳火가 겹치고 백호·도화 기운이 있어.",
    ].join("\n");
    const issues = inspectSectionIssues(md);
    assert.ok(issues.some((i) => i.kind === "body_jargon" && i.match === "백호"));
    assert.ok(issues.some((i) => i.kind === "body_jargon" && i.match === "공망"));
    assert.ok(issues.some((i) => i.kind === "internal_name" && i.match === "질문 답 장"));
    assert.ok(issues.some((i) => i.kind === "internal_name" && i.match === "개운 장"));
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "庚金"));
    assert.ok(issues.some((i) => i.kind === "evidence_jargon" && i.match === "백호"));
  });

  it("다른 장 목차 제목 2회 이상 언급(cross_section_overuse) 및 추천 시기 과다 반복(timing_overuse)을 경고한다", () => {
    const cross = inspectCrossSectionOveruse(
      "구체적인 색은 '개운법'에서 확인하고, 자세한 답은 '아씨에게 물은 한 가지'에서 풀어 줄게.",
      2027,
      ["daewoon"],
    );
    assert.equal(cross.length, 1);
    assert.equal(cross[0].kind, "cross_section_overuse");

    const okCross = inspectCrossSectionOveruse(
      "구체적인 색은 '개운법'에서 확인해.",
      2027,
      ["daewoon"],
    );
    assert.equal(okCross.length, 0);

    const okTiming = inspectQuestionTimingOveruse(
      "2027년 4월이 움직이기 좋은 시기야.\n✅ 아씨의 한마디: 4월을 기준으로 차분히 준비해.",
      "이직 최적 2027년 4월 전후",
    );
    assert.equal(okTiming.length, 0);

    const badTiming = inspectQuestionTimingOveruse(
      "2027년 4월이 좋아. 4월 전후에 준비를 마쳐.\n✅ 아씨의 한마디: 4월을 기억해.",
      "이직 최적 2027년 4월 전후",
    );
    assert.equal(badTiming.length, 1);
    assert.equal(badTiming[0].kind, "timing_overuse");
  });

  it("회귀(order 85616d57): 열두 달 근거 줄 십신→쉬운 말 치환 후 십신 0건 검증", () => {
    const twelveEvidence = [
      "📜 근거: 辛丑월, 겁재·정인",
      "📜 근거: 壬寅월, 식신·편재",
      "📜 근거: 癸卯월, 상관·정재",
      "📜 근거: 甲辰월, 편재·편인",
      "📜 근거: 乙巳월, 정재·편관",
      "📜 근거: 丙午월, 편관·정관",
      "📜 근거: 丁未월, 정관·정인",
      "📜 근거: 戊申월, 편인·비견",
      "📜 근거: 己酉월, 정인·겁재",
      "📜 근거: 庚戌월, 비견·편인",
      "📜 근거: 辛亥월, 겁재·식신",
      "📜 근거: 壬子월, 식신·상관",
    ].join("\n");
    const rewritten = rewriteEvidenceTenGods(twelveEvidence);
    assert.match(rewritten, /📜 근거: 辛丑월, 나와 같은 기운과 도움·배움 기운/);
    assert.match(rewritten, /📜 근거: 丙午월, 책임·자리 기운$/m);
    assert.match(rewritten, /📜 근거: 壬子월, 표현·재능 기운$/m);
    const issues = inspectSectionIssues(rewritten);
    assert.equal(
      issues.filter((i) => i.kind === "evidence_jargon").length,
      0,
    );
  });

  it("회귀(order 85616d57): 달 이름 통일·오행 한자 코드 치환·일주론 금지·스크롤 접두사 제거·받침 ㅆ 복기 단정", () => {
    assert.equal(
      normalizeMonthLabels("2027년 3월은 주의 달이야. 5월은 휴식 달이야."),
      "2027년 3월은 조심할 달이야. 5월은 쉬어 가는 달이야.",
    );
    assert.equal(
      normalizeElementHanja("📜 근거: 庚金 일주에 辰土가 앉고 水가 없어."),
      "📜 근거: 庚(쇠) 일주에 辰(흙)이 앉고 물이 없어.",
    );
    assert.equal(
      cleanInlineScrollPrefix("📜 근거로 보면, 네 중심 기운은 단단해.\n📜 근거: 庚辰 일주"),
      "네 중심 기운은 단단해.\n📜 근거: 庚辰 일주",
    );
    // 일주론 금지
    assert.ok(inspectSectionIssues("일주론으로 보면 기준이 분명해.").some((i) => i.kind === "body_jargon" && i.match === "일주론"));
    // 받침 ㅆ + "을 거야"는 확신형 어투라 적발하지 않는다
    for (const phrase of ["압박이 돈 문제로 번지기 쉬웠을 거야.", "도움이 나타났을 거야.", "속으로 참았을 거야."]) {
      assert.ok(!inspectSectionIssues(phrase).some((i) => i.kind === "definitive_review"), phrase);
    }
  });

  it("회귀(order 85616d57): 대운 호칭 시작 나이 검사 + 덧붙은 유사 중복 문장 제거 + 장 사이 반복 경고", () => {
    const daewoon = [
      { stem: "甲", branch: "申", startAge: 27 },
      { stem: "乙", branch: "酉", startAge: 37 },
    ];
    assert.equal(inspectDaewoonLabelAgeMismatches("지금 27세 대운 끝자락이고 37세 구간을 앞두고 있어.", daewoon).length, 0);
    const badLabel = inspectDaewoonLabelAgeMismatches("지금 36세 대운을 지나고 36세 구간이야.", daewoon);
    assert.equal(badLabel.length, 2);
    assert.equal(badLabel[0].kind, "daewoon_age_mismatch");

    // 마지막 말 L888: 甲申 vs 갑신 인접 중복 제거
    const l888 =
      "2017년 8월 31일에 27세 대운이 甲申으로 들어왔고, 그때부터 이어진 10년이 이제 끝을 향해 가고 있어. 2017년 8월 31일에 27세 대운이 갑신으로 들어왔고, 그때부터 이어진 10년이 이제 끝을 향해 가고 있어.";
    const res888 = deduplicateNearSentences(l888);
    assert.equal(res888.removed.length, 1);
    assert.equal(res888.removed[0].kind, "near_duplicate");
    assert.equal(res888.markdown.split("끝을 향해 가고 있어.").length - 1, 1);

    // 재물운 L451·L472: 주의 달 / 조심할 필요가 있는 달, 휴식 달 / 쉬어 가는 달 인접 중복 제거
    const l451 = "2027년 3월은 주의 달이야. 2027년 3월은 조심할 필요가 있는 달이야.";
    const res451 = deduplicateNearSentences(l451);
    assert.equal(res451.removed.length, 1);
    assert.equal(res451.markdown, "2027년 3월은 주의 달이야.");

    const l472 = "5월은 휴식 달이야. 5월은 쉬어 가는 달이야.";
    const res472 = deduplicateNearSentences(l472);
    assert.equal(res472.removed.length, 1);
    assert.equal(res472.markdown, "5월은 휴식 달이야.");

    assert.ok(inspectNearDuplicateSentences(l888).some((i) => i.kind === "near_duplicate"));

    // 장 사이 15자 이상 같은 구절이 3개 장 이상 나오면 cross_section_repeat 경고
    const repeats = inspectCrossSectionRepeats({
      intro: "누가 말도 안 되는 지시를 하면 그냥 넘기는 게 더 어렵지?",
      myeongsik: "누가 말도 안 되는 지시를 하면 그냥 넘기는 게 더 어렵지?",
      career: "누가 말도 안 되는 지시를 하면 그냥 넘기는 게 더 어렵지?",
    });
    assert.equal(repeats.length, 1);
    assert.equal(repeats[0].sectionIds.length, 3);
  });
});

describe("postprocessSection · 전문어 코드 치환", () => {
  it("'원국'은 AI 교정에 맡기지 않고 '타고난 명식'으로 코드가 바꾼다", () => {
    const { markdown, styleIssues } = postprocessSection("다만 나무가 원국에 없으니 밖에서 들어와야 해.", 36);
    assert.ok(markdown.includes("타고난 명식에 없으니"));
    assert.ok(!markdown.includes("원국"));
    assert.ok(!styleIssues.some((i) => i.kind === "body_jargon" && i.match === "원국"));
  });
});

describe("조사 함수(adjustParticle)·상대 연도 치환", () => {
  it("받침에 맞춰 은/는·이/가·을/를·과/와·(으)로를 고르고, 무관한 조사는 그대로 둔다", () => {
    assert.equal(adjustParticle("2026년", "는"), "은");
    assert.equal(adjustParticle("2026년", "가"), "이");
    assert.equal(adjustParticle("2026년", "를"), "을");
    assert.equal(adjustParticle("2026년", "와"), "과");
    assert.equal(adjustParticle("2026년", "로"), "으로");
    assert.equal(adjustParticle("2026년", "로부터"), "으로부터");
    assert.equal(adjustParticle("2027년 8월", "로"), "로"); // ㄹ 받침은 '로'
    assert.equal(adjustParticle("테스트", "은"), "는");
    assert.equal(adjustParticle("2026년", "에"), "에");
    assert.equal(adjustParticle("2026년", "의"), "의");
  });

  it("올해는→2026년은, 내년에→2027년에, 올해로→2026년으로, 작년→2025년, 「」 원문은 그대로", () => {
    const asOf = "2026-11-18T12:00:00+09:00";
    const out = replaceRelativeYears("올해는 정리했고 내년에 움직여. 올해로 끝이야. 작년 일은 잊어. 올해 5월, 내년 3월. 「올해 이직해도 될까?」", asOf);
    assert.equal(
      out,
      "2026년은 정리했고 2027년에 움직여. 2026년으로 끝이야. 2025년 일은 잊어. 2026년 5월, 2027년 3월. 「올해 이직해도 될까?」",
    );
  });

  it("이미 연도가 붙은 표현은 중복 없이 한 번만 남긴다", () => {
    const asOf = "2026-11-18T12:00:00+09:00";
    assert.equal(replaceRelativeYears("올해(2026년)는 길었고 내년 2027년은 달라.", asOf), "2026년은 길었고 2027년은 달라.");
  });
});

describe("계산된 신살(도화·역마·화개 등)은 본문·근거 줄에서 허용", () => {
  it("본문에 도화·역마·화개가 있어도 용어 경고가 아니다", () => {
    const issues = inspectSectionIssues("사람 눈길을 끄는 도화 기운과 움직임이 잦은 역마 기운, 혼자 파고드는 화개 기운이 있어.");
    assert.ok(!issues.some((i) => i.kind === "body_jargon"));
  });
  it("십신 이름은 쉬운 말 뒤 괄호 안에서만 허용한다", () => {
    assert.ok(!inspectSectionIssues("꾸준히 쌓는 돈(정재)이 속마음 자리에 있어.").some((i) => i.kind === "body_jargon"));
    assert.ok(inspectSectionIssues("정재가 속마음 자리에 있어.").some((i) => i.kind === "body_jargon" && i.match === "정재"));
  });
});
