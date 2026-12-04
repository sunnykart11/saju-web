/**
 * 일괄 테스트: tests/batch/cases.json의 케이스를 localhost의 /api/dev/start로 순서대로 주문하고,
 * /api/report/{id}를 폴링해 재생성까지 끝나면 감사를 돌려 docs/compare/batch-<날짜-시각>.md(커밋 제외)로 정리한다.
 *
 *   npx tsx scripts/batch-test.ts                      → 계획·예상 비용만 출력(주문 없음)
 *   npx tsx scripts/batch-test.ts --confirm --budget 4 → 실제 실행(실제 AI 호출, 사용자 승인 후에만)
 *   옵션: --only 1,3  --base http://localhost:3000  --cases tests/batch/cases.json  --timeout 300
 *
 * - dev 서버와 qstash는 사용자가 미리 켜 둔다(이 스크립트는 서버를 띄우지 않는다). 서버가 응답하지 않으면 바로 멈춘다.
 * - 예산(--budget, 기본 4달러)은 원장(ledger) 실측 비용으로 센다. 다음 케이스 예상 비용을 더해 넘으면 시작하지 않는다.
 * - 이름·생년월일·질문은 콘솔에 찍지 않는다(케이스 번호와 단계만). 결과 파일은 .gitignore 대상(docs/compare/*).
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ROOT = path.resolve(__dirname, "..");
for (const l of fs.readFileSync(path.join(ROOT, ".env.local"), "utf8").split(/\r?\n/)) {
  const m = /^([A-Z0-9_]+)=(.*)$/.exec(l);
  if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
}

type Case = {
  no: number;
  name: string;
  gender: "M" | "F";
  birth: string;
  time: string | null;
  maritalStatus: "single" | "married" | "divorced" | "widowed" | "unknown";
  concern: string;
  question: string | null;
  asOf: string | null;
};

const argv = process.argv.slice(2);
const flag = (n: string) => argv.includes(n);
const opt = (n: string, d: string) => {
  const i = argv.indexOf(n);
  return i >= 0 && argv[i + 1] ? argv[i + 1] : d;
};

const CONFIRM = flag("--confirm");
const BUDGET = Number(opt("--budget", "4"));
const BASE = opt("--base", "http://localhost:3000").replace(/\/$/, "");
const CASES_PATH = path.resolve(ROOT, opt("--cases", "tests/batch/cases.json"));
const TIMEOUT_MS = Number(opt("--timeout", "300")) * 1000;
const ONLY = opt("--only", "").split(",").map((x) => Number(x)).filter((x) => x > 0);
/** 케이스당 예상 비용(지난 실측 $0.48~0.57) + 재생성 여유 */
const EST_PER_CASE = 0.6;
const EST_REGEN_MAX = 0.2;
const POLL_MS = 5000;

const log = (s: string) => console.log(`[batch] ${s}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

type Row = {
  c: Case;
  orderId: string | null;
  token: string | null;
  /** done: 발송(sent)까지 끝남 · held: 장 생성은 끝났고 마지막 관문이 발송을 보류함(생성 완료로 본다) · timeout: 아직 생성 중 */
  state: "done" | "held" | "failed" | "timeout" | "skipped" | "budget";
  note: string;
  usd: number;
  sec: number | null;
  eight: string;
  years: string;
  timeKnown: boolean | null;
  questionSaved: string | null;
  qType: string;
  situation: string;
  target: string;
  johu: string;
  yongshin: string;
  audit: { fatal: number; note: number; fatalCodes: Record<string, number> };
  regen: { job: string; state: string; triggers: string; remaining: string }[];
  safetyNet: number;
  auto: { name: string; ok: boolean; detail: string }[];
  bodyFile: string | null;
};

function toBody(c: Case): Record<string, unknown> {
  const [y, m, d] = c.birth.split("-").map(Number);
  const [hh, mm] = c.time ? c.time.split(":").map(Number) : [null, null];
  return {
    name: c.name,
    gender: c.gender,
    calendar: "solar",
    year: y,
    month: m,
    day: d,
    isLeapMonth: false,
    hour: hh,
    minute: mm,
    concern: c.concern,
    question: c.question,
    maritalStatus: c.maritalStatus,
    ...(c.asOf ? { asOf: c.asOf } : {}),
  };
}

async function serverUp(): Promise<boolean> {
  try {
    const res = await fetch(`${BASE}/`, { signal: AbortSignal.timeout(5000) });
    return res.status > 0;
  } catch {
    return false;
  }
}

async function main() {
  const all = (JSON.parse(fs.readFileSync(CASES_PATH, "utf8")) as { cases: Case[] }).cases;
  const cases = ONLY.length ? all.filter((c) => ONLY.includes(c.no)) : all;
  const estLow = cases.length * EST_PER_CASE;
  const estHigh = cases.length * (EST_PER_CASE + EST_REGEN_MAX);
  log(`케이스 ${cases.length}건: ${cases.map((c) => c.no).join(", ")}`);
  log(`예상 호출: 케이스당 전체 생성 1회(Haiku core 1 + Sonnet 11 + Haiku 교정 0~8) + 재생성(장당 Sonnet 1 + 교정 Haiku 0~1, 주문당 최대 4장)`);
  log(`예상 비용: 약 $${estLow.toFixed(2)} ~ $${estHigh.toFixed(2)} (예산 $${BUDGET.toFixed(2)}, 서버 ${BASE})`);
  const COLLECT = opt("--collect", "").split(",").filter(Boolean);
  if (COLLECT.length) {
    // 이미 저장된 주문(앞자리)을 케이스 순서대로 연결해 감사·보고서만 만든다(주문·AI 호출 없음)
    const store = await import("../src/lib/store");
    const redis = store.getRedis();
    const rows: Row[] = [];
    for (let i = 0; i < COLLECT.length && i < cases.length; i++) {
      const key = ((await redis.keys(`order:${COLLECT[i]}*`)) as string[]).find((k) => /^order:[^:]+$/.test(k));
      const row: Row = { c: cases[i], orderId: key ? key.slice(6) : null, token: null, state: "done", note: "(--collect: 기존 주문)", usd: 0, sec: null, eight: "", years: "", timeKnown: null, questionSaved: null, qType: "", situation: "", target: "", johu: "", yongshin: "", audit: { fatal: 0, note: 0, fatalCodes: {} }, regen: [], safetyNet: 0, auto: [], bodyFile: null };
      await collect(row);
      rows.push(row);
    }
    log(`완료(보고서만). 결과: ${await writeReport(rows, rows.reduce((s, r) => s + r.usd, 0))}`);
    process.exit(0);
  }
  if (!CONFIRM) {
    log("--confirm이 없어 실제 주문 없이 끝냅니다.");
    return;
  }
  if (estLow > BUDGET) log(`경고: 최소 예상(${estLow.toFixed(2)})이 예산보다 큽니다. 예산 안에서 가능한 케이스까지만 진행합니다.`);
  if (!(await serverUp())) {
    console.error(`[batch] ${BASE} 가 응답하지 않습니다. dev 서버와 qstash를 켠 뒤 다시 실행하세요(이 스크립트는 서버를 띄우지 않습니다).`);
    process.exit(2);
  }

  const rows: Row[] = [];
  let spent = 0;
  let stopped = false;
  for (const c of cases) {
    const empty: Row = {
      c, orderId: null, token: null, state: "skipped", note: "", usd: 0, sec: null, eight: "", years: "", timeKnown: null, questionSaved: null,
      qType: "", situation: "", target: "", johu: "", yongshin: "", audit: { fatal: 0, note: 0, fatalCodes: {} }, regen: [], safetyNet: 0, auto: [], bodyFile: null,
    };
    if (stopped || spent + EST_PER_CASE > BUDGET) {
      empty.state = "budget";
      empty.note = `예산 $${BUDGET} 안에서 시작하지 않음(지금까지 $${spent.toFixed(2)})`;
      rows.push(empty);
      stopped = true;
      log(`${c.no}번: 예산 때문에 시작하지 않고 멈춥니다(실측 누계 $${spent.toFixed(2)}).`);
      continue;
    }
    log(`${c.no}번: 주문 시작`);
    const t0 = Date.now();
    const row = empty;
    try {
      // 서버 준비를 확인하고, 연결이 끊긴 경우(fetch failed)에만 1회 다시 시도한다(주문이 만들어졌다면 응답이 오므로 중복 주문은 생기지 않는다)
      let j: { orderId: string; viewToken: string } | null = null;
      let lastErr: unknown = null;
      for (let attempt = 0; attempt < 2 && !j; attempt++) {
        if (attempt > 0) await sleep(3000);
        if (!(await serverUp())) {
          lastErr = new Error("서버 준비 안 됨");
          continue;
        }
        try {
          const res = await fetch(`${BASE}/api/dev/start`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(toBody(c)), signal: AbortSignal.timeout(30000) });
          if (!res.ok) throw new Error(`start ${res.status}`);
          j = (await res.json()) as { orderId: string; viewToken: string };
        } catch (e) {
          lastErr = e;
          if (e instanceof Error && /^start d+/.test(e.message)) break; // 서버가 응답한 오류는 다시 시도하지 않는다
        }
      }
      if (!j) throw lastErr instanceof Error ? lastErr : new Error("주문 시작 실패");
      row.orderId = j.orderId;
      row.token = j.viewToken;
    } catch (e) {
      if (!(await serverUp())) {
        console.error(`[batch] ${c.no}번: 서버가 응답하지 않아 멈춥니다.`);
        process.exit(2);
      }
      row.state = "failed";
      row.note = `주문 시작 실패: ${e instanceof Error ? e.message : String(e)}`;
      rows.push(row);
      continue;
    }
    // 폴링: 장 생성·재생성이 끝나 order.status가 sent(발송) 또는 held(마지막 관문 보류)가 될 때까지. held는 시간 초과가 아니라 생성 완료다
    let last = "";
    for (;;) {
      if (Date.now() - t0 > TIMEOUT_MS) {
        row.state = "timeout";
        row.note = `${TIMEOUT_MS / 1000}초 안에 생성이 끝나지 않음(마지막 상태 ${last}). 주문은 다시 만들지 않는다 — 끝난 뒤 --collect로 이 주문을 모은다`;
        break;
      }
      await sleep(POLL_MS);
      try {
        const r = await fetch(`${BASE}/api/report/${row.orderId}?t=${row.token}`, { signal: AbortSignal.timeout(20000) });
        if (!r.ok) {
          last = `http ${r.status}`;
          continue;
        }
        const j = (await r.json()) as { status: string; reportStatus: string; completedJobs: number; totalJobs: number; usage?: { estimatedUsd?: number }; failReason?: string | null };
        row.usd = j.usage?.estimatedUsd ?? row.usd;
        last = `${j.status}/${j.reportStatus} ${j.completedJobs}/${j.totalJobs}`;
        if (j.status === "sent") {
          row.state = "done";
          break;
        }
        if (j.status === "held") {
          row.state = "held";
          row.note = `장 ${j.completedJobs}/${j.totalJobs} 생성 완료, 마지막 관문이 발송을 보류함(held) — 저장된 본문으로 판정`;
          break;
        }
        if (j.status === "failed" || j.reportStatus === "failed") {
          row.state = "failed";
          row.note = `생성 실패: ${j.failReason ?? ""}`;
          break;
        }
        if (spent + row.usd > BUDGET) {
          row.state = "budget";
          row.note = `진행 중 예산 초과(이 케이스 $${row.usd.toFixed(2)}, 누계 $${(spent + row.usd).toFixed(2)})로 대기를 중단`;
          stopped = true;
          break;
        }
      } catch {
        last = "poll error";
        if (!(await serverUp())) {
          console.error(`[batch] ${c.no}번: 서버가 응답하지 않아 멈춥니다.`);
          process.exit(2);
        }
      }
    }
    row.sec = Math.round((Date.now() - t0) / 1000);
    log(`${c.no}번: ${row.state} (${row.sec}초, 폴링 비용 $${row.usd.toFixed(2)})`);
    await collect(row);
    spent += row.usd;
    rows.push(row);
    if (spent >= BUDGET) {
      stopped = true;
      log(`실측 누계 $${spent.toFixed(2)}가 예산에 도달해 더 시작하지 않습니다.`);
    }
  }
  const file = await writeReport(rows, spent);
  log(`완료. 실측 비용 $${spent.toFixed(2)}. 결과: ${file}`);
  log("다음 단계(판정): 주문마다 하위 에이전트(Agent 도구) 하나가 마스킹 본문 docs/compare/<주문앞자리>-rewrite.md를 처음부터 끝까지 읽고 tests/batch/judge-checklist.md로 판정 → 결과를 합쳐 종합표 '출시 기준 판정'과 '주문별 판정 근거'에 기입.");
  process.exit(0);
}

/** Redis에서 저장된 리포트를 읽어 감사·자동 점검을 채운다(AI 호출 없음) */
async function collect(row: Row) {
  if (!row.orderId) return;
  const store = await import("../src/lib/store");
  const { SECTION_JOBS, sectionStorageKey } = await import("../src/lib/ai/sections");
  const { estimateUsd } = await import("../src/lib/ai/pricing");
  const { assembleTocSections } = await import("../src/lib/ai/section-split");
  const { analysisOf } = await import("../src/lib/saju/analysis/chart-analysis");
  const { johuOf } = await import("../src/lib/saju/analysis/core");
  const { parseQuestionIntent, missingIntentWords, genderHintOf } = await import("../src/lib/report/question-intent");
  const { checkDepth } = await import("../src/lib/report/audit-depth");
  const { pastYmsOf } = await import("../src/lib/saju/month-scores");
  const keys = SECTION_JOBS.map(sectionStorageKey);
  const report = await store.getReport(row.orderId, keys);
  if (!report?.chart) {
    row.note += " (report 비어 있음)";
    return;
  }
  const chart = report.chart;
  const p = chart.pillars;
  row.eight = [p.year, p.month, p.day, p.hour].map((x) => (x ? `${x.stem}${x.branch}` : "--")).join(" ");
  row.years = `복기 ${chart.yearRoles.review} / 신년 ${chart.yearRoles.main}`;
  row.timeKnown = chart.birthTimeKnown;
  row.questionSaved = chart.question ?? null;
  // 실측 비용(원장)
  let usd = 0;
  for (const e of report.usageLedger ?? []) {
    const model = (e.model ?? (e.phase === "rewrite" || e.jobId === "core" ? "claude-haiku-5-5" : "claude-sonnet-5-5")) as "claude-haiku-5-5" | "claude-sonnet-5-5";
    usd += estimateUsd({ model, inputTokens: e.inputTokens ?? 0, outputTokens: e.outputTokens ?? 0, cacheCreationInputTokens: e.cacheCreationInputTokens ?? 0, cacheReadInputTokens: e.cacheReadInputTokens ?? 0 });
  }
  if (usd > 0) row.usd = usd;
  // 분류·상황·대상, 조후, 용신
  const intent = parseQuestionIntent(chart.question, chart.concern);
  row.qType = chart.question ? (report.core?.questionType ?? intent?.type ?? "") : "질문 없음";
  row.situation = intent?.situation?.label ?? "-";
  row.target = intent?.target.label ?? "-";
  const a = analysisOf(chart);
  const j = johuOf(a.positions, chart.pillars.month.branch);
  row.johu = j.season ? `J ${j.J.toFixed(2)} ${j.band}(${j.season})` : "해당 없음(J 0)";
  const t = a.strength.yongshin.tier as Record<string, number>;
  const pick = (f: (n: number) => boolean) => ["목", "화", "토", "금", "수"].filter((e) => f(t[e])).join("·") || "-";
  row.yongshin = `용신 ${pick((n) => n === 2)} / 희신 ${pick((n) => n === 1)} / 기신 ${pick((n) => n === -2)} (${a.strength.yongshin.stage})`;
  // 재생성·안전망
  for (const job of SECTION_JOBS) {
    const s = report.sections[sectionStorageKey(job)];
    if (!s?.regen) continue;
    row.regen.push({ job: job.jobId, state: s.regen.state, triggers: [...new Set(s.regen.triggers.map((x) => x.code))].join(","), remaining: [...new Set((s.regen.remaining ?? []).map((x) => x.code))].join(",") || "-" });
    if (s.regen.state === "gaveup" || s.regen.safetyNet) row.safetyNet += 1;
  }
  // 감사(npm run audit 로직)
  try {
    // 감사는 치명이 있으면 종료 코드가 0이 아니므로 stdout을 예외에서도 읽는다
    let out = "";
    try {
      out = execFileSync(process.execPath, [path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs"), path.join(ROOT, "scripts", "audit.ts"), row.orderId.slice(0, 8)], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    } catch (e) {
      out = String((e as { stdout?: string }).stdout ?? "");
      if (!out) throw e;
    }
    const m = /치명\s*(\d+)건\s*\/\s*참고\s*(\d+)건/.exec(out);
    if (m) row.audit = { fatal: Number(m[1]), note: Number(m[2]), fatalCodes: {} };
    const md = fs.readFileSync(path.join(ROOT, "docs", "audit", `${row.orderId.slice(0, 8)}.md`), "utf8");
    const i = md.indexOf("## 치명");
    const k = md.indexOf("## 참고");
    for (const mm of (i >= 0 ? md.slice(i, k > i ? k : undefined) : "").matchAll(/^### (.+?) \((\d+)\)$/gm)) row.audit.fatalCodes[mm[1]] = Number(mm[2]);
  } catch (e) {
    row.note += ` (감사 실행 실패: ${e instanceof Error ? e.message.slice(0, 80) : ""})`;
  }
  // 마스킹 본문 저장(inspect-order가 docs/compare/<id>-rewrite.md를 만든다)
  try {
    execFileSync(process.execPath, [path.join(ROOT, "node_modules", "tsx", "dist", "cli.mjs"), path.join(ROOT, "scripts", "inspect-order.ts"), row.orderId.slice(0, 8)], { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    row.bodyFile = path.join(ROOT, "docs", "compare", `${row.orderId.slice(0, 8)}-rewrite.md`);
  } catch {
    row.note += " (본문 저장 실패)";
  }
  // 자동 점검(본문 전체를 읽는 수동 판정의 보조)
  const stored: Record<string, string> = {};
  for (const job of SECTION_JOBS) stored[sectionStorageKey(job)] = report.sections[sectionStorageKey(job)]?.markdown ?? "";
  const secs = assembleTocSections(stored, chart.yearRoles.main, chart.maritalStatus === "married");
  const want = c2(row.c);
  row.auto.push({ name: "시간 모름 ↔ 시주", ok: chart.birthTimeKnown === want.timeKnown && (want.timeKnown ? !!chart.pillars.hour : chart.pillars.hour === null), detail: `입력 ${want.timeKnown ? "시간 있음" : "시간 모름"} / 저장 ${chart.birthTimeKnown ? "시주 있음" : "시주 없음"}` });
  if (!want.timeKnown) {
    const leak = Object.entries(secs).filter(([, md]) => /시주|자녀·말년|말년 자리|나이 든 뒤의 자리/.test(md)).map(([k]) => k);
    row.auto.push({ name: "시간 모름 → 시주 문장 없음", ok: leak.length === 0, detail: leak.length ? `시주 관련 표현이 있는 장: ${leak.join(",")}` : "없음" });
  }
  row.auto.push({ name: "질문 유무 ↔ 질문 장", ok: (chart.question === null) === !want.hasQuestion, detail: `입력 질문 ${want.hasQuestion ? "있음" : "없음"} / 저장 질문 ${chart.question ? "있음" : "없음"} / 질문 장 ${secs.answer?.trim() ? "있음" : "없음"}` });
  if (chart.question && secs.answer && intent) {
    const lines = secs.answer.split("\n");
    const idx = lines.findIndex((l) => l.trim() && !/^\s*(?:#|📜|✅|<<<)/.test(l) && !/^\s*[「"“].*[」"”]\s*$/.test(l));
    const first = idx >= 0 ? lines[idx] : "";
    const miss = missingIntentWords(intent, first);
    row.auto.push({ name: "질문 장 첫 문단이 상황·대상에 답함", ok: miss.length === 0, detail: miss.length ? `빠진 것: ${miss.join("·")}` : `첫 문단: ${first.slice(0, 120)}` });
    if (intent.genderAsk) {
      const hits: string[] = [];
      for (const [k, md] of Object.entries(secs)) for (const s of md.replace(/「[^」]*」/g, "").split(/(?<=[.!?])\s+/)) if (genderHintOf(s)) hits.push(`${k}: ${s.slice(0, 60)}`);
      row.auto.push({ name: "성별 예측·암시 없음", ok: hits.length === 0, detail: hits.length ? hits.slice(0, 3).join(" | ") : "없음" });
    }
  }
  const findings = checkDepth(chart, secs, { core: report.core ?? undefined }).filter((f) => f.sev === "F");
  const past = pastYmsOf(chart);
  const pastRec = findings.filter((f) => f.code === "결제일 이전 달 추천" || (f.code === "배정 밖 달" && past.some((ym) => f.note?.includes(ym))));
  row.auto.push({ name: "결제일 이전 달 추천 없음", ok: pastRec.length === 0, detail: pastRec.length ? pastRec.slice(0, 3).map((f) => `${f.section}: ${(f.note ?? f.snippet).slice(0, 80)}`).join(" | ") : `지난 달 ${past.filter((y) => y.startsWith(String(chart.yearRoles.main))).length}개(신년 해) 검사 통과` });
  const visible = ["짝이 안 맞는 따옴표", "나이 불일치", "연도·나이 쌍 불일치", "간지 불일치", "대운 날짜 불일치", "달 평가 불일치", "규칙 문장 누출", "깨진 조사", "합거 달 평가 충돌"];
  const vis = findings.filter((f) => visible.includes(f.code));
  row.auto.push({ name: "고객 눈에 보이는 오류(문장 깨짐·나이·간지·대운 날짜·같은 달 상반·작성 지시 누출)", ok: vis.length === 0, detail: vis.length ? vis.slice(0, 4).map((f) => `${f.code}(${f.section})`).join(", ") : "없음" });
}

function c2(c: Case) {
  return { timeKnown: c.time !== null, hasQuestion: !!c.question };
}

async function writeReport(rows: Row[], spent: number): Promise<string> {
  // 시각까지 넣어 같은 날 두 번 돌려도 덮어쓰지 않는다(batch-YYYY-MM-DD-HHMM.md)
  const stampKst = new Date(Date.now() + 9 * 3600 * 1000).toISOString();
  const day = `${stampKst.slice(0, 10)}-${stampKst.slice(11, 13)}${stampKst.slice(14, 16)}`;
  const file = path.join(ROOT, "docs", "compare", `batch-${day}.md`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const L: string[] = [];
  L.push(`# 일괄 테스트 ${day}`, "", `- 실측 비용 합계 $${spent.toFixed(2)}, 케이스 ${rows.length}건. 이 파일은 커밋하지 않는다(docs/compare/*).`, "- 자동 감사·자동 점검은 기계 결과이며 합격이 아니다(별도 칸). **출시 기준 판정은 주문마다 하위 에이전트가 본문 전체를 읽고(tests/batch/judge-checklist.md) 내린 결과를 합쳐 아래 '판정 근거'에 적는다.**", "");
  L.push("## 종합표", "");
  L.push("| # | 입력 요약 | 8글자 | 시간 | 질문 분류·상황·대상 | 결제일 | 조후 | 자동 감사 치명/참고(기계) | 재생성(장·사유·결과) | 안전망 | 비용·시간 | 자동 점검(기계) | 사람 읽기 판정 |");
  L.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
  for (const r of rows) {
    const c = r.c;
    const summary = `${c.gender === "M" ? "남" : "여"}·${{ single: "미혼", married: "기혼", divorced: "이혼", widowed: "사별", unknown: "선택 안 함" }[c.maritalStatus]}·${c.concern}·질문 ${c.question ? "있음" : "없음"}`;
    const regen = r.regen.length ? r.regen.map((g) => `${g.job}: ${g.triggers} → ${g.state === "done" && g.remaining === "-" ? "성공" : "실패(마지막 관문으로)"}${g.remaining !== "-" ? `[남음 ${g.remaining}]` : ""}`).join("<br>") : "없음";
    const okAll = r.auto.length > 0 && r.auto.every((a) => a.ok);
    const auto = r.auto.length ? (okAll ? "전부 통과" : r.auto.filter((a) => !a.ok).map((a) => `✗ ${a.name}`).join("<br>")) : "-";
    const state = r.state === "done" ? "" : `${r.state}: ${r.note}`; // held는 생성 완료(판정 대상), timeout만 미완료
    L.push(
      `| ${c.no} | ${summary} | ${r.eight || "-"} | ${r.timeKnown === null ? "-" : r.timeKnown ? "있음" : "모름"} | ${r.qType || "-"} · ${r.situation} · ${r.target} | ${c.asOf ?? "서버 기본"} (${r.years || "-"}) | ${r.johu || "-"} | ${r.audit.fatal}/${r.audit.note} | ${regen} | ${r.safetyNet}장 | $${r.usd.toFixed(2)} · ${r.sec ?? "-"}초 | ${auto} ${state} | 미판정(본문을 읽기 전에는 합격으로 표시하지 않는다) |`,
    );
  }
  L.push("", "## 주문별 판정 근거", "");
  for (const r of rows) {
    L.push(`### ${r.c.no}번 ${r.orderId ? r.orderId.slice(0, 8) : "(주문 없음)"}`, "", `- 상태: ${r.state}${r.note ? ` — ${r.note}` : ""}`, `- 용신: ${r.yongshin || "-"}`);
    L.push(`- 치명 분류: ${Object.entries(r.audit.fatalCodes).map(([k, v]) => `${k} ${v}`).join(", ") || "없음"}`);
    for (const a of r.auto) L.push(`- ${a.ok ? "✓" : "✗"} ${a.name} — ${a.detail}`);
    L.push("- **하위 에이전트 판정(본문 전체, 체크리스트: tests/batch/judge-checklist.md)**: (기입)", "");
  }
  L.push("## 리포트 본문 전체(이름 마스킹)", "");
  for (const r of rows) {
    L.push(`### ${r.c.no}번`, "");
    L.push(r.bodyFile && fs.existsSync(r.bodyFile) ? fs.readFileSync(r.bodyFile, "utf8") : "(본문 없음)", "");
  }
  fs.writeFileSync(file, L.join("\n"), "utf8");
  return path.relative(ROOT, file);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : String(e));
  process.exit(1);
});
