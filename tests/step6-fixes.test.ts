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
    const md = "돈 이야기야. 그리고 이직 시기는 ‘아씨에게 물은 한 가지’에서 따로 짚었어. 재물이 가장 크게 움직이는 시기, 그리고 인연이 들어오는 시기 — 둘 다 여기에 적어 뒀다. 끝이야.";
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
