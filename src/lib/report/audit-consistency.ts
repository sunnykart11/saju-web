/**
 * 본문 정합 감사: 연도-나이 쌍, 연·월 간지, 달의 좋고 나쁨, '가장 좋은 달' 표현, 명식 근거 줄. 순수 함수(AI 호출 없음).
 */
import { BROKEN_YEAR_LEAD, GENDER_WORDS, inventedQuestionQuote, pastMonthFutureHit } from "../ai/code-fixes";
import { chartBirthYear } from "../saju/age";
import type { ChartFacts } from "../saju/compute";
import { analysisOf } from "../saju/analysis/chart-analysis";
import { monthGanzhi, yearGanzhi } from "../saju/analysis/tables";
import type { ChapterId } from "../saju/analysis";
import type { TimingPlan } from "./timing-plan";
import { genderHintOf, missingIntentWords, parseQuestionIntent } from "./question-intent";
import { findBrokenSentences, findOrdinalGaps } from "./broken-sentence";
import { findFactViolations } from "./fact-violations";
import { auditCards } from "./chapter-cards";
import { findTimelineViolations } from "./timeline";
import { findMonthTagViolations } from "./audit-month-tags";

type Add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) => void;

const GZ = "[甲乙丙丁戊己庚辛壬癸][子丑寅卯辰巳午未申酉戌亥]";
const AGE_PAIR_RE = /(?<!\d)(20\d{2})\s*년\s*(?:[(（]\s*|,\s*|\s+)(\d{1,2})\s*(?:살|세)/g;
const MONTH_GZ_RES = [
  new RegExp(String.raw`(20\d{2})\s*년\s*(\d{1,2})\s*월\s*[(（]\s*(${GZ})\s*[)）]`, "g"),
  new RegExp(String.raw`(20\d{2})\s*년\s*(\d{1,2})\s*월[은는이가의]?\s*(${GZ})월`, "g"),
];
const YEAR_GZ_RES = [new RegExp(String.raw`(20\d{2})\s*년\s*[(（]\s*(${GZ})\s*[)）]`, "g"), new RegExp(String.raw`(20\d{2})\s*년\s*(${GZ})년`, "g")];
const MONTH_RE = /(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월/g;

/** 달 평가 어휘: 강한 말만 본다 */
const NEG_STRONG = /멀어지|거리가\s*생|엇갈|어긋|부딪|서운|지치|막히|꼬이|흔들리|다투/;
const POS_STRONG = /가까워|열려|풀려|선명해|기회가|맞아|들어와|편안해|좋아져/;
const BEST_RE = /가장\s*(?:좋은|환한|밝은|빛나는|기회가\s*큰)\s*(?:달|때|시기)/;

const sentencesOf = (text: string): string[] => text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);

export function checkConsistency(chart: ChartFacts, secs: Record<string, string>, add: Add, plan: TimingPlan, partial: boolean): void {
  const a = analysisOf(chart);
  const expectedOffset = chartBirthYear(chart);
  const main = chart.yearRoles.main;

  // ---- 연도-나이 쌍(나이 차 = 연도 차). 대운 문장·목록 줄은 제외
  const pairs: { ch: string; no: number; text: string; year: number; age: number }[] = [];
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|-\s)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        if (sent.includes("대운")) continue;
        for (const m of sent.matchAll(AGE_PAIR_RE)) pairs.push({ ch, no: i + 1, text: sent, year: Number(m[1]), age: Number(m[2]) });
      }
    });
  }
  const offsets = new Set(pairs.map((p) => p.year - p.age));
  if (offsets.size > 1) {
    for (const p of pairs.filter((x) => x.year - x.age !== expectedOffset)) {
      add("F", "연도·나이 쌍 불일치", p.ch, p.no, p.text, `${p.year}년 ${p.age}살 — 다른 연도-나이 쌍과 나이 차가 다름(기준 ${p.year}년 ${p.year - expectedOffset}살)`);
    }
  }

  // ---- 연·월 간지: 코드 값과 다르면 치명(📜 근거 줄 포함)
  const monthGz = new Map(chart.monthly.map((m) => [m.ym, `${m.stem}${m.branch}`]));
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      for (const re of MONTH_GZ_RES) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) {
          const ym = `${m[1]}-${m[2].padStart(2, "0")}`;
          const real = monthGz.get(ym) ?? (() => { const g = monthGanzhi(Number(m[1]), Number(m[2])); return `${g.stem}${g.branch}`; })();
          if (real !== m[3]) add("F", "간지 불일치", ch, i + 1, line, `${m[1]}년 ${Number(m[2])}월의 간지는 ${real}인데 ${m[3]}라고 씀`);
        }
      }
      for (const re of YEAR_GZ_RES) {
        re.lastIndex = 0;
        for (const m of line.matchAll(re)) {
          const g = yearGanzhi(Number(m[1]));
          if (`${g.stem}${g.branch}` !== m[2]) add("F", "간지 불일치", ch, i + 1, line, `${m[1]}년의 간지는 ${g.stem}${g.branch}인데 ${m[2]}라고 씀`);
        }
      }
    });
  }

  // ---- 간지 한자는 코드가 넘긴 연·월 표기 옆(또는 이 사주의 원국·대운 간지)에서만 쓴다. 그 밖의 간지 표기는 치명
  {
    const own = new Set<string>();
    for (const p of [chart.pillars.year, chart.pillars.month, chart.pillars.day, chart.pillars.hour]) if (p) own.add(`${p.stem}${p.branch}`);
    for (const d of chart.daewoon) own.add(`${d.stem}${d.branch}`);
    const GZ_ALL = new RegExp(GZ, "g");
    for (const [ch, md] of Object.entries(secs)) {
      md.split("\n").forEach((line, i) => {
        if (!line.trim() || /^\s*-\s/.test(line) || /^\s*(?:<!--|<<<)/.test(line)) return;
        const spans: [number, number][] = [];
        for (const re of [...MONTH_GZ_RES, ...YEAR_GZ_RES]) {
          re.lastIndex = 0;
          for (const m of line.matchAll(re)) spans.push([m.index ?? 0, (m.index ?? 0) + m[0].length]);
        }
        for (const m of line.matchAll(GZ_ALL)) {
          const at = m.index ?? 0;
          if (own.has(m[0]) || spans.some(([s, e]) => at >= s && at < e)) continue;
          add("F", "간지 불일치", ch, i + 1, line, `간지 "${m[0]}"는 코드가 넘긴 연·월 표기 옆도, 이 사주의 원국·대운 간지도 아님`);
        }
      });
    }
  }

  // ---- 대운 장 본문에는 나이를 쓰지 않는다(나이는 코드가 만든 대운 목록에만 있다)
  if (secs.daewoon) {
    secs.daewoon.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:-\s|#|\*\*|<<<|<!--)/.test(line)) return;
      const body = line.replace(/[「"“][^」"”]*[」"”]/g, "");
      for (const sent of sentencesOf(body)) {
        const m = /(?<![가-힣\d])\d{1,3}\s*(?:세|살)(?![가-힣]*\s*(?:이상|이하|미만))/.exec(sent);
        if (m) add("F", "대운 장 본문 나이", "daewoon", i + 1, sent, `"${m[0]}" — 대운 장 본문에는 나이를 쓰지 않는다(연도만)`);
      }
    });
  }

  // ---- 깨진 문장(끝맺음 없음·연결 어미로 끝남·어색한 접속 조각)과 번호 목록 건너뜀: 그 문장·항목만 다시 쓴다
  for (const [ch, md] of Object.entries(secs)) {
    for (const b of findBrokenSentences(md)) add("F", "깨진 문장", ch, b.line, b.sentence, `${b.kind} — 이 문장만 다시 쓴다`);
    for (const g of findOrdinalGaps(md)) add("F", "번호 목록 건너뜀", ch, g.line, g.found, "번호가 1부터 이어지지 않음(항목이 빠졌을 수 있음)");
  }

  // ---- 문장 단위 사실 대조: 연도×분야 평가는 year-tone, 겉 글자 오행은 명식이 정답이다(장끼리 비교하지 않는다)
  for (const v of findFactViolations(chart, secs)) add("F", v.code, v.section, v.line, v.sentence, v.fact);
  // ---- 월 태그≠본문(문장 단위): 열두 달 태그와 다른 평가를 문장이 말함
  for (const v of findMonthTagViolations(chart, secs)) add("F", "월 태그≠본문", v.section, v.line, v.sentence, v.note);
  // ---- 장 전용 근거 카드(기록): 자기 카드를 썼는가 / 다른 장 카드를 다시 설명했는가
  for (const f of auditCards(chart, secs)) add("N", f.code, f.section, 0, f.card, f.note);
  // ---- 시간표 대조: 작년/올해/내년 옆의 연도, 지난 대운 구간에 붙은 현재형 조언
  for (const v of findTimelineViolations(chart, secs)) add("F", v.code, v.section, v.line, v.sentence, v.fact);

  // ---- 달의 좋고 나쁨: 장 본문의 달 평가가 열두 달 태그와 반대면 치명
  const tagOf = new Map(a.monthTags.map((t) => [t.ym, t.tag]));
  const POS_TAGS = new Set(["기회", "재물", "귀인", "연애", "다지기"]);
  for (const [ch, md] of Object.entries(secs)) {
    if (["threeYears", "futureLetters", "daewoon", "intro"].includes(ch)) continue;
    const allowed = new Set(ch === "answer" ? plan.questionMonths : plan.chapters[ch as ChapterId]?.months ?? []);
    if (!allowed.size) continue;
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|📜|✅)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        const ms = [...sent.matchAll(MONTH_RE)].map((m) => `${m[1] ?? main}-${m[2].padStart(2, "0")}`).filter((ym) => allowed.has(ym));
        if (ms.length !== 1) continue; // 한 문장에 달이 하나일 때만 평가한다
        const tag = tagOf.get(ms[0]);
        if (!tag) continue;
        // ("9월이 오기 전에 풀어 둬"처럼 그 달을 앞두고 미리 하라는 말은 그 달을 나쁘게 평가한 게 아니다)
        const neg = NEG_STRONG.test(sent) && !/월(?:이|은)?\s*(?:오기\s*전|되기\s*전|오기\s*전에|오기\s*앞)/.test(sent);
        const pos = POS_STRONG.test(sent);
        if (POS_TAGS.has(tag) && neg && !pos) add("F", "달 평가 불일치", ch, i + 1, sent, `${ms[0]}은 열두 달에서 좋은 쪽 달(${tag})인데 나쁜 쪽으로 씀`);
        if (tag === "주의" && pos && !neg) add("F", "달 평가 불일치", ch, i + 1, sent, `${ms[0]}은 열두 달에서 조심할 달인데 좋은 쪽으로 씀`);
      }
    });
  }

  // ---- 최상급 달 주장: "8월은 돈의 흐름이 가장 트이는 달" 같은 말은 열두 달에서 좋은 달(기회·재물·귀인·연애)에만 쓴다(다지기·휴식·조심 달에 쓰면 치명)
  {
    const GOOD_TAGS = new Set(["기회", "재물", "귀인", "연애"]);
    const SUPER = /가장\s*(?:트이|좋|환|열리|풀리|유리)|제일\s*(?:좋|환|트이)/;
    const tagOf2 = new Map(a.monthTags.map((t) => [t.ym, t.tag]));
    for (const [ch, md] of Object.entries(secs)) {
      md.split("\n").forEach((line, i) => {
        if (!line.trim() || /^\s*(?:#|📜|\*\*|<<<)/.test(line)) return;
        for (const sent of sentencesOf(line.replace(/[「"“][^」"”]*[」"”]/g, ""))) {
          if (!SUPER.test(sent)) continue;
          const ms = [...sent.matchAll(MONTH_RE)].map((m) => `${m[1] ?? main}-${m[2].padStart(2, "0")}`);
          if (ms.length !== 1) continue;
          const tag = tagOf2.get(ms[0]);
          if (tag && !GOOD_TAGS.has(tag)) add("F", "달 평가 불일치", ch, i + 1, sent, `${ms[0]}은 열두 달에서 ${tag}인데 가장 좋은 달처럼 씀`);
        }
      });
    }
  }

  // ---- 달 이름 직접 말하기: "2027년 11월은 좋은 달이라"처럼 본문이 달 이름(좋은·다지기·쉬어 가는·조심할)을 말하면 열두 달 태그와 같아야 한다
  {
    const LABEL_TAGS: [string, Set<string>][] = [
      ["좋은 달", new Set(["기회", "재물", "귀인", "연애"])],
      ["조심할 달", new Set(["주의"])],
      ["쉬어 가는 달", new Set(["휴식"])],
      ["다지기 달", new Set(["다지기"])],
    ];
    const LABEL_RE = /(?:(20\d{2})\s*년\s*)?(\d{1,2})\s*월[은는이가도]?\s*[^.!?0-9]{0,14}?(좋은 달|조심할 달|쉬어 가는 달|다지기 달)/g;
    for (const [ch, md] of Object.entries(secs)) {
      if (ch === "threeYears") continue;
      md.split("\n").forEach((line, i) => {
        if (!line.trim() || /^\s*(?:#|📜)/.test(line)) return;
        for (const sent of sentencesOf(line)) {
          for (const m of sent.matchAll(LABEL_RE)) {
            const ym = `${m[1] ?? main}-${String(Number(m[2])).padStart(2, "0")}`;
            const tag = tagOf.get(ym);
            const set = LABEL_TAGS.find(([l]) => l === m[3])![1];
            if (tag && !set.has(tag)) add("F", "달 평가 불일치", ch, i + 1, sent, `${ym}은 열두 달에서 ${tag}인데 "${m[3]}"이라 씀`);
          }
        }
      });
    }
  }

  // ---- 후처리가 만든 깨짐: "네가 2026년, …"(나이→연도 어순), "너 씨한테"(이름 치환)
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|📜)/.test(line)) return;
      const a = BROKEN_YEAR_LEAD.exec(line);
      if (a) add("F", "연도 치환 어순 깨짐", ch, i + 1, line.slice(0, 160), `"${a[0]}" — 나이를 연도로 바꾼 뒤 조사·어순이 깨짐`);
      const b = /(?<![가-힣])너\s*씨/.exec(line);
      if (b) add("F", "호칭 치환 오류", ch, i + 1, line.slice(0, 160), `"${b[0]}" — 이름을 "너"로 바꾼 뒤 "씨"가 남음`);
    });
  }

  // ---- 질문 없음: 고민 칩 값을 고객이 남긴 말처럼 인용하면 치명
  if (!chart.question?.trim() && chart.concern) {
    const c = chart.concern.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const QUOTED = new RegExp(`["'“‘「]\\s*${c}\\s*[.,]?\\s*["'”’」]`);
    /** "고민 분야로 '방향'을 골랐으니"처럼 고른 선택 항목임을 밝힌 문장은 인용이 아니다(질문 장 첫 문장) */
    const CHIP_CHOSEN = /고민\s*분야[^.!?]{0,20}(?:골랐|고른|선택)/;
    const ONE_WORD = /(?:질문이\s*아니라|남긴\s*건|남긴\s*것은)[^.!?]{0,14}(?:한\s*단어|한\s*글자|한마디)|한\s*단어(?:였|를|만|로)/;
    for (const [ch, md] of Object.entries(secs)) {
      md.split("\n").forEach((line, i) => {
        if (!line.trim() || /^\s*(?:#|<<<)/.test(line)) return;
        for (const sent of sentencesOf(line)) {
          if ((QUOTED.test(sent) && !CHIP_CHOSEN.test(sent)) || ONE_WORD.test(sent)) add("F", "고민 칩 인용", ch, i + 1, sent, `질문이 없는데 고민 칩 값("${chart.concern}")을 고객이 남긴 말처럼 인용함`);
        }
      });
    }
  }

  // ---- 질문 없음: 질문 장 첫 문단 첫 두 문장 안에 "고민 분야"(입력한 선택 항목)임을 밝혀야 한다
  if (!chart.question?.trim() && secs.answer && chart.concern) {
    const ls = secs.answer.split("\n");
    const at = ls.findIndex((l) => l.trim() && !/^\s*(?:#|<<<|📜|✅|-\s|\*\*|\d+\.\s)/.test(l));
    if (at >= 0) {
      const firstTwo = sentencesOf(ls[at]).slice(0, 2).join(" ");
      if (!/고민\s*분야/.test(firstTwo)) add("F", "질문 없음 첫 문장", "answer", at + 1, firstTwo.slice(0, 120), `질문이 없으니 첫 두 문장 안에 "고민 분야로 ‘${chart.concern}’을 골랐으니"처럼 입력한 고민 분야임을 밝혀야 함`);
    }
  }

  // ---- 질문 없음: 질문 장에서 고객이 쓰지 않은 질문을 따옴표로 지어내면 치명
  if (!chart.question?.trim() && secs.answer) {
    secs.answer.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|<<<)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        const q = inventedQuestionQuote(sent);
        if (q) add("F", "질문 지어내기", "answer", i + 1, sent, `질문이 없는데 ${q}처럼 질문을 지어 인용함`);
      }
    });
  }

  // ---- 질문 의도: 질문 장 첫 문단이 상황(전제)과 묻는 대상에 답하는지, 태아 성별 예측·암시가 없는지
  {
    const intent = parseQuestionIntent(chart.question, chart.concern);
    const ans = secs.answer;
    if (intent && ans?.trim()) {
      const lines = ans.split("\n");
      const idx = lines.findIndex((l) => l.trim() && !/^\s*(?:#|📜|✅|<<<)/.test(l) && !/^\s*[「"“].*[」"”]\s*$/.test(l));
      if (idx >= 0) {
        const miss = missingIntentWords(intent, lines[idx], sentencesOf(lines[idx]).slice(0, 2).join(" "));
        if (miss.length) add("F", "질문 핵심어 누락", "answer", idx + 1, lines[idx].slice(0, 200), `질문 장 첫 문단에 ${miss.join("·")}이 없음`);
      }
    }
    if (intent?.genderAsk) {
      for (const [ch, md] of Object.entries(secs)) {
        md.split("\n").forEach((line, i) => {
          if (!line.trim() || /^\s*(?:#|📜)/.test(line)) return;
          const body = line.replace(/[「"“][^」"”]*[」"”]/g, "");
          for (const sent of sentencesOf(body)) {
            // 첫마디·편지에서는 성별을 아예 꺼내지 않는다(아들·딸·성별 낱말 자체가 치명)
            const hit = genderHintOf(sent) ?? (ch === "intro" || ch === "futureLetters" ? GENDER_WORDS.exec(sent)?.[0] ?? null : null);
            if (hit) add("F", "성별 암시", ch, i + 1, sent, `"${hit}" — 태아 성별 예측·암시·회피 문장 금지`);
          }
        });
      }
    }
  }

  // ---- 결제일 이전 달: 열두 달 블록에서 이미 지난 달에 추천·권유·미래형이 붙으면 치명(재생성 트리거)
  {
    const past = new Set(chart.monthly.filter((m) => m.tense === "past").map((m) => m.ym));
    const cur = new Set(chart.monthly.filter((m) => m.tense === "current").map((m) => m.ym));
    const CUR_BAD = /(?:가장|두 번째로|세 번째로)\s*(?:맞는|알맞은)|맞는 달이야|눈여겨/;
    const PAST_MARK = /[았었였했겼왔갔렸랐졌쳤났됐웠봤줬췄섰냈]|지나간|지난/;
    const RECO = /(?:봐|둬|줘|세요|하자|해라|마라|말고|추천|좋은 때)\s*[.!?]?\s*$|(?:해|써|가|와)\s*(?:봐|둬|줘)|하는 달이야|들어와[.!]|생겨[.!]|열려[.!]|질 거야|될 거야|올 거야|할 거야/;
    // 열두 달 블록 밖(분야 장·편지·건강·아씨의 한마디 등)에서도 지난 달을 미래형·권유형으로 말하면 치명
    const mainY = chart.yearRoles.main;
    for (const [ch, md] of Object.entries(secs)) {
      const isThree = ch === "threeYears";
      let inMonths = false;
      let inReview = false;
      md.split("\n").forEach((line, i) => {
        if (/^###\s/.test(line)) {
          inMonths = /열두\s*달/.test(line);
          inReview = /복기/.test(line);
        }
        if (!line.trim() || /^\s*(?:#|📜|\*\*\d{4}년|<<<)/.test(line)) return;
        const advice = /^\s*✅/.test(line);
        if (isThree && inMonths && !advice) return;
        for (const sent of sentencesOf(line.replace(/[「"“][^」"”]*[」"”]/g, ""))) {
          // 연도 없는 달은 소제목으로 정한다: 복기 한 해 → 복기 연도, 그 밖(두 해 한눈에·신년 한 해·분야 장·편지 …) → 신년 연도
          const ym = pastMonthFutureHit(sent, past, inReview && !advice ? chart.yearRoles.review : mainY, false);
          if (ym) add("F", "결제일 이전 달 추천", ch, i + 1, sent, `${ym}은 결제일 이전의 지난 달인데 추천·권유·미래형으로 씀`);
        }
      });
    }
    const tm = secs.threeYears;
    if (tm) {
      const lines = tm.split("\n");
      lines.forEach((line, i) => {
        const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·/.exec(line);
        if (!h) return;
        const ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`;
        if (!past.has(ym) && !cur.has(ym)) return;
        let j = i + 1;
        while (j < lines.length && !lines[j].trim()) j++;
        if (j >= lines.length || /^\s*(?:📜|\*\*|#|✅)/.test(lines[j])) return;
        for (const sent of sentencesOf(lines[j])) {
          if (cur.has(ym)) {
            // 결제일이 든 달은 현재형 한 문장 + 가벼운 할 일. 최적 달 표식은 붙이지 않는다
            if (CUR_BAD.test(sent)) add("F", "결제일 이전 달 추천", "threeYears", j + 1, sent, `${ym}은 결제일이 든 달인데 최적 달 표식이 붙음`);
            continue;
          }
          if (!PAST_MARK.test(sent) || RECO.test(sent)) add("F", "결제일 이전 달 추천", "threeYears", j + 1, sent, `${ym}은 결제일 이전의 지난 달인데 추천·권유·미래형으로 씀`);
        }
      });
    }
  }

  // ---- 대운이 바뀌지 않는 해·달의 문장에 "큰 흐름이 바뀐다"고 쓰면 치명(대운 교체처럼 읽힘)
  {
    const changeYms = new Set(chart.daewoon.map((d) => (d.startDate ?? String(d.startYear)).slice(0, 7)));
    const changeYears = new Set(chart.daewoon.map((d) => Number((d.startDate ?? String(d.startYear)).slice(0, 4))));
    const BIGFLOW = /(?:10년|십 년|지금까지 이어 온)?\s*(?:큰\s*)?흐름이\s*바뀌(?:면서|는|어|었|고|는데)/;
    for (const [ch, md] of Object.entries(secs)) {
      if (ch === "daewoon") continue;
      const lines = md.split("\n");
      lines.forEach((line, i) => {
        if (!line.trim() || /^\s*(?:#|📜|<<<)/.test(line)) return;
        // 열두 달 블록이면 그 달이 대운 교체 달인지로, 그 밖이면 두 해 안에 대운 교체가 있는지로 본다
        let ok: boolean;
        if (ch === "threeYears") {
          let ym: string | null = null;
          for (let k = i; k >= 0; k--) {
            const h = /^\*\*(\d{4})년\s*(\d{1,2})월\s*·/.exec(lines[k]);
            if (h) { ym = `${h[1]}-${String(Number(h[2])).padStart(2, "0")}`; break; }
            if (/^###/.test(lines[k])) break;
          }
          ok = ym != null && changeYms.has(ym);
        } else ok = changeYears.has(chart.yearRoles.review) || changeYears.has(chart.yearRoles.main);
        if (ok) return;
        for (const sent of sentencesOf(line)) if (BIGFLOW.test(sent) && /큰\s*흐름|10년|지금까지 이어 온/.test(sent)) add("F", "대운 교체 없는 달 큰 흐름 변화", ch, i + 1, sent, "대운이 바뀌지 않는데 \"큰 흐름이 바뀐다\"고 씀(대운 교체 연·월에만 쓴다)");
      });
    }
  }

  // ---- 같은 블록 안에서 분야 표식 문장의 틀이 겹치면 실패: 표식 문장의 앞 세 어절이 같으면 안 된다
  if (secs.threeYears) {
    const seen = new Map<string, string>();
    const MARK = /이 달(?:은|이|을|만|도)?[^.!?]*(?:알맞|제일|차선|후보|기회|눈여겨|꼽을|마음에 두|딱 맞|맞아|맞는 달|좋은 때)|(?:한 번 더 기회를 잡는다면)/;
    secs.threeYears.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|\*\*|📜|✅)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        if (!MARK.test(sent)) continue;
        const key = sent.replace(/[.,!?]/g, "").split(/\s+/).slice(0, 3).join(" ");
        if (seen.has(key)) add("F", "분야 표식 틀 중복", "threeYears", i + 1, sent, `앞 세 어절 "${key}"이 다른 표식 문장과 같음: ${seen.get(key)}`);
        else seen.set(key, sent.slice(0, 40));
      }
    });
  }

  // ---- 합거 이유와 달 이름: 열두 달 재료에서 이유 문장이 "필요한 기운이 묶여 힘을 못 써"인데 좋은 달(기회·재물·귀인·연애)이면 치명
  if (!partial) {
    const goodTags = new Set(["기회", "재물", "귀인", "연애"]);
    for (const w of a.wolun) {
      const ym = w.id.slice(6);
      const tag = tagOf.get(ym);
      if (!tag || !goodTags.has(tag)) continue;
      const hit = w.reasons.find((r) => r.includes("묶여 힘을 제대로 못 써"));
      if (hit) add("F", "합거 달 평가 충돌", "all", 0, hit, `${ym}은 열두 달에서 좋은 달(${tag})인데 재료의 이유는 필요한 기운이 합으로 묶였다고 함`);
    }
  }

  // ---- '가장 좋은/환한 달'은 질문 시기 1순위 달이나 별점이 가장 높은 달에만
  const mainTags = a.monthTags.filter((t) => t.ym.startsWith(`${main}-`));
  const maxStar = Math.max(...mainTags.map((t) => t.star));
  const bestOk = new Set<string>([...mainTags.filter((t) => t.star === maxStar).map((t) => t.ym), ...(plan.questionMonths[0] ? [plan.questionMonths[0]] : [])]);
  for (const [ch, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || /^\s*(?:#|\*\*)/.test(line)) return;
      for (const sent of sentencesOf(line)) {
        if (!BEST_RE.test(sent)) continue;
        const ms = [...sent.matchAll(MONTH_RE)].map((m) => `${m[1] ?? main}-${m[2].padStart(2, "0")}`);
        const bad = ms.filter((ym) => !bestOk.has(ym));
        if (ms.length && bad.length) add("F", "가장 좋은 달 오용", ch, i + 1, sent, `${bad.join(", ")}은 질문 시기 1순위도, 별점 최고 달도 아님(허용: ${[...bestOk].join(", ")})`);
        // 분야 없는 "가장 좋은 달/때"는 열두 달 태그가 좋은 달(기회·재물·귀인·연애)인 달에만. "이직에 가장 맞는 달"처럼 분야를 붙이면 된다
        const bm = BEST_RE.exec(sent);
        const before = bm ? sent.slice(Math.max(0, bm.index - 14), bm.index) : "";
        const qualified = /[가-힣]+(?:에|를|을|하기|하는|위한|으로|도)\s*$/.test(before) && !/(?:이|그)\s*달(?:은|이|도)?\s*$/.test(before);
        const notGood = ms.filter((ym) => !["기회", "재물", "귀인", "연애"].includes(tagOf.get(ym) ?? ""));
        if (!qualified && ms.length && notGood.length) add("F", "가장 좋은 달 오용", ch, i + 1, sent, `분야 없는 '가장 좋은 달'을 ${notGood.join(", ")}(열두 달 태그 ${notGood.map((y) => tagOf.get(y)).join("·")})에 씀 — 분야를 붙여라(예: "이직에 가장 맞는 달")`);
      }
    });
  }

  // ---- 명식 장의 📜 근거 줄은 장 끝에 1번만
  if (!partial && secs.myeongsik) {
    const n = secs.myeongsik.split("\n").filter((l) => /^\s*📜/.test(l)).length;
    if (n > 1) add("F", "명식 근거 줄 중복", "myeongsik", 0, `${n}줄`, "사주명식풀이의 📜 근거 줄은 장 끝에 1번만");
  }
}
