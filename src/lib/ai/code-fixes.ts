/**
 * 결정적 후처리 모음(AI 재생성을 기다리지 않고 코드가 바로 고치는 것들).
 * - 대운 장 본문 나이 → 연도
 * - "너가" → "네가"
 * - 이중 괄호·"유월(酉월)" 같은 깨진 표기
 * - 편지의 "남편, 아니 우리 배우자도" 같은 자기 정정
 */
import { adjustParticle } from "../ko-particle";

/**
 * 나이 → 연도 변환 기준(saju/age.ts). birthYear가 있으면 연도 = 출생 연도 + N(그 해 생일 뒤 만 나이),
 * 대운 시작 나이(N)는 시작 날짜의 해(startYears)를 그대로 쓴다. 없으면(옛 호출) 결제일 기준 나이로 어림한다.
 */
export type AgeYearMap = { birthYear: number; startYears?: Record<number, number> };

function yearOfAgeFn(asOfYear: number, age: number, ages?: AgeYearMap): (n: number) => number {
  if (!ages) return (n) => asOfYear + (n - age);
  return (n) => ages.startYears?.[n] ?? ages.birthYear + n;
}

const DAEWOON_LIST_LINE = /^\s*-\s*\d+세부터\s*·/;

/**
 * 대운 장 본문의 "N살 무렵·N세부터"는 코드가 연도로 바꾼다(대운 한눈에 목록 줄은 그대로).
 * 연도 = 출생 연도 + N(대운 시작 나이는 시작 날짜의 해). 기준은 saju/age.ts 하나다.
 */
export function convertDaewoonAgesToYears(markdown: string, age: number, asOfIso: string, ages?: AgeYearMap): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return markdown;
  const asOfYear = Number(at.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4));
  const yearOf = yearOfAgeFn(asOfYear, age, ages);
  const AGE = /(?<![0-9])(\d{1,2})\s*(?:살|세)(?!\s*(?:이상|미만))/g;
  // 문장 틀째 바꾼다: "네가 N살 무렵," → "YYYY년 무렵,"(조사·어순이 깨진 "네가 YYYY년,"을 만들지 않는다)
  markdown = markdown.replace(/네가\s*(\d{1,2})\s*(?:살|세)\s*(?:무렵|쯤|즈음)?\s*[,，]/g, (m, n: string) => {
    const y = yearOf(Number(n));
    return y < asOfYear - 80 || y > asOfYear + 80 ? m : `${y}년 무렵,`;
  });
  return markdown
    .split("\n")
    .map((line) => {
      if (DAEWOON_LIST_LINE.test(line) || /^\s*\*\*대운 한눈에/.test(line)) return line;
      return line.replace(
        new RegExp(`${AGE.source}\\s*(무렵|쯤|경|즈음|께|전후|부터|까지|이후|이전|에는|에|때)?`, "g"),
        (m, n: string, tail?: string) => {
          const y = yearOf(Number(n));
          if (y < asOfYear - 80 || y > asOfYear + 80) return m;
          if (!tail || /^(무렵|쯤|경|즈음|께|전후)$/.test(tail)) return `${y}년`;
          if (tail === "때") return `${y}년`;
          return `${y}년${tail}`;
        },
      );
    })
    .join("\n");
}

/** "너가" → "네가" (주격). "너가" 뒤가 한글 낱말 일부(예: "너가네")가 아닐 때만 */
export function fixNeoGa(text: string): string {
  return text.replace(/(?<![가-힣])너가(?![가-힣])/g, "네가").replace(/(?<![가-힣])너가(?=\s)/g, "네가");
}

/** "壬(물))", "유월(酉월)" 같은 이중 괄호·깨진 표기를 바로잡는다 */
export function fixDoubleParens(text: string): string {
  let t = text;
  // 닫는 괄호가 연속: "壬(물))" → "壬(물)"
  t = t.replace(/(\([^()\n]{1,12}\))\)+/g, "$1");
  // "유월(酉월)" → "유월(酉)" 같은 중복 표기: 한글 월 이름 뒤에 한자+월 괄호
  t = t.replace(/([가-힣]{1,3}월)\(([子丑寅卯辰巳午未申酉戌亥])월\)/g, "$1($2)");
  return t;
}

/** "남편, 아니 우리 배우자도" 같은 자기 정정은 "배우자"로 바로잡는다(편지는 "배우자"만 쓴다) */
export function fixSpouseSelfCorrection(text: string): string {
  return text
    .replace(/(?:남편|아내|신랑|신부)\s*[,，]\s*(?:아니|아니지|아니다)\s*(?:우리\s*)?배우자/g, "배우자")
    .replace(/배우자\s*[,，]\s*아니\s*(?:우리\s*)?(?:남편|아내)/g, "배우자");
}

/** 같은 문장이 바로 이어서 반복되면 뒤쪽을 지운다(공백·구두점 차이 무시) */
export function dropConsecutiveDuplicateSentences(markdown: string): string {
  const norm = (s: string) => s.replace(/[\s.!?。,，]+/g, "");
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(?:#|📜|-\s*\d+세부터|\*\*)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts || parts.length < 2) return line;
      const out: string[] = [];
      let prev = "";
      for (const p of parts) {
        const n = norm(p);
        if (n && n === prev) continue;
        out.push(p);
        if (n) prev = n;
      }
      return out.join("");
    })
    .join("\n");
}

/** 과거형 표지(았·었·했…)와 "지나간·지난". 결제일 이전 달을 말하는 문장은 이 중 하나가 있어야 한다 */
export const PAST_TENSE_MARK = /[았었였했겼왔갔렸랐렀졌쳤났됐웠봤줬췄섰냈샀켰놨]|지나간|지난/;
/** 추천·권유·미래형 표지 */
export const RECO_TENSE =
  /(?:봐|둬|줘|세요|하자|해라|마라|말고|추천|좋은 때)\s*[.!?]?\s*$|(?:해|써|가|와)\s*(?:봐|둬|줘)|하는 달이야|들어와[.!]|생겨[.!]|열려[.!]|질 거야|될 거야|올 거야|할 거야|조심해야|미루|오니까|다시 와|돌아와|찾아와|찾아올|붙고|붙어|붙을|열릴|들어올|커질|생길|트여|트일|이어질|풀릴|올라가/;

/** 마지막 절의 미래·가능 끝맺음 */
const FUTURE_TAIL = /(?:수\s*있(?:어|을|겠)|[을를]\s*거야|넘길|넘어갈|지나갈|해야\s*해|야\s*해)(?![가-힣])/;

/**
 * 한 문장이 결제일 이전(지난 달) 달을 미래형·권유형으로 말하는가. 말한 지난 달(ym)을 돌려준다(없으면 null).
 * - 연도 없는 "2월"은 main 연도의 달로 본다(explicitOnly면 연도가 적힌 달만 본다)
 * - "2월, 10월, 11월"처럼 나열된 달은 앞 연도를 이어받는다
 */
export function pastMonthFutureHit(sentence: string, pastYms: ReadonlySet<string>, mainYear: number, explicitOnly = false): string | null {
  let year: number | null = null;
  let hit: string | null = null;
  // "4월", "4~6월", "4·6월", "4, 5월"처럼 범위·나열도 한 달씩 펼쳐서 본다
  for (const m of sentence.matchAll(/(?<![0-9])(?:(20\d{2})\s*년\s*)?(\d{1,2})(?:\s*(?:[~∼-]|부터|에서)\s*(\d{1,2}))?((?:\s*[·,、]\s*\d{1,2})*)\s*월(?!\s*\d{1,2}\s*일)/g)) {
    if (m[1]) year = Number(m[1]);
    else if (explicitOnly && year == null) continue;
    const y = year ?? mainYear;
    const months = new Set<number>([Number(m[2])]);
    if (m[3]) for (let k = Number(m[2]); k <= Number(m[3]); k++) months.add(k);
    for (const x of (m[4] ?? "").matchAll(/\d{1,2}/g)) months.add(Number(x[0]));
    for (const mo of months) {
      if (mo < 1 || mo > 12) continue;
      const ym = `${y}-${String(mo).padStart(2, "0")}`;
      if (pastYms.has(ym)) hit = hit ?? ym;
    }
  }
  if (!hit) return null;
  if (PAST_TENSE_MARK.test(sentence) && !RECO_TENSE.test(sentence)) {
    // 앞쪽에 과거형이 있어도("…겪었기 때문에 2월과 3월을 담담하게 넘길 수 있어") 문장의 마지막 절이 미래·가능형이면 지난 달을 미래형으로 쓴 것이다
    const tail = (sentence.split(/[,，]/).pop() ?? sentence).replace(/[.!?\s]+$/, "").slice(-14);
    if (PAST_TENSE_MARK.test(tail) || !FUTURE_TAIL.test(tail)) return null;
  }
  return hit;
}

/** 지난 달 문장을 코드가 대신 쓰는 문장(고쳐 쓰기가 끝난 뒤에도 감사에 걸릴 때만 쓴다) */
export function pastMonthFallbackSentence(ym: string): string {
  const [y, m] = ym.split("-");
  return `${y}년 ${Number(m)}월은 이미 지나간 달이라 그때 흐름은 돌아보는 걸로 충분해.`;
}

/**
 * 지난 달을 추천·권유·미래형으로 말하는 문장을 찾아 코드 대체 문장으로 바꾼다(삭제하지 않는다. 열두 달 블록 줄은 코드가 쓰므로 건드리지 않는다).
 * - 연도 없는 달은 소제목으로 연도를 정한다: 복기 한 해 → 복기 연도, 그 밖 → 신년(main) 연도
 */
export function stripPastMonthFutureSentences(markdown: string, pastYms: readonly string[], mainYear: number, reviewYear: number = mainYear - 1): string {
  if (!pastYms.length) return markdown;
  const past = new Set(pastYms);
  let inMonths = false;
  let inReview = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^###\s/.test(line)) {
        inMonths = /열두\s*달/.test(line);
        inReview = /복기/.test(line);
      }
      // 제목·근거 줄·대운 목록 줄·"**…한눈에**" 머리 줄은 코드가 만든 줄이라 절대 건드리지 않는다
      if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<|-\s*\d+세부터|-\s*다음 대운)/.test(line)) return line;
      const advice = /^\s*✅/.test(line);
      if (inMonths && !advice) return line;
      const prefix = /^(\s*✅[^:]*:\s*)/.exec(line)?.[1] ?? "";
      const parts = line.slice(prefix.length).match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const dy = inReview && !advice ? reviewYear : mainYear;
      let changed = false;
      const next = parts.map((p) => {
        const ym = pastMonthFutureHit(p, past, dy, false);
        if (!ym) return p;
        changed = true;
        return pastMonthFallbackSentence(ym) + (/\s$/.test(p) ? " " : "");
      });
      return changed ? prefix + next.join("").trim() : line;
    })
    .join("\n");
}

/** 태아 성별을 꺼내는 낱말(첫마디·편지에서는 성별을 아예 꺼내지 않는다) */
// ("빨아들여·받아들여·알아들어"의 "아들"은 성별 낱말이 아니다)
export const GENDER_WORDS = /(?<![받빨알걷들])아들|(?<![가-힣])딸(?![기깃])|성별|(?:남자|여자)\s*아이|공주|왕자/;

/**
 * 성별 질문 정책(첫마디·편지): 성별을 꺼내는 문장은 코드가 지운다("딸일지 아들일지 … 말해 줄 수 있는 영역이 아니야" 같은 회피 포함).
 * 질문 인용(「」)은 건드리지 않는다.
 */
export function stripGenderSentences(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|<<<)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => !GENDER_WORDS.test(p.replace(/[「"“][^」"”]*[」"”]/g, "")));
      if (kept.length === parts.length) return line;
      return kept.join("").trim();
    })
    .join("\n");
}

/** 첫마디에서 성별 대신 쓰는 한 문장(성별 질문일 때 첫 본문 줄 끝에 붙인다) */
export function genderPointerSentence(question: string | null | undefined): string {
  return /둘째/.test(question ?? "") ? "둘째 이야기는 뒤에서 자세히 짚어 줄게." : "아이 이야기는 뒤에서 자세히 짚어 줄게.";
}

/** 질문 없음 정책: 고객이 쓰지 않은 질문을 따옴표로 지어 인용한 것("지금부터 내 힘을 어디에 실어야 하나") */
export const INVENTED_QUESTION_QUOTE = /[「"“‘']([^」"”’'\n]{6,60})[」"”’']/g;
/** 고객이 물었다·말했다고 쓰는 표현(질문 지어내기), 또는 인용문만 있는 문장 */
const ASK_ATTRIB = /질문|물어|묻|궁금|네가\s*(?:말|적|남)|라고\s*(?:했|적|물|말)|라는\s*(?:질문|고민|말)|고민(?:이|을|했)/;
/** 제3자의 말 장면("나중에 '…누구였지?' 하고 찾게 되는 사람")은 고객 질문이 아니다 */
const THIRD_PARTY_SPEECH = /[」"”’']\s*(?:하고|라고|며|면서)\s*(?:찾|부르|말하|묻|되묻|수군|이야기|떠올|생각)/;
export function inventedQuestionQuote(sentence: string): string | null {
  for (const m of sentence.matchAll(INVENTED_QUESTION_QUOTE)) {
    if (!/[?？]|(?:할까|하나|될까|일까|을까|어디|무엇|어떻게|언제|어떤)/.test(m[1])) continue;
    const rest = sentence.replace(m[0], "").trim();
    if (THIRD_PARTY_SPEECH.test(sentence) && !ASK_ATTRIB.test(rest)) continue;
    if (ASK_ATTRIB.test(rest) || rest.replace(/[\s.!?,]/g, "").length <= 14) return m[0];
  }
  return null;
}

/** 질문이 없을 때 질문 장에서 지어낸 질문 인용 문장은 문장째 지운다 */
export function stripInventedQuestionQuotes(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|<<<)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => !inventedQuestionQuote(p));
      return kept.length === parts.length ? line : kept.join("").trim();
    })
    .join("\n");
}

/** 질문이 없는 질문 장의 첫 문장: 고객이 고른 고민 분야임을 분명히 한다("고민 분야로 '방향'을 골랐으니, …") */
export const NO_QUESTION_OPENER = /고민\s*분야/;
export function noQuestionOpener(concern: string): string {
  return `고민 분야로 ‘${concern}’${adjustParticle(concern, "을")} 골랐으니, 그쪽에 무게를 두고 한 가지를 짚어 줄게.`;
}
/**
 * 질문 장 본문의 첫 문단 첫 두 문장 안에 "고민 분야"가 없으면 맨 앞에 코드가 한 문장을 붙인다(질문 없음일 때만).
 * 제목·소제목·근거 줄·목록·굵은 줄은 건너뛰고 첫 일반 문단 줄의 앞에 붙인다.
 */
export function ensureNoQuestionOpener(markdown: string, concern: string): string {
  if (!concern.trim()) return markdown;
  const lines = markdown.split("\n");
  const at = lines.findIndex((l) => l.trim() && !/^\s*(?:#|<<<|📜|✅|-\s|\*\*|\d+\.\s)/.test(l));
  if (at < 0) return markdown;
  const firstTwo = (lines[at].match(/[^.!?。]+[.!?。]*\s*/g) ?? [lines[at]]).slice(0, 2).join("");
  if (NO_QUESTION_OPENER.test(firstTwo)) return markdown;
  lines[at] = `${noQuestionOpener(concern)} ${lines[at].trimStart()}`;
  return lines.join("\n");
}

/** "네가 2026년, 삶의 판이…"처럼 나이→연도 치환 뒤 남는 어순 깨짐(어느 장이든) */
export const BROKEN_YEAR_LEAD = /네가\s*(20\d{2})년\s*[,，]/;
export function fixBrokenYearLead(text: string): string {
  return text.replace(/네가\s*(20\d{2})년\s*[,，]/g, "$1년 무렵,");
}

/**
 * 장 제목("## ...")이 빠진 AI 출력에 코드가 제목을 넣는다(제목·목록 줄은 AI가 아니라 코드가 책임진다).
 * 한 장짜리 잡: 첫 줄이 제목이 아니면 맨 앞에. 여러 장 잡: <<<SAJU:id>>> 표식 바로 뒤에 제목이 없으면 그 뒤에.
 */
export function ensureSectionHeadings(markdown: string, ids: readonly string[], titleOf: (id: string) => string): string {
  const lines = markdown.split("\n");
  const isH2 = (l: string) => /^##\s+(?!#)/.test(l);
  if (ids.length === 1) {
    const at = lines.findIndex((l) => l.trim());
    if (at >= 0 && isH2(lines[at])) {
      // 제목이 있어도 코드가 정한 제목과 다르면(질문 없음 제목 등) 코드 제목으로 바로잡는다
      lines[at] = `## ${titleOf(ids[0])}`;
      return lines.join("\n");
    }
    return `## ${titleOf(ids[0])}\n\n${markdown.replace(/^\s+/, "")}`;
  }
  const out: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    out.push(lines[i]);
    const m = /^<<<SAJU:([A-Za-z_]+)>>>\s*$/.exec(lines[i].trim());
    if (!m || !ids.includes(m[1])) continue;
    let j = i + 1;
    while (j < lines.length && !lines[j].trim()) j++;
    if (j < lines.length && isH2(lines[j])) {
      lines[j] = `## ${titleOf(m[1])}`;
      continue;
    }
    out.push("", `## ${titleOf(m[1])}`);
  }
  return out.join("\n");
}

/** 어절의 앞 두 글자(조사·어미를 떼 낸 어림 어근). 숫자·한 글자 어절은 뺀다 */
function stemsOf(sentence: string): Set<string> {
  const out = new Set<string>();
  for (const w of sentence.split(/\s+/)) {
    const k = w.replace(/[^가-힣]/g, "");
    if (k.length >= 2) out.add(k.slice(0, 2));
  }
  return out;
}

/**
 * 같은 문단에서 바로 이어지는 거의 같은 문장(어근이 절반 이상·3개 이상 겹침)은 뒤 문장을 지운다.
 * 예: "밤늦은 카페인은 줄이고, 잠자리는 너무 덥지 않게 맞춰." 바로 뒤의 "밤에는 카페인을 피하고 잠자리를 시원하게 맞춰서…"
 */
export function dropAdjacentSimilarSentences(markdown: string): string {
  // 같은 문단 안뿐 아니라 이어지는 문단(빈 줄을 건너) 사이에서도 앞 문장과 거의 같은 문장은 뒤쪽을 합친다(소제목·근거 줄·표식에서 끊는다)
  let prev: Set<string> | null = null;
  let prevYear = "";
  const out = markdown.split("\n").map((line) => {
    if (/^\s*(?:#|📜|✅|<<<)/.test(line)) {
      prev = null;
      prevYear = "";
      return line;
    }
    // 굵은 줄(달·소제목 머리)은 새 블록의 시작이라 앞 블록과 비교하지 않는다
    if (/^\s*\*\*/.test(line)) {
      prev = null;
      prevYear = "";
      return line;
    }
    if (!line.trim() || /^\s*-\s/.test(line)) return line;
    const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
    if (!parts) return line;
    const kept: string[] = [];
    for (const p of parts) {
      const cur = stemsOf(p);
      // 서로 다른 연도를 말하는 문장(연도별 흐름 나열)은 틀이 비슷해도 다른 내용이다
      const year = /(20\d{2})\s*년/.exec(p)?.[1] ?? "";
      const differentYears = !!year && !!prevYear && year !== prevYear;
      if (prev && !differentYears && cur.size >= 5 && prev.size >= 5) {
        let shared = 0;
        for (const x of cur) if (prev.has(x)) shared++;
        if (shared >= 3 && shared / Math.min(cur.size, prev.size) >= 0.5) continue;
      }
      kept.push(p);
      prev = cur;
      prevYear = year;
    }
    if (kept.length === 0) return "\u0000DROP";
    return kept.length === parts.length ? line : kept.join("").trim();
  });
  return out
    .filter((l) => l !== "\u0000DROP")
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** "8월은 돈의 흐름이 가장 트이는 달"처럼 좋은 달이 아닌 달(다지기·휴식·조심)에 최상급을 쓴 문장은 문장째 지운다 */
export function stripSuperlativeOnPlainMonths(markdown: string, plainYms: readonly string[], mainYear: number): string {
  if (!plainYms.length) return markdown;
  const plain = new Set(plainYms);
  const SUPER = /가장\s*(?:트이|좋|환|열리|풀리|유리)|제일\s*(?:좋|환|트이)/;
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<|-\s)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => {
        if (!SUPER.test(p)) return true;
        const yms = [...p.matchAll(/(?<![0-9])(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월(?!\s*\d{1,2}\s*일)/g)].map((m) => `${m[1] ?? mainYear}-${m[2].padStart(2, "0")}`);
        return !(yms.length === 1 && plain.has(yms[0]));
      });
      return kept.length === parts.length ? line : kept.join("").trim();
    })
    .join("\n");
}

const WORD_AGE: Record<string, number> = { 스물: 20, 서른: 30, 마흔: 40, 쉰: 50, 예순: 60, 일흔: 70 };

/**
 * 대운 장의 10년 단위 나이 표현("20대 후반", "서른 후반까지")은 코드가 연도로 바꾼다(말로 어림한 나이를 없앤다).
 * 초반=앞 4년, 중반=가운데, 후반=뒤 4년, 없으면 10년 전체.
 */
export function convertDecadeAgesToYears(markdown: string, age: number, asOfIso: string, ages?: AgeYearMap): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return markdown;
  const asOfYear = Number(at.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4));
  const yearOf = yearOfAgeFn(asOfYear, age, ages);
  const span = (base: number, part?: string): [number, number] => {
    if (part === "초") return [base, base + 3];
    if (part === "중") return [base + 3, base + 6];
    if (part === "후") return [base + 6, base + 9];
    return [base, base + 9];
  };
  const body = (base: number, part: string | undefined, tail: string | undefined): string => {
    const [a, b] = span(base, part);
    if (tail === "까지") return `${yearOf(b)}년까지`;
    if (tail === "부터") return `${yearOf(a)}년부터`;
    // "20대 내내"는 대개 바로 앞 문장의 대운 구간(10년)을 가리킨다. 달력상 20대(예: 2006~2015)로 바꾸면 구간(2008~2018)과 어긋난다
    if (tail === "내내" || tail === "동안") return `그 구간 ${tail}`;
    return `${yearOf(a)}~${yearOf(b)}년`;
  };
  const TAIL = "(까지|부터|내내|동안)?";
  return markdown
    .split("\n")
    .map((line) => {
      if (DAEWOON_LIST_LINE.test(line) || /^\s*(?:#|\*\*대운 한눈에)/.test(line)) return line;
      return line
        .replace(new RegExp(`([1-9])0대\\s*(?:(초|중|후)반)?\\s*${TAIL}`, "g"), (_m, d: string, part: string | undefined, tail: string | undefined) => body(Number(d) * 10, part, tail))
        .replace(new RegExp(`(스물|서른|마흔|쉰|예순|일흔)\\s*(?:(초|중|후)반)?\\s*${TAIL}`, "g"), (m, w: string, part: string | undefined, tail: string | undefined) => (part || tail ? body(WORD_AGE[w], part, tail) : m));
    })
    .join("\n");
}

const CNT_WORD = ["", "한", "두", "세", "네", "다섯", "여섯", "일곱", "여덟", "아홉", "열"];
const CNT_PRON = ["", "하나", "둘", "셋", "넷"];
const WORD_NUM: Record<string, number> = { 하나: 1, 한: 1, 둘: 2, 두: 2, 셋: 3, 세: 3, 넷: 4, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10 };

/**
 * 세어서 쓰는 사실을 코드가 센 값으로 바로잡는다: "하늘 글자 네 개"(시간 모름이면 세 개), "네 개 중 셋이 쇠"(실제 개수),
 * 대운 장의 "열 개 구간"(목록 개수). 값이 0이거나 맥락을 알 수 없으면 건드리지 않고 감사가 잡는다.
 */
export type CountFixFacts = {
  stemCount: number;
  stemByEl: Record<string, number>;
  daewoonCount: number;
  allies?: { outer: number; inner: number };
  /** 받쳐 주는 기운(인성)의 겉·속 개수 */
  support?: { outer: number; inner: number };
  child?: { outer: number; inner: number };
  /** 지정하면 연도 없는 "N월까지(는)"에서 이 목록에 없는 달을 "그 전까지(는)"로 바꾼다(그 장들에 배정된 달만 남긴다) */
  deadlineOkMonths?: readonly number[];
  /** 전체(하늘·땅) 오행별 개수 — "흙 기운이 겉에 세 글자"처럼 전체 개수를 겉이라고 쓴 것을 바로잡는다 */
  elementTotal?: Record<string, number>;
};

/** 연도 없는 "5월까지"·"5월까지는"(바로 앞이 "…년"이면 연월이라 달 정책이 맡는다) */
export const BARE_DEADLINE_RE = /(?<![\d년]\s*)(?<!\d)(\d{1,2})월까지(는|도)?/g;

/** 배정 밖 달로 기한을 말한 "N월까지는"을 "그 전까지는"으로 바꾼다(문장을 지우면 한마디·편지의 흐름이 끊긴다) */
export function softenBareDeadlines(text: string, okMonths: readonly number[]): string {
  return text.replace(BARE_DEADLINE_RE, (whole: string, n: string, tail: string | undefined) => (okMonths.includes(Number(n)) ? whole : `그 전까지${tail ?? ""}`));
}

export function fixCountClaims(markdown: string, facts: CountFixFacts, jobId?: string): string {
  let t = markdown;
  const N = (s: string) => (/^\d+$/.test(s) ? Number(s) : WORD_NUM[s]);
  t = t.replace(/(하늘\s*글자\s*)(네|세|[34])(\s*개)(\s*중\s*)(하나|한|둘|두|셋|세|넷|네|[1-4])(\s*개)?(가|이)?(\s*)(나무|불|흙|쇠|물)(?!\s*(?:과|와|랑|하고|·|,|이나|나)\s*(?:나무|불|흙|쇠|물))/g, (m, a, tot, c1, mid, mm, c2, p, sp, el) => {
    // 원소가 둘 이상 묶인 문장("세 개가 흙과 쇠 쪽으로")은 한 원소의 개수로 바꿀 수 없어 건드리지 않는다(위 lookahead)
    const actual = facts.stemByEl[el] ?? 0;
    if (!actual || N(tot) == null) return m;
    // "세 개가"처럼 '개'가 붙은 말은 관형사(한·두·세·네), 없는 말은 하나·둘·셋·넷
    const num = c2 ? CNT_WORD[actual] : CNT_PRON[actual];
    const josa = p ? (c2 || actual === 1 ? "가" : "이") : "";
    return `${a}${CNT_WORD[facts.stemCount]}${c1}${mid}${num}${c2 ?? ""}${josa}${sp}${el}`;
  });
  t = t.replace(/(하늘\s*글자\s*)(네|세|[34])(\s*개)/g, (m, a, tot, c1) => (N(tot) === facts.stemCount ? m : `${a}${CNT_WORD[facts.stemCount]}${c1}`));
  // 나와 같은 기운이 겉에는 없고 속에만 있는데 "하나도 없어"라고 쓴 문장은 "겉에는 없어"로 바로잡는다
  const al = facts.allies;
  if (al && al.outer === 0 && al.inner > 0) {
    t = t.replace(/((?:나와\s*같은\s*(?:기운|힘)|내\s*편)[^.!?\n]{0,20}?)(?:하나도|전혀|아예)\s*없/g, "$1겉에는 없");
  }
  // 받쳐 주는 기운이 "땅속에 네 개나"처럼 속 개수를 말하면 코드가 센 속 개수로 바로잡는다(AI가 쓴 숫자는 믿지 않는다)
  const sp = facts.support;
  if (sp && sp.inner > 0 && sp.inner <= 8) {
    t = t.replace(/((?:받쳐\s*주는|도움·배움|도움)\s*기운[^.!?\n]{0,14}?(?:땅\s*속|속)(?:에는|에도|에)\s*)(한|두|세|네|다섯|여섯|일곱|여덟|\d+)(\s*개)/g, (m, pre: string, n: string, unit: string) =>
      N(n) === sp.inner ? m : `${pre}${CNT_WORD[sp.inner]}${unit}`,
    );
  }
  // 자녀 기운이 타고난 자리에 있는데 "이 자리 밖에 있다"고 쓴 문장은 있는 자리로 바로잡는다
  const ch = facts.child;
  if (ch && ch.outer + ch.inner > 0) {
    const where = ch.outer > 0 ? "타고난 자리 겉에 드러나 있" : "타고난 자리 속에 숨어 있";
    t = t.replace(/(자녀[^.!?\n]{0,24}?(?:기운|신호)[^.!?\n]{0,14}?)(?:이\s*)?자리\s*밖에\s*있/g, `$1${where}`);
  }
  // "흙 기운이 겉에 세 글자": 세 글자는 전체 합이고 겉(하늘 글자)은 다른 수면 "사주 전체에"로 바로잡는다
  if (facts.elementTotal) {
    const tot = facts.elementTotal;
    t = t.replace(/(나무|불|흙|쇠|물)(\s*기운(?:이|은|도)?)\s*겉에\s*(한|두|세|네|다섯|여섯|\d)\s*글자/g, (m, el: string, mid: string, n: string) => {
      const num = N(n);
      return num != null && num === tot[el] && num !== (facts.stemByEl[el] ?? 0) ? `${el}${mid} 사주 전체에 ${n} 글자` : m;
    });
  }
  if (facts.deadlineOkMonths) {
    const okMonths = facts.deadlineOkMonths;
    t = t
      .split("\n")
      .map((line) => (/^\s*(?:#|```)/.test(line) ? line : softenBareDeadlines(line, okMonths)))
      .join("\n");
  }
  if (jobId === "daewoon") {
    t = t.replace(/(한|두|세|네|다섯|여섯|일곱|여덟|아홉|열|\d+)(\s*개(?:의)?\s*(?:큰\s*)?(?:대운\s*)?구간)/g, (m, n, rest) => (N(n) === facts.daewoonCount ? m : `${CNT_WORD[facts.daewoonCount]}${rest}`));
  }
  return t;
}

/** "지금 1월"처럼 상대 시점 + 월은 결제 연도를 붙여 연월로 쓴다 */
export function fixNowMonth(text: string, asOfIso: string): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return text;
  const y = at.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4);
  return text.replace(/(?<![가-힣])지금\s*(\d{1,2})월(?!\s*\d{1,2}\s*일)/g, `${y}년 $1월`);
}

/**
 * 대운 장: 대운 목록(앞 8개)의 마지막 시작 연도보다 뒤의 연도를 대운·구간·시작과 함께 말하는 문장은 지어낸 것이라 코드가 문장째 지운다
 * (대운 목록 줄·제목·📜 줄은 건드리지 않는다). 지워 남은 줄이 없으면 줄도 지운다.
 */
export function stripBeyondDaewoonList(markdown: string, lastStartYear: number): string {
  if (!lastStartYear) return markdown;
  const bad = (s: string): boolean => {
    const years = [...s.matchAll(/(?<!\d)(20\d{2}|2[1-9]\d{2})\s*년/g)].map((m) => Number(m[1]));
    // 마지막 대운이 끝나는 해(시작+10) 이후의 연도는 대운 말이 없어도 지어낸 것("2050년에도 불이 이어져서")
    // (마지막 구간이 끝나는 해 자체는 "~2050년·2050년까지"처럼 구간의 끝으로만 쓸 수 있다)
    // 구간의 끝으로 허용하는 것은 "2056~2066년"처럼 마지막 구간의 시작 연도와 함께 범위로 쓴 경우뿐이다("2046년과 2066년까지"처럼 건너뛴 표현은 지어낸 것)
    const endOk = new RegExp(`${lastStartYear}\\s*년?\\s*(?:~|∼|-)\\s*${lastStartYear + 10}`).test(s);
    if (years.some((y) => y > lastStartYear + 10 || (y === lastStartYear + 10 && !endOk))) return true;
    if (!/대운|구간|시작|바뀌|넘어/.test(s)) return false;
    return years.some((y) => y > lastStartYear && !(y === lastStartYear + 10 && endOk));
  };
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<|-\s)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => !bad(p));
      return kept.length === parts.length ? line : kept.join("").trim();
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

const JOSA_ALT = "이|가|은|는|을|를|과|와";

/** 배우자의 성별은 입력에 없다: "남편·아내"는 "배우자"로(조사는 받침에 맞게). 「」 인용 안은 건드리지 않는다 */
export function neutralizeSpouseTerms(text: string): string {
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/([「"“][^」"”]*[」"”])/)
        .map((seg, i) =>
          i % 2 === 1
            ? seg
            : seg
                .replace(new RegExp(`(?<![가-힣])(?:남편|아내)(?:분)?(${JOSA_ALT})?(?![가-힣])`, "g"), (_m, p: string | undefined) => `배우자${p ? adjustParticle("배우자", p) : ""}`)
                // "아내든·남편이나·아내랑·남편도"처럼 조사 뒤에 어미가 더 붙는 말도 놓치지 않는다
                .replace(/(?<![가-힣])(?:남편|아내)(?:분)?(?:이든|든)(?![가-힣])/g, "배우자든")
                .replace(/(?<![가-힣])(?:남편|아내)(?:분)?(?:이나|나)(?![가-힣])/g, "배우자나")
                .replace(/(?<![가-힣])(?:남편|아내)(?:분)?(?:이랑|랑)(?![가-힣])/g, "배우자랑")
                .replace(/(?<![가-힣])(?:남편|아내)(?:분)?(?=(?:도|만|의|에게|한테|처럼|보다|께서|께)(?![가-힣]))/g, "배우자")
                // 처가·처갓집(아내 쪽 집안)도 성별을 가리키는 말이라 중립어로
                .replace(new RegExp(`(?<![가-힣])처(?:가|갓)집?(${JOSA_ALT})?(?![가-힣])`, "g"), (_m, p: string | undefined) => `배우자 쪽 가족${p ? adjustParticle("가족", p) : ""}`),
        )
        .join(""),
    )
    .join("\n");
}

/**
 * 성별 질문(임신 중)의 본문·편지: 성별이 드러나는 가족 호칭은 중립 말로 바꾼다
 * "형이나 누나·오빠나 언니" → "형제", "남매·자매·오빠·언니·누나" → "형제", "아들·딸" → "아이". 「」 인용 안은 건드리지 않는다.
 */
export function neutralizeGenderedKin(text: string): string {
  const pair = /(?<![가-힣])(?:형|오빠)(?:이나|나|과|와|랑|이랑|,)?\s*(?:누나|언니)(이|가|은|는|을|를|과|와)?(?![가-힣])|(?<![가-힣])(?:누나|언니)(?:이나|나|과|와|랑|이랑|,)?\s*(?:형|오빠)(이|가|은|는|을|를|과|와)?(?![가-힣])/g;
  return text
    .split("\n")
    .map((line) =>
      line
        .split(/([「"“][^」"”]*[」"”])/)
        .map((seg, i) => {
          if (i % 2 === 1) return seg;
          let t = seg.replace(pair, (_m, p1: string | undefined, p2: string | undefined) => {
            const p = p1 ?? p2;
            return `형제${p ? adjustParticle("형제", p) : ""}`;
          });
          t = t.replace(/남매|자매/g, "형제");
          t = t.replace(new RegExp(`(?<![가-힣])(?:남매|자매|오빠|언니|누나)(${JOSA_ALT})?(?![가-힣])`, "g"), (_m, p: string | undefined) => `형제${p ? adjustParticle("형제", p) : ""}`);
          t = t.replace(new RegExp(`(?<![가-힣])(?:아들|딸)(${JOSA_ALT})?(?![가-힣])`, "g"), (_m, p: string | undefined) => `아이${p ? adjustParticle("아이", p) : ""}`);
          return t;
        })
        .join(""),
    )
    .join("\n");
}

/** 기혼에게 새 사람·새 인연을 만나라고 권하는 말 */
export const MARRIED_NEW_PEOPLE_RE =
  /새로운?\s*(?:사람|인연)[^.!?\n]{0,24}(?:만나|만들|찾|소개|사귀)|(?:사람|인연)을\s*(?:새로|만나는\s*자리)|사람\s*(?:만나는|만날)\s*자리|새\s*인연|인연을\s*(?:만나|찾|기다)|소개팅|썸/;

/**
 * 기혼(maritalStatus married): 새 사람·새 인연을 만나라는 문장은 코드가 문장째 지운다(부부 사이 이야기만 남긴다).
 * 아씨의 한마디(✅)는 줄이 사라지지 않게 부부 사이 한 줄로 대신한다. 「」 인용은 건드리지 않는다.
 */
export function stripMarriedNewPeople(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<|-\s)/.test(line)) return line;
      const prefix = /^(\s*✅[^:]*:\s*)/.exec(line)?.[1] ?? "";
      const parts = line.slice(prefix.length).match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => !MARRIED_NEW_PEOPLE_RE.test(p.replace(/[「"“][^」"”]*[」"”]/g, "")));
      if (kept.length === parts.length) return line;
      const body = kept.join("").trim();
      if (!body && prefix) return `${prefix}배우자에게 먼저 고마운 마음을 한 줄로 전해 봐.`;
      return body ? prefix + body : "";
    })
    .join("\n")
    .replace(/\n{3,}/g, "\n\n");
}

/** 고객이 본 적 없는 "미리보기"를 가리키는 말·작성 과정 문장(코드가 지운다) */
const PREVIEW_PREFIX_RE = /(?:먼저\s*|가장\s*먼저\s*짚을\s*건\s*)?(?:네\s*)?미리보기(?:에서|에)\s*(?:이미\s*)?(?:말한\s*것처럼|말했듯이|말했듯|말한|짚은|본)\s*,?\s*/g;
/** 문장째 지우는 작성 과정·구조 가리킴 말("이 장이 전담", "이 장에서 설명할 이유의 전부", "다음 장에서 풀어 줄게", "아래 약점에서 한 번 더 풀게") */
const PROCESS_DROP_RE = new RegExp(
  [
    String.raw`이\s*장이\s*전담`,
    String.raw`이\s*장에서\s*(?:쓰는\s*유일|설명할\s*이유|말할\s*이유|기억|눈여겨|말할|풀|다룰|짚|쓰는)`,
    String.raw`부르면\s*틀려`,
    // 구조를 가리키는 말: "다음 장 '사주명식풀이'에서 …", "다음 장인 사주명식풀이에서 이어 갈게", "아래 약점에서 이어 설명할게"
    String.raw`다음\s*장`,
    String.raw`(?:아래|뒤)\s*[가-힣]{1,6}에서\s*(?:이어|다시|한\s*번\s*더|풀|설명)`,
    String.raw`다음은\s*['"‘“]?\s*사주\s*명식\s*풀이`,
    // 고객이 말하지 않은 말을 고객이 말했다고 지어 인용한 문장
    String.raw`네가\s*[^.!?]{0,40}말했던`,
    // 작성 과정을 드러내는 말("장마다 되풀이해 말하지 않고 담당 장에서만", "흙 기운 얘기는 빼고", "곧 이어서 해 줄게", "이어서 '사주명식풀이'에서")
    String.raw`담당\s*장`,
    String.raw`장마다\s*되풀이`,
    String.raw`얘기는\s*빼고`,
    String.raw`이야기는\s*빼고`,
    String.raw`곧\s*이어서\s*해\s*줄게`,
    String.raw`이어서\s*['"‘“]?\s*사주\s*명식\s*풀이`,
    String.raw`사주\s*명식\s*풀이에서\s*(?:글자|차근|하나|짚|풀|보여)`,
  ].join("|"),
);
const PROCESS_SENTENCE_RE =/이\s*장이\s*전담|이\s*장에서\s*쓰는\s*유일|부르면\s*틀려|지금\s*현재\s*\d+세/;

/** "먼저 미리보기에서 말한 것처럼, X" → "X", 작성 과정 말이 든 문장은 문장째 지운다 */
export function stripProcessLeaks(markdown: string): string {
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|-\s|<<<)/.test(line)) return line;
      let t = line.replace(PREVIEW_PREFIX_RE, "");
      const parts = t.match(/[^.!?。]+[.!?。]*\s*/g);
      if (parts) {
        const kept = parts.filter((p) => !PROCESS_DROP_RE.test(p));
        if (kept.length !== parts.length) t = kept.join("").trim();
        // 아씨의 한마디 줄이 통째로 지워지지 않게
        if (/^\s*✅/.test(line) && !/✅\s*[^:]*:\s*\S/.test(t)) t = "✅ 아씨의 한마디: 서두르지 말고 한 번에 하나씩 정리해 가면 돼.";
      }
      return t.replace(/지금\s*현재(\s*\d+세)/g, "지금$1");
    })
    .join("\n");
}
void PROCESS_SENTENCE_RE;

/** 마침표·물음표·느낌표 바로 뒤에 한글이 붙은 문장("봐.이 달은")은 한 칸을 띄운다 */
export function fixMissingSentenceSpace(text: string): string {
  return text
    .split("\n")
    .map((line) => (/^\s*(?:#|📜|<<<|-\s)/.test(line) ? line : line.replace(/([가-힣])([.!?])(?=[가-힣])/g, "$1$2 ")))
    .join("\n");
}

/** "점수"는 내부 점수 노출로 보는 금지어라서, 일상 관용구("점수를 따다·점수가 깎이다")는 같은 뜻의 다른 말로 바꾼다 */
export function replaceScoreIdioms(text: string): string {
  return text
    // ("점수를 크게 따."처럼 서술어가 잘린 채 끝나면 "얻어"로 이어 붙인다)
    .replace(/점수를?\s*(크게\s*|많이\s*)?(?:따|얻)(?=[.!?]|\s*$)/g, (_m, adv?: string) => `마음을 ${adv ?? ""}얻어`)
    .replace(/점수를?\s*(크게\s*|많이\s*)?(?:따|얻)/g, (_m, adv?: string) => `마음을 ${adv ?? ""}얻`)
    .replace(/(쌓은|쌓아 둔|쌓아 온)\s*점수/g, "$1 신뢰")
    .replace(/점수가\s*(한\s*번에\s*)?(?:깎|떨어)/g, (_m, adv?: string) => `신뢰가 ${adv ?? ""}깎`)
    .replace(/점수를\s*(?:잃|까먹)/g, "신뢰를 잃")
    .replace(/점수를\s*(?:가져가|가져갈|가져간|가져|뺏|빼앗)/g, (m) => (/가져갈/.test(m) ? "인정을 가져갈" : /가져간/.test(m) ? "인정을 가져간" : /뺏|빼앗/.test(m) ? "인정을 빼앗" : "인정을 가져가"))
    .replace(/높은\s*점수를?\s*(?=요구|바라|매기|들이대)/g, "높은 기준을 ")
    .replace(/점수를\s*((?:더|좀|조금|많이|크게|후하게|박하게|짜게|높게|낮게)\s*)?(?:줘|주는|주고|준다|줄|주)/g, (m, adv?: string) => m.replace(/점수를\s*(?:(?:더|좀|조금|많이|크게|후하게|박하게|짜게|높게|낮게)\s*)?/, `마음을 ${adv ?? ""}`));
}

/** "재료"(작성 지시 누출 단어)를 비유로 쓴 곳은 "밑거름"으로 바꾼다. 음식·물건 재료(재료를 사·들·구·고르·준비)는 그대로 둔다 */
export function replaceMaterialWord(text: string): string {
  return text.replace(
    /(?<![가-힣])재료(?!로\s*(?:삼|쓰|두)|를\s*(?:사\s|사두|구입|구하|구해|고르|준비|들이|들여)|비)([을를이가은는도로의와과에]?)(?=\s|[.,!?]|$)/g,
    (_m, p: string) => `밑거름${p ? adjustParticle("밑거름", p) : ""}`,
  );
}

/** 복기·신년운은 "돈 기운"처럼 십신 풀이 말을 쓰지 않는다 → "돈 감각" */
export function plainMoneyWordForThreeYears(text: string): string {
  return text.replace(/돈\s*기운/g, "돈 감각");
}

export type YearClause = { year: number; sentence: string; clause: string };

/**
 * 분야 장이 배정받은 이후 연도의 평가문(코드 문장)이 본문에 글자 그대로 없으면, 그 해를 말한 첫 문장을 코드 문장으로 바꾼다.
 * (AI가 평가문을 바꿔 쓰면 장끼리 같은 해를 다르게 말하게 된다) 그 해를 말한 문장이 없으면 건드리지 않고 감사가 잡는다.
 */
export function ensureYearClauses(markdown: string, clauses: readonly YearClause[]): string {
  const squash = (s: string): string => s.replace(/[\s.,!?·]/g, "");
  let lines = markdown.split("\n");
  for (const c of clauses) {
    if (squash(lines.join("\n")).includes(squash(c.clause))) continue;
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<|-\s|✅)/.test(line)) continue;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) continue;
      const at = parts.findIndex((p) => p.includes(`${c.year}년`));
      if (at < 0) continue;
      parts[at] = `${c.sentence} `;
      lines[i] = parts.join("").trim();
      break;
    }
  }
  lines = lines.map((l) => l);
  return lines.join("\n");
}

/** 질문이 없을 때 고민 칩 값(예: '방향')을 고객이 남긴 말처럼 따옴표로 인용한 문장은 문장째 지운다 */
export function stripChipQuotes(markdown: string, concern: string): string {
  const c = concern.trim();
  if (!c) return markdown;
  const esc = c.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const QUOTED = new RegExp(`["'“‘「]\\s*${esc}\\s*[.,]?\\s*["'”’」]`);
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || /^\s*(?:#|📜|-\s|<<<|✅)/.test(line)) return line;
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const kept = parts.filter((p) => !QUOTED.test(p));
      return kept.length === parts.length ? line : kept.join("").trim();
    })
    .join("\n");
}

/**
 * 편지에서 지나간 어려움을 말하는 "{신년 연도}에 흔들렸던·힘들었던"의 연도가 신년 연도와 같으면 복기 연도(신년 − 1)로 바꾼다(2026-12-04: 8번 편지 L443).
 * 신년은 아직 지나지 않은 해라 "그해에 흔들렸던"은 직전 해의 일이다.
 */
const LETTER_HARDSHIP = "흔들렸던|힘들었던|힘들었|어려웠던|막막했던|외로웠던|지쳤던|허전했던|불안했던|괴로웠던|버거웠던|흔들렸|막막했";
export function fixLetterPastHardship(text: string, mainYear: number, payYear = 0): string {
  if (!mainYear) return text;
  // 편지에는 결제 연도보다 이른 연도를 숫자로 쓰지 않는다(감사 '편지 연도'). 복기 연도가 그보다 이르면 "작년"으로 쓴다(편지 시점 12월 31일 기준)
  const prev = mainYear - 1 >= payYear ? `${mainYear - 1}년` : "작년";
  const re = new RegExp(`${mainYear}년(에는|에도|에|의|은|는)?(\\s*(?:그|내|네)?\\s*[가-힣]{0,6}\\s*)?(${LETTER_HARDSHIP})`, "g");
  return text.replace(re, (_m, p?: string, mid?: string, adj?: string) => `${prev}${p ?? ""}${mid ?? ""}${adj}`);
}

/** 편지는 그해 12월 31일에 쓴 글이라, 같은 문장에서 그해를 연도로 말하면서 "올해·이번 해"도 쓰면 "올해"로만 쓴다 */
export function fixLetterSameYear(text: string, mainYear: number): string {
  return text
    .split("\n")
    .map((line) => {
      const parts = line.match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      return parts
        .map((p) => (/올해|이번\s*해|이번\s*한\s*해/.test(p) && p.includes(`${mainYear}년`) ? p.replace(new RegExp(`${mainYear}년(?:에는|에도|에|은|는)?\\s*`, "g"), "").trimStart() : p))
        .join("");
    })
    .join("\n");
}

/**
 * 프롬프트 전용 낱말이 본문에 새면 고객용 말로 바꾼다(내부 용어 노출 차단). 「」 인용 안은 건드리지 않는다.
 * 목록: 결제일→결제 시점, 시간표→일정, 사실표→기준, 배정표→구성, 용신 표·오행 뜻 표→기준
 */
export const PROMPT_TERM_REPLACEMENTS: [RegExp, string][] = [
  [/결제일/g, "결제 시점"],
  [/시간표/g, "일정"],
  [/사실표/g, "기준"],
  [/배정표/g, "구성"],
  [/(?:용신|오행\s*뜻)\s*표/g, "기준"],
];

const NL = String.fromCharCode(10);
export function replacePromptTerms(text: string): string {
  return text
    .split(NL)
    .map((line) =>
      line
        .split(/([「"“][^」"”]*[」"”])/)
        .map((seg, i) => (i % 2 === 1 ? seg : PROMPT_TERM_REPLACEMENTS.reduce((t, [re, to]) => t.replace(new RegExp(re.source + "(" + JOSA_ALT + ")?", "g"), (_m, p?: string) => to + (p ? adjustParticle(to, p) : "")), seg)))
        .join(""),
    )
    .join(NL);
}

/**
 * 연도·나이 쌍은 코드가 정한다: 문장에서 "2022년, 57살 무렵"처럼 연도와 나이를 같이 말하면 나이를 (연도 − 출생 연도)로 고친다.
 * 연도는 나이 바로 앞 같은 문장의 마지막 연도, 없으면 앞 네 문장 안의 연도. 대운 구간 설명·"지금 N세"·1~2살 어긋남이 아닌 값은 건드리지 않는다.
 */
export function fixYearAgePairs(markdown: string, birthYear: number, reviewYear: number, mainYear: number): string {
  const yearIn = (text: string, before = Infinity): number | null => {
    let last: number | null = null;
    for (const m of text.matchAll(/(?<!\d)(19\d{2}|20\d{2})\s*년/g)) {
      const y = Number(m[1]);
      if ((m.index ?? 0) < before && y >= reviewYear - 15 && y <= mainYear + 40) last = y;
    }
    return last;
  };
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(#|-\s*\d+세부터|📜)/.test(line)) return line;
      const sents = line.split(/(?<=[.!?])(\s+)/);
      // 짝수 인덱스 = 문장, 홀수 = 공백
      const plain: string[] = sents.filter((_, i) => i % 2 === 0);
      let k = 0;
      for (let i = 0; i < sents.length; i += 2, k++) {
        const sent = sents[i];
        if (/대운/.test(sent) || /구간|부터|까지|동안/.test(sent)) continue;
        const hits = [...sent.matchAll(/(\d{1,3})(\s*(?:세|살))(?![가-힣]*\s*(?:이상|이하|미만))/g)];
        if (!hits.length) continue;
        let out = sent;
        for (const m of [...hits].reverse()) {
          const n = Number(m[1]);
          const at = m.index ?? 0;
          if (/(?:지금|현재)\s*$/.test(sent.slice(Math.max(0, at - 8), at))) continue;
          let year = yearIn(sent, at);
          for (let j = k - 1; j >= Math.max(0, k - 4) && year == null; j--) year = yearIn(plain[j]);
          if (year == null) continue;
          const want = year - birthYear;
          if (n === want || Math.abs(n - want) > 2) continue;
          out = out.slice(0, at) + String(want) + out.slice(at + m[1].length);
        }
        sents[i] = out;
      }
      return sents.join("");
    })
    .join("\n");
}

/**
 * 대운 시작·끝 연도는 대운표(시작 날짜)가 정한다. "N년에 시작한 대운"·"N년 구간"·"N년까지"의 N이 대운표 시작 연도가 아니면:
 *  1) 대운표 시작 연도와 1년 차이(옛 계산·반올림 어긋남)면 그 시작 연도로 바꾼다.
 *  2) 더 멀면 문장 속 "지금/다음/지난"으로 어느 대운인지 하나로 정해질 때만 그 대운의 시작 연도로 바꾼다.
 *  3) 정해지지 않으면 연도 표현을 뺀다.
 * 이미 대운표 시작 연도인 값은 건드리지 않는다. 대운·구간이 없는 문장도 건드리지 않는다.
 */
const DROP_MARK = String.fromCharCode(0xe000);
export function fixDaewoonStartYears(
  markdown: string,
  daewoon: readonly { startYear?: number; startDate?: string }[],
  currentIndex: number,
): string {
  const starts = daewoon.map((d) => Number((d.startDate ?? String(d.startYear ?? 0)).slice(0, 4))).filter((y) => y > 0);
  if (!starts.length) return markdown;
  const valid = new Set(starts);
  const YEAR = /(?<!\d)(19\d{2}|20\d{2})(\s*년)((?:에는|에|부터|은|는|이|가|도)?)(?=\s*(?:시작|들어|바뀌|교체|열리|열렸|열려|열린|문이|구간|대운|까지|이어|넘어|맞물|접어))/g;
  // "대운이 크게 바뀌는 건 2035년이야"처럼 대운 말이 앞에 오는 연도
  const BACK = /(대운[^.!?\d]{0,12}?(?:바뀌|교체|시작|넘어|들어|열리)[^.!?\d]{0,12}?)(?<!\d)(19\d{2}|20\d{2})(\s*년)/g;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^\s*(#|📜|<<<|<!--)/.test(line)) return line;
      return line
        .split(/(?<=[.!?])(\s+)/)
        .map((sent) => {
          if (!/대운|구간/.test(sent)) return sent;
          const back = sent.replace(BACK, (all, pre: string, y: string, nyeon: string) => {
            const year = Number(y);
            if (valid.has(year)) return all;
            const near = starts.filter((s) => Math.abs(s - year) <= 1);
            return near.length === 1 ? `${pre}${near[0]}${nyeon}` : all;
          });
          return back.replace(YEAR, (all, y: string, nyeon: string, josa: string, offset: number) => {
            const year = Number(y);
            if (valid.has(year)) return all;
            const near = starts.filter((s) => Math.abs(s - year) <= 1);
            if (near.length === 1) return `${near[0]}${nyeon}${josa}`;
            const head = sent.slice(0, offset);
            let target = -1;
            if (/지금|현재|이번|지나(?:는|고)/.test(head) && currentIndex >= 0) target = currentIndex;
            else if (/다음|앞으로|다가오는|곧/.test(head) && currentIndex >= 0) target = currentIndex + 1;
            else if (/지난|이전|앞선|예전/.test(head) && currentIndex > 0) target = currentIndex - 1;
            const to = target >= 0 ? starts[target] : undefined;
            if (to != null) return `${to}${nyeon}${josa}`;
            return DROP_MARK;
          });
        })
        .join("")
        .replace(new RegExp(`${DROP_MARK}(?:에는|에|부터)?\\s*시작(?:해|한|하는|된|되는)?\\s*`, "g"), "")
        .replace(new RegExp(`${DROP_MARK}(?:에는|에|부터)?\\s*`, "g"), "")
        .replace(/  +/g, " ");
    })
    .join("\n");
}
