/**
 * 제자에게 묻기: 복주머니 하나를 쓰고, 답을 화면으로 흘려보낸 뒤 저장한다.
 *  - 한 회원은 한 번에 한 질문만(lock:ask). 환불·탈퇴도 같은 잠금을 쓴다
 *  - 손님이 화면을 닫아도 끝까지 받아 저장한다(라우트가 after로 끝날 때까지 살려 둔다)
 *  - 답을 못 만들면(오류·거절·끊김) 복주머니를 바로 돌려준다. 서버가 통째로 끊겨 못 돌려준 것은 다음에 들어올 때 돌려준다
 *  - 스스로를 해치려는 뜻이 비쳐 상담 전화를 안내한 답은 복주머니를 받지 않는다
 *  - 하루에 열 번 돌려줬으면 그날은 그만 받는다(일부러 짧은 답을 시켜 공짜로 계속 묻지 못하게)
 * 로그에는 제자·시간·비용만 남긴다.
 */
import type { DiscipleId } from "@/config/disciples";
import { streamChat } from "../chat/client";
import { cleanExamples, splitChatOutput } from "../chat/prompt";
import { takeLock } from "../lock";
import { seoulDay } from "../member/http";
import { birthOf, getMember, changeBirth, type MemberBirth } from "../member/members";
import { givePouchBack, memberLock, pouchLog, takePouch, type PouchLog } from "../member/pouch";
import { isMockAi } from "../report-v2/mock";
import { readingFacts } from "./facts";
import { ASK_ERROR_MARK, ASK_FREE_MARK } from "./lines";
import { HISTORY_TURNS, SYSTEM, askPrompt } from "./prompt";
import { isBlank, threadTopics } from "./question";
import type { Push } from "./stream";
import { birthMark, recentTalk, saveTalk, type TalkTurn } from "./talk";

/**
 * 답 하나를 만드는 모델. 앞의 것으로 부르고, 화면에 한 글자도 보내기 전에 실패하면(혼잡·한도·거절·요청 오류) 다음 것으로 한 번 더 부른다.
 * 2027-01-01 같은 질문으로 나란히 받아 사용자가 읽어 보고 Opus 5.6으로 정했다: 첫 글자 1.2초로 Sonnet 5.5(1.0초)와 같고 글이 더 자연스럽다. 값은 약 2배(답 하나 약 58원).
 * Sonnet 5.6은 생각을 끌 수 없어 첫 글자까지 9초가 걸려 쓰지 않는다. 바꾸면 답을 다시 읽어 보고 첫 글자 시간을 재야 한다
 */
const MODELS = ["claude-opus-5-6", "claude-sonnet-5-5"] as const;
/** 답 하나의 길이 한도(토큰). 답은 보통 1,000 안팎이고, 생각을 끌 수 없는 모델이 생각에 쓰는 몫까지 넉넉히 둔다 */
const MAX_TOKENS = 6000;
/** 한 번 부를 때 기다리는 시간. 두 번 불러도 잠금(120초)과 라우트 시간(maxDuration) 안이다 */
const CALL_MS = 50_000;
const LOCK_SECONDS = 120;
/** 이보다 짧으면 답이 아니다(보통 650~790자) */
const MIN_ANSWER = 200;
/** 답을 못 만들어 돌려주는 것은 하루에 이만큼까지(서울 날짜) */
const BACKS_PER_DAY = 10;

/** AI를 부르는 손잡이. 테스트에서 바꿔 끼운다 */
export const askDeps = { stream: streamChat };

/** birth: 손님이 이번에 새로 적은 생일(있으면 회원 정보에 저장하고 그것으로 본다) */
export type AskInput = { userId: string; who: DiscipleId; question: string; birth?: MemberBirth; now?: Date };
export type AskResult = "saved" | "failed" | "crisis";
export type AskStart = { ok: false; reason: "busy" | "login" | "birth" | "blank" | "tired" | "pouch" } | { ok: true; left: number; at: string; answer: (push: Push) => Promise<AskResult> };

/** 마지막으로 쓴 복주머니의 답이 저장되지 않았으면 그 제자. 질문은 한 번에 하나라 마지막 것만 보면 된다 */
export async function unanswered(userId: string, log: PouchLog[]): Promise<DiscipleId | null> {
  const last = log.findLast((l) => l.kind === "use" || l.kind === "back");
  if (last?.kind !== "use" || !last.who) return null;
  // 가입하기 전의 대화를 옮겨 오면(disciple/guest.ts adoptGuest) 마지막 대화가 마지막으로 쓴 복주머니의 것이 아닐 수 있다
  return (await recentTalk(userId, last.who, 20)).some((t) => t.paid === last.at) ? null : last.who;
}

/** 답이 없는 복주머니가 있는가. pending: 지금 답하는 중 · returned: 서버가 끊겨 못 준 것이라 방금 돌려줬다 */
export async function settleAsk(userId: string): Promise<"none" | "pending" | "returned"> {
  if (!(await unanswered(userId, await pouchLog(userId)))) return "none";
  const release = await takeLock(memberLock(userId), 20);
  if (!release) return "pending";
  try {
    const who = await unanswered(userId, await pouchLog(userId));
    if (!who) return "none";
    await givePouchBack(userId, who);
    return "returned";
  } finally {
    await release();
  }
}

/** 복주머니 하나를 쓰고 답할 준비를 한다. ok면 answer()를 반드시 한 번 부른다(끝나면 잠금을 푼다) */
export async function startAsk({ userId, who, question, birth: typed, now = new Date() }: AskInput): Promise<AskStart> {
  const release = await takeLock(memberLock(userId), LOCK_SECONDS);
  if (!release) return { ok: false, reason: "busy" };
  let going = false;
  try {
    // 잠근 뒤에 다시 읽는다: 그사이 탈퇴한 회원에게 생일이나 대화를 다시 저장하지 않게. 답이 빨리 시작되게 한꺼번에 읽는다
    const [member, talks, log] = await Promise.all([getMember(userId), recentTalk(userId, who, HISTORY_TURNS), pouchLog(userId)]);
    if (!member) return { ok: false, reason: "login" };
    if (typed) await changeBirth(member, typed, now);
    const birth = typed ?? birthOf(member);
    if (!birth) return { ok: false, reason: "birth" };
    // 이어 묻기: 이 제자와, 지금 생일로 나눈 최근 대화만. 하나도 없으면 '응' 한마디로는 무엇을 묻는지 알 수 없다
    const mark = birthMark(birth);
    const history = talks.filter((t) => t.birth === mark);
    if (isBlank(question, history.length > 0)) return { ok: false, reason: "blank" };
    const lost = await unanswered(userId, log);
    if (lost) await givePouchBack(userId, lost, now);
    const today = seoulDay(now);
    if (log.filter((l) => l.kind === "back" && !l.free && seoulDay(new Date(l.at)) === today).length >= BACKS_PER_DAY) return { ok: false, reason: "tired" };
    const pouch = await takePouch(userId, who, now);
    if (!pouch.ok) return { ok: false, reason: "pouch" };
    going = true;
    return { ok: true, left: pouch.left, at: now.toISOString(), answer: (push) => answer({ userId, who, question, birth, now, mark, history }, push).finally(release) };
  } finally {
    if (!going) await release();
  }
}

async function answer({ userId, who, question, birth, now, mark, history }: Required<AskInput> & { mark: string; history: TalkTurn[] }, push: Push): Promise<AskResult> {
  let result: AskResult = "failed";
  try {
    const made = await writeAnswer({ who, question, birth, now, history }, push);
    // 답하는 사이 탈퇴한 회원의 대화는 다시 만들지 않는다
    if (made.result === "saved" && (await getMember(userId))) await saveTalk(userId, who, { at: new Date().toISOString(), question, ...made.said, paid: now.toISOString(), birth: mark });
    result = made.result;
  } catch (e) {
    console.error("ask broken", who, e instanceof Error ? e.message.slice(0, 60) : "unknown");
  }
  if (result !== "saved") {
    push(result === "crisis" ? ASK_FREE_MARK : ASK_ERROR_MARK);
    if (await getMember(userId)) await givePouchBack(userId, who, new Date(), result === "crisis");
  }
  return result;
}

/** AI가 손님의 마음을 알아채고 상담 전화를 안내하는 글인가 */
export const givesHotline = (text: string): boolean => /자살\s*예방/.test(text) && text.includes("109");

/** saved: 저장할 만한 답 · crisis: 상담 전화를 안내했다 · failed: 답이 못 됐다 */
export type Written = { result: AskResult; said: Pick<TalkTurn, "answer" | "next" | "topics">; usd: number };

/** 답 하나를 쓴다. 복주머니와 저장은 부른 쪽이 한다 */
export async function writeAnswer({ who, question, birth, now, history }: Required<Omit<AskInput, "userId">> & { history: TalkTurn[] }, push: Push): Promise<Written> {
  const topics = threadTopics(question, history);
  const { text: context, age } = readingFacts({ birth, question, topics, now, before: history });
  const r = await callAi({ context, user: askPrompt({ who, age, question, topics, history }) }, who, push);
  const { answer, tail } = splitChatOutput(r?.text ?? "");
  const size = [...answer].length;
  const whole = r?.stopReason === "end_turn" && size >= MIN_ANSWER;
  return { result: givesHotline(answer) && size < 400 ? "crisis" : whole ? "saved" : "failed", said: { answer, next: cleanExamples(tail), topics }, usd: r?.usd ?? 0 };
}

type Said = { text: string; stopReason: string | null; usd: number };

/** AI 호출. 화면에 아직 아무 글도 보내지 않았을 때만 다음 모델로 한 번 더 부른다(같은 말이 두 번 나가지 않게) */
async function callAi(prompt: { context: string; user: string }, who: DiscipleId, push: Push): Promise<Said | null> {
  if (isMockAi()) return mockAnswer(push);
  let sent = false;
  for (const model of MODELS) {
    if (sent) break;
    const started = Date.now();
    let first = 0;
    try {
      const r = await askDeps.stream({
        system: SYSTEM,
        ...prompt,
        model,
        maxTokens: MAX_TOKENS,
        effort: "low",
        cache: "system",
        signal: AbortSignal.timeout(CALL_MS),
        onText: (t) => {
          sent = true;
          first ||= Date.now() - started;
          push(t);
        },
      });
      // 모델이 답하기를 거절해 한 글자도 오지 않았으면 다음 모델에게 묻는다
      if (r.stopReason === "refusal" && !sent) {
        console.error("ask refused", who, model);
        continue;
      }
      console.log("ask ok", who, model, `first=${first}ms`, `${r.ms}ms`, `$${r.usd.toFixed(4)}`, r.stopReason ?? "");
      return r;
    } catch (e) {
      console.error("ask failed", who, model, e instanceof Error ? e.message.slice(0, 60) : "unknown");
    }
  }
  return null;
}

/** MOCK_AI=1(개발 기본): AI를 부르지 않고 같은 모양의 가짜 답을 조금씩 흘린다 */
async function mockAnswer(push: Push): Promise<Said> {
  const lines = ["결론", "근거", "이 손님에게는 1", "이 손님에게는 2", "하지 말 것", "할 것", "움직일 달", "조심할 달", "나머지", "다음 질문 권하기"];
  const text = `${lines.map((l) => `[MOCK] ${l} 자리의 말풍선이야. 실제 답은 여기에 쉰 자에서 아흔 자쯤 들어가`).join("\n")}\n---\n[MOCK] 그 이야기 들려 줘\n[MOCK] 두 번째 질문\n[MOCK] 세 번째 질문`;
  for (const chunk of text.match(/[\s\S]{1,24}/g) ?? []) {
    push(chunk);
    await new Promise((ok) => setTimeout(ok, 40));
  }
  return { text, stopReason: "end_turn", usd: 0 };
}
