/**
 * 손님의 질문에서 고민 분야·물은 해·질문 꼴을 읽는다(AI 0회, 낱말로만). 재료에서 고를 달과 뜻풀이, 본보기를 여기에 맞춘다.
 */
import type { Concern } from "../birth";
import { TOPIC_WORDS } from "../chat/topics";

/** 무료 대화의 분야 낱말에 더하는 것(그 표를 고치면 무료 대화가 막는 질문이 달라지므로 따로 둔다) */
const MORE: Partial<Record<Concern, string[]>> = {
  사랑: ["걔", "나 좋아", "날 좋아", "저 좋아", "절 좋아", "나를 좋아", "저를 좋아", "나한테 관심", "저한테 관심", "썸남", "썸녀", "좋아하는 사람", "좋아하는 애", "남자 있", "여자 있", "남자 복", "여자 복", "남자운", "여자운", "애정", "재혼", "솔로", "커플", "차였", "잠수"],
  일: ["취준", "팀장", "사장", "퇴직", "은퇴", "장사", "가게", "공무원", "수능", "대학", "편입", "발령", "입사", "사표"],
  돈: ["복권", "대박", "월세", "전세", "청약", "집 살", "집 사", "내 집", "매출", "목돈", "비상금", "카드값", "통장"],
  건강: ["잠이 안", "잠을 못", "잠도 못", "번아웃"],
  가족: ["시어머니", "시아버지", "장모", "장인", "며느리", "사위", "손주", "우리 애", "애가 ", "첫째", "둘째", "임신", "출산"],
};
/** 다른 낱말에 섞여 잘못 걸리는 한 글자(잠깐, 병행) */
const LOOSE = new Set(["잠", "병"]);
/** 다른 분야와 같이 자주 나오는 말. 다른 분야가 하나도 없을 때만 건강으로 본다 */
const TIRED = ["지치", "지쳐", "지칠", "지친", "힘들", "피곤", "스트레스", "무기력", "의욕", "불안", "예민", "우울", "마음이 힘", "쉬어", "휴식"];
/** 애인을 부르는 말로도 쓰는 가족 낱말 */
const MAYBE_LOVER = new Set(["오빠", "누나", "언니", "아이"]);

const wordsIn = (topic: Concern, text: string): string[] => [...TOPIC_WORDS[topic], ...(MORE[topic] ?? [])].filter((w) => !LOOSE.has(w) && !TIRED.includes(w) && text.includes(w));

/** 고민 분야 많아야 둘(먼저 말한 것부터). 낱말이 없으면 빈 배열 */
export function topicsOf(question: string): Concern[] {
  const text = question.replace(/\s+/g, " ");
  const found = (["사랑", "일", "돈", "가족", "건강"] as const)
    .map((topic) => ({ topic: topic as Concern, words: wordsIn(topic, text) }))
    .filter((x) => x.words.length)
    .map((x) => ({ ...x, at: Math.min(...x.words.map((w) => text.indexOf(w))) }));
  const love = found.some((x) => x.topic === "사랑");
  const kept = found.filter((x) => !(love && x.topic === "가족" && x.words.every((w) => MAYBE_LOVER.has(w))));
  if (kept.length) {
    const two = kept.sort((a, b) => b.words.length - a.words.length || a.at - b.at).slice(0, 2);
    return two.sort((a, b) => a.at - b.at).map((x) => x.topic);
  }
  if (TIRED.some((w) => text.includes(w))) return ["건강"];
  return wordsIn("방향", text).length ? ["방향"] : [];
}

/** 질문이 콕 집은 해. '올해·내년'은 물어본 때의 한국 달력으로 센다. 없으면 null */
export function askedYear(question: string, now: { year: number; month: number }): number | null {
  const hits: { at: number; year: number }[] = [];
  // "1999년생"은 물은 해가 아니다
  for (const m of question.matchAll(/((?:19|20)\d{2})(?!\d)(?!\s*년?\s*생)/g)) hits.push({ at: m.index, year: Number(m[1]) });
  const words: [RegExp, number][] = [
    [/재작년/, -2],
    [/(?<!재)작년|지난해/, -1],
    [/올해|이번 ?해|금년/, 0],
    [/(?<!내)내년|다음 ?해/, 1],
    [/내후년|(?<!내)후년/, 2],
    // 새해는 연말에 말하면 다음 해, 연초에 말하면 지금 해다
    [/새해/, now.month >= 10 ? 1 : 0],
  ];
  for (const [re, gap] of words) {
    const m = re.exec(question);
    if (m) hits.push({ at: m.index, year: now.year + gap });
  }
  return hits.sort((a, b) => a.at - b.at)[0]?.year ?? null;
}

/** past: 지난 일이 어땠는지 · will: 그럴 수 있는지, 언제인지 · plan: 해도 되는지, 어떻게 할지 */
export type AskKind = "past" | "will" | "plan";
export function askKind(question: string): AskKind {
  if (/지나온|과거|지난 ?(몇|시절|세월|\d)|(좋았|나빴|힘들었|풀렸|막혔|벌었|잘 ?됐)(던|을까|어\?|지\?|나요)|언제였/.test(question)) return "past";
  if (/도 ?(될까|될지|되나|돼|괜찮)/.test(question)) return "plan";
  if (/언제|몇 ?월|(올|될|생길|붙을|만날|풀릴|돌아올|있을|오를|벌|이룰)까|수 있|(오|되|생기|풀리|만나)나요/.test(question)) return "will";
  return "plan";
}

/** 무엇이 궁금한지 알 수 없는 글(인사·웃음·한두 글자)인가. 이어 묻기에서는 '응' 한마디도 권한 이야기를 들려 달라는 말이다 */
export function isBlank(question: string, following: boolean): boolean {
  const core = question.replace(/[^가-힣a-zA-Z0-9]/g, "");
  if (following) return !core && !/^[ㅇㅋ\s]+$/.test(question.replace(/ㅋ{2,}/g, "").trim());
  if (topicsOf(question).length) return false;
  return [...core].length < 4 || /^(안녕하세요|안녕하십니까|반가워요?|감사합니다|테스트(입니다|중)?|test|hello)$/i.test(core);
}
