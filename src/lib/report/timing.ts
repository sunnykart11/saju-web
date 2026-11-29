/**
 * 질문 시기 통일 — 장마다 말하는 "최적 달"은 코드가 정한 하나여야 한다.
 */

/**
 * 질문 시기의 "최적 달"을 주장하는 문장에서 그 달을 뽑는다.
 * "최적 2027년 8월", "시기는 2027년 8월이 가장 좋고", "이직은 8월이 제일 좋아"처럼
 * 최적 표현(또는 이직·결정·시기 문맥의 가장 좋다/유리하다)과 가장 가까운 달 하나. 없으면 null.
 */
export function bestMonthClaim(sentence: string): { year: number | null; month: number } | null {
  const strong = sentence.search(/최적/);
  const soft = /이직|옮기|퇴사|결정|이동|시기|협상|제안/.test(sentence)
    ? sentence.search(/가장\s*(?:좋|유리)|제일\s*(?:좋|유리)/)
    : -1;
  const cue = strong >= 0 ? strong : soft;
  if (cue < 0) return null;
  let best: { year: number | null; month: number; dist: number } | null = null;
  for (const m of sentence.matchAll(/(?:(\d{4})\s*년\s*)?(\d{1,2})\s*월/g)) {
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) continue;
    const dist = Math.abs((m.index ?? 0) - cue);
    if (dist > 30) continue;
    if (!best || dist < best.dist) best = { year: m[1] ? Number(m[1]) : null, month: mo, dist };
  }
  return best ? { year: best.year, month: best.month } : null;
}

/** 질문 시기 결론 문자열에서 최적 달을 읽는다("최적 2027년 9월, ...") */
export function parseBestYm(questionTiming: string): { year: number; month: number } | null {
  const m = /최적\s*(\d{4})년\s*(\d{1,2})월/.exec(questionTiming);
  return m ? { year: Number(m[1]), month: Number(m[2]) } : null;
}

export function isOtherBestMonth(
  claim: { year: number | null; month: number },
  best: { year: number; month: number },
): boolean {
  return claim.month !== best.month || (claim.year !== null && claim.year !== best.year);
}

const SENTENCE_RE = /[^.!?。…]+(?:[.!?。…]+|$)/g;

/** 코드가 정한 최적 달이 아닌 달을 "최적/가장 유리"라 말하는 문장은 지운다(제목·근거 줄·목록 줄 제외) */
export function stripConflictingBestMonth(markdown: string, questionTiming: string | undefined): string {
  const best = questionTiming ? parseBestYm(questionTiming) : null;
  if (!best) return markdown;
  const out: string[] = [];
  for (const line of markdown.split("\n")) {
    if (!line.trim() || /^\s*#{1,6}\s/.test(line) || /^\s*[📜✅]/.test(line) || /^\s*-\s/.test(line) || /^\s*\*\*/.test(line)) {
      out.push(line);
      continue;
    }
    const parts = line.match(SENTENCE_RE) ?? [line];
    const kept = parts.filter((p) => {
      const claim = bestMonthClaim(p.replace(/「[^」\n]*」/g, ""));
      return !(claim && isOtherBestMonth(claim, best));
    });
    if (kept.length === parts.length) {
      out.push(line);
      continue;
    }
    const rebuilt = kept.join("").replace(/[ \t]{2,}/g, " ").trim();
    if (rebuilt) out.push(rebuilt);
  }
  return out.join("\n").replace(/\n{3,}/g, "\n\n");
}
