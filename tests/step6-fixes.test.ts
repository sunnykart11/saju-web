import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  deduplicateNearSentences,
  fixQuoteSpacing,
  joinSentences,
  postprocessSection,
} from "../src/lib/ai/postprocess.ts";
import { buildSectionUserPrompt, iljuForJob } from "../src/lib/ai/prompts.ts";
import { assembleTocSections, stripSectionExtras } from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { META_RULE_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import {
  daewoonChangeYms,
  planQuestionTiming,
  sanitizeCoreMonthConflicts,
  unifyOneLineTiming,
} from "../src/lib/saju/month-scores.ts";
import {
  bestMonthClaim,
  MONTH_RUN_BEFORE_LABEL_RE,
  QUOTE_GAP_RES,
  SAME_YEAR_RUN_RE,
} from "../src/lib/report/audit-checks.ts";
import { isBalanceSentence, isWeaknessRestatement, stripBalanceSentences } from "../src/lib/report/balance.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const golden = JSON.parse(fs.readFileSync(path.join(here, "fixtures", "report-golden.json"), "utf8"));

describe("같은 연도 연속·따옴표 공백", () => {
  it("SAME_YEAR_RUN_RE가 '2027년인 2027년으로' 형태를 잡는다", () => {
    for (const s of ["2027년인 2027년으로 넘어오면", "2026년(2026년)은", "2027년 2027년"]) {
      SAME_YEAR_RUN_RE.lastIndex = 0;
      assert.ok(SAME_YEAR_RUN_RE.test(s), s);
    }
    SAME_YEAR_RUN_RE.lastIndex = 0;
    assert.equal(SAME_YEAR_RUN_RE.test("2026년은 쉬고 2027년에 움직여"), false);
  });

  it("fixQuoteSpacing이 닫는 따옴표 앞 빈칸을 없앤다", () => {
    assert.equal(fixQuoteSpacing("「올해 이직해도 될까? 」"), "「올해 이직해도 될까?」");
    assert.equal(fixQuoteSpacing("“이직해도 될까? ”라는 질문"), "“이직해도 될까?”라는 질문");
    assert.equal(fixQuoteSpacing('"아직이야? "라는 말'), '"아직이야?"라는 말');
    // 여는 따옴표 앞 공백은 건드리지 않는다
    assert.equal(fixQuoteSpacing('그가 말했어. "아직이야?" 라고'), '그가 말했어. "아직이야?" 라고');
  });

  it("감사 패턴이 빈칸 형태를 잡고 고친 문장은 통과시킨다", () => {
    const hit = (s: string) => QUOTE_GAP_RES.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.ok(hit("「올해 이직해도 될까? 」"));
    assert.ok(hit('"아직이야? "라는'));
    assert.equal(hit("「올해 이직해도 될까?」"), false);
  });

  it("근접 중복 제거가 문장을 이어 붙일 때 따옴표 앞에 공백을 넣지 않는다", () => {
    assert.equal(joinSentences(["그래서 “이직해도 될까?", "”라는 네 질문에는 답할게."]), "그래서 “이직해도 될까?”라는 네 질문에는 답할게.");
    const line = "그래서 “이직해도 될까?”라는 네 질문에 답할게. 다음 문장이야.";
    assert.equal(deduplicateNearSentences(line).markdown, line);
    const { markdown } = postprocessSection("그래서 “2026년 이직해도 될까? ”라는 질문이야.", 36, { jobId: "answer_futureLetters" });
    assert.ok(markdown.includes("될까?”라는"));
  });
});

describe("달 이름 감사 패턴", () => {
  it("'11월인 지금과 12월은 다지기 달'에서 두 달을 모두 찾는다", () => {
    const pre = "그래서 11월인 지금과 12월은 ";
    const m = MONTH_RUN_BEFORE_LABEL_RE.exec(pre);
    assert.ok(m);
    const months = [...m![1].matchAll(/(\d{1,2})\s*월/g)].map((x) => Number(x[1]));
    assert.deepEqual(months, [11, 12]);
  });
});

describe("질문 시기 통일", () => {
  const chart = golden.chart;
  const core = golden.core;
  it("대운이 바뀌는 달은 최적·차선 후보에서 빠진다", () => {
    const change = daewoonChangeYms(chart);
    assert.deepEqual(change, ["2027-08"]);
    const plan = planQuestionTiming(core.months, chart.yearRoles.main, change);
    assert.notEqual(plan.best, "2027-08");
    assert.equal(plan.second.includes("2027-08"), false);
    const sanitized = sanitizeCoreMonthConflicts(chart, core);
    assert.equal(/최적 2027년 8월/.test(sanitized.questionTiming), false);
  });

  it("핵심 한 줄의 월 표현을 코드가 정한 최적 달 하나로 맞춘다", () => {
    assert.equal(
      unifyOneLineTiming("기준이 분명한 사람이라 이직은 4월 이후에 신중히 보는 게 좋아.", "2027-09"),
      "기준이 분명한 사람이라 이직은 2027년 9월에 신중히 보는 게 좋아.",
    );
    assert.equal(unifyOneLineTiming("월 이야기가 없는 한 줄이야.", "2027-09"), "월 이야기가 없는 한 줄이야.");
    const sanitized = sanitizeCoreMonthConflicts(chart, { ...core, oneLine: "이직은 2027년 8월 이후 대운 전환 전후를 기준으로 봐." });
    assert.equal(/8월/.test(sanitized.oneLine), false);
  });

  it("bestMonthClaim: 최적 달 주장 문장에서 월을 뽑는다", () => {
    assert.deepEqual(bestMonthClaim("시기는 2027년 8월이 가장 좋고, 그다음은 9월이야. 이직 결정이야."), { year: 2027, month: 8 });
    assert.deepEqual(bestMonthClaim("최적 2027년 9월, 차선 2027년 10월"), { year: 2027, month: 9 });
    assert.equal(bestMonthClaim("재물이 가장 크게 움직이는 달은 2027년 7월이야."), null);
  });
});

describe("장별 자료 걸러 주기", () => {
  const chart = golden.chart;
  const core = golden.core;
  const ilju = getIljuProfile(chart.ilju);
  const prompt = (jobId: string) =>
    buildSectionUserPrompt({
      chart,
      core,
      ilju,
      previewText: "",
      job: SECTION_JOBS.find((j) => j.jobId === jobId)!,
    });

  it("오행 개수·쓰임 기운 이유는 사주명식풀이·개운법 장에만 들어간다", () => {
    const counts = JSON.stringify(chart.elementCount);
    for (const id of ["money", "career", "love", "marriage", "health", "intro_letter", "threeYears", "answer_futureLetters", "daewoon"]) {
      const p = prompt(id);
      assert.equal(p.includes(counts), false, `${id}에 elementCount가 들어감`);
      assert.equal(p.includes('"elementCount"'), false, `${id}에 elementCount 키`);
      assert.equal(p.includes("오행 개수(이 값만)"), false, id);
    }
    for (const id of ["myeongsik", "people_gaewoon"]) {
      assert.ok(prompt(id).includes('"elementCount"'), id);
    }
  });

  it("일주 약점 목록은 사주명식풀이에만 들어간다", () => {
    for (const w of ilju.weakness) {
      for (const id of ["money", "career", "love", "marriage", "health", "intro_letter", "people_gaewoon", "answer_futureLetters"]) {
        assert.equal(prompt(id).includes(w), false, `${id}에 약점 "${w}"`);
      }
      assert.ok(prompt("myeongsik").includes(w));
    }
    assert.equal("weakness" in iljuForJob(ilju, "money"), false);
    assert.equal("hookLines" in iljuForJob(ilju, "myeongsik"), false);
  });

  it("미리보기 문구 원문(hookLines)은 어느 장 공유 자료에도 들어가지 않는다", () => {
    for (const j of SECTION_JOBS) {
      for (const h of ilju.hookLines) assert.equal(prompt(j.jobId).includes(h), false, `${j.jobId}에 hookLine`);
    }
  });
});

describe("오행 개수·약점 재설명", () => {
  it("개수·'하나도 없다' 문장도 균형 설명으로 본다", () => {
    assert.ok(isBalanceSentence("네 명식에는 불 기운 셋과 쇠 기운 넷이 가득해."));
    assert.ok(isBalanceSentence("불이 세 개, 쇠가 네 개라서 기운이 한쪽으로 쏠려 있어."));
    assert.ok(isBalanceSentence("물 기운은 하나도 없어."));
    assert.ok(isBalanceSentence("물이 하나도 없는 사주야."));
    assert.equal(isBalanceSentence("물 하나만 마셔도 달라져."), false);
  });

  it("일주 약점을 다시 설명한 문장을 찾고 지운다", () => {
    const weak = ["의견 차이를 대립으로 받아들이기 쉽다", "상대에게 강한 기준을 들이민다", "사과를 늦추는 자존심이 있다"];
    assert.ok(isWeaknessRestatement("의견이 부딪혀 대립으로 번지기 쉬우니 결정은 미뤄.", weak));
    assert.ok(isWeaknessRestatement("사과가 늦어지는 게 네 자존심 문제라면 바꿔 봐.", weak));
    assert.equal(isWeaknessRestatement("의견이 갈릴 때는 한 번 더 들어 봐.", weak), false);
    const out = stripBalanceSentences("관계 이야기야. 사과가 늦어지는 게 네 자존심 문제라면 바꿔 봐. 천천히 가.", 0, weak);
    assert.equal(out.markdown.includes("자존심"), false);
    assert.ok(out.markdown.includes("천천히 가."));
    const pp = postprocessSection("관계 이야기야. 사과가 늦어지는 게 네 자존심 문제라면 바꿔 봐.", 36, { jobId: "love", weakness: weak });
    assert.equal(pp.markdown.includes("자존심"), false);
  });
});

describe("첫마디·두 통의 편지 구조", () => {
  it("첫마디는 소제목·근거·한마디 없이 제목과 글만 남는다", () => {
    const md = "## 혜안아씨의 첫마디\n\n### 한 줄로 보면\n한 줄이야.\n\n### 이야기\n본문이야.\n\n📜 근거: 庚辰\n\n✅ 아씨의 한마디: 쉬어.";
    const out = stripSectionExtras("intro", md);
    assert.ok(out.startsWith("## 혜안아씨의 첫마디"));
    assert.equal(out.includes("###"), false);
    assert.equal(out.includes("📜"), false);
    assert.equal(out.includes("✅"), false);
    assert.ok(out.includes("본문이야."));
  });

  it("두 통의 편지는 근거 줄·한마디가 없고, 질문 답은 유지한다", () => {
    const stored = {
      answer_futureLetters: [
        "<<<SAJU:answer>>>",
        "## 아씨에게 물은 한 가지",
        "직답이야.",
        "📜 근거: 庚辰",
        "✅ 아씨의 한마디: 지켜.",
        "<<<SAJU:futureLetters>>>",
        "## 2027년 12월 31일의 나에게서 온 두 통의 편지",
        "### 아씨 말대로 산 나",
        "2027년 12월 31일의 내가 쓴다.",
        "📜 근거: 乙巳",
        "✅ 아씨의 한마디: 그래.",
      ].join("\n"),
    };
    const s = assembleTocSections(stored, 2027);
    assert.ok(s.answer.includes("📜 근거") && s.answer.includes("✅"));
    assert.equal(s.futureLetters.includes("📜"), false);
    assert.equal(s.futureLetters.includes("✅"), false);
    assert.ok(s.futureLetters.includes("내가 쓴다."));
  });

  it("첫마디 브리프·소항목에 마지막 말·소제목이 없다", () => {
    const intro = SECTION_JOBS.find((j) => j.jobId === "intro_letter")!;
    assert.equal(intro.outline.items.length, 1);
    assert.equal(intro.outline.items[0].heading, "");
    assert.equal(intro.targetChars, 1800);
    const p = buildSectionUserPrompt({
      chart: golden.chart,
      core: golden.core,
      ilju: getIljuProfile(golden.chart.ilju),
      previewText: "",
      job: intro,
    });
    assert.equal(p.includes("마지막 말"), false);
    assert.equal(p.includes("마무리 당부"), false);
    assert.match(p, /소제목 없이 이어지는 글 하나/);
  });
});

describe("지시문·안내 문장 누출 삭제", () => {
  it("'아씨에게 물은 한 가지에서 따로 짚었어'·'둘 다 여기에 적어 뒀다'를 후처리가 지운다", () => {
    const md = "돈 이야기야. 그리고 이직 시기는 ‘아씨에게 물은 한 가지’에서 따로 짚었어. 재물이 가장 크게 움직이는 시기, 그리고 인연이 들어오는 시기 — 둘 다 여기에 적어 뒀다. 둘째야. 셋째야. 끝이야.";
    for (const jobId of ["money", "love", "daewoon"]) {
      const out = postprocessSection(md, 36, { jobId }).markdown;
      assert.equal(out.includes("아씨에게 물은 한 가지"), false, jobId);
      assert.equal(out.includes("적어 뒀다"), false, jobId);
      assert.ok(out.includes("돈 이야기야.") && out.includes("끝이야."), jobId);
    }
    assert.ok(META_RULE_LEAK.some((re) => ((re.lastIndex = 0), re.test("이직 시기는 '아씨에게 물은 한 가지'에서 따로 짚었어"))));
  });
});

describe("최적 달이 다른 문장 제거·'N월까지' 오탐", () => {
  const qt = "최적 2027년 9월, 차선 2027년 7월·2027년 10월, 조심할 달 2027년 3월·2027년 6월은 결정 보류";
  it("코드가 정한 최적 달과 다른 달을 최적이라 말하는 문장은 지우고 나머지는 둔다", () => {
    const md = "이직 이야기야. 2027년 7월은 돈과 조건 면에서 가장 유리한 달이라 이직 제안을 받는 것도 좋아. 시기는 2027년 9월이 가장 좋아. 끝이야.";
    const out = postprocessSection(md, 36, { jobId: "career", questionTiming: qt }).markdown;
    assert.equal(out.includes("7월은 돈과"), false);
    assert.ok(out.includes("2027년 9월이 가장 좋아."));
    assert.ok(out.includes("이직 이야기야.") && out.includes("끝이야."));
  });
});

import { buildPillarFacts } from "../src/lib/ai/prompts.ts";
import { normalizeQuestionQuote, replaceRelativeYears } from "../src/lib/ai/postprocess.ts";
import { normalizeTrailingLines } from "../src/lib/ai/section-split.ts";
import { INTRO_HANDOFF_SENTENCE, isForbiddenIntroSentence, isHandoffSentence, shapeIntro } from "../src/lib/report/intro.ts";
import { fixFutureNow } from "../src/lib/report/three-years.ts";
import { fixCommonTypos, fixEvidenceMonthHanja } from "../src/lib/report/typos.ts";
import { inspectPillarCounts } from "../src/lib/report/audit-checks.ts";

describe("7차: 사실·인용·구조", () => {
  const asOf = "2026-11-18T03:00:00.000Z";
  it("하늘 글자 오행 구성을 코드가 문장으로 준다", () => {
    const facts = buildPillarFacts(golden.chart);
    assert.match(facts.sky, /^하늘 글자 庚\(쇠\)·辛\(쇠\)·庚\(쇠\)·辛\(쇠\) — 네 개 모두 쇠$/);
    assert.match(facts.earth, /^땅 글자 /);
  });

  it("기둥 수가 실제와 다르면 잡는다(세 기둥 vs 실제 네 기둥)", () => {
    const pillars = [{ stem: "庚", branch: "午" }, { stem: "辛", branch: "巳" }, { stem: "庚", branch: "辰" }, { stem: "辛", branch: "巳" }];
    const bad = inspectPillarCounts("네 기둥 가운데 세 기둥의 위쪽 글자가 모두 쇠야.", pillars);
    assert.ok(bad && bad.claimed === 3 && bad.actual === 4);
    assert.equal(inspectPillarCounts("네 기둥의 위쪽 글자가 모두 쇠야.", pillars), null);
    assert.equal(inspectPillarCounts("두 기둥의 아래쪽 글자가 모두 불이야.", pillars)?.actual, 3);
  });

  it("질문 인용은 「원문」으로 복원되고 연도 치환은 「」 안에 적용되지 않는다", () => {
    const q = "올해 이직해도 될까?";
    assert.equal(normalizeQuestionQuote("“2026년 이직해도 될까?”라는 질문에는", q, asOf), "「올해 이직해도 될까?」라는 질문에는");
    assert.equal(normalizeQuestionQuote('"올해 이직해도 될까?"라고 물었지', q, asOf), "「올해 이직해도 될까?」라고 물었지");
    assert.equal(normalizeQuestionQuote("「2026년 이직해도 될까?」 맞지?", q, asOf), "「올해 이직해도 될까?」 맞지?");
    const full = replaceRelativeYears(normalizeQuestionQuote("“올해 이직해도 될까?”에 답할게. 올해는 쉬어.", q, asOf), asOf);
    assert.equal(full, "「올해 이직해도 될까?」에 답할게. 2026년은 쉬어.");
    const pp = postprocessSection("“올해 이직해도 될까?”라는 질문이야.", 36, { jobId: "answer_futureLetters", asOf, question: q });
    assert.ok(pp.markdown.includes("「올해 이직해도 될까?」"));
  });

  it("첫마디: 차선·조심할 달·두 해 정리·미리보기 문구를 지우고 마지막은 다음 장으로 넘긴다", () => {
    const rules = { mainYear: 2027, reviewYear: 2026, hookLines: ["원칙이 강한 건 좋은데, 의견이 다른 사람까지 적으로 만들진 마."] };
    const md = [
      "## 혜안아씨의 첫마디",
      "",
      "막막하구나. 가장 좋은 때는 2027년 9월이야. 차선은 2027년 7월이야. 반대로 2027년 3월은 조심할 달이야.",
      "",
      "원칙이 강한 건 좋은데, 의견이 다른 사람까지 적으로 만들진 마. 2026년은 쉬고 2027년은 움직여.",
      "",
      "그러니 두 해의 큰 그림은 이래.",
    ].join("\n");
    const out = shapeIntro(md, rules);
    assert.ok(out.includes("가장 좋은 때는 2027년 9월이야."));
    for (const bad of ["차선", "조심할 달", "원칙이 강한", "두 해", "2026년은 쉬고"]) assert.equal(out.includes(bad), false, bad);
    assert.ok(out.trimEnd().endsWith(INTRO_HANDOFF_SENTENCE));
    assert.ok(isHandoffSentence("이제 네 사주를 하나씩 풀어 볼게."));
    assert.equal(isHandoffSentence("2026년은 버티며 다지고, 2027년에 제대로 움직이면 돼."), false);
    assert.equal(isForbiddenIntroSentence("가장 좋은 때는 2027년 9월이야.", rules), false);
  });

  it("✅ 한마디는 장 끝에 한 번만, 개운법 근거 줄은 끝 하나로 합친다", () => {
    const md = "### 가\n본문\n✅ 아씨의 한마디: 첫째.\n### 나\n본문2\n✅ 아씨의 한마디: 둘째.\n끝 문단";
    const out = normalizeTrailingLines("career", md);
    assert.equal((out.match(/✅/g) ?? []).length, 1);
    assert.ok(out.trimEnd().endsWith("✅ 아씨의 한마디: 둘째."));
    const gw = "### 가\n📜 근거: 辛巳월, 쇠 기운\n본문\n📜 근거: 庚辰 일주\n✅ 아씨의 한마디: 하나.";
    const g = normalizeTrailingLines("gaewoon", gw);
    assert.equal((g.match(/📜/g) ?? []).length, 1);
    assert.match(g, /📜 근거: 辛巳월, 쇠 기운 \/ 庚辰 일주\n\n✅ 아씨의 한마디: 하나\.$/);
  });

  it("미래 달의 '지금'은 '이 달'로, 지난 달은 그대로", () => {
    assert.equal(fixFutureNow("지금은 입장을 정리하는 데만 써.", "2027-03", "2026-11"), "이 달은 입장을 정리하는 데만 써.");
    assert.equal(fixFutureNow("지금은 정리해.", "2026-11", "2026-11"), "지금은 정리해.");
  });

  it("근거 줄의 月은 월로, 오타는 고친다", () => {
    assert.equal(fixEvidenceMonthHanja("본문 月\n📜 근거: 辛巳月에 태어나"), "본문 月\n📜 근거: 辛巳월에 태어나");
    assert.equal(fixCommonTypos("모임에 얼굴을 비추는 게 낫아. 만날께."), "모임에 얼굴을 비추는 게 나아. 만날게.");
  });

  it("자료 이름이 고객 문장으로 새는 표현을 규칙 문장으로 본다", () => {
    for (const s of ["지금 시점에서 현재 이후 처음 물이 포함되는 구간이야", "물 포함 여부를 보면"]) {
      assert.ok(META_RULE_LEAK.some((re) => ((re.lastIndex = 0), re.test(s))), s);
    }
  });
});

import { fixThreeYearsMonthBlocks } from "../src/lib/report/three-years.ts";

describe("7차 후속: 범위 달·겹친 연도·열두 달 한 문장", () => {
  const asOf = "2026-11-18T03:00:00.000Z";
  it("'5월 무렵' 같은 범위 달 표현은 정확한 한 달로 바꾼다", () => {
    const out = postprocessSection("2026년 5월 무렵은 낮게 가라앉는 달이었어. 3월쯤 시작해.", 36, { jobId: "threeYears" }).markdown;
    assert.ok(out.includes("2026년 5월은"));
    assert.equal(/무렵|쯤/.test(out), false);
  });

  it("'올해는 2026년이고'가 '2026년은 2026년이고'로 겹치지 않는다", () => {
    assert.equal(replaceRelativeYears("'올해'는 2026년이고, 이 해의 흐름은 이래.", asOf).includes("2026년은 2026년"), false);
  });

  it("열두 달 풀이가 1문장이면 달 이름에 맞는 문장을 덧붙이고, 미래 달의 '지금'은 '이 달'로 바꾼다", () => {
    const md = [
      "**2027년 11월 · 쉬어 가는 달 · ★★☆☆☆**",
      "새로 시작한 일에 익숙해지는 데 에너지를 쓰기 쉬워.",
      "",
      "📜 근거: 辛亥월",
      "",
      "**2027년 3월 · 조심할 달 · ★★☆☆☆**",
      "지금은 입장을 정리해. 큰 결정은 미뤄.",
    ].join("\n");
    const out = fixThreeYearsMonthBlocks(md, "2026-11");
    assert.ok(out.includes("무리하지 않고 쉬는 시간을 일정에 먼저 넣어 둬."));
    assert.ok(out.includes("이 달은 입장을 정리해. 큰 결정은 미뤄."));
    assert.equal(out.includes("지금은"), false);
  });
});

import { normalizeElementHanja, fixLetterEarlyYears } from "../src/lib/ai/postprocess.ts";
import { buildDaewoonPromptItems, SYSTEM_PROMPT } from "../src/lib/ai/prompts.ts";
import { inspectMonthCountContradictions } from "../src/lib/report/audit-checks.ts";

describe("8차: 한자 조사·편지 연도·대운 라벨·달 개수", () => {
  const asOf = "2026-11-18T03:00:00.000Z";
  it("오행 한자를 한글로 바꿀 때 뒤 조사를 받침에 맞춘다", () => {
    assert.equal(normalizeElementHanja("水가 부족해."), "물이 부족해.");
    assert.equal(normalizeElementHanja("木과 水는 서로 도와."), "나무와 물은 서로 도와.");
    assert.equal(normalizeElementHanja("火를 식히고 金이 강해."), "불을 식히고 쇠가 강해.");
    assert.equal(normalizeElementHanja("庚金이 강해."), "庚(쇠)가 강해.");
    assert.equal(normalizeElementHanja("土로 막아."), "흙으로 막아.");
    // 조사 뒤에 한글이 이어지면 조사로 보지 않는다
    assert.equal(normalizeElementHanja("水가지"), "물가지");
  });

  it("편지 장은 올해·작년·내년을 결제 시점 연도로 바꾸지 않는다", () => {
    const md = [
      "<<<SAJU:answer>>>",
      "## 아씨에게 물은 한 가지",
      "올해는 쉬어.",
      "<<<SAJU:futureLetters>>>",
      "## 편지",
      "2027년 12월 31일의 내가 2026년 11월의 나에게 편지를 쓴다. 작년 이맘때 올해 내년이 떠올라.",
    ].join("\n");
    const out = postprocessSection(md, 36, { jobId: "answer_futureLetters", asOf, allowedSectionIds: ["answer", "futureLetters"] }).markdown;
    assert.ok(out.includes("2026년은 쉬어."));
    assert.ok(out.includes("작년 이맘때 올해 내년"));
    assert.ok(out.includes("편지를 써."));
    assert.equal(out.includes("2025년"), false);
  });

  it("예전 저장본의 '2025년'은 편지에서 결제 연도로 되돌린다", () => {
    assert.equal(fixLetterEarlyYears("2025년 이맘때의 내가 2026년과 2027년을 봐.", asOf), "2026년 이맘때의 내가 2026년과 2027년을 봐.");
  });

  it("대운 라벨: 이미 많은 기운이 더해지면 과열·과다 주의, 부족한 기운이면 도움", () => {
    const items = buildDaewoonPromptItems(golden.chart);
    const by = new Map(items.map((d) => [`${d.stem}${d.branch}`, d]));
    assert.match(by.get("丙戌")!.effectLabel, /이미 많은 기운\(불\) 더해짐 → 과열·과다 주의/);
    assert.equal(by.get("丙戌")!.addsExcessElement, true);
    assert.match(by.get("丁亥")!.effectLabel, /부족한 기운\(물\) 들어옴 → 도움/);
    assert.match(by.get("丁亥")!.effectLabel, /이미 많은 기운\(불\)/);
    const p = buildSectionUserPrompt({ chart: golden.chart, core: golden.core, ilju: getIljuProfile(golden.chart.ilju), previewText: "", job: SECTION_JOBS.find((j) => j.jobId === "daewoon")! });
    assert.match(p, /effectLabel/);
    assert.match(SYSTEM_PROMPT, /effectLabel\(코드가 계산\)과 반대로 해석하지 마/);
  });

  it("달 개수 숫자 모순: '달이 하나 있어' 뒤에 두 달 나열", () => {
    const bad = inspectMonthCountContradictions(["그런데 조심해야 할 달이 하나 있어. 2027년 3월과 2027년 6월은 큰 결정을 미뤄."]);
    assert.equal(bad.length, 1);
    assert.equal(bad[0].declared, 1);
    assert.equal(bad[0].listed, 2);
    assert.equal(inspectMonthCountContradictions(["조심해야 할 달이 둘 있어. 2027년 3월과 2027년 6월이야."]).length, 0);
    assert.equal(inspectMonthCountContradictions(["조심해야 할 달이 하나 있어. 2027년 6월이야."]).length, 0);
  });
});

describe("8차 후속: 이미 한글인 오행 말의 조사·정의 문장", () => {
  it("나무과 물는 → 나무와 물은, 흙를 → 흙을, 물가·불가는 그대로", () => {
    const out = postprocessSection("쇠와 불에 기운이 쏠렸고, 나무과 물는 명식에 없어. 흙를 채워. 물가가 올라. 불가능해.", 36, { jobId: "myeongsik" }).markdown;
    assert.ok(out.includes("나무와 물은 명식에 없어"));
    assert.ok(out.includes("흙을 채워"));
    assert.ok(out.includes("물가가 올라"));
    assert.ok(out.includes("불가능해"));
  });

  it("'2026년이고, 이 해의 테마는'을 '2026년의 테마는'으로", () => {
    const out = postprocessSection("올해는 2026년이고, 이 해의 테마는 '기준 점검'이야.", 36, { jobId: "intro_letter", asOf: "2026-11-18T03:00:00.000Z", mainYear: 2027 }).markdown;
    assert.ok(out.includes("2026년의 테마는"));
    assert.equal(out.includes("2026년이고"), false);
  });
});

import { addEoToBareYear, replaceRelativeYearsWithBase } from "../src/lib/ai/postprocess.ts";
import { assembleThreeYears } from "../src/lib/report/three-years.ts";

describe("9차(마지막 정리): 조사·연도 문맥", () => {
  it("'열을 식혀 줄 물가 필요한'의 물가→물이(서술어가 올 때만)", () => {
    const out = postprocessSection("여름 초입에 태어났는데 물이 없으니, 열을 식혀 줄 물가 필요한 구조야. 물가가 올라. 불가능해.", 36, { jobId: "myeongsik" }).markdown;
    assert.ok(out.includes("줄 물이 필요한 구조야"));
    assert.ok(out.includes("물가가 올라."));
    assert.ok(out.includes("불가능해."));
  });

  it("한자 오행 뒤 '가/이'도 받침에 맞춘다", () => {
    assert.equal(normalizeElementHanja("열을 식혀 줄 水가 필요해. 火가 세고 金이 많아."), "열을 식혀 줄 물이 필요해. 불이 세고 쇠가 많아.");
  });

  it("연도 뒤에 동사구가 바로 오면 '에'를 붙인다(이번 golden의 직업운·건강운 문장)", () => {
    assert.equal(addEoToBareYear("그러니 2026년 서두르기보다 2027년에 제대로 옮기는 그림이야."), "그러니 2026년에 서두르기보다 2027년에 제대로 옮기는 그림이야.");
    assert.equal(addEoToBareYear("2026년 점검한 기준을 들고 자리를 잡아 가."), "2026년에 점검한 기준을 들고 자리를 잡아 가.");
    assert.equal(addEoToBareYear("2026년 쌓인 피로를 연말 전에 털어 내."), "2026년에 쌓인 피로를 털어 내.".replace("털어 내.", "연말 전에 털어 내.").replace("를 연말 전에", "를 연말 전에"));
    // 명사구는 그대로
    assert.equal(addEoToBareYear("2026년 남은 시간과 2026년 방향을 봐."), "2026년 남은 시간과 2026년 방향을 봐.");
  });

  it("복기 필드는 올해=복기 해, 신년·열두 달 필드는 올해=신년 해로 치환한다", () => {
    assert.equal(replaceRelativeYearsWithBase("올해 정리한 기준은 내년에 쓰고 작년은 잊어.", 2027), "2027년 정리한 기준은 2028년에 쓰고 2026년은 잊어.");
    assert.equal(replaceRelativeYearsWithBase("올해는 쉬어.", 2026), "2026년은 쉬어.");
    const chart = golden.chart;
    const core = golden.core;
    const data = {
      oneLine: "한 줄",
      review: { text: "올해는 점검의 해였어.", evidence: "근거", advice: "쉬어." },
      reviewHeavy: { text: "올해 5월이 무거웠어.", evidence: "근거", advice: "쉬어." },
      main: { text: "올해는 움직이는 해야.", evidence: "근거", advice: "움직여." },
      months: (golden.core.months as { ym: string }[])
        .filter((m) => m.ym.startsWith("2027-"))
        .map((m) => ({ ym: m.ym, text: m.ym === "2027-12" ? "올해 얻은 자리를 다지며 마무리해. 한 해를 닫아." : "이 달이야. 한 문장 더야." })),
      monthsAdvice: "올해 정리한 기준을 달력에 옮겨.",
      summary: { text: "두 해야.", evidence: "근거", advice: "해." },
    };
    const md = assembleThreeYears(chart, core, data as never);
    assert.ok(md.includes("2026년은 점검의 해였어."));
    assert.ok(md.includes("2026년 5월이 무거웠어."));
    assert.ok(md.includes("2027년은 움직이는 해야."));
    assert.ok(md.includes("2027년 얻은 자리를 다지며"));
    assert.ok(md.includes("✅ 아씨의 한마디: 2027년 정리한 기준을 달력에 옮겨."));
    const dec = md.slice(md.indexOf("2027년 12월 ·"));
    assert.equal(dec.split("📜")[0].includes("2026년"), false);
  });

  it("저장본의 신년 달 항목에서 조사 없이 동사구가 오는 '2026년 얻은'은 신년 해로 바로잡고 '에'를 붙인다", () => {
    const md = ["**2027년 12월 · 쉬어 가는 달 · ★★☆☆☆**", "한 해를 닫는 달이야. 2026년 얻은 자리를 다지며 마무리하면 돼.", "", "📜 근거: 壬子월"].join("\n");
    const out = postprocessSection(md, 36, { jobId: "threeYears", asOf: "2026-11-18T03:00:00.000Z", mainYear: 2027 }).markdown;
    assert.ok(out.includes("2027년에 얻은 자리를 다지며"));
    assert.equal(out.includes("2026년"), false);
  });
});

import { devNowOverride, reportNow } from "../src/lib/now.ts";
import { getReportYears } from "../src/lib/years.ts";
import { shouldAutoAudit } from "../src/lib/dev-audit.ts";
import { fixRedundantEndings, REDUNDANT_ENDING_RE } from "../src/lib/report/typos.ts";

describe("10차: DEV_NOW·자동 감사·어미 중복", () => {
  it("DEV_NOW가 개발 환경에서만 결제 시각을 바꾸고 getReportYears가 따른다", () => {
    const dev = { NODE_ENV: "development", DEV_NOW: "2026-03-15T12:00:00+09:00" };
    const at = reportNow(dev);
    assert.deepEqual(getReportYears(at), { review: 2025, main: 2026 });
    const dev2 = { NODE_ENV: "development", DEV_NOW: "2026-11-18T12:00:00+09:00" };
    assert.deepEqual(getReportYears(reportNow(dev2)), { review: 2026, main: 2027 });
    // 운영에서는 무시, 잘못된 값도 무시
    assert.equal(devNowOverride({ NODE_ENV: "production", DEV_NOW: "2026-03-15" }), null);
    assert.equal(devNowOverride({ NODE_ENV: "development", DEV_NOW: "엉터리" }), null);
    assert.equal(devNowOverride({ NODE_ENV: "development" }), null);
    // 6월 30일 / 7월 1일 경계
    assert.deepEqual(getReportYears(new Date("2026-06-30T12:00:00+09:00")), { review: 2025, main: 2026 });
    assert.deepEqual(getReportYears(new Date("2026-07-01T12:00:00+09:00")), { review: 2026, main: 2027 });
  });

  it("자동 감사는 next dev에서만 켜진다", () => {
    assert.equal(shouldAutoAudit({ NODE_ENV: "development" }), true);
    assert.equal(shouldAutoAudit({ NODE_ENV: "production" }), false);
    assert.equal(shouldAutoAudit({}), false);
    assert.equal(shouldAutoAudit({ NODE_ENV: "development", MOCK_AI: "1" }), false);
    assert.equal(shouldAutoAudit({ NODE_ENV: "development", DEV_AUTO_AUDIT: "0" }), false);
    assert.equal(shouldAutoAudit({ NODE_ENV: "development", NODE_TEST_CONTEXT: "child" }), false);
  });

  it("'수 있었을 수도 있어' 중복 어미를 줄이고 감사 패턴이 원형을 잡는다", () => {
    assert.equal(fixRedundantEndings("9월에 더 좋은 자리로 갈 수 있었을 수도 있어."), "9월에 더 좋은 자리로 갈 수도 있었어.");
    assert.equal(fixRedundantEndings("할 수 있을 수도 있어."), "할 수도 있어.");
    REDUNDANT_ENDING_RE.lastIndex = 0;
    assert.ok(REDUNDANT_ENDING_RE.test("갈 수 있었을 수도 있어"));
    REDUNDANT_ENDING_RE.lastIndex = 0;
    assert.equal(REDUNDANT_ENDING_RE.test("갈 수도 있었어"), false);
    const out = postprocessSection("그때 정리했다면 9월에 더 좋은 자리로 갈 수 있었을 수도 있어.", 36, { jobId: "answer_futureLetters" }).markdown;
    assert.ok(out.includes("갈 수도 있었어."));
  });
});
