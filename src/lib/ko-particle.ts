/**
 * 한국어 조사 보정. 앞말의 마지막 글자 받침에 맞춰 은/는·이/가·을/를·과/와·(으)로 계열을 고른다.
 * 예: adjustParticle("2026년", "는") → "은", adjustParticle("2027년", "에") → "에"(받침과 무관한 조사는 그대로)
 */
import { hasBatchim } from "./saju/name";

const ALTERNATING: Record<string, { withFinal: string; withoutFinal: string }> = {
  은: { withFinal: "은", withoutFinal: "는" },
  는: { withFinal: "은", withoutFinal: "는" },
  이: { withFinal: "이", withoutFinal: "가" },
  가: { withFinal: "이", withoutFinal: "가" },
  을: { withFinal: "을", withoutFinal: "를" },
  를: { withFinal: "을", withoutFinal: "를" },
  과: { withFinal: "과", withoutFinal: "와" },
  와: { withFinal: "과", withoutFinal: "와" },
};

/** (으)로 계열: 받침 없음·ㄹ 받침은 '로', 그 밖의 받침은 '으로' */
const RO_FAMILY = ["로부터", "으로부터", "로서", "으로서", "로써", "으로써", "로", "으로"];

function isRieul(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c >= 0xac00 && c <= 0xd7a3 && (c - 0xac00) % 28 === 8;
}

/** noun 뒤에 붙는 particle을 받침에 맞게 고른다. 받침과 무관한 조사(에·의·도·만·부터·까지…)는 그대로 돌려준다. */
export function adjustParticle(noun: string, particle: string): string {
  if (!particle) return "";
  const last = noun.trim().slice(-1);
  const alt = ALTERNATING[particle];
  if (alt) return hasBatchim(last) ? alt.withFinal : alt.withoutFinal;
  if (RO_FAMILY.includes(particle)) {
    const rest = particle.replace(/^으?로/, "");
    const useRo = !hasBatchim(last) || isRieul(last);
    return (useRo ? "로" : "으로") + rest;
  }
  return particle;
}

/** 조사 후보(받침에 따라 바뀌는 것). 긴 것부터 */
export const ALTERNATING_PARTICLES = [
  "으로부터",
  "로부터",
  "으로서",
  "로서",
  "으로써",
  "로써",
  "으로",
  "로",
  "은",
  "는",
  "이",
  "가",
  "을",
  "를",
  "과",
  "와",
] as const;

/**
 * term을 replacement로 바꾸고, 바로 붙은 조사는 새 말의 받침에 맞춘다.
 * 예: replaceTermWithJosa("일간이 강해", "일간", "중심 글자") → "중심 글자가 강해"
 * 조사 뒤에 한글이 이어지면(예: "일간이라") 조사로 보지 않고 term만 바꾼다.
 */
export function replaceTermWithJosa(text: string, term: string, replacement: string): string {
  const alt = ALTERNATING_PARTICLES.join("|");
  const re = new RegExp(`${term}(?:(${alt})(?![가-힣]))?`, "g");
  return text.replace(re, (_m, particle: string | undefined) =>
    particle ? replacement + adjustParticle(replacement, particle) : replacement,
  );
}
