/**
 * 후처리 삭제 감사 — 후처리 전 원문(report:{id}:raw)과 최종 본문을 견줘 지워진 문장·문단과 이유를 찾는다.
 * 순수 함수(AI 호출 없음). 문장이 조금 고쳐졌을 뿐이면(치환·조사 보정) 삭제로 세지 않는다.
 */
import { sentRe } from "../ai/sentence-src";
import { INTERNAL_NAME_LEAK, META_RULE_LEAK, findBodyJargon } from "../ai/forbidden-phrases";
import { isBalanceSentence } from "./balance";

export type Deletion = { line: number; text: string; reason: string };
export type DeletionReport = { sentences: Deletion[]; paragraphs: { line: number; text: string }[]; byReason: Record<string, number> };

const SENT_RE = sentRe();

const key = (s: string): string => s.replace(/[^가-힣0-9A-Za-z]/g, "");

function bigrams(k: string): Set<string> {
  const out = new Set<string>();
  for (let i = 0; i < k.length - 1; i++) out.add(k.slice(i, i + 2));
  return out;
}

/** 두 문장의 글자 이중쌍 겹침(다이스 계수) */
export function similarity(a: string, b: string): number {
  const ka = key(a);
  const kb = key(b);
  if (!ka || !kb) return 0;
  if (ka === kb) return 1;
  const A = bigrams(ka);
  const B = bigrams(kb);
  let inter = 0;
  for (const g of A) if (B.has(g)) inter += 1;
  return (2 * inter) / (A.size + B.size || 1);
}

const SKIP = /^\s*(#|📜|✅|\*\*|-\s|<<<|「)/;

type Sent = { line: number; text: string; para: number };

function sentencesOf(md: string): Sent[] {
  const out: Sent[] = [];
  let para = 0;
  md.split("\n").forEach((raw, i) => {
    if (!raw.trim()) {
      para += 1;
      return;
    }
    if (SKIP.test(raw)) return;
    for (const m of raw.match(SENT_RE) ?? []) {
      const t = m.trim();
      if (key(t).length >= 8) out.push({ line: i + 1, text: t, para });
    }
  });
  return out;
}

function reasonOf(text: string, earlier: string[], kept: string[]): string {
  const k = key(text);
  if (earlier.some((e) => key(e) === k) || kept.some((e) => key(e) === k)) return "중복 문장";
  if ([...earlier, ...kept].some((e) => similarity(e, text) >= 0.8)) return "근접 중복 문장";
  if (findBodyJargon(text).length > 0) return "금지 용어";
  for (const re of [...META_RULE_LEAK, ...INTERNAL_NAME_LEAK]) {
    re.lastIndex = 0;
    if (re.test(text)) return "규칙 문장·내부 이름 누출";
  }
  if (isBalanceSentence(text)) return "오행 균형 설명(담당 장이 아님)";
  if (/최적|가장\s*(?:유리|좋)/.test(text) && /\d{1,2}\s*월/.test(text)) return "질문 시기 결론과 다른 최적 달";
  return "기타(후처리)";
}

/** 원문에는 있는데 최종본에 비슷한 문장이 없는 것 = 삭제 */
export function findDeletions(original: string, final: string): DeletionReport {
  const orig = sentencesOf(original);
  const fin = sentencesOf(final).map((s) => s.text);
  // 일대일로 짝짓는다: 같은 문장이 두 번 있었는데 한 번만 남았으면 하나는 지워진 것이다
  const used = new Array<boolean>(fin.length).fill(false);
  const gone: Sent[] = [];
  for (const o of orig) {
    let best = -1;
    let bestSim = 0.6;
    fin.forEach((f, i) => {
      if (used[i]) return;
      const sim = similarity(f, o.text);
      if (sim >= bestSim) {
        best = i;
        bestSim = sim;
      }
    });
    if (best >= 0) used[best] = true;
    else gone.push(o);
  }
  const goneSet = new Set(gone);
  const sentences: Deletion[] = [];
  const earlier: string[] = [];
  for (const o of orig) {
    if (goneSet.has(o)) sentences.push({ line: o.line, text: o.text, reason: reasonOf(o.text, earlier, fin) });
    earlier.push(o.text);
  }
  // 한 문단의 문장이 모두 지워졌으면 문단 삭제
  const byPara = new Map<number, Sent[]>();
  for (const o of orig) byPara.set(o.para, [...(byPara.get(o.para) ?? []), o]);
  const paragraphs: DeletionReport["paragraphs"] = [];
  for (const list of byPara.values()) {
    if (list.every((o) => goneSet.has(o))) paragraphs.push({ line: list[0].line, text: list.map((o) => o.text).join(" ") });
  }
  const byReason: Record<string, number> = {};
  for (const d of sentences) byReason[d.reason] = (byReason[d.reason] ?? 0) + 1;
  return { sentences, paragraphs, byReason };
}

/** 지워진 문장과 그 앞뒤에 남은 문장(최종본 기준 원문 그대로). 되살려 쓰기(Haiku 1:1 재작성)가 넣을 자리를 찾는 데 쓴다 */
export type DeletionContext = { text: string; reason: string; prevKept: string | null; nextKept: string | null };

export function deletionContexts(original: string, final: string): DeletionContext[] {
  const orig = sentencesOf(original);
  const fin = sentencesOf(final);
  const used = new Array<boolean>(fin.length).fill(false);
  const matched: (number | -1)[] = [];
  for (const o of orig) {
    let best = -1;
    let bestSim = 0.6;
    fin.forEach((f, i) => {
      if (used[i]) return;
      const sim = similarity(f.text, o.text);
      if (sim >= bestSim) {
        best = i;
        bestSim = sim;
      }
    });
    if (best >= 0) used[best] = true;
    matched.push(best);
  }
  const finTexts = fin.map((f) => f.text);
  const out: DeletionContext[] = [];
  const earlier: string[] = [];
  orig.forEach((o, i) => {
    if (matched[i] < 0) {
      let prev: string | null = null;
      for (let k = i - 1; k >= 0; k--) {
        if (matched[k] >= 0 && orig[k].para === o.para) {
          prev = fin[matched[k]].text;
          break;
        }
        if (orig[k].para !== o.para) break;
      }
      let next: string | null = null;
      for (let k = i + 1; k < orig.length; k++) {
        if (orig[k].para !== o.para) break;
        if (matched[k] >= 0) {
          next = fin[matched[k]].text;
          break;
        }
      }
      out.push({ text: o.text, reason: reasonOf(o.text, earlier, finTexts), prevKept: prev, nextKept: next });
    }
    earlier.push(o.text);
  });
  return out;
}
