/**
 * 가입 전 미리 듣기(2027-01-02부터, 사용자 결정): 가입하지 않은 손님에게 답의 앞 말풍선 3개를 먼저 들려주고, 나머지는 가입한 뒤에 이어서 들려준다.
 *  - 답은 한 번에 끝까지 써서 암호화해 1시간 맡아 둔다(ask:preview:{번호}). 브라우저에는 앞부분만 보낸다
 *  - 번호는 카카오로 넘어갈 때 맡기는 질문과 같은 쿠키로만 오간다(member/draft.ts). 카카오톡을 거쳐 다른 브라우저로 돌아와도 이어진다
 *  - 나머지를 들을 때 복주머니 1개를 쓴다(대개 가입 선물). 그때 생일과 대화를 회원에게 저장하고, 맡아 둔 내용은 지운다
 *  - 가입 선물을 줄 수 있는 손님에게만, 같은 IP 하루 10번까지. 비용은 무료 대화와 같은 하루 상한에 넣는다. 못 들려주면 예전처럼 가입부터 받는다
 * 로그에는 제자와 결과만 남긴다.
 */
import type { DiscipleId } from "@/config/disciples";
import { privacyRevision6InEffect } from "@/config/privacy-revision";
import { addSpend, budgetLeft } from "../chat/limits";
import { takeLock } from "../lock";
import { DRAFT_TTL, saveDraft, type AskDraft } from "../member/draft";
import { giftReady } from "../member/gift";
import { seoulDay } from "../member/http";
import { birthOf, changeBirth, getMember, type MemberBirth } from "../member/members";
import { givePouchBack, memberLock, pouchBalance, pouchLog, takePouch } from "../member/pouch";
import { open, randomToken, seal } from "../member/secret";
import { getRedis } from "../store";
import { givesHotline, unanswered, writeAnswer, type Written } from "./ask";
import { ASK_ERROR_MARK, ASK_FREE_MARK, ASK_MORE_MARK, readAnswer } from "./lines";
import type { Push } from "./stream";
import { birthMark, recentTalk, saveTalk } from "./talk";

/** 가입 전에 들려주는 말풍선 수(결론·근거·손님 이야기) */
const HEARD = 3;
const PER_IP_PER_DAY = 10;
const TWO_DAYS = 2 * 24 * 60 * 60;
/** 이만큼 지나도 다 쓰지 못했으면 서버가 끊긴 것이다(AI를 두 번 부르는 시간보다 길다) */
const GIVE_UP_MS = 110_000;

/** 들려주는 중이거나 앞부분만 들려준 답. heard: 들려준 앞부분 · said: 다 쓴 답 */
type Part = AskDraft & { birth: MemberBirth; at: string; heard?: string[]; said?: Written["said"] };
/** 마저 들려준 답. 응답이 끊겨 다시 부르면 회원의 대화에서 같은 답을 준다(복주머니를 또 쓰지 않는다) */
type Told = { who: DiscipleId; paid: string };

const previewKey = (id: string) => `ask:preview:${id}`;
const ipKey = (ip: string, now: Date) => `rl:previewday:${ip}:${seoulDay(now).replace(/-/g, "")}`;
const put = (id: string, v: Part | Told) => getRedis().set(previewKey(id), seal(v), { ex: DRAFT_TTL });
const read = async (id: string): Promise<Part | Told | null> => open<Part | Told>(await getRedis().get<string>(previewKey(id)));

/** 켜져 있고, 오늘 쓸 비용과 이 IP의 횟수가 남았는가. 세지 않고 보기만 한다(가입 선물을 줄 수 있는지는 giftReady가 따로 본다). ASK_PREVIEW=0이면 끈다 */
export async function previewOpen(ip: string, now = new Date(), env = process.env): Promise<boolean> {
  if (env.ASK_PREVIEW === "0" || !privacyRevision6InEffect(now)) return false;
  const [money, used] = await Promise.all([budgetLeft(now, env), getRedis().get<number>(ipKey(ip, now))]);
  return money && Number(used ?? 0) < PER_IP_PER_DAY;
}

/** 들려줄 준비를 한다. 들려줄 수 없으면 null. 번호는 쿠키에 담고, tell()을 반드시 한 번 부른다 */
export async function startPreview(args: { who: DiscipleId; question: string; birth: MemberBirth; deviceId: string; ip: string }): Promise<{ id: string; tell: (push: Push, close: () => void) => Promise<void> } | null> {
  const { who, question, birth, deviceId, ip } = args;
  const now = new Date();
  if ((await Promise.all([previewOpen(ip, now), giftReady({ deviceId, ip, now })])).includes(false)) return null;
  const used = await getRedis().incr(ipKey(ip, now));
  if (used === 1) await getRedis().expire(ipKey(ip, now), TWO_DAYS);
  if (used > PER_IP_PER_DAY) return null;
  const id = randomToken(16);
  const part: Part = { who, question, birth, at: now.toISOString() };
  await put(id, part);
  return { id, tell: (push, close) => tell(id, part, now, push, close) };
}

async function tell(id: string, part: Part, now: Date, push: Push, close: () => void): Promise<void> {
  const { who, question, birth } = part;
  let raw = "";
  let sent = "";
  let cut = null as Promise<unknown> | null;
  let made: Written | null = null;
  try {
    made = await writeAnswer({ who, question, birth, now, history: [] }, (text) => {
      raw += text;
      if (cut) return;
      const { bubbles } = readAnswer(raw);
      // 상담 전화를 안내하는 글은 중간에 끊지 않는다
      const whole = givesHotline(raw);
      const first = whole ? bubbles : bubbles.slice(0, HEARD);
      const shown = first.join("\n");
      if (shown.length > sent.length) push(shown.slice(sent.length));
      sent = shown;
      // 다음 말풍선이 시작됐으면 앞부분이 끝난 것이다. 보내기는 여기서 끝내고 나머지는 마저 받아 맡아 둔다
      if (whole || bubbles.length <= HEARD) return;
      push(ASK_MORE_MARK);
      close();
      cut = put(id, Object.assign(part, { heard: first })).catch(() => undefined);
    });
    await cut;
    await addSpend(made.usd).catch(() => undefined);
  } catch (e) {
    console.error("ask preview broken", who, e instanceof Error ? e.message.slice(0, 60) : "unknown");
  }
  console.log("ask preview", who, made?.result ?? "failed");
  if (made?.result === "saved" && cut) return void (await put(id, { ...part, said: made.said }));
  // 마저 들려줄 답이 없다. 질문만 맡겨 두면 가입한 뒤에 처음부터 다시 답한다
  push(made?.result === "crisis" ? ASK_FREE_MARK : ASK_ERROR_MARK);
  await getRedis().del(previewKey(id));
  if (made?.result !== "crisis") await saveDraft({ who, question, birth }, id);
}

/** 앞부분을 들려준 질문(마저 들을 때까지 지우지 않는다). 다른 브라우저로 돌아온 손님에게 들은 데까지 다시 보여 준다 */
export async function heardPreview(id: string): Promise<{ draft: AskDraft; heard: string[] } | null> {
  const part = await read(id);
  return part && "heard" in part && part.heard ? { draft: { who: part.who, birth: part.birth, question: part.question }, heard: part.heard } : null;
}

/** 아직 쓰는 중이면 다 쓸 때까지 기다린다. 손님이 앞부분을 읽고 가입하는 동안 대개 끝나 있다 */
async function written(id: string): Promise<void> {
  for (;;) {
    const part = await read(id);
    if (!part || "paid" in part || part.said || Date.now() - Date.parse(part.at) > GIVE_UP_MS) return;
    await new Promise((ok) => setTimeout(ok, 600));
  }
}

/** at: 쓴 복주머니 기록의 시각(대화의 paid와 같다) */
export type Rest = { ok: true; answer: string; next: string[]; left: number; at: string };
/** gone: 마저 들려줄 답이 없다(한 시간이 지났거나, 답을 끝맺지 못했다) */
export type RestResult = Rest | { ok: false; reason: "gone" | "login" | "busy" | "pouch" };

/** 복주머니 하나를 쓰고 나머지를 들려준다. 여러 번 불러도 한 번만 쓴다. mine: 이 브라우저에서 물은 질문인가 */
export async function tellRest({ userId, who, id, mine }: { userId: string; who: DiscipleId; id: string; mine: boolean }): Promise<RestResult> {
  await written(id);
  const release = await takeLock(memberLock(userId), 20);
  if (!release) return { ok: false, reason: "busy" };
  try {
    const [member, part, log] = await Promise.all([getMember(userId), read(id), pouchLog(userId)]);
    if (!member) return { ok: false, reason: "login" };
    if (part?.who !== who) return { ok: false, reason: "gone" };
    if ("paid" in part) {
      const talk = (await recentTalk(userId, who)).find((t) => t.paid === part.paid);
      return talk ? { ok: true, answer: talk.answer, next: talk.next, left: await pouchBalance(userId), at: talk.paid } : { ok: false, reason: "gone" };
    }
    if (!part.said) return { ok: false, reason: "gone" };
    const now = new Date();
    const lost = await unanswered(userId, log);
    if (lost) await givePouchBack(userId, lost, now);
    const pouch = await takePouch(userId, who, now);
    if (!pouch.ok) return { ok: false, reason: "pouch" };
    // 주소로 이어받은 질문은 남이 쓴 것일 수도 있어 회원이 쓰던 생일을 바꾸지 않는다
    if (mine || !birthOf(member)) await changeBirth(member, part.birth, now);
    const paid = now.toISOString();
    await saveTalk(userId, who, { at: paid, question: part.question, ...part.said, paid, birth: birthMark(part.birth) });
    // 대화는 이미 저장했다. 표시를 못 남겨도 답은 들려준다(맡아 둔 것은 한 시간 안에 사라진다)
    await put(id, { who, paid }).catch(() => undefined);
    return { ok: true, answer: part.said.answer, next: part.said.next, left: pouch.left, at: paid };
  } finally {
    await release();
  }
}
