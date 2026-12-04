/**
 * 문장 단위 수리: 장 전체를 다시 생성하지 않고, 감사가 잡은 그 문장만 사실 문장을 함께 줘서 다시 쓰게 한다.
 * - 대상: 깨진 문장, 공통 사실표·개수·오행 관계 어김, 연도×분야 평가 상반, 겉 글자 오행 어김
 * - Haiku 1회(장당, 최대 8문장). 다시 쓴 문장이 규칙에 걸리거나 감사 건수가 늘면 원래 문장을 그대로 둔다(그 뒤는 장 재생성이 맡는다).
 * - AI 호출은 rewriter(주입)가 한다: 테스트·replay에서는 부르지 않는다.
 */
import { fixSummaryMonthLinks } from "./summary-month-link";
import { sentRe } from "../ai/sentence-src";
import { sentenceSimilarity } from "../ai/postprocess";
import { META_RULE_LEAK } from "../ai/forbidden-phrases";
import type { ChartFacts } from "../saju/compute";
import { findBrokenSentences } from "./broken-sentence";
import { coreTraitLines } from "./core-traits";
import type { DepthFinding } from "./audit-depth";
import { auditSectionJob } from "./section-audit";
import { swapReversedSupport } from "./fact-violations";
import { softenLifeStage } from "./life-stage-violations";
import { fixAgeFindings } from "./finding-fixes";
import { fixRelativeYears, timelineLines } from "./timeline";
import { fixDaewoonStartYears, replacePromptTerms, stripPastMonthFutureSentences } from "../ai/code-fixes";
import { pastOnlyYmsOf } from "../saju/month-scores";
import { sectionMarker } from "../ai/section-markers";

export const REPAIR_CODES: ReadonlySet<string> = new Set([
  "깨진 문장",
  "결제일 이전 달 추천",
  "시간표 어김",
  "지난 대운 현재형",
  "공통 사실표 어김",
  "개수 사실 불일치",
  "오행 분포 어김",
  "오행 관계 오류",
  "오행 상생 오류",
  "몸 온도 어김",
  "연도 분야 평가 상반",
  "겉 글자 오행 어김",
  "오행 뜻 불일치",
  "배정 밖 미래 연도",
  "배정 밖 달",
  "달 평가 불일치",
  "월 태그≠본문",
  "혼인 상태 서사 불일치",
  "생애 단계 부적합",
  "자녀 단정",
  "겪지 않은 과거 단정",
  "연간 요약 월 분야 불일치",
  "확정 예측",
]);

export const MAX_REPAIR_PER_SECTION = 8;

export type RepairTarget = { id: number; line: number; code: string; sentence: string; before: string; after: string; fact: string };

const SENT = sentRe();

const GENERAL_FACT: Record<string, string> = {
  "깨진 문장": "끝맺음이 있는 자연스러운 한 문장으로 다시 쓴다. 앞뒤 문장의 뜻과 사실(연도·달·나이)은 그대로 둔다.",
  "오행 관계 오류": "받쳐 주는 기운(나와 같은 기운·나를 낳는 기운)은 힘을 보태고, 힘을 쓰는 기운(재주·돈·책임)은 힘을 쓰게 한다. 둘을 뒤바꿔 말하지 않는다.",
  "오행 상생 오류": "오행은 나무→불→흙→쇠→물→나무 순서로 낳는다. 낳는 쪽이 낳는 대상을 돕는다(거꾸로 말하지 않는다).",
  "오행 뜻 불일치": "오행 뜻은 [오행 뜻 표]를 따른다. 감사가 알려 준 오행·낱말 조합을 쓰지 않고, 그 구간은 오행 이름 없이 일어나는 일만 쉬운 말로 쓴다.",
  "배정 밖 미래 연도": "이 장에 배정되지 않은 연도는 말하지 않는다. 그 연도를 빼고 배정된 연도만으로 같은 뜻을 쓴다.",
  "배정 밖 달": "이 장에서 말할 수 있는 달은 감사 메모에 적힌 달뿐이다. 그 밖의 달은 빼고, 앞뒤 문장과 이어지는 하나의 완결된 문장으로 같은 뜻을 쓴다.",
  "몸 온도 어김": "태어난 달의 온도(더운 달·추운 달)와 반대로 몸이 차다·열이 쌓인다고 말하지 않는다.",
};

/** 감사 결과에서 수리 대상 문장을 모은다(같은 문장은 한 번만) */
export function buildRepairTargets(chart: ChartFacts, markdown: string, findings: readonly DepthFinding[]): RepairTarget[] {
  const lines = markdown.split("\n");
  const out: RepairTarget[] = [];
  const seen = new Set<string>();
  const traitFacts = coreTraitLines(chart).filter((l) => l.trim()).join("\n");
  for (const f of findings) {
    if (f.sev !== "F" || !REPAIR_CODES.has(f.code)) continue;
    const key = f.snippet.replace(/\s+/g, "").slice(0, 24);
    if (!key) continue;
    // 감사의 줄 번호는 장(section) 기준이라 여러 장이 든 작업에서는 어긋날 수 있다: 같은 문장이 있는 줄을 찾되 가까운 줄을 먼저 본다
    const sentOf = (line: string) => (line.match(SENT) ?? [line]).map((p) => p);
    const order = lines.map((_, idx) => idx).sort((a, b) => Math.abs(a - (f.line - 1)) - Math.abs(b - (f.line - 1)));
    const li = order.find((idx) => sentOf(lines[idx]).some((p) => p.replace(/\s+/g, "").includes(key))) ?? -1;
    if (li < 0) continue;
    const line = lines[li];
    const parts = sentOf(line);
    const k = parts.findIndex((p) => p.replace(/\s+/g, "").includes(key));
    const sentence = parts[k].trim();
    if (seen.has(`${li}:${sentence}`)) continue;
    seen.add(`${li}:${sentence}`);
    const timeFacts = f.code === "결제일 이전 달 추천" || f.code === "시간표 어김" || f.code === "지난 대운 현재형";
    const fact =
      f.code === "연도 분야 평가 상반" || f.code === "겉 글자 오행 어김"
        ? (f.note ?? "")
        : timeFacts
          ? `${f.note ?? ""}\n${timelineLines(chart).join("\n")}`
          : GENERAL_FACT[f.code]
            ? `${GENERAL_FACT[f.code]}\n${f.note ?? ""}`
            : `${traitFacts}\n${f.note ?? ""}`;
    out.push({ id: out.length + 1, line: li + 1, code: f.code, sentence, before: (parts[k - 1] ?? "").trim(), after: (parts[k + 1] ?? "").trim(), fact });
    if (out.length >= MAX_REPAIR_PER_SECTION) break;
  }
  return out;
}

export const REPAIR_SYSTEM =
  "너는 한국어 교정자다. 리포트의 문장 몇 개만 고친다. 각 문장은 코드가 확인한 사실(fact)과 어긋나거나 깨져 있다. " +
  "규칙: ① 사실(fact)에 맞게, 뜻이 통하는 자연스러운 한 문장으로 다시 쓴다(다른 말 덧붙이기 금지). ② 말투는 원래 문장처럼 반말(~야·~어)로, 원래 문장의 연도·달·나이·고유 사실은 바꾸지 않는다. " +
  "③ 따옴표·번호·마크다운·이모지를 쓰지 않는다. ④ 앞뒤 문장(before/after)은 참고만 하고 다시 쓰지 않는다. " +
  '출력은 JSON 한 개만: {"fixes":[{"id":1,"text":"고친 문장"}]}. 고칠 수 없으면 그 id는 빼라.';

export function buildRepairPrompt(targets: readonly RepairTarget[]): string {
  return JSON.stringify({
    items: targets.map((t) => ({ id: t.id, problem: t.code, fact: t.fact, before: t.before, sentence: t.sentence, after: t.after })),
  });
}

export function parseRepairResponse(text: string, ids: readonly number[]): Map<number, string> {
  const m = /\{[\s\S]*\}/.exec(text);
  const out = new Map<number, string>();
  if (!m) return out;
  try {
    const parsed = JSON.parse(m[0]) as { fixes?: { id?: number; text?: string }[] };
    for (const f of parsed.fixes ?? []) {
      if (typeof f.id === "number" && ids.includes(f.id) && typeof f.text === "string" && f.text.trim()) out.set(f.id, f.text.trim());
    }
  } catch {
    /* 형식이 틀리면 아무것도 고치지 않는다 */
  }
  return out;
}

/** 다시 쓴 문장이 받아들일 만한가: 길이 범위, 끝맺음, 작성 지시·표식 없음, 깨진 문장 규칙에 안 걸림 */
export function acceptableRewrite(original: string, next: string): boolean {
  const t = next.trim();
  if (!t || t === original.trim()) return false;
  if (t.length < Math.max(8, original.length * 0.4) || t.length > original.length * 1.8 + 20) return false;
  if (!/[.!?]$/.test(t)) return false;
  if (/[「」"“”<>#*📜✅]|SAJU/.test(t)) return false;
  for (const re of META_RULE_LEAK) {
    re.lastIndex = 0;
    if (re.test(t)) return false;
  }
  return findBrokenSentences(t).length === 0;
}

export function applyRepairs(markdown: string, targets: readonly RepairTarget[], fixes: ReadonlyMap<number, string>): { markdown: string; applied: number } {
  const lines = markdown.split("\n");
  let applied = 0;
  for (const t of targets) {
    const next = fixes.get(t.id);
    if (!next || !acceptableRewrite(t.sentence, next)) continue;
    // 다시 쓴 문장이 같은 줄의 다른 문장(앞뒤 포함)과 거의 같으면 중복만 만든다: 버리고 원래 문장을 둔다(정보량을 줄이지 않는다)
    const lineText = lines[t.line - 1] ?? "";
    const others = [t.before, t.after, ...(lineText.match(SENT) ?? []).map((p) => p.trim())].filter((o) => o && o !== t.sentence.trim());
    if (others.some((o) => sentenceSimilarity(next, o) >= 0.8)) continue;
    const li = t.line - 1;
    if (lines[li]?.includes(t.sentence)) {
      lines[li] = lines[li].replace(t.sentence, next);
      applied += 1;
    }
  }
  return { markdown: lines.join("\n"), applied };
}

const countRepairable = (findings: readonly DepthFinding[]) => findings.filter((f) => f.sev === "F" && REPAIR_CODES.has(f.code)).length;

/** remaining: 수리 뒤에도 남은 수리 대상 건수(0일 때만 해결로 본다) */
export type RepairResult = { markdown: string; targets: number; applied: number; reverted: boolean; remaining: number };

/**
 * 한 작업(장)의 문장 수리. rewriter가 Haiku를 부른다(테스트에서는 가짜). 호출은 대상이 있을 때 1회뿐.
 * 다시 쓴 뒤 같은 감사에서 수리 대상 건수가 줄지 않으면 원래 본문으로 되돌린다.
 */
export async function repairSectionSentences(args: {
  chart: ChartFacts;
  jobId: string;
  markdown: string;
  core?: { questionTiming?: string };
  rewriter: (system: string, prompt: string) => Promise<string>;
}): Promise<RepairResult> {
  const before = auditSectionJob(args.chart, args.jobId, args.markdown, args.core);
  const targets = buildRepairTargets(args.chart, args.markdown, before.findings);
  if (!targets.length) return { markdown: args.markdown, targets: 0, applied: 0, reverted: false, remaining: 0 };
  const text = await args.rewriter(REPAIR_SYSTEM, buildRepairPrompt(targets));
  const fixes = parseRepairResponse(text, targets.map((t) => t.id));
  const { markdown, applied } = applyRepairs(args.markdown, targets, fixes);
  if (!applied) return { markdown: args.markdown, targets: targets.length, applied: 0, reverted: false, remaining: countRepairable(before.findings) };
  const after = auditSectionJob(args.chart, args.jobId, markdown, args.core);
  if (countRepairable(after.findings) >= countRepairable(before.findings) || after.triggers.length > before.triggers.length) {
    return { markdown: args.markdown, targets: targets.length, applied, reverted: true, remaining: countRepairable(before.findings) };
  }
  return { markdown, targets: targets.length, applied, reverted: false, remaining: countRepairable(after.findings) };
}

/**
 * 고쳐 쓰기(Haiku)가 끝난 뒤에도 남은 문장만 코드가 대신 쓴다(삭제하지 않는다).
 * - 지난 달 추천·권유·미래형 문장 -> 코드 대체 문장
 * - 시간표와 어긋난 "작년인 2027년" 같은 상대 표현 -> 연도만 남김
 * 라이브 생성은 문장 수리 뒤, replay·mock은 후처리 직후에 부른다.
 */
export function finalizeSentenceFixes(chart: ChartFacts, markdown: string, jobId?: string, core?: { questionTiming?: string }): string {
  let md = softenLifeStage(chart, swapReversedSupport(stripPastMonthFutureSentences(markdown, pastOnlyYmsOf(chart), chart.yearRoles.main, chart.yearRoles.review)));
  const mk = sectionMarker("futureLetters");
  const at = md.indexOf(mk);
  md = at >= 0 ? fixRelativeYears(md.slice(0, at), "answer", chart) + fixRelativeYears(md.slice(at), "futureLetters", chart) : fixRelativeYears(md, "other", chart);
  md = replacePromptTerms(md);
  // 문장 수리(Haiku)가 쓴 문장에도 대운 시작·끝 연도는 대운표가 정한다
  md = fixDaewoonStartYears(md, chart.daewoon, chart.currentDaewoonIndex);
  md = fixSummaryMonthLinks(chart, md, jobId);
  // 코드가 정답을 아는 감사 항목(나이)은 그 문장만 코드가 고친다
  if (jobId) md = fixAgeFindings(md, auditSectionJob(chart, jobId, md, core).findings);
  return md;
}

/** 지난 달 코드 대체 문장("N년 M월은 이미 지나간 달이라…") */
const FALLBACK_RE = /\d{4}년 \d{1,2}월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해\.\s*/g;
const LEAD_CONNECTIVE = /^(?:그래서|그리고|하지만|그런데|그러나|또한|또|다만|그러면|그래도|그렇다면|그러니|따라서)[,\s]+/;

/**
 * 코드 대체 문장은 리포트 하나에 1번만 쓴다. 장 순서대로 본문 목록을 받아 두 번째부터는 그 문장을 빼고,
 * 빠진 자리 뒤 문장이 접속어("그래서·하지만 …")로 시작하면 그 접속어를 떼어 앞뒤가 자연스럽게 이어지게 한다.
 * 줄이 비면 줄을 지우되 아씨의 한마디 줄은 일반 한 문장으로 대신한다.
 */
export function dedupeFallbackSentences(mds: readonly string[]): string[] {
  let seen = false;
  return mds.map((md) =>
    md
      .split("\n")
      .map((line) => {
        if (!line.includes("이미 지나간 달이라")) return line;
        let changed = false;
        const next = line.replace(FALLBACK_RE, (m) => {
          if (!seen) {
            seen = true;
            return m;
          }
          changed = true;
          return "";
        });
        if (!changed) return line;
        const prefix = /^(\s*✅[^:]*:\s*)/.exec(next)?.[1] ?? "";
        let body = next.slice(prefix.length).replace(/\s{2,}/g, " ").trim();
        if (!body) return prefix ? prefix + "서두르지 말고 한 번에 하나씩 정리해 가면 돼." : "\u0000DROP";
        // 빠진 자리 바로 뒤에 접속어로 시작하는 문장이 오면 접속어를 뗀다(문단 첫 문장 포함)
        body = body.replace(/([.!?]\s+)(그래서|그리고|하지만|그런데|그러나|또한|다만|그러면|그래도|그렇다면|따라서)[,\s]+/g, (_m, p: string) => p);
        return prefix + body.replace(LEAD_CONNECTIVE, "");
      })
      .filter((l) => l !== "\u0000DROP")
      .join("\n"),
  );
}
