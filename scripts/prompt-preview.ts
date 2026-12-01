/**
 * 실제 생성 전 미리보기(AI 호출 0회, Redis 읽기만): 이번 주문의 입력으로 장별 프롬프트 재료와 시기 배정표를 미혼·기혼 두 경우로 뽑는다.
 *   npx tsx scripts/prompt-preview.ts <주문 앞자리>
 * 결과: docs/compare/<앞 8자>-prompt-preview.md (이름·생년월일·질문 마스킹, .gitignore 대상)
 * 장마다: 배정 근거 key, 쓸 수 있는 달, 쓸 수 있는 미래 연도, 금지어 검사 결과.
 */
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

async function main() {
  const prefix = process.argv[2];
  if (!prefix) throw new Error("사용법: <주문 앞자리>");
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { BODY_JARGON, ENGINE_LEAK, MONTH_BLOCK_BAN } = await import("../src/lib/ai/forbidden-phrases");
  const { buildTimingPlan } = await import("../src/lib/report/timing-plan");
  const { JOB_CHAPTERS, materialsForChapter, formatMaterialsForPrompt, timingBlockForPrompt } = await import("../src/lib/report/materials");
  const { monthLinesForPrompt, monthLifeList, yearLifeText } = await import("../src/lib/report/life-language");
  const { MATERIAL_RULES, fixAliasParticles } = await import("../src/lib/report/materials");
  const { findParticleMismatches } = await import("../src/lib/saju/analysis/josa");
  const { analysisOf } = await import("../src/lib/saju/analysis/chart-analysis");
  const { sectionTitle } = await import("../src/lib/saju/preview");
  const { classifyQuestion } = await import("../src/lib/report/question-type");
  const redis = store.getRedis();
  const key = ((await redis.keys(`order:${prefix}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
  if (!key) throw new Error("주문 없음");
  const orderId = key.slice("order:".length);
  const report = await store.getReport(orderId, SECTION_JOBS.map(sectionStorageKey));
  if (!report?.chart) throw new Error("report 비어 있음");
  const base = report.chart;
  const name = base.name?.trim();
  const q = base.question?.trim();
  const mask = (t: string): string => {
    let out = t;
    if (q) out = out.split(q).join("(질문)");
    if (name) out = out.split(name).join("(이름)");
    return out;
  };

  const out: string[] = [`# 프롬프트 재료·시기 배정 미리보기 — ${orderId.slice(0, 8)} (AI 호출 0회)`, "", `- 복기 ${base.yearRoles.review} / 신년 ${base.yearRoles.main} · 질문 분류 ${classifyQuestion(base.question, base.concern)} · 고민 ${base.concern}`, "- 같은 입력에 결혼 여부만 바꿔 두 경우(미혼·기혼)를 뽑았다. 선택 안 함은 미혼과 같다.", ""];
  let totalViolations = 0;

  for (const married of [false, true]) {
    const chart = { ...base, maritalStatus: married ? ("married" as const) : ("single" as const) };
    const plan = buildTimingPlan(chart);
    const a = analysisOf(chart);
    out.push(`## ${married ? "기혼" : "미혼(선택 안 함 포함)"}`, "");
    out.push(`- 목차 제목: 연애 장 「${sectionTitle("love", chart.yearRoles.main, married)}」 · 결혼 장 「${sectionTitle("marriage", chart.yearRoles.main, married)}」 · 편지 「${sectionTitle("futureLetters", chart.yearRoles.main, married)}」`);
    out.push(`- 질문 분야 장: ${plan.questionChapter ?? "없음"} · 질문 시기 달(최적+차선): ${plan.questionMonths.join(", ") || "없음"}`);
    out.push(`- 편지 마무리 기대: ${plan.letter.year}년 대표 분야 ${plan.letter.fields.join("·")}`);
    out.push(`- 미래 연도 언급 합계 ${plan.futureMentions}회(6회 이상) · 해별 장 수 ${JSON.stringify(plan.futureCount)}(3 이하)`);
    out.push(`- 결혼 장 연도: 만나기 쉬운 해 ${plan.marriage.meetYears.join(",") || "-"} / 이어지기 쉬운 해 ${plan.marriage.marryYears.join(",") || "-"} / 갈등 주의 해 ${plan.marriage.cautionYears.join(",") || "-"} / 자녀 인연 해 ${plan.marriage.childYears.join(",") || "-"}`);
    out.push("");
    out.push("### 해별 분야 점수(0~10)", "", "| 해 | 판정 | 대표 | 돈 | 일 | 인연 | 결혼 | 자녀 | 건강 | 사람 |", "| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |");
    for (const y of a.years) {
      const s = y.scores;
      out.push(`| ${y.year} | ${y.verdict} | ${y.top.join("·")} | ${s.money.score} | ${s.work.score} | ${s.bond.score} | ${s.marriage.score} | ${s.child.score} | ${s.health.score} | ${s.people.score} |`);
    }
    out.push("", "### 신년 열두 달 재료(원문)", "", ...monthLinesForPrompt(chart).map((l) => `- ${l.slice(2)}`));
    {
      const lifes = monthLifeList(chart);
      const act = new Map<string, number>();
      for (const m of lifes) { const k = m.todo.replace(/^.*?에서는?\s+/, ""); act.set(k, (act.get(k) ?? 0) + 1); }
      const maxAct = Math.max(...act.values());
      const bind = [...lifes.map((m) => m.happen + m.todo), yearLifeText(chart, chart.yearRoles.review), yearLifeText(chart, chart.yearRoles.main)].join(" ").match(/묶/g)?.length ?? 0;
      const odd = lifes.filter((m) => /(?:전반|문제) 일은|쪽 일은/.test(m.todo)).length;
      out.push("", `- 열두 달 ② 같은 할 일 최대 ${maxAct}개 달(기준 2 이하) · 비문 ${odd}건 · '묶' ${bind}건(열두 달·세운)`);
      const conc = lifes.filter((m) => m.chapterConclusion || m.question).map((m) => `${m.ym.slice(5)}월(${m.question ? "질문 " + m.question : m.chapterConclusion === "love" ? "연애" : "결혼"})=${m.domain}`);
      out.push(`- 배정 달 방향: ${conc.join(", ")}`);
      const lm = materialsForChapter(chart, "futureLetters").items.map((e) => e.plain).join(" ");
      const bad = lm.match(/'[^']*'|어린 시절 자리|일터 자리|속마음 자리|말년 자리|어릴 때 환경|나이 든 뒤/g);
      out.push(`- 편지 재료 따옴표 풀이 말·자리 이름: ${bad ? bad.length : 0}건`);
      if (bind || odd || maxAct > 2 || bad) totalViolations += 1;
    }
    const doms = new Map<string, number>();
    for (const m of monthLifeList(chart)) doms.set(m.domain, (doms.get(m.domain) ?? 0) + 1);
    out.push("", `- 열두 달 ① 영역별 개수: ${[...doms].map(([k, v]) => `${k} ${v}`).join(", ")} (같은 영역 최대 ${Math.max(...doms.values())}개, 기준 3개 이하)`);
    if (plan.chapters.answer.outlook) out.push(`- 질문 장 2028년 이후 전망 1개: ${plan.chapters.answer.outlook.year}년 (근거 ${plan.chapters.answer.outlook.basis}, 오는 연도 배정 ${plan.chapters.answer.futureYears.join(",") || "없음(2030년 뒤)"})`);
    out.push("", "### 세운 재료(원문)", "", `- ${yearLifeText(chart, chart.yearRoles.review)}`, `- ${yearLifeText(chart, chart.yearRoles.main)}`);
    out.push("", "### 장별 배정", "", "| 장 | 배정 근거 key(개수) | 쓸 수 있는 달 | 쓸 수 있는 미래 연도 | 달 근거 | 연도 근거 | 금지어 |", "| --- | --- | --- | --- | --- | --- | --- |");
    const detail: string[] = [];
    const extra: string[] = [];
    for (const job of SECTION_JOBS) {
      for (const ch of JOB_CHAPTERS[job.jobId]) {
        const t = plan.chapters[ch];
        const mats = materialsForChapter(chart, ch).items;
        const texts = [...mats.map((e) => e.plain), ...timingBlockForPrompt(chart, [ch])];
        const bad: string[] = [];
        for (const re of ENGINE_LEAK) for (const tx of texts) { re.lastIndex = 0; const m = re.exec(tx); if (m) bad.push(`엔진 표현 "${m[0]}"`); }
        if (ch === "threeYears") {
          const monthTexts = monthLinesForPrompt(chart);
          for (const tx of monthTexts) {
            for (const { label, re } of MONTH_BLOCK_BAN) { re.lastIndex = 0; const m = re.exec(tx); if (m) bad.push(`열두 달 ${label} "${m[0]}"`); }
            for (const j of BODY_JARGON) if (tx.includes(j)) bad.push(`열두 달 전문어 "${j}"`);
          }
          for (const e of mats) for (const { label, re } of MONTH_BLOCK_BAN) { if (label === "어린 시절·말년·자녀" || label === "비유 표현") continue; re.lastIndex = 0; const m = re.exec(e.plain); if (m) bad.push(`연도 재료 ${label} "${m[0]}"`); }
        }
        totalViolations += bad.length;
        out.push(`| ${ch} | ${mats.map((e) => e.key).join(", ") || "-"} (${mats.length}) | ${t.months.join(", ") || "-"} | ${t.futureYears.join(", ") || "-"} | ${t.monthBasis || "-"} | ${t.futureBasis || "-"} | ${bad.length ? `**${bad.length}건** ${[...new Set(bad)].join("; ")}` : "0건"} |`);
      }
      const whole = formatMaterialsForPrompt(chart, job.jobId).replace(MATERIAL_RULES, "");
      for (const re of [/고객/g, /코드가/g, /엔진/g]) { re.lastIndex = 0; const m = whole.match(re); if (m) { totalViolations += m.length; extra.push(`${job.jobId}: "${m[0]}" ${m.length}건`); } }
      for (const ch of JOB_CHAPTERS[job.jobId]) {
        const txt = [...materialsForChapter(chart, ch).items.map((e) => e.plain), ...timingBlockForPrompt(chart, [ch]), ...(ch === "threeYears" ? monthLinesForPrompt(chart) : [])].join("\n");
        if (!married && ch !== "marriage") { const m = txt.match(/자녀|(?<![가-힣])아이(?![가-힣])/g); if (m) { totalViolations += m.length; extra.push(`${ch}: 미혼 재료에 "${m[0]}" ${m.length}건`); } }
        if (married && ["love", "marriage", "threeYears", "futureLetters"].includes(ch)) { const m = txt.match(/인연|만남|소개|결혼으로 이어/g); if (m) { totalViolations += m.length; extra.push(`${ch}: 기혼 재료에 "${m[0]}" ${m.length}건`); } }
        const pj = fixAliasParticles(txt) !== txt ? ["alias"] : findParticleMismatches(txt);
        if (pj.length) { totalViolations += pj.length; extra.push(`${ch}: 조사 오류 "${pj[0]}"`); }
        const pp = txt.match(/\((?:[^()]*(?:어릴 때|일하는 곳|속마음|나이 든 뒤))[^()]*\)/g);
        if (pp) extra.push(`${ch}: 괄호 자리 표시 ${pp.length}건(근거 종류별로 남길 수 있음) 예: ${pp[0]}`);
      }
      detail.push(`#### ${job.jobId}`, "", "```", mask(formatMaterialsForPrompt(chart, job.jobId)).slice(0, 6000), "```", "");
    }
    out.push("", "### 추가 검사(재료 전체)", "", ...(extra.length ? extra.map((x) => `- ${x}`) : ["- 이상 없음"]));
    out.push("", "### 장별 프롬프트 재료(마스킹)", "", ...detail);
  }
  out.push("", `**금지어 검사 합계: ${totalViolations}건**`);
  const dir = path.join(ROOT, "docs", "compare");
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${orderId.slice(0, 8)}-prompt-preview.md`);
  fs.writeFileSync(file, out.join("\n"), "utf8");
  console.log(`prompt-preview ${orderId.slice(0, 8)}: 금지어 ${totalViolations}건 → ${path.relative(ROOT, file)}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
