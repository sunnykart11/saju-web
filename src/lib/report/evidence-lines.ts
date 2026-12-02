/**
 * 사주명식풀이의 📜 근거 줄은 장 끝에 1번만 둔다. 소제목마다 달린 근거 줄은 모아서 장 끝(✅ 한마디 앞) 한 줄로 합친다.
 * 순수 함수(AI 호출 없음).
 */

const EVIDENCE_PREFIX = /^\s*📜\s*근거:\s*/;
const MAX_MERGED = 3;

export function mergeEvidenceLines(markdown: string): string {
  const lines = markdown.split("\n");
  const evidence = lines.filter((l) => /^\s*📜/.test(l));
  if (evidence.length <= 1) return markdown;
  const bodies = evidence
    .map((l) => l.replace(EVIDENCE_PREFIX, "").replace(/^\s*📜\s*/, "").trim().replace(/[.。]$/, ""))
    .filter(Boolean)
    .slice(0, MAX_MERGED);
  const merged = `📜 근거: ${bodies.join(". ")}.`;
  const rest = lines.filter((l) => !/^\s*📜/.test(l));
  // ✅ 한마디 줄 앞에 둔다(없으면 맨 끝)
  const advice = rest.findIndex((l) => /^\s*✅/.test(l));
  const at = advice >= 0 ? advice : rest.length;
  const out = [...rest.slice(0, at), merged, "", ...rest.slice(at)];
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
