/**
 * 후처리가 지운 문장을 그냥 버리지 않고, 그 문장 하나와 앞뒤 문장을 Haiku에 주어 "같은 사실, 다른 표현"으로 고쳐 쓰게 한다.
 * 고친 문장이 다시 걸리거나(검사 실패·근접 중복·후처리가 또 지움) 호출이 실패하면 기존대로 삭제한다. 장당 최대 3문장.
 * 순수 함수 + 주입된 rewriter(실제 호출은 generate.ts). 테스트는 가짜 rewriter를 쓴다.
 */
import { ENGINE_LEAK } from "../ai/forbidden-phrases";
import { isAcceptableRewrite, sentenceHasCorrectableIssue } from "../ai/style-rewrite";
import { sentenceSimilarity } from "../ai/postprocess";
import { isBalanceSentence } from "./audit-checks";
import { deletionContexts, type DeletionContext } from "./deletions";

export const RESTORE_MAX_PER_SECTION = 3;

/** 고쳐 쓰지 않고 그냥 지우는 이유: 규칙 문장 누출, 질문 시기 결론과 다른 최적 달 */
const NO_RESTORE = new Set(["규칙 문장·내부 이름 누출", "질문 시기 결론과 다른 최적 달"]);

export function restoreCandidates(original: string, final: string, max = RESTORE_MAX_PER_SECTION): DeletionContext[] {
  return deletionContexts(original, final)
    .filter((d) => !NO_RESTORE.has(d.reason) && (d.prevKept || d.nextKept))
    .slice(0, max);
}

const REASON_GUIDE: Record<string, string> = {
  "중복 문장": "앞에서 이미 한 말과 겹쳐서 지워졌다. 같은 사실을 다른 각도(구체적인 장면·행동)로 한 문장으로 다시 써. 앞뒤 문장과 같은 표현을 쓰지 마.",
  "근접 중복 문장": "앞뒤 문장과 거의 같아서 지워졌다. 같은 사실을 다른 각도(구체적인 장면·행동)로 한 문장으로 다시 써. 앞뒤 문장과 같은 표현을 쓰지 마.",
  "금지 용어": "전문 용어가 들어 있어 지워졌다. 같은 뜻을 쉬운 생활 말로 풀어 한 문장으로 다시 써.",
  "오행 균형 설명(담당 장이 아님)": "오행의 많고 적음을 설명하는 말은 이 장의 담당이 아니라서 지워졌다. 오행·기운 이야기는 빼고, 같은 조언의 행동만 생활 습관 말로 한 문장으로 다시 써.",
};

export function buildRestorePrompt(c: DeletionContext): string {
  return [
    "아래 [대상] 문장은 후처리에서 지워졌다. 같은 사실을 다른 표현으로 한 문장으로 고쳐 써 줘.",
    `이유: ${REASON_GUIDE[c.reason] ?? "자연스럽게 고쳐 쓰되 같은 뜻을 유지해."}`,
    "규칙: 반말, 한 문장, 숫자·연도·나이는 그대로, 새 사실·새 연도·새 달을 만들지 마. 앞뒤 문장을 되풀이하지 마. 설명 없이 고친 문장만 출력.",
    "",
    `[앞] ${c.prevKept ?? "(없음)"}`,
    `[대상] ${c.text}`,
    `[뒤] ${c.nextKept ?? "(없음)"}`,
  ].join("\n");
}

/** 고친 문장이 받아들일 만한가(다시 걸리지 않는가) */
export function isRestorable(c: DeletionContext, after: string, finalMarkdown: string): boolean {
  const t = after.trim().replace(/^["'「]|["'」]$/g, "");
  if (!t) return false;
  if (!isAcceptableRewrite(c.text, t, c.nextKept ?? "", c.prevKept ?? "")) return false;
  if (sentenceHasCorrectableIssue(t)) return false;
  for (const re of ENGINE_LEAK) {
    re.lastIndex = 0;
    if (re.test(t)) return false;
  }
  if (isBalanceSentence(t)) return false;
  // 이미 남아 있는 어떤 문장과도 근접 중복이면 다시 지워질 문장이다
  for (const s of finalMarkdown.split(/(?<=[.!?。])\s+|\n/)) {
    if (s.trim().length > 8 && sentenceSimilarity(s.trim(), t) >= 0.8) return false;
  }
  return true;
}

/** 앞 문장 뒤(없으면 뒤 문장 앞)에 고친 문장을 끼워 넣는다. 자리를 못 찾으면 null */
export function insertRestored(finalMarkdown: string, c: DeletionContext, after: string): string | null {
  const t = after.trim();
  if (c.prevKept) {
    const at = finalMarkdown.indexOf(c.prevKept);
    if (at >= 0) {
      const end = at + c.prevKept.length;
      return `${finalMarkdown.slice(0, end)} ${t}${finalMarkdown.slice(end)}`;
    }
  }
  if (c.nextKept) {
    const at = finalMarkdown.indexOf(c.nextKept);
    if (at >= 0) return `${finalMarkdown.slice(0, at)}${t} ${finalMarkdown.slice(at)}`;
  }
  return null;
}

export type RestoreResult = { markdown: string; restored: { before: string; after: string }[]; attempted: number };

/**
 * original(후처리 전) ↔ final(후처리 후)에서 지워진 문장을 최대 3개 골라 rewriter로 고쳐 쓰고 끼워 넣는다.
 * reprocess(md)는 끼워 넣은 뒤 다시 돌리는 후처리다. 거기서 또 지워진 문장은 결과에서 빠진다(= 삭제 유지).
 */
export async function restoreDeletedSentences(args: {
  original: string;
  final: string;
  rewriter: (prompt: string) => Promise<string | null>;
  reprocess: (md: string) => string;
}): Promise<RestoreResult> {
  const cands = restoreCandidates(args.original, args.final);
  let md = args.final;
  const restored: { before: string; after: string }[] = [];
  let attempted = 0;
  for (const c of cands) {
    attempted += 1;
    let after: string | null = null;
    try {
      after = await args.rewriter(buildRestorePrompt(c));
    } catch {
      after = null;
    }
    if (!after || !isRestorable(c, after, md)) continue;
    const inserted = insertRestored(md, c, after);
    if (!inserted) continue;
    const re = args.reprocess(inserted);
    // 후처리가 이 문장을 다시 지웠으면(다시 걸림) 삭제 유지
    if (!re.includes(after.trim())) continue;
    md = re;
    restored.push({ before: c.text, after: after.trim() });
  }
  return { markdown: md, restored, attempted };
}
