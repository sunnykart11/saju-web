/**
 * 일관성 검수(2단계): 모든 장이 생성되고 후처리가 끝난 뒤 Haiku가 리포트 전체를 한 번 읽어
 * 장끼리 어긋난 문단을 찾고, 걸린 문단만 그 장 맥락으로 다시 쓰게 한다.
 *
 * - 찾는 것: ① 공통 사실표와 다른 성향 주장 ② 연도·대운 평가가 연도 요약과 반대인 문장 ③ 질문 장 결론과 반대인 문장
 *   ④ 같은 성향 설명이 여러 장에서 되풀이되는 문단
 * - 다시 쓰기: 문단 단위, 장(잡)마다 최대 1번, 리포트당 최대 4문단. 다시 쓴 문단에도 같은 감사(auditSectionJob)를 돌려
 *   치명이 늘면 원문을 유지한다.
 * - 실패·시간 초과면 원문을 유지한다(발송을 막지 않는다). 호출 수·비용은 호출한 쪽이 원장에 남긴다.
 * - 이 파일은 AI를 직접 호출하지 않는다: 호출은 주입받는 call로 한다(테스트·튜닝 스크립트가 같은 코드를 쓴다).
 */
import type { ChartFacts } from "../saju/compute";
import { coreTraitLines } from "./core-traits";
import { monthLifeList } from "./life-language";
import { yearDirectionsOf, yearSummaryLine } from "./year-tone";
import { daewoonGrades } from "./daewoon-grade";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { fieldLabel } from "../saju/analysis/fields";
import { monthTagToCustomerLabel } from "../saju/month-scores";
import { auditSectionJob } from "./section-audit";
import { JOB_CHAPTERS } from "./materials";
import { TRAITS } from "./trait-owners";

export const REVIEW_MAX_PARAGRAPHS = 4;
export const REVIEW_MAX_ISSUES = 10;

export type ReviewKind = "fact" | "year" | "question" | "repeat";
export type ReviewParagraph = { id: string; jobId: string; line: number; text: string; title: string };
export type ReviewIssue = { para: string; kind: ReviewKind; quote: string; reason: string; source?: "model" | "code" };

export type ReviewCallResult = { text: string; inputTokens: number | null; outputTokens: number | null; cacheCreationInputTokens?: number | null; cacheReadInputTokens?: number | null; stopReason: string | null };
export type ReviewCall = (args: { system: string; user: string; maxTokens: number; jsonSchema: object }) => Promise<ReviewCallResult>;

export const REVIEW_ISSUES_SCHEMA = {
  type: "object",
  properties: {
    issues: {
      type: "array",
      items: {
        type: "object",
        properties: {
          para: { type: "string" },
          kind: { type: "string", enum: ["fact", "year", "question", "repeat"] },
          quote: { type: "string" },
          fact: { type: "string" },
          conflict: { type: "boolean" },
          reason: { type: "string" },
        },
        required: ["para", "kind", "quote", "fact", "conflict", "reason"],
        additionalProperties: false,
      },
    },
  },
  required: ["issues"],
  additionalProperties: false,
} as const;

export const REWRITE_SCHEMA = {
  type: "object",
  properties: { text: { type: "string" } },
  required: ["text"],
  additionalProperties: false,
} as const;

/** 검수 대상 문단: 본문 줄(제목·목록·굵은 머리 줄·근거 줄·아씨의 한마디·질문 인용 제외, 열두 달 블록 제외, 40자 이상) */
export function splitParagraphs(jobId: string, markdown: string): ReviewParagraph[] {
  const out: ReviewParagraph[] = [];
  let inMonths = false;
  let title = "";
  markdown.split("\n").forEach((line, i) => {
    if (/^###?\s/.test(line)) {
      inMonths = /열두\s*달/.test(line);
      title = line.replace(/^#+\s*/, "").trim();
    }
    const t = line.trim();
    if (!t || inMonths) return;
    if (/^(?:#|-\s|\*\*|📜|✅|<<<|<!--|[「"“])/.test(t)) return;
    if (t.length < 40) return;
    out.push({ id: `${jobId}:${i}`, jobId, line: i, text: t, title });
  });
  return out;
}

/** 검수·다시 쓰기에 같이 주는 사실 묶음(코드가 정한 값) */
export function factsBlock(chart: ChartFacts, core: { questionTiming?: string } | undefined): string {
  const y = chart.yearRoles;
  const lines: string[] = [];
  lines.push("[공통 사실표 — 코드 판정]");
  for (const l of coreTraitLines(chart, true)) if (l.startsWith("- ") && !l.startsWith("- 자리별 특징")) lines.push(l.replace(/\s*\(.*?구분.*?\)\s*$/, ""));
  lines.push("", "[연도별 요약 — 코드 판정, 모든 장이 같은 방향. 열리는 분야를 막힌다고, 조심할 분야를 열린다고 쓰면 어긋남]");
  const married = chart.maritalStatus === "married";
  for (const yr of [y.review, y.main, y.main + 1, y.main + 2, y.main + 3]) {
    const s = yearSummaryLine(chart, yr);
    const d = yearDirectionsOf(chart, yr);
    const dir = d ? ` (열림: ${d.up.map((f) => fieldLabel(f, married)).join("·") || "없음"} / 조심: ${d.down.map((f) => fieldLabel(f, married)).join("·") || "없음"})` : "";
    if (s) lines.push(`- ${yr}년: ${s}${dir}`);
  }
  const grades = daewoonGrades(chart);
  lines.push("", "[대운 구간 평가 — 코드 판정]");
  chart.daewoon.slice(0, 8).forEach((d, i) => {
    const g = grades.find((x) => x.index === i);
    if (g) lines.push(`- ${(d.startDate ?? String(d.startYear)).slice(0, 4)}년 시작 구간: ${g.customerLabel}`);
  });
  const tagLabel = analysisOf(chart).monthTags.filter((t) => t.ym.startsWith(`${y.main}-`)).map((t) => `${Number(t.ym.slice(5, 7))}월 ${monthTagToCustomerLabel(t.tag)}`);
  if (tagLabel.length) lines.push("", "[신년 열두 달 이름 — 코드]", `- ${tagLabel.join(" · ")}`);
  if (chart.question?.trim() && core?.questionTiming) lines.push("", "[질문 장 결론]", `- ${core.questionTiming}`);
  const marks = monthLifeList(chart).filter((m) => m.marker);
  if (marks.length) {
    lines.push("", "[열두 달 표식 — 코드]");
    for (const m of marks) lines.push(`- ${m.ym} ${m.label}: ${m.marker}`);
  }
  return lines.join("\n");
}

export const REVIEW_SYSTEM = [
  "너는 사주 리포트의 일관성 검수자다. 리포트는 장마다 따로 쓰였고, 같은 사람을 장마다 다르게 말한 곳이 있다. 아래 네 가지만 찾는다.",
  "① fact: 공통 사실표와 다른 성향·사실 주장(힘의 세기, 돈 바탕, 내 편 수, 표현력, 책임, 자녀 기운 위치, 오행 많고 적음).",
  "② year: 연도·달·대운 평가가 코드 판정과 반대인 문장(연도별 요약에서 조심인 분야를 기회라고, 열리는 분야를 막힌다고 / '신년 열두 달 이름'에서 다지기·조심·쉬어 가는 달인 달을 '가장 좋은·재물이 크게 들어오는' 달이라고 / 대운 구간 평가와 반대로 부담 구간을 도움 구간이라고 또는 그 반대로 / 같은 해를 어떤 장은 조심, 어떤 장은 기회라고).",
  "③ question: 질문 장 결론(좋은 달·조심할 달)과 반대로 평가한 문장.",
  "④ repeat: 같은 성향·습관 설명이 여러 장에서 거의 같은 문장으로 되풀이되는 문단(가장 뒤쪽 장의 문단을 지목한다).",
  "방법: 사실표의 줄을 하나씩 잡고, 리포트의 모든 문단에서 그 줄과 반대로 말한 문장을 찾는다(돈 바탕·힘·책임·내 편 수·오행 많고 적음·연도별 방향). 같은 사실에 대해 장마다 다르게 말한 것을 특히 찾는다.",
  "규칙: 확실한 어긋남만 적는다. 문장이 사실과 일치하면 적지 않는다(적었다면 conflict를 false로). 취향·문체·애매한 표현은 적지 않는다. para는 입력의 [id]를 그대로 쓴다. fact는 어긋난 사실표 줄을 짧게 옮기고, quote는 그 문단의 어긋난 문장을 원문 그대로 옮긴다. reason은 어긋난 이유 한 문장. 최대 10개. 없으면 빈 목록.",
].join("\n");

/** 모델이 "일치한다·문제 없다"고 적은 이유는 어긋남이 아니다 */
const BENIGN_REASON = /일치(?:하|함|한다)|문제\s*(?:없|아님|아니)|어긋남\s*없|충돌(?:은|이)?\s*(?:아님|아니|없)|해당\s*없|무방|맞음|맞다|괜찮/;

export function buildReviewUser(chart: ChartFacts, core: { questionTiming?: string } | undefined, paras: ReviewParagraph[]): string {
  return [factsBlock(chart, core), "", "[리포트 문단]", ...paras.map((p) => `[${p.id} · ${p.title || "본문"}] ${p.text}`), "", '위 문단에서 어긋난 곳을 JSON {"issues":[{"para","kind","quote","reason"}]}로만 답해라.'].join("\n");
}

/**
 * 코드가 찾는 ④ 되풀이: 같은 성격 특성(혼자 짊어짐·말 삼킴·서운함 쌓기·재주가 돈이 됨)이 3개 장(잡) 이상에 나오면,
 * 담당 장·명식·첫마디 밖의 문단을 되풀이로 지목한다(잡마다 첫 문단 하나).
 */
export function findTraitRepeats(paras: ReviewParagraph[]): ReviewIssue[] {
  const out: ReviewIssue[] = [];
  for (const [k, tr] of Object.entries(TRAITS)) {
    if (k === "rules") continue;
    const hits = paras.filter((p) => tr.re.test(p.text));
    const jobs = new Set(hits.map((h) => h.jobId));
    if (jobs.size < 3) continue;
    const seen = new Set<string>();
    for (const h of hits) {
      const chapters = JOB_CHAPTERS[h.jobId] ?? [];
      if (chapters.includes(tr.owner) || h.jobId === "myeongsik" || h.jobId === "intro_letter" || seen.has(h.jobId)) continue;
      seen.add(h.jobId);
      out.push({ para: h.id, kind: "repeat", quote: h.text.slice(0, 60), reason: `'${tr.label}' 설명이 ${jobs.size}개 장에 되풀이됨(담당 ${tr.owner} 장에서만 풀어 쓴다)`, source: "code" });
    }
  }
  return out;
}

const KIND_ORDER: Record<ReviewKind, number> = { fact: 0, year: 1, question: 2, repeat: 3 };

/** 응답 JSON을 검증해 이슈 목록으로 만든다(없는 문단·빈 값은 버린다. quote가 문단에 없으면 문단 앞부분으로 대신한다) */
export function parseReviewIssues(text: string, paras: ReviewParagraph[]): ReviewIssue[] {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return [];
  let raw: { issues?: (Partial<ReviewIssue> & { conflict?: boolean })[] };
  try {
    raw = JSON.parse(m[0]) as { issues?: (Partial<ReviewIssue> & { conflict?: boolean })[] };
  } catch {
    return [];
  }
  const byId = new Map(paras.map((p) => [p.id, p]));
  const out: ReviewIssue[] = [];
  for (const i of raw.issues ?? []) {
    const p = i.para ? byId.get(i.para) : undefined;
    if (!p || !i.kind || !(i.kind in KIND_ORDER) || !i.reason?.trim()) continue;
    if (i.conflict === false || BENIGN_REASON.test(i.reason)) continue;
    const quote = i.quote && p.text.includes(i.quote.trim()) ? i.quote.trim() : p.text.slice(0, 60);
    out.push({ para: p.id, kind: i.kind, quote, reason: i.reason.trim() });
  }
  return out.slice(0, REVIEW_MAX_ISSUES);
}

/** 다시 쓸 문단 고르기: 심각한 종류 먼저, 장(잡)마다 1문단, 최대 4문단 */
export function pickParagraphsToRewrite(issues: ReviewIssue[], paras: ReviewParagraph[]): { para: ReviewParagraph; issues: ReviewIssue[] }[] {
  const byId = new Map(paras.map((p) => [p.id, p]));
  const sorted = [...issues].sort((a, b) => KIND_ORDER[a.kind] - KIND_ORDER[b.kind]);
  const picked: { para: ReviewParagraph; issues: ReviewIssue[] }[] = [];
  const usedJobs = new Set<string>();
  for (const i of sorted) {
    const p = byId.get(i.para);
    if (!p) continue;
    const already = picked.find((x) => x.para.id === p.id);
    if (already) {
      already.issues.push(i);
      continue;
    }
    if (usedJobs.has(p.jobId) || picked.length >= REVIEW_MAX_PARAGRAPHS) continue;
    usedJobs.add(p.jobId);
    picked.push({ para: p, issues: [i] });
  }
  return picked;
}

export const REWRITE_SYSTEM = [
  "너는 사주 리포트 문단 교정자다. 주어진 문단에서 어긋난 문장만 사실표에 맞게 고쳐 쓴다.",
  "규칙: 반말 해체(~야/~해/~어)를 유지한다. 문단의 나머지 문장·순서·길이(±25%)는 그대로 둔다. 연도·달·숫자는 원문 그대로 둔다. 사실표에 없는 새 사실·새 연도·새 달을 넣지 않는다. 같은 성향 설명이 되풀이되는 문제면 그 문장을 지우거나 이 장 주제에 맞는 말로 바꾼다.",
  "'재료·코드·사실표·검수' 같은 작성 과정 말을 쓰지 않는다. 문단 하나만 JSON {\"text\":\"고친 문단\"}으로 답한다.",
].join("\n");

export function buildRewriteUser(chart: ChartFacts, core: { questionTiming?: string } | undefined, para: ReviewParagraph, issues: ReviewIssue[], prev: string | null, next: string | null): string {
  return [
    factsBlock(chart, core),
    "",
    "[어긋난 곳]",
    ...issues.map((i) => `- (${i.kind}) "${i.quote}" — ${i.reason}`),
    "",
    prev ? `[앞 문단] ${prev}` : "[앞 문단] 없음",
    `[고칠 문단] ${para.text}`,
    next ? `[뒤 문단] ${next}` : "[뒤 문단] 없음",
    "",
    '고칠 문단만 JSON {"text":"..."}로 답해라.',
  ].join("\n");
}

const tokensOf = (s: string): string[] => [...(s.match(/\d{4}년|\d{1,2}월/g) ?? [])].sort();

/** 다시 쓴 문단이 받아들일 만한가: 길이·연도·달 보존, 표식·줄바꿈 없음 */
export function rewriteLooksSafe(original: string, rewritten: string): { ok: boolean; why?: string } {
  const t = rewritten.trim();
  if (!t) return { ok: false, why: "빈 문단" };
  if (/\n|<<<|<!--|📜|✅/.test(t)) return { ok: false, why: "줄바꿈·표식" };
  const ratio = t.length / original.length;
  if (ratio < 0.6 || ratio > 1.4) return { ok: false, why: `길이 ${ratio.toFixed(2)}배` };
  const a = tokensOf(original).join("|");
  const b = tokensOf(t).join("|");
  if (a !== b) return { ok: false, why: "연도·달이 바뀜" };
  if (/(?:재료|코드가|사실표|검수)/.test(t)) return { ok: false, why: "작성 과정 말" };
  return { ok: true };
}

export type ReviewOutcome = {
  /** 바뀐 장(잡) 본문. 바뀐 것이 없으면 비어 있다 */
  updated: Record<string, string>;
  issues: ReviewIssue[];
  rewrites: { para: string; ok: boolean; why?: string }[];
  calls: ReviewCallResult[];
  status: "ok" | "no_issues" | "failed" | "timeout";
  error?: string;
};

/**
 * 검수 전체: 문단 나누기 → 검수 호출 → 문단 고르기 → 문단별 다시 쓰기(감사 통과해야 채택).
 * sections는 {jobId: 본문}. 어떤 실패도 던지지 않고 status로 돌려준다(원문 유지).
 */
export async function runConsistencyReview(args: {
  chart: ChartFacts;
  core?: { questionTiming?: string };
  sections: Record<string, string>;
  call: ReviewCall;
  /** 전체 제한 시간(ms). 넘으면 원문 유지 */
  timeoutMs?: number;
  /** true면 찾기만 하고 다시 쓰지 않는다(튜닝용) */
  findOnly?: boolean;
}): Promise<ReviewOutcome> {
  const calls: ReviewCallResult[] = [];
  const deadline = Date.now() + (args.timeoutMs ?? 45_000);
  const out: ReviewOutcome = { updated: {}, issues: [], rewrites: [], calls, status: "no_issues" };
  try {
    const paras = Object.entries(args.sections).flatMap(([jobId, md]) => splitParagraphs(jobId, md));
    if (!paras.length) return out;
    const first = await args.call({ system: REVIEW_SYSTEM, user: buildReviewUser(args.chart, args.core, paras), maxTokens: 3000, jsonSchema: REVIEW_ISSUES_SCHEMA });
    calls.push(first);
    out.issues = [...parseReviewIssues(first.text, paras), ...findTraitRepeats(paras)];
    if (!out.issues.length) return out;
    out.status = "ok";
    if (args.findOnly) return out;
    const picks = pickParagraphsToRewrite(out.issues, paras);
    const current: Record<string, string> = { ...args.sections };
    for (const pick of picks) {
      if (Date.now() > deadline) {
        out.status = "timeout";
        break;
      }
      const jobParas = paras.filter((p) => p.jobId === pick.para.jobId);
      const idx = jobParas.findIndex((p) => p.id === pick.para.id);
      const r = await args.call({
        system: REWRITE_SYSTEM,
        user: buildRewriteUser(args.chart, args.core, pick.para, pick.issues, jobParas[idx - 1]?.text ?? null, jobParas[idx + 1]?.text ?? null),
        maxTokens: 1500,
        jsonSchema: REWRITE_SCHEMA,
      });
      calls.push(r);
      let text = "";
      try {
        text = (JSON.parse(/\{[\s\S]*\}/.exec(r.text)?.[0] ?? "{}") as { text?: string }).text ?? "";
      } catch {
        /* 파싱 실패는 아래 검사에서 걸린다 */
      }
      const safe = rewriteLooksSafe(pick.para.text, text);
      if (!safe.ok) {
        out.rewrites.push({ para: pick.para.id, ok: false, why: safe.why });
        continue;
      }
      const lines = current[pick.para.jobId].split("\n");
      const lead = /^\s*/.exec(lines[pick.para.line])?.[0] ?? "";
      const next = [...lines];
      next[pick.para.line] = lead + text.trim();
      const nextMd = next.join("\n");
      const before = auditSectionJob(args.chart, pick.para.jobId, current[pick.para.jobId], args.core).triggers.length;
      const after = auditSectionJob(args.chart, pick.para.jobId, nextMd, args.core).triggers.length;
      if (after > before) {
        out.rewrites.push({ para: pick.para.id, ok: false, why: `감사 치명 ${before}→${after}` });
        continue;
      }
      current[pick.para.jobId] = nextMd;
      out.updated[pick.para.jobId] = nextMd;
      out.rewrites.push({ para: pick.para.id, ok: true });
    }
    return out;
  } catch (e) {
    return { ...out, status: "failed", error: e instanceof Error ? e.message.slice(0, 120) : "unknown" };
  }
}
