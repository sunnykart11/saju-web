/**
 * 결정적 후처리 모음(AI 재생성을 기다리지 않고 코드가 바로 고치는 것들).
 * - 대운 장 본문 나이 → 연도
 * - "너가" → "네가"
 * - 이중 괄호·"유월(酉월)" 같은 깨진 표기
 * - 편지의 "남편, 아니 우리 배우자도" 같은 자기 정정
 */

const DAEWOON_LIST_LINE = /^\s*-\s*\d+세부터\s*·/;

/**
 * 대운 장 본문의 "N살 무렵·N세부터"는 코드가 연도로 바꾼다(대운 한눈에 목록 줄은 그대로).
 * 연도 = 결제 연도 + (N − 결제일 기준 나이). 목록·본문 나이는 모두 같은 기준(ageInYear)이다.
 */
export function convertDaewoonAgesToYears(markdown: string, age: number, asOfIso: string): string {
  const at = new Date(asOfIso);
  if (Number.isNaN(at.getTime())) return markdown;
  const asOfYear = Number(at.toLocaleDateString("en-CA", { timeZone: "Asia/Seoul" }).slice(0, 4));
  const yearOf = (n: number) => asOfYear + (n - age);
  const AGE = /(?<![0-9])(\d{1,2})\s*(?:살|세)(?!\s*(?:이상|미만))/g;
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
export const PAST_TENSE_MARK = /[았었였했겼왔갔렸랐졌쳤났됐웠봤줬췄섰냈]|지나간|지난/;
/** 추천·권유·미래형 표지 */
export const RECO_TENSE =
  /(?:봐|둬|줘|세요|하자|해라|마라|말고|추천|좋은 때)\s*[.!?]?\s*$|(?:해|써|가|와)\s*(?:봐|둬|줘)|하는 달이야|들어와[.!]|생겨[.!]|열려[.!]|질 거야|될 거야|올 거야|할 거야|조심해야|미루|오니까|다시 와|돌아와/;

/**
 * 한 문장이 결제일 이전(지난 달) 달을 미래형·권유형으로 말하는가. 말한 지난 달(ym)을 돌려준다(없으면 null).
 * - 연도 없는 "2월"은 main 연도의 달로 본다(explicitOnly면 연도가 적힌 달만 본다)
 * - "2월, 10월, 11월"처럼 나열된 달은 앞 연도를 이어받는다
 */
export function pastMonthFutureHit(sentence: string, pastYms: ReadonlySet<string>, mainYear: number, explicitOnly = false): string | null {
  let year: number | null = null;
  let hit: string | null = null;
  for (const m of sentence.matchAll(/(?<![0-9])(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g)) {
    if (m[1]) year = Number(m[1]);
    else if (explicitOnly && year == null) continue;
    const y = year ?? mainYear;
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) continue;
    const ym = `${y}-${String(mo).padStart(2, "0")}`;
    if (pastYms.has(ym)) hit = hit ?? ym;
  }
  if (!hit) return null;
  if (PAST_TENSE_MARK.test(sentence) && !RECO_TENSE.test(sentence)) return null;
  return hit;
}

/** 지난 달을 추천·권유·미래형으로 말하는 문장은 코드가 문장째 지운다(열두 달 블록 줄은 코드가 쓰므로 건드리지 않는다) */
export function stripPastMonthFutureSentences(markdown: string, pastYms: readonly string[], mainYear: number): string {
  if (!pastYms.length) return markdown;
  const past = new Set(pastYms);
  const isThree = /^###\s*복기 한 해/m.test(markdown);
  let inMonths = false;
  return markdown
    .split("\n")
    .map((line) => {
      if (/^###\s/.test(line)) inMonths = /열두\s*달/.test(line);
      if (!line.trim() || /^\s*(?:#|📜|\*\*\d{4}년|<<<)/.test(line)) return line;
      const advice = /^\s*✅/.test(line);
      if (inMonths && !advice) return line;
      const prefix = /^(\s*✅[^:]*:\s*)/.exec(line)?.[1] ?? "";
      const parts = line.slice(prefix.length).match(/[^.!?。]+[.!?。]*\s*/g);
      if (!parts) return line;
      const explicitOnly = isThree && !advice;
      const kept = parts.filter((p) => !pastMonthFutureHit(p, past, mainYear, explicitOnly));
      if (kept.length === parts.length) return line;
      const body = kept.join("").trim();
      // 아씨의 한마디는 한 줄이 통째로 지워지면 안 된다: 지난 달 문장뿐이었다면 달 없는 한 줄로 대신한다
      if (!body && advice) return prefix + "서두르지 말고 한 번에 하나씩 정리해 가면 돼.";
      return body ? prefix + body : "";
    })
    .join("\n");
}

/** 태아 성별을 꺼내는 낱말(첫마디·편지에서는 성별을 아예 꺼내지 않는다) */
export const GENDER_WORDS = /아들|(?<![가-힣])딸(?![기깃])|성별|(?:남자|여자)\s*아이|공주|왕자/;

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
export function inventedQuestionQuote(sentence: string): string | null {
  for (const m of sentence.matchAll(INVENTED_QUESTION_QUOTE)) {
    if (/[?？]|(?:할까|하나|될까|일까|을까|어디|무엇|어떻게|언제|어떤)/.test(m[1])) return m[0];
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
