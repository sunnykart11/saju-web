/**
 * 엔진 문장용 조사. 앞말의 받침은 따옴표·괄호 설명을 걷어 낸 "본말" 기준으로 정한다.
 * 예: 힘(내 편이자 경쟁자) + 은 → "힘(내 편이자 경쟁자)은", '꾸준히 쌓는 돈' + 이 → "'꾸준히 쌓는 돈'이".
 * 실제 받침 판정은 src/lib/ko-particle.ts 의 adjustParticle 을 거친다.
 */
import { adjustParticle } from "../../ko-particle";
import { hasBatchim } from "../name";

/** 따옴표와 끝 괄호 설명을 걷어 낸 본말 */
export function particleBase(noun: string): string {
  let s = noun.trim().replace(/['"’”」』]+$/g, "");
  const m = /^(.*?)\s*\([^()]*\)$/.exec(s);
  if (m) s = m[1];
  return s.replace(/['"’”」』]+$/g, "");
}

/** noun + 받침에 맞는 조사 */
export function withJosa(noun: string, particle: string): string {
  return noun + adjustParticle(particleBase(noun), particle);
}

/** noun + 이야/야 (예: 쇠야, 물이야) */
export function withCopula(noun: string): string {
  return noun + (hasBatchim(particleBase(noun).slice(-1)) ? "이야" : "야");
}

const PARTICLES = "은|는|이|가|을|를|과|와";

const KNOWN_NOUNS = "자리|기운|대운|나무|쇠|물|불|흙|힘|도움|돈|재주|책임|경쟁자|배움|시절|말년|일터|겉모습|속마음";

/**
 * 테스트용: 받침과 어긋난 조사 후보를 찾는다.
 * 동사 어미("붙는", "쌓는")와 헷갈리지 않도록 (1) 괄호·따옴표 설명 뒤, (2) 알려진 명사 뒤의 조사만 본다.
 */
export function findParticleMismatches(text: string): string[] {
  const out: string[] = [];
  const re = new RegExp(String.raw`(?:(${KNOWN_NOUNS})|([가-힣])(?:\([^()]*\)|['’”]))(${PARTICLES})(?=[\s,.!?·)]|$)`, "g");
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const noun = m[1] ?? m[2];
    const particle = m[3];
    if (adjustParticle(noun, particle) !== particle) out.push(m[0]);
  }
  return out;
}
