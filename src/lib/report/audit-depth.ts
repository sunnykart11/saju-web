/**
 * 개인화 깊이 감사 — 장별로 배정된 근거가 본문에 반영됐는지, 재료 문장 복사, 같은 근거·과거 연도의 장 사이 반복,
 * 금지·계산 없는 신살, 미래 건강 예측, 과거 단정, 풀이 없는 용어 첫 등장, 뻔한 문장.
 * 순수 함수(AI 호출 없음). scripts/audit.ts가 결과를 치명(F)·참고(N)로 센다.
 */
import { ALLOWED_SINSAL, FORBIDDEN_SINSAL, hasSsangSiotBatchim } from "../ai/forbidden-phrases";
import { analysisOf } from "../saju/analysis/chart-analysis";
import type { ChapterId, Evidence } from "../saju/analysis";
import type { ChartFacts } from "../saju/compute";
import { materialsForChapter } from "./materials";

export type DepthFinding = { sev: "F" | "N"; code: string; section: string; line: number; snippet: string; note?: string };

const CHAPTER_IDS: ChapterId[] = ["intro", "myeongsik", "daewoon", "threeYears", "money", "career", "love", "marriage", "health", "people", "gaewoon", "answer", "futureLetters"];

const STOP = new Set(["있어", "해서", "하는", "되는", "쉬워", "편이야", "때문", "그래서", "하지만", "에서", "으로", "이야", "있는", "같은", "자리", "기운"]);

/** 근거 plain에서 구별되는 낱말(3글자 이상 한글 덩어리 앞 3글자) */
function distinctTokens(plain: string): string[] {
  const out = new Set<string>();
  for (const w of plain.match(/[가-힣]{3,}/g) ?? []) {
    const t = w.slice(0, 3);
    if (!STOP.has(w) && !STOP.has(t)) out.add(t);
  }
  return [...out];
}

/** 본문에 이 근거가 반영됐는가: 키워드가 나오거나, 근거의 구별 낱말이 3개 이상 겹친다 */
export function isReflected(text: string, ev: Evidence): boolean {
  if (ev.keywords.some((k) => k.length >= 2 && text.includes(k))) return true;
  const toks = distinctTokens(ev.plain);
  return toks.filter((t) => text.includes(t)).length >= 3;
}

const norm = (s: string) => s.replace(/[\s'"‘’“”「」()]+/g, " ").trim();

/** 근거 문장과 본문이 8어절 이상 연속으로 같은가 */
export function copiedRun(body: string, plain: string, n = 8): string | null {
  const b = ` ${norm(body)} `;
  for (const sent of plain.split(/(?<=[.!?])\s+/)) {
    const words = norm(sent).replace(/[.!?,]/g, "").split(" ").filter(Boolean);
    for (let i = 0; i + n <= words.length; i++) {
      const run = words.slice(i, i + n).join(" ");
      if (b.replace(/[.!?,]/g, "").includes(run)) return run;
    }
  }
  return null;
}

const GENERIC = [
  /사람마다\s*다르/,
  /노력하면\s*좋은\s*결과/,
  /마음먹기에\s*달렸/,
  /누구에게나\s*(?:있|찾아|올)/,
  /모든\s*일이\s*(?:다\s*)?잘\s*풀/,
  /행복한\s*일이\s*가득/,
  /좋은\s*일이\s*(?:많이\s*)?생길\s*거/,
  /항상\s*감사/,
  /긍정적인\s*마음(?:을|으로)\s*(?:가지|유지)/,
  /자신을\s*믿(?:고|어)\s*나아가/,
  /열심히\s*하면\s*(?:다\s*)?잘/,
];

const SINSAL_EASY: Record<string, RegExp> = {
  도화: /눈길|매력|끌/,
  역마: /움직|이동|옮|변화/,
  화개: /혼자|깊이|정신|예술/,
  천을귀인: /도와|도움/,
  문창귀인: /글|공부|시험|말/,
  양인: /날|밀어붙|강한|끈기/,
  괴강: /강한|극단|기질/,
};

const HEALTH_FUTURE = /(수술|입원|암|큰\s*병|중병|질병|사고수|골절|응급)/;

function lines(md: string): { no: number; text: string }[] {
  return md.split("\n").map((t, i) => ({ no: i + 1, text: t })).filter((l) => l.text.trim() && !/^\s*(#|📜)/.test(l.text));
}

function sentencesOf(text: string): string[] {
  return text.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
}

export function checkDepth(chart: ChartFacts, secs: Record<string, string>, opts: { partial?: boolean } = {}): DepthFinding[] {
  const out: DepthFinding[] = [];
  const add = (sev: "F" | "N", code: string, section: string, line: number, snippet: string, note?: string) =>
    out.push({ sev, code, section, line, snippet: snippet.replace(/\s+/g, " ").trim().slice(0, 110), note });
  const a = analysisOf(chart);
  const review = chart.yearRoles.review;
  const pastYears = a.pastYears.map((e) => Number(e.key.slice(5)));
  const sinsalNames = new Set(a.sinsal.hits.map((h) => h.name as string));
  const hasGwiin = sinsalNames.has("천을귀인") || sinsalNames.has("문창귀인");
  const reflectCount = new Map<string, number>();
  const yearCount = new Map<number, number>();

  for (const ch of CHAPTER_IDS) {
    const md = secs[ch] ?? "";
    if (!md.trim()) {
      continue;
    }
    const body = lines(md).map((l) => l.text).join("\n");
    const mats = materialsForChapter(chart, ch).items.filter((e) => e.kind !== "luck" || e.key.startsWith("seun:") || e.key.startsWith("daeun:"));

    // 1) 배정 근거 반영
    if (mats.length > 0 && ch !== "answer" && ch !== "futureLetters") {
      const hit = mats.filter((e) => isReflected(body, e));
      if (hit.length === 0) add("F", "근거 0개 반영", ch, 0, `${ch} 장에 배정된 근거 ${mats.length}개가 본문에 하나도 없다`);
      for (const e of mats.filter((x) => x.strength === 3 && !hit.includes(x))) {
        add("F", "강도3 근거 미반영", ch, 0, e.key, `근거 "${e.plain.slice(0, 40)}…"의 뜻이 본문에 없다`);
      }
    }
    for (const e of mats) if (isReflected(body, e)) reflectCount.set(e.key, (reflectCount.get(e.key) ?? 0) + 1);

    // 2) 재료 문장 복사
    for (const e of mats) {
      const run = copiedRun(body, e.plain);
      if (run) add("N", "재료 문장 복사", ch, 0, run, `근거 ${e.key}를 8어절 이상 그대로 베낌`);
    }

    // 3) 과거 연도 장 사이 반복(집계)
    for (const y of pastYears) if (new RegExp(`${y}년`).test(body)) yearCount.set(y, (yearCount.get(y) ?? 0) + 1);

    // 4) 금지·계산 없는 신살
    for (const l of lines(md)) {
      for (const t of FORBIDDEN_SINSAL) if (l.text.includes(t)) add("F", "금지 신살", ch, l.no, l.text, `"${t}"는 본문 금지`);
      for (const t of ALLOWED_SINSAL) {
        if (!l.text.includes(t)) continue;
        const calc = t === "귀인" ? hasGwiin : sinsalNames.has(t);
        if (!calc) add("F", "계산 없는 신살", ch, l.no, l.text, `"${t}"는 이 사주에서 계산되지 않았다`);
      }
      // 7) 미래 건강 예측
      if (HEALTH_FUTURE.test(l.text)) {
        for (const s of sentencesOf(l.text)) if (HEALTH_FUTURE.test(s)) add("F", "건강 예측·병명", ch, l.no, s, "수술·질병·사고 표현");
      }
      // 8) 과거 단정: 근거에 오른 과거 연도를 "~했어"로 단정
      for (const s of sentencesOf(l.text)) {
        const y = [...s.matchAll(/(\d{4})년/g)].map((m) => Number(m[1])).find((v) => pastYears.includes(v) && v < review);
        const endM = /([가-힣])(어|다)[.!?]?$/.exec(s);
        if (y && endM && hasSsangSiotBatchim(endM[1]) && !/수\s*(도\s*)?있|지도\s*몰라|았을까|었을까/.test(s)) {
          add("F", "과거 단정", ch, l.no, s, "과거 연도는 '~했을 수 있어'로만");
        }
      }
      // 뻔한 문장
      for (const re of GENERIC) if (re.test(l.text)) add("N", "뻔한 문장", ch, l.no, l.text, `"${re.source}"`);
    }

    // 5) 풀이 없는 신살 첫 등장
    for (const t of Object.keys(SINSAL_EASY)) {
      if (!sinsalNames.has(t)) continue;
      const all = sentencesOf(body);
      const i = all.findIndex((s) => s.includes(t));
      if (i < 0) continue;
      const near = [all[i], all[i + 1] ?? ""].join(" ");
      if (!SINSAL_EASY[t].test(near)) add("N", "풀이 없는 용어", ch, 0, all[i], `"${t}" 첫 등장에 쉬운 풀이가 없다`);
    }
  }

  // 같은 근거·같은 과거 연도가 3개 장 이상
  if (!opts.partial) {
    for (const [k, n] of reflectCount) if (n >= 3) add("N", "같은 근거 3개 장 이상", "all", 0, k, `${n}개 장에 반영`);
    for (const [y, n] of yearCount) if (n >= 3) add("N", "같은 과거 연도 3개 장 이상", "all", 0, `${y}년`, `${n}개 장에 등장`);
  }
  return out;
}
