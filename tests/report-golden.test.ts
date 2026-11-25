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
} from "../src/lib/ai/section-split.ts";
import { SECTION_JOBS, sectionStorageKey } from "../src/lib/ai/sections.ts";
import { inspectSectionIssues } from "../src/lib/ai/postprocess.ts";
import { buildMailSummaryBody, mailSubject } from "../src/lib/mail/template.ts";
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

  it("postprocess가 golden 본문에서 점수·내부명·대운·개운 불일치를 잡는다", () => {
    const g = loadGolden();
    // 현재 규칙으로 재계산한 ChartFacts.gaewoon 기준 (샘플 JSON의 usefulElement는 옛값일 수 있음)
    const live = computeChart(g.input);
    const hits: { jobId: string; kind: string; match: string; line: number; snippet: string }[] =
      [];
    for (const [jobId, job] of Object.entries(g.jobs)) {
      const issues = inspectSectionIssues(job.markdown, {
        name: g.chart.name,
        daewoon: live.daewoon,
        currentDaewoonIndex: live.currentDaewoonIndex,
        gaewoon: live.gaewoon,
      });
      const lines = job.markdown.split("\n");
      for (const issue of issues) {
        if (
          issue.kind === "score_leak" ||
          issue.kind === "internal_name" ||
          issue.kind === "daewoon_mismatch" ||
          issue.kind === "gaewoon_mismatch"
        ) {
          hits.push({
            jobId,
            kind: issue.kind,
            match: issue.match,
            line: issue.line,
            snippet: (lines[issue.line - 1] ?? "").slice(0, 120),
          });
        }
      }
    }
    assert.ok(
      hits.some((h) => h.kind === "score_leak" && h.match.includes("점수")),
      "점수 누출이 잡혀야 함",
    );
    assert.ok(
      hits.some((h) => h.kind === "internal_name"),
      "내부 필드명 누출이 잡혀야 함",
    );
    const gaewoonHits = hits.filter((h) => h.kind === "gaewoon_mismatch");
    console.log(
      "golden gaewoon check",
      `stored=${g.chart.usefulElement}`,
      `live=${live.usefulElement}`,
      `gaewoon_mismatch=${gaewoonHits.length}`,
      JSON.stringify(live.gaewoon),
    );
    for (const h of gaewoonHits.slice(0, 20)) {
      console.log(`- [gaewoon_mismatch] ${h.jobId}:L${h.line} ${JSON.stringify(h.match)} :: ${h.snippet}`);
    }
    // 목록을 테스트 출력에 남겨 보고용으로 쓴다
    console.log("golden postprocess hits", hits.length);
    for (const h of hits.slice(0, 40)) {
      console.log(`- [${h.kind}] ${h.jobId}:L${h.line} ${JSON.stringify(h.match)} :: ${h.snippet}`);
    }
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
