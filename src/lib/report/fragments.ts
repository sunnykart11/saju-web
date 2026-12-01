/**
 * 문장 삭제 뒤 남은 조각 문단 정리.
 * 코드가 문장을 지운 결과 문단에 한두 문장만 남으면 말이 끊긴 조각이 되기 쉬우므로 그 문단을 통째로 지운다.
 * (삭제만으로 만들어진 문단에만 적용한다. 원래부터 짧던 문단은 건드리지 않는다.)
 */
const SENT_RE = sentRe();

function sentencesOf(p: string): string[] {
  return (p.match(SENT_RE) ?? []).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
}

const SKIP_RE = /^\s*(?:#|📜|✅|\*\*|-\s|<<<|「)/;

export function dropPrunedFragments(before: string, after: string, maxLeft = 2): string {
  if (before === after) return after;
  const bParas = before.split(/\n{2,}/);
  const bSet = new Set(bParas);
  const bSents = bParas.map((p) => new Set(sentencesOf(p)));
  const kept = after.split(/\n{2,}/).filter((p) => {
    if (!p.trim() || SKIP_RE.test(p) || p.includes("\n")) return true;
    if (bSet.has(p)) return true; // 그대로인 문단
    const sents = sentencesOf(p);
    if (sents.length === 0) return true;
    // 어떤 원래 문단의 문장만 일부 지워서 생긴 문단인가
    const src = bSents.findIndex((set) => set.size > sents.length && sents.every((s) => set.has(s)));
    if (src < 0) return true;
    return sents.length > maxLeft;
  });
  return kept.join("\n\n");
}

/** 감사(참고)용: 문단이 정확히 한 문장인 고립 문단 */
export function isolatedParagraphs(markdown: string): { index: number; text: string }[] {
  const paras = markdown.split(/\n{2,}/);
  const out: { index: number; text: string }[] = [];
  paras.forEach((p, i) => {
    if (i === 0 || SKIP_RE.test(p) || p.includes("\n")) return;
    // 소제목 바로 아래 첫 문단(예: "한 줄로 보면")은 한 문장이 정상이다
    // (다른 소제목 아래 한 문장은 삭제 뒤 남은 조각일 수 있어 참고로 센다)
    if (/^\s*#{1,6}\s.*한 줄로 보면/.test(paras[i - 1])) return;
    if (sentencesOf(p).length === 1) out.push({ index: i, text: p.trim() });
  });
  return out;
}import { sentRe } from "../ai/sentence-src";

