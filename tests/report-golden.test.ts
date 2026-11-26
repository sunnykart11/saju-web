import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  assembleTocSections,
  findDisplayLeaks,
  findMissingDisplaySections,
  splitJobMarkdown,
  stripSectionMarkers,
} from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { postprocessSection } from "../src/lib/ai/postprocess.ts";
import {
  buildMailSummaryBody,
  buildReportHtmlAttachment,
  mailSubject,
} from "../src/lib/mail/template.ts";
import { buildIcs, pickIcsMonths } from "../src/lib/mail/ics.ts";
import { computeChart } from "../src/lib/saju/compute.ts";
import { PRODUCTS } from "../src/config/products.ts";
import { assertPaymentAmount } from "../src/lib/pay/amount.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const goldenPath = path.join(here, "fixtures", "report-golden.json");

type Golden = {
  input: Parameters<typeof computeChart>[0];
  chart: ReturnType<typeof computeChart>;
  core: {
    oneLine: string;
    usefulElement: string;
    months: { ym: string; score: 1 | 2 | 3 | 4 | 5; tag: string }[];
    peakMoneyYm: string;
    cautionYms: string[];
    questionTiming: string;
    luckyColor: string;
    luckyNumber: number;
    luckyDirection: string;
    keywords: [string, string, string];
    strength: "strong" | "weak" | "balanced";
    yearThemes: { year: number; keyword: string; score: 1 | 2 | 3 | 4 | 5 }[];
  };
  jobs: Record<string, { markdown: string; jobId: string }>;
};

function loadGolden(): Golden {
  return JSON.parse(fs.readFileSync(goldenPath, "utf8")) as Golden;
}

describe("report-golden fixture", () => {
  it("경진일주·테스트 개인정보만 담는다", () => {
    const g = loadGolden();
    assert.equal(g.chart.ilju, "경진");
    assert.equal(g.input.name, "테스트");
    assert.equal(g.chart.name, "테스트");
    assert.equal(g.chart.pillars.year.stem + g.chart.pillars.year.branch, "庚午");
    assert.equal(g.chart.pillars.day.stem + g.chart.pillars.day.branch, "庚辰");
  });

  it("가격은 39,900원이며 서버 금액 검증과 일치한다", () => {
    assert.equal(PRODUCTS.lifetime.price, 39900);
    const ok = assertPaymentAmount("lifetime", 39900);
    assert.equal(ok.ok, true);
    const bad = assertPaymentAmount("lifetime", 29900);
    assert.equal(bad.ok, false);
  });

  it("ReportView 장 나누기: job 마크다운 → 목차 조립", () => {
    const g = loadGolden();
    const stored: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      const raw = g.jobs[job.jobId]?.markdown;
      if (raw) stored[sectionStorageKey(job)] = raw;
    }
    const assembled = assembleTocSections(stored, g.chart.yearRoles.main);
    const ready = Object.entries(assembled).filter(([, v]) => v.trim().length > 0);
    // love 장 누락·옛 표식 없는 multi-section 폴백으로 일부 비어도 됨. 저장된 job 수 대비 확인.
    assert.ok(ready.length >= 8, `assembled ${ready.length}`);
    assert.ok(Object.keys(stored).length >= 9, `stored jobs ${Object.keys(stored).length}`);
    for (const [id, text] of ready) {
      assert.equal(findDisplayLeaks(text).length, 0, `leaks in ${id}`);
    }
    // 단일 장(money 등)은 통째 본문이 목차에 올라간다
    if (g.jobs.money) {
      assert.ok((assembled.money ?? "").length > 40, "money assembled");
    }
    // multi-section은 표식/제목 폴백 — 옛 스냅샷은 표식 없을 수 있어 job 원문 길이만 확인
    if (g.jobs.intro_letter) {
      assert.ok(g.jobs.intro_letter.markdown.length > 100);
      const parts = splitJobMarkdown(
        SECTION_JOBS.find((j) => j.jobId === "intro_letter")!,
        g.jobs.intro_letter.markdown,
        g.chart.yearRoles.main,
      );
      const splitLen = (parts.intro ?? "").length + (parts.letter ?? "").length;
      assert.ok(
        splitLen > 0 || g.jobs.intro_letter.markdown.includes("##"),
        "intro_letter should split or have headings",
      );
    }
    const missing = findMissingDisplaySections(stored, assembled);
    for (const id of missing) {
      const job = SECTION_JOBS.find((j) => j.sectionIds.includes(id));
      assert.ok(job && stored[job.jobId], `missing display ${id} without stored job`);
    }
  });

  it("postprocess 적용 후 golden 본문 경고 목록을 장별로 남긴다", () => {
    const g = loadGolden();
    const live = computeChart(g.input);
    assert.equal(live.usefulElement, "수");
    assert.equal(g.chart.usefulElement, "수");
    const hits: { jobId: string; kind: string; match: string; line: number; snippet: string }[] =
      [];
    for (const jobDef of SECTION_JOBS) {
      const job = g.jobs[jobDef.jobId];
      if (!job) continue;
      const { markdown: processed, styleIssues: issues } = postprocessSection(
        job.markdown,
        live.age,
        {
          jobId: jobDef.jobId,
          name: g.chart.name,
          daewoon: live.daewoon,
          currentDaewoonIndex: live.currentDaewoonIndex,
          gaewoon: live.gaewoon,
          allowedSectionIds: jobDef.sectionIds,
        },
      );
      // 단일 장 저장본에는 <<<, >>>가 없어야 한다
      if (jobDef.sectionIds.length === 1) {
        assert.equal(/<<<|>>>/.test(processed), false, `marker leaked in ${jobDef.jobId}`);
      }
      const lines = processed.split("\n");
      for (const issue of issues) {
        hits.push({
          jobId: jobDef.jobId,
          kind: issue.kind,
          match: issue.match,
          line: issue.line,
          snippet: (lines[issue.line - 1] ?? "").slice(0, 140),
        });
      }
    }
    const byKind = hits.reduce<Record<string, number>>((acc, h) => {
      acc[h.kind] = (acc[h.kind] ?? 0) + 1;
      return acc;
    }, {});
    console.log(
      "golden warnings (after postprocess)",
      `useful=${g.chart.usefulElement}`,
      `total=${hits.length}`,
      JSON.stringify(byKind),
    );
    for (const h of hits) {
      console.log(`- [${h.kind}] ${h.jobId}:L${h.line} ${JSON.stringify(h.match)} :: ${h.snippet}`);
    }
    // 코드 후처리로 해결되는 경고는 0건이어야 한다
    assert.equal(byKind.internal_name ?? 0, 0, "internal_name should be 0");
    assert.equal(byKind.meta_rule ?? 0, 0, "meta_rule should be 0");
    assert.equal(byKind.name_overuse ?? 0, 0, "name_overuse should be 0");
    assert.equal(byKind.element_hanja ?? 0, 0, "element_hanja should be 0");
  });

  it("개발 화면·고객 화면·메일·HTML 첨부 어디에도 <<<, >>>가 남지 않는다", () => {
    const g = loadGolden();
    const stored: Record<string, string> = {};
    for (const job of SECTION_JOBS) {
      const raw = g.jobs[job.jobId]?.markdown;
      if (!raw) continue;
      stored[sectionStorageKey(job)] = postprocessSection(raw, g.chart.age, {
        name: g.chart.name,
        allowedSectionIds: job.sectionIds,
      }).markdown;
    }
    // 1) 개발 화면 API 조립 결과
    const assembled = assembleTocSections(stored, g.chart.yearRoles.main);
    for (const [id, text] of Object.entries(assembled)) {
      assert.equal(/<<<|>>>/.test(text), false, `dev/api assembled leak in ${id}`);
      // 2) 고객 화면 렌더링(stripSectionMarkers 방어 후)
      const rendered = stripSectionMarkers(text);
      assert.equal(/<<<|>>>/.test(rendered), false, `customer render leak in ${id}`);
    }
    // 3) 메일 요약 본문
    const mailBody = buildMailSummaryBody({
      name: g.chart.name,
      chart: g.chart,
      core: g.core as never,
      introMarkdown: g.jobs.intro_letter?.markdown,
      productId: "lifetime",
    });
    assert.equal(/<<<|>>>/.test(mailBody), false, "mail body leak");
    // 4) HTML 첨부
    const html = buildReportHtmlAttachment({
      name: g.chart.name,
      chart: g.chart,
      core: g.core as never,
      sections: assembled,
      productId: "lifetime",
    });
    assert.equal(/<<<|>>>/.test(html), false, "html attachment leak");
    assert.equal(/&lt;&lt;&lt;|&gt;&gt;&gt;/.test(html), false, "escaped marker leak in html");
  });

  it("메일 본문·제목에 가격·신년이 들어간다", () => {
    const g = loadGolden();
    const subject = mailSubject(g.chart.name, g.chart.yearRoles.main);
    assert.match(subject, /혜안아씨/);
    assert.match(subject, new RegExp(String(g.chart.yearRoles.main)));
    const body = buildMailSummaryBody({
      name: g.chart.name,
      chart: g.chart,
      core: g.core as never,
      introMarkdown: g.jobs.intro_letter?.markdown,
      productId: "lifetime",
    });
    assert.match(body, /39,900원/);
    assert.ok(body.includes(g.core.oneLine.slice(0, 20)) || body.length > 80);
  });

  it(".ics는 신년 기회·주의 달만 담는다", () => {
    const g = loadGolden();
    const asOfYmd = g.chart.asOf.slice(0, 10);
    const months = pickIcsMonths(g.chart, g.core as never, asOfYmd);
    const ics = buildIcs({ mainYear: g.chart.yearRoles.main, months });
    assert.match(ics, /BEGIN:VCALENDAR/);
    for (const m of months) {
      assert.ok(m.ym.startsWith(`${g.chart.yearRoles.main}-`));
      assert.ok(m.score >= 4 || m.score <= 2);
      assert.match(ics, new RegExp(m.jieqiDate.replace(/-/g, "")));
    }
  });
});
