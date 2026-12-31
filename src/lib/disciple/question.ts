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

/** 받침이 같은 글자 모두(닿소리 번호로 고른다). ㅆ받침은 지난 일을 말하는 끝('했·갔·힘들었'), ㄹ받침은 앞일을 묻는 끝('될까·올까')에 온다 */
const ending = (jong: number, except = ""): string => `[${Array.from({ length: 399 }, (_, i) => String.fromCharCode(0xac00 + i * 28 + jong)).filter((c) => !except.includes(c)).join("")}]`;
const DID = ending(20, "있겠");
const WILL = ending(8);

/** 숫자 뒤에 오면 해가 아닌 것(2000만원, 2000/80, 2030세대) */
const UNIT = /^\s*(만|천|원|억|명|개|평|번|세대|[%/,\d])/;
/** 태어난 해를 말하는 꼴(1999년생, 1995년 3월 2일생, 1995년에 태어난, 1988년 용띠) */
const BORN = /^\s*(\d{1,2}\s*월\s*(\d{1,2}\s*일\s*)?)?(에\s*)?(생|태어|출생|\S{1,3}띠)/;
/** 그해에 시작된 일이나 사람을 가리킬 뿐인 꼴('올해 만난 사람이랑', '작년에 산 주식') */
const SINCE = /^(에|부터|초에?|말에?)?\s*(\S{1,6}\s)?(만난|사귄|헤어진|차인|산|시작한|옮긴|생긴|들어간|입사한|이직한|퇴사한|결혼한|이혼한|이사한|개업한|창업한|낳은|태어난)\s/;
/** 지난 일이 끝나는 자리에서 묻는 꼴('힘들었어?', '헤어졌을까', '어땠는지') */
const DID_ASK = new RegExp(`(왜|어떤|무슨|뭐|뭘|어디|누가|누구)[^?]*?${DID}|어땠|^[^?]*?${DID}(\\S{0,3}\\s*\\?|을까|는지|나요|냐)`);

/**
 * 질문이 콕 집은 해. '올해·내년'은 물어본 때의 한국 달력으로 센다. 없으면 null.
 * 둘 이상이면 뒤에 말한 해를 본다. 지난 일로 말해 둔 해('올해 힘들었는데 내년엔?')와 견주는 해('작년보다', '올해 말고')는 묻는 해가 아니다.
 */
export function askedYear(question: string, now: { year: number; month: number }): number | null {
  const hits: { at: number; end: number; year: number }[] = [];
  for (const m of question.matchAll(/(?<!\d)((?:19|20)\d{2})(\s*년)?(?!\d)/g)) {
    const [year, end] = [Number(m[1]), m.index + m[0].length];
    const rest = question.slice(end);
    // '년'이 없으면 가까운 해만 해로 본다('2027 연애운')
    if (!m[2] && (year < now.year - 1 || year > now.year + 2 || UNIT.test(rest))) continue;
    if (BORN.test(rest) || (year <= now.year - 14 && /^\s*\d{1,2}\s*월/.test(rest))) continue;
    hits.push({ at: m.index, end, year });
  }
  const words: [RegExp, number][] = [
    [/재작년/g, -2],
    [/(?<!재)작년|지난해/g, -1],
    [/(?<![가-힣])올 ?(한 ?)?해|이번 ?(해|년도?)|금년/g, 0],
    [/(?<!내)내년|다음 ?(해|년도?)/g, 1],
    [/내후년|내내년|(?<!내)후년/g, 2],
    // 새해는 연말에 말하면 다음 해, 연초에 말하면 지금 해다
    [/새해/g, now.month >= 10 ? 1 : 0],
  ];
  for (const [re, gap] of words) for (const m of question.matchAll(re)) hits.push({ at: m.index, end: m.index + m[0].length, year: now.year + gap });
  hits.sort((a, b) => a.at - b.at);

  const asked = hits.filter(({ end, year }, i) => {
    const tail = question.slice(end, hits[i + 1]?.at);
    if (/^(이|은|는|엔|에|에는)?\s*(말고|보다)/.test(tail) || SINCE.test(tail)) return false;
    if (new RegExp(DID).test(tail)) return DID_ASK.test(tail);
    // 지난 해는 그해의 운을 물었을 때만
    return year >= now.year || /운(?![동전])|풀이|어떤 ?해/.test(tail);
  });
  return asked.at(-1)?.year ?? null;
}

/** past: 지난 일이 어땠는지 · will: 그럴 수 있는지, 언제인지 · plan: 해도 되는지, 어떻게 할지 */
export type AskKind = "past" | "will" | "plan";
/** 앞일을 묻는 말. '지난 3년 힘들었는데 언제 풀려?'처럼 지난 일을 먼저 말해도 이것이 있으면 앞일을 묻는 것이다 */
const AHEAD = new RegExp(`(?<!${DID})${WILL}까|수 ?있|도 ?(돼|되나|괜찮)|려나|앞으로|내년|후년|다음 ?(달|해)|(언제(?!가|였)|몇 ?월)((?!${DID})[^?])*(\\?|$)`);
export function askKind(question: string): AskKind {
  if (/지나온|과거|지난 ?(몇|시절|세월|\d)|(좋았|나빴|힘들었|풀렸|막혔|벌었|잘 ?됐|어땠)(던|을까|어\?|지\?|나요)|언제였/.test(question) && !AHEAD.test(question)) return "past";
  if (/도 ?(될까|될지|되나|돼|괜찮)/.test(question)) return "plan";
  if (/언제|몇 ?월|(올|될|생길|붙을|만날|풀릴|돌아올|있을|오를|벌|이룰)까|수 있|(오|되|생기|풀리|만나)나요/.test(question)) return "will";
  return "plan";
}

/** 인사·고맙다는 말·맞장구로만 된 글인가('고마워 언니', '네 알겠습니다', '헐 대박'). '네'·'응'만 있으면 권한 이야기를 들려 달라는 말이라 아니다 */
export function isNice(question: string): boolean {
  const core = question.replace(/[^가-힣a-zA-Z]/g, "");
  return (
    /^(네|넵|넹|예|응|어|아하?|오+|와+|우와|헐|음+|진짜|정말|너무|완전|그래|오케이|ok|언니|누나|형|오빠|선생님|도사님|홍련아?|다온님?|백운동자님?|안녕(하세요|하십니까|히)?|반가워요?|반갑습니다|감사(합니다|해요?|드려요|드립니다)?|고마(워요?|웠어요?|웠습니다)|고맙(습니다|다)|땡큐|thanks?|thankyou|알겠(습니다|어요?|다)|알았(습니다|어요?|다)|잘(볼게요?|봤어요?|봤습니다|들었어요?|들었습니다)|대박|소름|최고(예요|야|다)?|수고(하세요|했어요?|하셨어요|하셨습니다|많으셨습니다)|좋은하루(보내세요|되세요|보내)|테스트(입니다|중)?|test|hello)+$/i.test(core) &&
    !/^(네|넵|넹|예|응|어|진짜|정말|그래|오케이|ok)+$/i.test(core)
  );
}

/** 무엇이 궁금한지 알 수 없는 글(인사·웃음·한두 글자)인가. 이어 묻기에서는 '응' 한마디도 권한 이야기를 들려 달라는 말이다 */
export function isBlank(question: string, following: boolean): boolean {
  if (isNice(question)) return true;
  const core = question.replace(/[^가-힣a-zA-Z0-9]/g, "");
  if (following) return !core && !/^[ㅇㅋ\s]+$/.test(question.replace(/ㅋ{2,}/g, "").trim());
  return !topicsOf(question).length && [...core].length < 4;
}
