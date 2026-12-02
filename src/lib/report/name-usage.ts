/**
 * 이름 사용 규칙 (코드가 지킨다):
 * - 이름은 "용아, "처럼 부르는 말(호칭)로만 쓴다. 호칭 조사는 받침으로 정한다(용아 / 지수야).
 * - 장마다 호칭은 최대 maxCount번. 넘치는 호칭은 "용아, " 전체를 지운다(조사만 남기지 않는다).
 * - 문장 속 이름(주어·목적어: "용아는", "용에게")은 "너"로 바꾼다.
 */
import { nameWithAYa } from "../saju/name";

const escapeRe = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** 이름 뒤에 붙던 조사 → "너"를 쓴 형태 */
const AS_NEO: Record<string, string> = {
  에게는: "너에게는",
  에게: "너에게",
  한테는: "너한테는",
  한테: "너한테",
  이랑: "너랑",
  랑: "너랑",
  께서: "너는",
  은: "너는",
  는: "너는",
  이: "네가",
  가: "네가",
  을: "너를",
  를: "너를",
  와: "너와",
  과: "너와",
  의: "네",
  도: "너도",
  만: "너만",
};
const PARTICLES = Object.keys(AS_NEO).sort((a, b) => b.length - a.length);
const PARTICLE_ALT = PARTICLES.map(escapeRe).join("|");

const isHangul = (c: string | undefined) => !!c && /[가-힣]/.test(c);

/** 한 줄(본문)에서 이름 사용을 정리한다. count는 장 전체에서 이어서 센다 */
function normalizeLine(
  text: string,
  name: string,
  state: { vocatives: number },
  maxCount: number,
): string {
  const voc = nameWithAYa(name);
  const nameRe = escapeRe(name);
  // 이름 뒤: 호칭(아/야) | (아/야/이)? + 조사 | 단독 이름
  const re = new RegExp(
    `(?<![가-힣A-Za-z0-9])${nameRe}(?:(?<voc>[아야])(?![가-힣])|(?<conn>[아야이])?(?<par>${PARTICLE_ALT})(?![가-힣]))`,
    "g",
  );
  let out = "";
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) {
    const g = m.groups ?? {};
    const start = m.index;
    const end = start + m[0].length;
    out += text.slice(last, start);
    last = end;
    if (g.par) {
      // 이름이 문장 속 주어·목적어로 쓰인 것 → "너"
      out += AS_NEO[g.par] ?? "너";
      continue;
    }
    // 호칭
    state.vocatives += 1;
    if (state.vocatives <= maxCount) {
      out += voc; // 받침에 맞는 호칭으로 정규화(용야 → 용아)
      continue;
    }
    // 넘치는 호칭: "용아, " 전체를 지운다. 앞의 쉼표도 함께("…야, 용아." → "…야.")
    const after = text.slice(end);
    const trail = /^\s*[,，]?\s*/.exec(after)?.[0] ?? "";
    last = end + trail.length;
    const nextCh = text[last];
    if (nextCh && /[.!?。]/.test(nextCh)) {
      out = out.replace(/[,，]\s*$/, "");
    }
  }
  out += text.slice(last);

  // 조사 없는 단독 이름(2글자 이상)도 문장 속에서는 "너"로. 1글자 이름은 낱말과 헷갈려 건드리지 않는다
  if (name.length >= 2) {
    // "{이름} 씨한테"처럼 이름 뒤에 "씨"가 붙은 것은 "너한테"로("너 씨한테"가 되지 않게)
    out = out.replace(new RegExp(`(?<![가-힣A-Za-z0-9])${nameRe}\\s*씨(?=[한에가는은를을도의와과\\s,.!?])`, "g"), "너");
    out = out.replace(new RegExp(`(?<![가-힣A-Za-z0-9])${nameRe}(?=[\\s,.!?])`, "g"), "너");
  }
  return out.replace(/[ \t]{2,}/g, " ").replace(/\s+([,.!?。])/g, "$1");
}

/**
 * 이름 사용 정리. 근거 줄(📜 이후)은 건드리지 않는다.
 * 장(markdown 전체)에서 호칭은 처음 maxCount번만 남긴다.
 */
export function normalizeNameUsage(markdown: string, name: string, maxCount = 2): string {
  const n = name.trim();
  if (!n) return markdown;
  const state = { vocatives: 0 };
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.includes(n) || /^\s*#{1,6}\s/.test(line)) return line;
      const sc = line.indexOf("📜");
      const body = sc >= 0 ? line.slice(0, sc) : line;
      const ev = sc >= 0 ? line.slice(sc) : "";
      if (!body.includes(n)) return line;
      const fixed = normalizeLine(body, n, state, maxCount).replace(/^\s+/, (ws) => (body.startsWith(" ") ? ws : ""));
      const trimmed = fixed.trimEnd();
      return ev ? `${trimmed}${trimmed ? " " : ""}${ev}` : trimmed;
    })
    .join("\n");
}

/**
 * 이름만 지워져 조사가 홀로 남은 예전 저장본을 고친다.
 * "버티는 건 에게" → "버티는 건 너에게", "는 납득이 되면" → "너는 납득이 되면", "야, 오늘 저녁엔" → "오늘 저녁엔"
 */
export function repairOrphanParticles(markdown: string): string {
  const startParticles = ["에게는", "에게", "한테는", "한테", "는", "은", "를", "을"];
  const startRe = new RegExp(`(^|[.!?]\\s+|\\n)(${startParticles.join("|")})(?=\\s)`, "gm");
  return markdown
    .replace(startRe, (_m, lead: string, p: string) => `${lead}${AS_NEO[p] ?? "너"}`)
    .replace(/(^|[.!?]\s+|\n)(?:야|아)\s*[,，]\s*/gm, "$1")
    .replace(/(?<=[가-힣]\s)에게(?=\s)/g, "너에게");
}

/** 감사용: 문장 첫머리·중간에 홀로 남은 조사/호칭 어미 패턴 */
export const ORPHAN_PARTICLE_RES: RegExp[] = [
  /(?:^|[.!?]\s+)(?:에게는|에게|한테는|한테|는|은|를|을|야|아)(?=[\s,])/gm,
  /(?<=[가-힣]\s)에게(?=\s)/g,
];

/** 감사용: 이름 + 호칭 어미 + 주격·목적격 조사("용아는", "용야가") */
export function nameVocativeParticleRe(name: string): RegExp {
  return new RegExp(`(?<![가-힣])${escapeRe(name)}[아야](?:는|은|가|이|를|을|도|의|에게|한테|와|과)(?![가-힣])`, "g");
}

export { isHangul };
