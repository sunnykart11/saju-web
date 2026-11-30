/**
 * 비문 탐지(Haiku)와 확실한 오타만 1:1 교정.
 * - proofreadSections: 의심 문장 목록만 만든다(문장을 고치지 않음). 각 의심에 kind를 붙인다:
 *   typo = 오타·글자 중복·받침/조사 오류처럼 확실한 것, awkward = 어색하지만 뜻은 통하는 것(목록으로만 둔다).
 * - fixTypoSentences: typo인 문장만 Haiku가 그 문장 하나씩 고친다. 아주 작은 수정만 받아들인다.
 */
import { estimateUsd } from "./pricing";

export type ProofKind = "typo" | "awkward";
export type ProofIssue = { section: string; sentence: string; reason: string; kind: ProofKind };

const HAIKU = "claude-haiku-5-5";

const PROOF_SYSTEM =
  "너는 한국어 교정자다. 주어진 글에서 비문(문법이 틀리거나 어색한 문장)만 찾아라. 조사 오류, 같은 말 겹침(예: '2027년인 2027년'), 주어·서술어 불일치, 끊긴 문장, 뜻이 통하지 않는 표현이 대상이다. 문체(반말), 내용의 옳고 그름, 맞춤법 취향은 지적하지 마. 이름 호칭('용아', '지수야' 등)은 올바른 호칭이니 지적하지 마. 고치지 말고 의심 문장 원문 그대로와 이유(15자 이내)만 JSON으로 답해라. 각 항목에 kind를 붙여라: 오타·글자 중복('조조급하게')·받침/조사가 명백히 틀린 것처럼 고칠 답이 하나뿐인 것은 \"typo\", 어색하지만 뜻은 통하는 것은 \"awkward\".";

type Resp = {
  content?: { type: string; text?: string }[];
  usage?: { input_tokens?: number; output_tokens?: number };
};

async function callHaiku(key: string, system: string, user: string, maxTokens: number): Promise<{ text: string; usd: number }> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": key, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model: HAIKU, max_tokens: maxTokens, system, messages: [{ role: "user", content: user }] }),
  });
  if (!res.ok) throw new Error(`anthropic ${res.status}`);
  const data = (await res.json()) as Resp;
  const text = (data.content ?? []).filter((c) => c.type === "text").map((c) => c.text ?? "").join("");
  const usd = estimateUsd({ model: HAIKU, inputTokens: data.usage?.input_tokens ?? 0, outputTokens: data.usage?.output_tokens ?? 0 });
  return { text, usd };
}

export function parseProofIssues(text: string, section: string): ProofIssue[] {
  const m = /\{[\s\S]*\}/.exec(text);
  if (!m) return [];
  try {
    const parsed = JSON.parse(m[0]) as { issues?: { sentence?: string; reason?: string; kind?: string }[] };
    return (parsed.issues ?? [])
      .filter((i) => i.sentence && i.sentence.trim())
      .map((i) => ({
        section,
        sentence: i.sentence!.trim(),
        reason: (i.reason ?? "").trim(),
        kind: i.kind === "typo" ? ("typo" as const) : ("awkward" as const),
      }));
  } catch {
    return [];
  }
}

/** 장마다 1회 호출해 비문 의심 문장 목록을 만든다(수정 없음) */
export async function proofreadSections(
  secs: Record<string, string>,
  key: string,
): Promise<{ issues: ProofIssue[]; usd: number; calls: number }> {
  const issues: ProofIssue[] = [];
  let usd = 0;
  let calls = 0;
  for (const [sid, md] of Object.entries(secs)) {
    const body = md
      .split("\n")
      .filter((l) => !/^\s*📜/.test(l))
      .join("\n");
    const r = await callHaiku(
      key,
      PROOF_SYSTEM,
      `아래 글에서 비문 의심 문장을 찾아 JSON {"issues":[{"sentence":"원문 그대로","reason":"이유","kind":"typo 또는 awkward"}]} 로만 답해라. 없으면 {"issues":[]}.\n\n${body}`,
      2000,
    );
    calls += 1;
    usd += r.usd;
    issues.push(...parseProofIssues(r.text, sid));
  }
  return { issues, usd, calls };
}

/* ------------------------------------------------------------------ 확실한 오타만 1:1 교정 */

function editDistance(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i, ...new Array<number>(n).fill(0)]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
  }
  return dp[m][n];
}

/** 오타 교정으로 받아들일 수 있는가: 한 문장, 아주 작은 수정, 숫자·연도·월 그대로 */
export function isMinorTypoEdit(before: string, after: string): boolean {
  const b = before.trim();
  const a = after.trim();
  if (!a || a === b) return false;
  if ((a.match(/[.!?。…]+/g) ?? []).length > (b.match(/[.!?。…]+/g) ?? []).length) return false;
  const nums = (t: string) => (t.match(/\d+/g) ?? []).join(",");
  if (nums(a) !== nums(b)) return false;
  const dist = editDistance(b, a);
  return dist <= Math.max(3, Math.floor(b.length * 0.12));
}

export function buildTypoFixPrompt(items: { id: number; sentence: string; reason: string }[]): string {
  return [
    "아래 문장은 오타·글자 중복처럼 고칠 답이 하나뿐인 문장이다. 각 문장을 그 오류만 고쳐 정확히 한 문장으로 돌려줘.",
    "의미·말투(반말)·숫자·연도·월·마크다운 서식은 그대로 두고, 문장을 늘리거나 줄이거나 다시 쓰지 마. 바꾼 글자 외에는 원문과 같아야 한다.",
    '응답은 JSON만: {"fixes":[{"id":0,"text":"고친 한 문장"}, ...]} 대상 id 순서대로 같은 개수로. 설명 금지.',
    "",
    ...items.map((i) => `### id=${i.id}\n오류: ${i.reason}\n문장: ${i.sentence}`),
  ].join("\n");
}

/** typo 문장만 Haiku로 1:1 교정한다. 아주 작은 수정만 받아들인다 */
export async function fixTypoSentences(
  issues: ProofIssue[],
  key: string,
): Promise<{ fixes: { section: string; before: string; after: string }[]; usd: number; calls: number }> {
  const typos = issues.filter((i) => i.kind === "typo");
  if (typos.length === 0) return { fixes: [], usd: 0, calls: 0 };
  const r = await callHaiku(key, "너는 한국어 교정자다. 요청한 JSON만 답한다.", buildTypoFixPrompt(typos.map((t, id) => ({ id, sentence: t.sentence, reason: t.reason }))), 1500);
  const fixes: { section: string; before: string; after: string }[] = [];
  const m = /\{[\s\S]*\}/.exec(r.text);
  if (m) {
    try {
      const parsed = JSON.parse(m[0]) as { fixes?: { id?: number; text?: string }[] };
      const list = parsed.fixes ?? [];
      // 개수·id 순서가 1:1로 맞을 때만 수용
      if (list.length === typos.length && list.every((f, i) => f.id === i && typeof f.text === "string")) {
        list.forEach((f, i) => {
          if (isMinorTypoEdit(typos[i].sentence, f.text!)) fixes.push({ section: typos[i].section, before: typos[i].sentence, after: f.text!.trim() });
        });
      }
    } catch {
      /* 응답 형식 오류는 교정하지 않는다 */
    }
  }
  return { fixes, usd: r.usd, calls: 1 };
}

/** 저장 마크다운에서 before 문장을 after로 한 번만 바꾼다. 못 찾으면 그대로 */
export function applyTypoFix(markdown: string, before: string, after: string): { markdown: string; applied: boolean } {
  const i = markdown.indexOf(before);
  if (i < 0) return { markdown, applied: false };
  return { markdown: markdown.slice(0, i) + after + markdown.slice(i + before.length), applied: true };
}
