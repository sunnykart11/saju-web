import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { nameWithAYa } from "../src/lib/saju/name.ts";
import { ORPHAN_PARTICLE_RES, nameVocativeParticleRe, normalizeNameUsage, repairOrphanParticles } from "../src/lib/report/name-usage.ts";
import { limitNameVocative, postprocessSection } from "../src/lib/ai/postprocess.ts";

describe("이름 사용: 호칭만, 넘치면 전체 삭제, 문장 속 이름은 너", () => {
  it("호칭 조사는 받침으로: 1~3글자 이름", () => {
    assert.equal(nameWithAYa("용"), "용아"); // 받침 있음
    assert.equal(nameWithAYa("수"), "수야"); // 받침 없음
    assert.equal(nameWithAYa("지수"), "지수야");
    assert.equal(nameWithAYa("민준"), "민준아");
    assert.equal(nameWithAYa("김하늘"), "김하늘아"); // ㄹ 받침
  });

  it("넘치는 호칭은 '용아, ' 전체를 지우고 조사를 남기지 않는다", () => {
    const md = "용아, 첫째야. 용아, 둘째야. 용아, 셋째야.\n용아, 오늘 저녁엔 쉬어.";
    const out = normalizeNameUsage(md, "용", 2);
    assert.ok(out.startsWith("용아, 첫째야. 용아, 둘째야."));
    assert.ok(out.includes("셋째야."));
    assert.equal(out.includes("용아, 셋째"), false);
    assert.ok(out.includes("\n오늘 저녁엔 쉬어."));
    assert.equal(/(^|[\s.])아,/.test(out), false);
  });

  it("문장 속 이름(주어·목적어)은 '너'로 바꾼다", () => {
    assert.equal(normalizeNameUsage("증상을 버티는 건 용에게 가장 위험해.", "용", 2), "증상을 버티는 건 너에게 가장 위험해.");
    assert.equal(normalizeNameUsage("용아는 납득이 되면 움직이는 사람이야.", "용", 2), "너는 납득이 되면 움직이는 사람이야.");
    assert.equal(normalizeNameUsage("용아가 먼저 손을 내밀어. 용이도 알지.", "용", 2), "네가 먼저 손을 내밀어. 너도 알지.");
    assert.equal(normalizeNameUsage("지수는 오늘 쉬어. 지수를 믿어.", "지수", 2), "너는 오늘 쉬어. 너를 믿어.");
    assert.equal(normalizeNameUsage("민준이가 서두르면 안 돼.", "민준", 2), "네가 서두르면 안 돼.");
  });

  it("받침에 안 맞는 호칭은 바로잡는다(용야→용아, 지수아→지수야)", () => {
    assert.equal(normalizeNameUsage("용야, 쉬어.", "용", 2), "용아, 쉬어.");
    assert.equal(normalizeNameUsage("지수아, 쉬어.", "지수", 2), "지수야, 쉬어.");
  });

  it("1글자 이름은 낱말 안의 글자를 건드리지 않는다", () => {
    const md = "용기를 내. 용아, 괜찮아. 용돈도 아껴.";
    assert.equal(normalizeNameUsage(md, "용", 2), md);
  });

  it("이름만 지워져 조사가 홀로 남은 저장본을 고친다", () => {
    assert.equal(repairOrphanParticles("증상을 스스로 판단해서 버티는 건 에게 가장 위험한 방식이야."), "증상을 스스로 판단해서 버티는 건 너에게 가장 위험한 방식이야.");
    assert.equal(repairOrphanParticles("앞 문장이야.\n는 납득이 되면 움직이는 사람이니 쉬워."), "앞 문장이야.\n너는 납득이 되면 움직이는 사람이니 쉬워.");
    assert.equal(repairOrphanParticles("야, 오늘 저녁엔 쉬어."), "오늘 저녁엔 쉬어.");
    // 정상 문장은 그대로("이 해는", "에게" 붙은 말)
    assert.equal(repairOrphanParticles("이 해는 길어. 친구에게 말해."), "이 해는 길어. 친구에게 말해.");
  });

  it("감사 패턴이 홀로 남은 조사와 '이름+아+조사'를 잡는다", () => {
    const hit = (s: string) => ORPHAN_PARTICLE_RES.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.ok(hit("버티는 건 에게 위험해."));
    assert.ok(hit("앞이야. 는 납득이 되면"));
    assert.ok(hit("야, 오늘 저녁엔"));
    assert.equal(hit("친구에게 말해. 이 해는 길어."), false);
    const re = nameVocativeParticleRe("용");
    assert.ok(re.test("용아는 쉬어."));
    re.lastIndex = 0;
    assert.equal(re.test("용아, 쉬어. 용기는 있어."), false);
  });

  it("후처리 전체: 이름 정리 + 홀로 남은 조사 복구", () => {
    const out = postprocessSection("용아, 하나. 용아, 둘. 용아, 셋. 용아는 쉬어.", 36, { jobId: "health", name: "용" }).markdown;
    assert.equal(/(^|[\s.])(는|에게|야|아),?\s/.test(out), false);
    assert.ok(out.includes("너는 쉬어."));
    assert.equal(limitNameVocative("용아, 가. 용아, 나. 용아, 다.", "용", 1).split("용아").length - 1, 1);
  });
});

import { buildFixedCoreMonths } from "../src/lib/saju/month-scores.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { buildDaewoonPromptItems } from "../src/lib/ai/prompts.ts";
import { classifyQuestion, questionFocus } from "../src/lib/report/question-type.ts";

const sample = {
  name: "용",
  gender: "M" as const,
  calendar: "solar" as const,
  year: 1990,
  month: 5,
  day: 15,
  hour: 10,
  minute: 30,
  concern: "돈",
  question: "올해 집을 사도 될까?",
  maritalStatus: "single" as const,
  asOf: "2026-11-29T22:36:27+09:00",
};

describe("별점·태그 일치, 대운 만 나이·구간", () => {
  it("좋은 달 4개 이상, 다지기 3개, 쉬어 가는 달·조심할 달 2개 이하", () => {
    const months = buildFixedCoreMonths(computeChart(sample));
    for (const m of months) {
      if (["기회", "재물", "귀인", "연애"].includes(m.tag)) assert.ok(m.score >= 4, `${m.ym} ${m.tag} ${m.score}`);
      else if (m.tag === "다지기") assert.equal(m.score, 3, `${m.ym}`);
      else assert.ok(m.score <= 2, `${m.ym} ${m.tag} ${m.score}`);
    }
  });

  it("대운 시작 나이는 시작일 기준 만 나이이고 구간 문자열은 코드가 준다", () => {
    const chart = computeChart(sample);
    const birth = { y: 1990, m: 5, d: 15 };
    for (const d of chart.daewoon) {
      const [y, m, day] = (d.startDate as string).split("-").map(Number);
      let age = y - birth.y;
      if (m < birth.m || (m === birth.m && day < birth.d)) age -= 1;
      assert.equal(d.startAge, age, d.startDate);
    }
    const items = buildDaewoonPromptItems(chart);
    for (let i = 0; i < items.length - 1; i++) {
      assert.equal(items[i].ageRange, `${items[i].startAge}~${items[i + 1].startAge - 1}세`);
    }
    assert.match(items[items.length - 1].ageRange, /^\d+세~$/);
  });
});

describe("질문 유형", () => {
  it("질문·고민으로 유형을 나누고 시기 문구가 유형에 맞다", () => {
    assert.equal(classifyQuestion("올해 이직해도 될까?", "방향"), "career");
    assert.equal(classifyQuestion("올해 집을 사도 될까?", "돈"), "money");
    assert.equal(classifyQuestion("언제 결혼할 수 있을까?", "사랑"), "marriage");
    assert.equal(classifyQuestion("새 사람을 만날 수 있을까?", "사랑"), "love");
    assert.equal(classifyQuestion("수술 시기가 궁금해", "건강"), "health");
    assert.equal(classifyQuestion(null, "가족"), "family");
    assert.equal(classifyQuestion("", "일"), "career");
    assert.equal(classifyQuestion(null, "방향"), "direction");
    assert.match(questionFocus("career"), /이직/);
    for (const t of ["money", "love", "marriage", "health", "family"] as const) assert.equal(/이직/.test(questionFocus(t)), false, t);
  });
});

import { replaceRelativeYears, addEoToBareYear } from "../src/lib/ai/postprocess.ts";
import { shapeIntro } from "../src/lib/report/intro.ts";
import { META_RULE_LEAK, D_DAY_LEAK } from "../src/lib/ai/forbidden-phrases.ts";
import { sanitizePreviewForPrompt } from "../src/lib/ai/prompts.ts";
import { collectCorrectableSentences, buildStyleRewriteUserPrompt } from "../src/lib/ai/style-rewrite.ts";

describe("상대 연도: 다른 연도가 있으면 코드는 바꾸지 않고 교정으로 넘긴다", () => {
  const asOf = "2026-11-29T13:36:27.000Z";
  it("다른 연도가 없는 문장만 치환한다", () => {
    assert.equal(replaceRelativeYears("올해는 쉬고 내년에 움직여.", asOf), "2026년은 쉬고 2027년에 움직여.");
    assert.equal(replaceRelativeYears("내년 쓸 돈을 모아.", asOf), "2027년 쓸 돈을 모아.");
    assert.equal(addEoToBareYear("2027년 쓸 돈을 모아."), "2027년에 쓸 돈을 모아.");
  });

  it("같은 문장에 다른 연도가 있으면 그대로 두고 교정 대상이 된다(틀린 사례 방지)", () => {
    for (const s of [
      "2027년 12월에 내년을 위한 계획을 세워.",
      "11월이라 올해도 2026년 재물이 살아 있는 달이야.",
      "올해 남은 2026년 12월은 쉬어 가는 달이야.",
    ]) {
      const out = replaceRelativeYears(s, asOf);
      assert.equal(out, s, s);
      assert.ok(collectCorrectableSentences(s).length >= 1, s);
    }
  });

  it("교정 프롬프트에 결제일과 복기·신년 해가 들어간다", () => {
    const sents = collectCorrectableSentences("올해 남은 2026년 12월은 쉬어 가는 달이야.");
    const p = buildStyleRewriteUserPrompt(sents, { payDateLabel: "2026년 11월 29일", reviewYear: 2026, mainYear: 2027 });
    assert.match(p, /결제일은 2026년 11월 29일/);
    assert.match(p, /신년 해 2027년/);
    assert.match(p, /YYYY년/);
  });

  it("편지(futureLetters) 구간의 올해·작년은 교정 대상이 아니다", () => {
    const md = "<<<SAJU:futureLetters>>>\n## 편지\n올해는 정말 길었어. 작년의 나는 몰랐지.";
    assert.equal(collectCorrectableSentences(md).length, 0);
  });

  it("'이달'·'이번 달'을 상대 시간으로 본다", () => {
    const hit = (s: string) => D_DAY_LEAK.some((re) => ((re.lastIndex = 0), re.test(s)));
    assert.ok(hit("이달은 쉬어."));
    assert.ok(hit("이번 달 안에 끝내."));
    assert.equal(hit("이 달은 쉬어."), false);
  });

  it("'N년 남은 N년 M월' 겹침을 정리한다", () => {
    const out = postprocessSection("2026년 남은 2026년 12월은 쉬어 가는 달이야.", 36, { jobId: "career" }).markdown;
    assert.ok(out.includes("2026년 남은 12월은"));
  });

  it("'이 해는'이 '이해는'으로 붙은 것을 되돌린다", () => {
    const out = postprocessSection("시기는 2027년이야. 이해는 말이 터지는 해라서 쌓은 게 나와.", 36, { jobId: "answer_futureLetters" }).markdown;
    assert.ok(out.includes("이 해는 말이 터지는 해라서"));
    const ok = postprocessSection("이해는 쉽지 않아. 그래도 해 봐.", 36, { jobId: "health" }).markdown;
    assert.ok(ok.includes("이해는 쉽지 않아"));
  });
});

describe("고정 문장·첫마디", () => {
  it("'그런데 조심해야 할 달이 하나 있어.' 티저를 프롬프트에서 빼고 본문에서도 지운다", () => {
    const pv = "2027년은 자리와 약속이 굳어지는 해. 그런데 조심해야 할 달이 하나 있어.\n다른 줄";
    assert.equal(sanitizePreviewForPrompt(pv).includes("조심해야 할 달이"), false);
    assert.ok(META_RULE_LEAK.some((re) => ((re.lastIndex = 0), re.test("그런데 조심해야 할 달이 하나 있어."))));
    const out = postprocessSection("2027년은 참았던 말이 터지는 해야. 그런데 조심해야 할 달이 하나 있어. 다음 이야기야. 둘째 이야기야. 셋째 이야기야.", 36, { legacyDeletions: true, jobId: "threeYears" }).markdown;
    assert.equal(out.includes("조심해야 할 달이"), false);
    assert.ok(out.includes("다음 이야기야."));
  });

  it("첫마디는 최적 달 외의 월 이야기(지금은 2026년 11월)를 지운다", () => {
    const rules = { mainYear: 2027, reviewYear: 2026, hookLines: [], best: { year: 2027, month: 2 } };
    const md = "## 혜안아씨의 첫마디\n\n막막하구나. 지금은 2026년 11월 말이야. 가장 좋은 때는 2027년 2월이야.";
    const out = shapeIntro(md, rules);
    assert.equal(out.includes("2026년 11월"), false);
    assert.ok(out.includes("가장 좋은 때는 2027년 2월이야."));
  });
});

import { inspectSectionMonthConflicts } from "../src/lib/report/audit-checks.ts";

describe("11차: 오탐 보정", () => {
  it("'점수가 나는'은 '성과가 나는'으로", () => {
    const out = postprocessSection("유지와 정돈에서 점수가 나는 때야.", 36, { jobId: "daewoon" }).markdown;
    assert.ok(out.includes("성과가 나는 때야"));
  });

  it("조심할 달을 '미루는 게 좋아'로 말한 문장은 추천 충돌이 아니다", () => {
    const md = "2027년 7월과 8월은 조심할 달이야. 7월과 8월은 씀씀이가 커지기 쉬워서 큰 계약은 미루는 게 좋아.";
    assert.equal(inspectSectionMonthConflicts(md, ["2027-07", "2027-08"]).length, 0);
    const bad = "2027년 7월은 계약하기 좋아.";
    assert.equal(inspectSectionMonthConflicts(bad, ["2027-07"]).length, 1);
  });
});
