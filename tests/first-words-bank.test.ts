/* 첫마디 문장 은행(2026-12-05): 은행 항목·감사·다리 문장·결제 후 첫마디 장 연결·명식 표 순서 */
process.env.MOCK_AI = "1";
process.env.MOCK_AI_FAST = "1";

import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import bank from "../src/config/first-words-bank.json" with { type: "json" };
import { generateSection } from "../src/lib/ai/generate.ts";
import { mockCoreInsight } from "../src/lib/ai/mock.ts";
import { SECTION_JOBS } from "../src/lib/ai/sections.ts";
import { injectFactBlocks } from "../src/lib/report/facts.ts";
import { analysisOf } from "../src/lib/saju/analysis/chart-analysis.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { auditBankEntry, bankEntryOf, bankSize, bridgeOf, concernPhraseOf, introPrefixOf, introRepeats, type BankEntry } from "../src/lib/saju/first-words-bank.ts";
import { buildFirstWords } from "../src/lib/saju/first-words.ts";
import { getIljuProfile } from "../src/lib/saju/ilju.ts";
import { buildPrePay } from "../src/lib/saju/pre-pay.ts";

const mk = (over: Record<string, unknown> = {}) =>
  computeChart({ name: "합성", gender: "F", calendar: "solar", year: 1993, month: 3, day: 9, hour: 14, minute: 10, concern: "돈", question: null, maritalStatus: "single", asOf: "2026-12-02T12:00:00+09:00", ...over } as never);

describe("은행 데이터", () => {
  it("60 일주 × 힘 2종 = 120개, 모두 감사 통과", () => {
    assert.equal(bankSize(bank as never), 120);
    for (const [ilju, row] of Object.entries(bank as Record<string, Record<string, BankEntry>>)) {
      for (const p of ["strong", "weak"]) {
        const iss = auditBankEntry(row[p]);
        assert.equal(iss.length, 0, `${ilju}/${p}: ${iss.map((i) => i.code + ":" + i.sentence).join(" | ")}`);
      }
    }
  });
  it("감사: 일주 소개·내 편·오행 개수·금지 첫머리·다리 선점을 잡는다", () => {
    const ok = (body: string[]): BankEntry => ({ hook: "고개는 끄덕였는데 이미 네 방식대로 하고 있지?", body });
    const base = ["누가 조언하면 끝까지 듣고 고맙다고 해.", "돌아서면 벌써 순서를 다시 짜고 있어.", "남들은 말귀 밝은 사람으로 봐.", "결정만은 남에게 안 넘겨.", "그래서 혼자 오래 끙끙 앓아.", "주변은 네가 괜찮은 줄 알아.", "도와 달라는 말은 맨 마지막에 꺼내."];
    assert.equal(auditBankEntry(ok(base)).length, 0);
    const bad = (s: string) => auditBankEntry(ok([s, ...base.slice(1)])).map((i) => i.code);
    assert.ok(bad("네 일주는 갑자일주야 그래서 고집이 있어.").includes("일주 소개"));
    assert.ok(bad("내 편이 많아서 늘 든든해 하는 편이야.").includes("내 편 이야기"));
    assert.ok(bad("돈 기운이 거의 없어서 늘 빠듯해.").includes("오행 개수 이야기"));
    assert.ok(bad("흙 기운이 하나도 없어서 불안해.").includes("오행 개수 이야기"));
    assert.ok(bad("겉과 속이 달라서 힘들어하는 사람이야.").includes("금지 첫머리"));
    assert.ok(bad("2021년에 크게 힘든 일이 있었을 거야 정말.").includes("지난해 사건"));
    assert.ok(bad("몸이 아프면 병원에 가는 게 먼저야 꼭.").includes("건강 이야기"));
    assert.ok(bad("반드시 결혼하게 되는 사람이야 너는 말이야.").includes("확정 예측"));
    assert.ok(bad("남편이 늘 네 편이 되어 줄 거야 아마도.").includes("혼인·자녀 전제"));
    assert.ok(bad("근데 진짜 이야기는 여기서부터야 정말로.").includes("다리 문장 선점"));
    assert.ok(auditBankEntry({ hook: base[0], body: base }).some((i) => i.code === "한 줄·본문 반복"));
    assert.ok(auditBankEntry(ok(base.slice(0, 4))).some((i) => i.code === "본문 문장 수"));
  });
});

describe("미리보기 첫마디", () => {
  it("기본은 bank: 일주+힘으로 항목을 꺼내 hook·본문·다리를 돌려준다(AI 0회)", () => {
    const chart = mk();
    const e = bankEntryOf(chart)!;
    assert.ok(e);
    const fw = buildFirstWords(chart);
    assert.equal(fw.mode, "bank");
    assert.equal(fw.hook, e.hook);
    assert.deepEqual(fw.sentences, e.body);
    assert.equal(fw.bridge, bridgeOf(chart));
    assert.ok(!fw.sentences.some((s) => /네 일주는/.test(s)));
    assert.equal(buildPrePay(chart).hook, e.hook);
  });
  it("힘이 다르면 같은 일주라도 다른 항목(strong/weak)", () => {
    const row = (bank as Record<string, Record<string, BankEntry>>)["갑자"];
    assert.notEqual(row.strong.hook, row.weak.hook);
  });
  it("PREVIEW_MODE=code면 예전 사실표 문장(비상용)", () => {
    process.env.PREVIEW_MODE = "code";
    try {
      const fw = buildFirstWords(mk());
      assert.equal(fw.mode, "code");
      assert.ok(fw.sentences.some((s) => /네 일주는/.test(s)));
    } finally {
      delete process.env.PREVIEW_MODE;
    }
  });
});

describe("다리(노란 문장)", () => {
  it("형식: 진짜 이야기 → 신년 연도·흐름 → 특히 네가 신경 쓰는 {고민}… 말이야…", () => {
    const chart = mk();
    const b = bridgeOf(chart);
    assert.match(b, /^근데 진짜 이야기는 여기서부터야\. 네 2027년에는 .+… 특히 네가 신경 쓰는 돈 문제는 말이야…$/);
    assert.ok(!/좋은 해|나쁜 해|조심|기회가 열/.test(b), "결론을 말하지 않는다");
  });
  it("고민 분야 표현", () => {
    const map: Record<string, string> = { 돈: "돈 문제", 사랑: "사랑", 일: "일", 가족: "가족 일", 방향: "앞으로의 방향" };
    for (const [c, w] of Object.entries(map)) assert.equal(concernPhraseOf(mk({ concern: c })), w, c);
  });
  it("질문을 썼으면 질문 주제가 우선", () => {
    assert.equal(concernPhraseOf(mk({ concern: "돈", question: "이직을 해도 될까요?" })), "일");
  });
  it("조사: 받침 있으면 은, 없으면 는", () => {
    assert.match(bridgeOf(mk({ concern: "사랑" })), /사랑은 말이야…$/);
    assert.match(bridgeOf(mk({ concern: "돈" })), /돈 문제는 말이야…$/);
  });
  it("미혼에게는 자녀 흐름을 쓰지 않는다", () => {
    for (let y = 1980; y < 2000; y += 3) assert.ok(!/자녀/.test(bridgeOf(mk({ year: y }))), String(y));
  });
});

describe("결제 후 첫마디 장", () => {
  const prefixOf = (chart: ReturnType<typeof mk>) => introPrefixOf(chart)!;
  it("화면에 보인 본문+다리가 장 맨 앞에 그대로 붙는다(hook 제외), 두 번 붙지 않는다", async () => {
    const chart = mk();
    const e = bankEntryOf(chart)!;
    const p = prefixOf(chart);
    assert.equal(p, `${e.body.join(" ")} ${bridgeOf(chart)}`);
    assert.ok(!p.includes(e.hook));
    const once = injectFactBlocks("intro_letter", "## 첫마디\n\n이어 쓰는 글이야.", chart);
    assert.ok(once.includes(p));
    assert.equal(injectFactBlocks("intro_letter", once, chart), once);
    assert.ok(once.indexOf(p) < once.indexOf("이어 쓰는 글이야."));
  });
  it("MOCK 생성 결과도 앞부분이 그대로이고 한 번만 나온다", async () => {
    const chart = mk();
    const core = await mockCoreInsight(chart);
    const r = await generateSection({ chart, core, ilju: getIljuProfile(chart.ilju), previewText: "", job: SECTION_JOBS.find((j) => j.jobId === "intro_letter")! });
    const p = prefixOf(chart);
    assert.ok(r.markdown.includes(p), r.markdown.slice(0, 300));
    assert.equal(r.markdown.split(p).length - 1, 1);
  });
  it("되풀이 감사: 앞부분과 같은 말을 이어 쓴 글에서 잡는다", () => {
    const chart = mk();
    const e = bankEntryOf(chart)!;
    assert.deepEqual(introRepeats(prefixOf(chart), "2027년은 일과 돈이 함께 움직이는 해라서 계획을 먼저 세워 두면 좋아."), []);
    assert.equal(introRepeats(prefixOf(chart), e.body[1].split(/(?<=[.!?…])\s+/)[0]).length, 1);
  });
  it("은행이 꺼져 있으면(code) 장 앞에 붙이지 않는다", () => {
    process.env.PREVIEW_MODE = "code";
    try {
      assert.equal(introPrefixOf(mk()), null);
    } finally {
      delete process.env.PREVIEW_MODE;
    }
  });
});

describe("명식 표 순서", () => {
  it("결제 직전·리포트 화면·A4 모두 시주·일주·월주·연주, 시간 모름은 시주 칸에 '모름'", () => {
    const pre = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8");
    assert.ok(pre.indexOf('label: "시주"') < pre.indexOf('label: "일주"') && pre.indexOf('label: "일주"') < pre.indexOf('label: "월주"') && pre.indexOf('label: "월주"') < pre.indexOf('label: "연주"'));
    for (const f of ["src/components/report/ReportDocument.tsx", "src/lib/report-a4/a4-html.tsx"]) {
      const s = fs.readFileSync(f, "utf8");
      assert.ok(s.includes("모름"), f);
    }
    assert.ok(analysisOf(mk()));
  });
});
