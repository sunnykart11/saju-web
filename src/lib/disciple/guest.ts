/**
 * 가입하지 않은 손님과 제자의 대화(2027-01-02 사용자 결정. 가입 전 미리 듣기를 대신한다).
 *  - 첫 답은 가입하지 않아도 끝까지 무료다(폰마다 한 번). 그다음 질문부터는 답의 앞 말풍선 2개를 먼저 들려주고(답이 5~6개라, 2027-01-02),
 *    나머지는 질문 하나의 값 990원을 바로 내면 들려준다(복주머니를 사는 것이 아니다, pay/orders.ts createAskOrder)
 *  - 대화는 암호화해 마지막으로 묻거나 결제한 때부터 하루만 맡아 둔다(중간에 언제 가입해도 옮길 수 있게, 2027-01-02). 번호는 쿠키로만 오가고, 창을 닫으면 손님 화면에 다시 보이지 않는다
 *  - 가입하면 그때까지의 대화를 회원의 대화로 옮긴다(adoptGuest). 앞부분만 들은 답은 복주머니 하나로 마저 듣는다(tellRest)
 *  - 무료로 들려주는 것(첫 답과 앞부분)은 같은 IP 하루 30번까지이고, 무료 대화와 같은 하루 비용 상한에 넣는다. 넘으면 앞부분 없이 결제한 뒤에 답을 쓴다
 *  - 결제한 답을 만들지 못하면 바로 전액 취소한다. 결제하고 돌아오지 않은 주문은 감시 작업이 15분 뒤 취소한다(refundUntold)
 * 로그에는 제자와 결과만 남긴다.
 */
import { DISCIPLE_IDS, type DiscipleId } from "@/config/disciples";
import { addSpend, budgetLeft } from "../chat/limits";
import { takeLock, withLock } from "../lock";
import { seoulDay } from "../member/http";
import { birthOf, changeBirth, getMember, type MemberBirth } from "../member/members";
import { givePouchBack, memberLock, pouchBalance, pouchLog, takePouch } from "../member/pouch";
import { open, randomToken, seal } from "../member/secret";
import { DEVICE_TTL } from "../member/session";
import { refundOrder } from "../pay/orders";
import { getOrder, getRedis, updateOrderStatus } from "../store";
import { givesHotline, unanswered, writeAnswer, type Written } from "./ask";
import { ASK_ERROR_MARK, ASK_FREE_MARK, ASK_MORE_MARK, readAnswer } from "./lines";
import { HISTORY_TURNS } from "./prompt";
import type { Push } from "./stream";
import { birthMark, recentTalk, saveTalk, type TalkTurn } from "./talk";

export const GUEST_TTL = 24 * 60 * 60;
/** 먼저 들려주는 말풍선 수. 답이 5~6개라 둘이면 셋 중 하나쯤이다 */
const HEARD = 2;
const PER_IP_PER_DAY = 30;
const TWO_DAYS = 2 * 24 * 60 * 60;
/** 이만큼 지나도 다 쓰지 못했으면 서버가 끊긴 것이다(AI를 두 번 부르는 시간보다 길다) */
const GIVE_UP_MS = 110_000;

/**
 * 아직 끝까지 들려주지 않은 질문. heard: 먼저 들려준 앞부분 · said: 다 쓴 답 · orderId: 이 질문을 사려고 만든 주문.
 * free: 무료로 끝까지 들려주는 중(다 쓰면 대화로 옮긴다) · lost: 나머지를 쓰다가 못 썼다(결제하면 처음부터 다시 쓴다)
 */
type Part = { question: string; at: string; heard?: string[]; said?: Written["said"]; orderId?: string; free?: true; lost?: true };
/** order: 이 답을 산 주문번호(무료로 들은 답이면 없다). told: 회원이 복주머니로 마저 들은 답의 paid(끊겨서 다시 부르면 같은 답을 준다) */
type Room = { birth: MemberBirth; turns: (TalkTurn & { order?: string })[]; part?: Part; told?: string };

export const guestKey = (id: string, who: DiscipleId) => `ask:guest:${id}:${who}`;
const freeKey = (deviceId: string) => `ask:free:${deviceId}`;
const ipKey = (ip: string, now: Date) => `rl:previewday:${ip}:${seoulDay(now).replace(/-/g, "")}`;
const guestLock = (id: string) => `lock:ask:g_${id}`;

const readRoom = async (id: string, who: DiscipleId): Promise<Room | null> => open<Room>(await getRedis().get<string>(guestKey(id, who)));
const writeRoom = (id: string, who: DiscipleId, room: Room) => getRedis().set(guestKey(id, who), seal(room), { ex: GUEST_TTL });
/** 쓰는 중인 질문(part)이 그대로 있을 때만 고친다(그사이 다른 질문을 했으면 두고 본다) */
async function patchPart(id: string, who: DiscipleId, at: string, patch: Partial<Part> | null): Promise<void> {
  const room = await readRoom(id, who);
  if (room?.part?.at !== at) return;
  const { part, ...rest } = room;
  await writeRoom(id, who, patch ? { ...rest, part: { ...part, ...patch } } : rest);
}

/** 켜져 있고(ASK_PREVIEW=0이면 끈다), 오늘 쓸 비용과 이 IP의 횟수가 남았는가. 세지 않고 보기만 한다 */
async function freeOpen(ip: string, now: Date, env = process.env): Promise<boolean> {
  if (env.ASK_PREVIEW === "0") return false;
  const [money, used] = await Promise.all([budgetLeft(now, env), getRedis().get<number>(ipKey(ip, now))]);
  return money && Number(used ?? 0) < PER_IP_PER_DAY;
}
/** 이 폰에서 이미 무료로 들었거나 가입 선물을 받았는가(가입했던 폰이면 로그인하면 된다) */
async function freeUsed(deviceId: string): Promise<boolean> {
  const [free, gift] = await getRedis().mget<(string | null)[]>(freeKey(deviceId), `gift:${deviceId}`);
  if (free) await getRedis().expire(freeKey(deviceId), DEVICE_TTL);
  return Boolean(free || gift);
}
/** 지금 가입하지 않고 첫 답을 끝까지 들을 수 있는가(화면이 안내 문구를 고른다) */
export async function firstAnswerFree(ip: string, deviceId: string, now = new Date()): Promise<boolean> {
  const [room, used] = await Promise.all([freeOpen(ip, now), freeUsed(deviceId)]);
  return room && !used;
}

/** 이어 물을 대화(지금 생일로 나눈 것만) */
const historyOf = (room: Room): TalkTurn[] => {
  const mark = birthMark(room.birth);
  return room.turns.filter((t) => t.birth === mark).slice(-HISTORY_TURNS);
};

/** 답을 대화로 옮기고 질문을 지운다. paid에는 물은 시각을 적는다(이어 묻기가 언제 나눈 말인지 본다) */
async function finishTurn(id: string, who: DiscipleId, part: Part, said: Written["said"], order?: string, now = new Date()): Promise<void> {
  const room = await readRoom(id, who);
  if (!room) return;
  const { part: open, ...rest } = room;
  const turn = { at: now.toISOString(), question: part.question, ...said, paid: part.at, birth: birthMark(room.birth), ...(order ? { order } : {}) };
  await writeRoom(id, who, { ...rest, turns: [...room.turns, turn], ...(open && open.at !== part.at ? { part: open } : {}) });
}

export type GuestStart = { mode: "busy" } | { id: string; mode: "pay" } | { id: string; mode: "free" | "teaser"; tell: (push: Push, close: () => void) => Promise<void> };

/**
 * 손님의 질문 하나를 받는다. free: 첫 답이라 끝까지 · teaser: 앞부분만 · pay: 들려줄 수 없어 결제부터(질문은 맡아 둔다).
 * tell이 있으면 반드시 한 번 부른다(끝나면 잠금을 푼다)
 */
export async function startGuestAsk(args: { held: string | null; who: DiscipleId; question: string; birth: MemberBirth; deviceId: string; ip: string; now?: Date }): Promise<GuestStart> {
  const { who, question, birth, deviceId, ip, now = new Date() } = args;
  const id = args.held ?? randomToken(16);
  const release = await takeLock(guestLock(id), 120);
  if (!release) return { mode: "busy" };
  let going = false;
  try {
    const [roomy, used, before] = await Promise.all([freeOpen(ip, now), freeUsed(deviceId), readRoom(id, who)]);
    let mode: "free" | "teaser" | "pay" = !roomy ? "pay" : used ? "teaser" : "free";
    if (mode !== "pay") {
      const n = await getRedis().incr(ipKey(ip, now));
      if (n === 1) await getRedis().expire(ipKey(ip, now), TWO_DAYS);
      if (n > PER_IP_PER_DAY) mode = "pay";
    }
    if (mode === "free" && (await getRedis().set(freeKey(deviceId), "1", { nx: true, ex: DEVICE_TTL })) !== "OK") mode = "teaser";
    const part: Part = { question, at: now.toISOString(), ...(mode === "free" ? { free: true as const } : {}) };
    // told는 지난 질문의 것이라 비운다
    const room: Room = { birth, turns: before?.turns ?? [], part };
    await writeRoom(id, who, room);
    if (mode === "pay") return { id, mode };
    going = true;
    return { id, mode, tell: (push, close) => tell({ id, who, mode, room, part, now, deviceId }, push, close).finally(release) };
  } finally {
    if (!going) await release();
  }
}

type Telling = { id: string; who: DiscipleId; mode: "free" | "teaser"; room: Room; part: Part; now: Date; deviceId: string };

async function tell({ id, who, mode, room, part, now, deviceId }: Telling, push: Push, close: () => void): Promise<void> {
  let raw = "";
  let sent = "";
  let cut = null as Promise<unknown> | null;
  let made: Written | null = null;
  try {
    made = await writeAnswer({ who, question: part.question, birth: room.birth, now, history: historyOf(room) }, (text) => {
      raw += text;
      if (mode === "free") return push(text);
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
      cut = patchPart(id, who, part.at, { heard: first }).catch(() => undefined);
    });
    await cut;
    await addSpend(made.usd).catch(() => undefined);
  } catch (e) {
    console.error("ask guest broken", who, e instanceof Error ? e.message.slice(0, 60) : "unknown");
  }
  const result = made?.result ?? "failed";
  console.log("ask guest", mode, who, result);
  if (result === "saved" && mode === "free") return finishTurn(id, who, part, made!.said);
  if (result === "saved") {
    // 말풍선이 셋을 넘지 않은 답이면 다 들려준 것과 같지만, 그래도 나머지가 있다고 본다
    if (!cut) push(ASK_MORE_MARK);
    return patchPart(id, who, part.at, { ...(cut ? {} : { heard: readAnswer(raw).bubbles }), said: made!.said });
  }
  // 상담 전화를 안내했거나 답이 못 됐다. 첫 답이면 무료 표시를 돌려놓는다
  if (mode === "free") await getRedis().del(freeKey(deviceId));
  if (!cut) push(result === "crisis" ? ASK_FREE_MARK : ASK_ERROR_MARK);
  // 앞부분까지 들려준 답이 못 됐으면 질문은 두고, 결제하면 처음부터 다시 쓴다
  await patchPart(id, who, part.at, cut && result === "failed" ? { lost: true } : null);
}

/** part의 state: writing(무료 답을 쓰는 중) · heard(앞부분을 들려줬다) · pay(앞부분 없이 결제를 기다린다) · paid(결제했고 아직 들려주지 않았다) */
export type GuestView = {
  birth: MemberBirth;
  turns: Pick<TalkTurn, "at" | "question" | "answer" | "next">[];
  part: { question: string; heard?: string[]; state: "writing" | "heard" | "pay" | "paid" } | null;
};

/** 손님 화면에 다시 보여 줄 대화와 남은 질문 */
export async function guestView(id: string, who: DiscipleId): Promise<GuestView | null> {
  const room = await readRoom(id, who);
  if (!room) return null;
  const { part } = room;
  const order = part?.orderId ? await getOrder(part.orderId) : null;
  const state = part && (order?.status === "paid" ? "paid" : part.free ? "writing" : part.heard ? "heard" : "pay");
  return {
    birth: room.birth,
    turns: room.turns.map(({ at, question, answer, next }) => ({ at, question, answer, next })),
    part: part && state ? { question: part.question, state, ...(part.heard ? { heard: part.heard } : {}) } : null,
  };
}

/** 질문을 사려고 만든 주문을 적어 둔다. gone: 맡아 둔 질문이 없다 · paid: 이 질문은 이미 결제했다(두 번 받지 않는다) */
export async function attachOrder(id: string, who: DiscipleId, orderId: string): Promise<"ok" | "gone" | "paid"> {
  const room = await readRoom(id, who);
  if (!room?.part || room.part.free) return "gone";
  if (room.part.orderId && (await getOrder(room.part.orderId))?.status === "paid") return "paid";
  await writeRoom(id, who, { ...room, part: { ...room.part, orderId } });
  return "ok";
}

/** 아직 쓰는 중이면 다 쓸 때까지 기다린다(결제하는 동안 대개 끝나 있다) */
async function written(id: string, who: DiscipleId): Promise<void> {
  for (;;) {
    const part = (await readRoom(id, who))?.part;
    // 앞부분이 있으면 나머지를 쓰는 중이었다는 뜻이다. 앞부분이 없으면(결제부터 받은 질문) 기다릴 것이 없다
    if (!part || part.said || part.lost || !(part.heard || part.free) || Date.now() - Date.parse(part.at) > GIVE_UP_MS) return;
    await new Promise((ok) => setTimeout(ok, 600));
  }
}

export type Delivery = { kind: "said"; answer: string; next: string[]; at: string } | { kind: "stream"; run: (push: Push) => Promise<void> } | { kind: "refuse"; reason: "busy" | "unpaid" | "refunded" | "gone" };

/** 결제한 질문의 답을 들려준다. 미리 써 둔 답이 있으면 그것을, 없으면 지금 쓴다. 맡아 둔 질문이 사라졌으면 결제를 취소한다. orderId: 손님 화면이 아는 주문(맡아 둔 것이 사라졌을 때만 쓴다) */
export async function startDelivery({ id, who, orderId }: { id: string; who: DiscipleId; orderId?: string }): Promise<Delivery> {
  await written(id, who);
  const release = await takeLock(guestLock(id), 120);
  if (!release) return { kind: "refuse", reason: "busy" };
  let going = false;
  try {
    const room = await readRoom(id, who);
    const part = room?.part;
    const known = part?.orderId ?? orderId;
    const order = known ? await getOrder(known) : null;
    if (!order?.ask || order.ask.guest !== id || order.ask.who !== who) return { kind: "refuse", reason: "gone" };
    if (order.status === "refunded") return { kind: "refuse", reason: "refunded" };
    if (order.status !== "paid") return { kind: "refuse", reason: order.status === "answered" ? "gone" : "unpaid" };
    if (!room || !part || part.orderId !== order.orderId) {
      await refundOrder(order.orderId, "NO_ANSWER");
      return { kind: "refuse", reason: "refunded" };
    }
    if (part.said) {
      const now = new Date();
      await finishTurn(id, who, part, part.said, order.orderId, now);
      await updateOrderStatus(order.orderId, { status: "answered" });
      console.log("ask guest paid", who, "told");
      return { kind: "said", answer: part.said.answer, next: part.said.next, at: now.toISOString() };
    }
    going = true;
    return { kind: "stream", run: (push) => writePaid({ id, who, room, part, orderId: order.orderId }, push).finally(release) };
  } finally {
    if (!going) await release();
  }
}

/** 결제한 질문의 답을 지금 쓴다. 못 쓰면 바로 전액 취소한다 */
async function writePaid({ id, who, room, part, orderId }: { id: string; who: DiscipleId; room: Room; part: Part; orderId: string }, push: Push): Promise<void> {
  let made: Written | null = null;
  const now = new Date();
  try {
    made = await writeAnswer({ who, question: part.question, birth: room.birth, now, history: historyOf(room) }, push);
  } catch (e) {
    console.error("ask guest broken", who, e instanceof Error ? e.message.slice(0, 60) : "unknown");
  }
  const result = made?.result ?? "failed";
  console.log("ask guest paid", who, result);
  if (result === "saved") {
    await finishTurn(id, who, part, made!.said, orderId, now);
    await updateOrderStatus(orderId, { status: "answered" });
    return;
  }
  push(result === "crisis" ? ASK_FREE_MARK : ASK_ERROR_MARK);
  await patchPart(id, who, part.at, null);
  await refundOrder(orderId, result === "crisis" ? "CRISIS" : "NO_ANSWER");
}

/** 결제하고 돌아오지 않아 답을 듣지 못한 주문을 취소한다(감시 작업). 그사이 들었거나 듣는 중이면 아무 일도 하지 않는다. 취소했으면 true */
export async function refundUntold(orderId: string): Promise<boolean> {
  const order = await getOrder(orderId);
  if (order?.status !== "paid" || !order.ask) return false;
  const { guest, who } = order.ask;
  const done = await withLock(guestLock(guest), 60, async () => {
    const fresh = await getOrder(orderId);
    if (fresh?.status !== "paid") return false;
    // 답은 들려줬는데 주문에 적지 못했다
    if ((await readRoom(guest, who))?.turns.some((t) => t.order === orderId)) {
      await updateOrderStatus(orderId, { status: "answered" });
      return false;
    }
    return (await refundOrder(orderId, "NO_ANSWER")).ok;
  });
  return done ?? false;
}

/** at: 쓴 복주머니 기록의 시각(대화의 paid와 같다) */
export type Rest = { ok: true; answer: string; next: string[]; left: number; at: string };
/** gone: 마저 들려줄 답이 없다(하루가 지났거나, 답을 끝맺지 못했다) */
export type RestResult = Rest | { ok: false; reason: "gone" | "login" | "busy" | "pouch" };

/** 앞부분만 들은 손님이 가입했다: 복주머니 하나를 쓰고 나머지를 들려준다. 여러 번 불러도 한 번만 쓴다. mine: 이 브라우저에서 물은 질문인가 */
export async function tellRest({ userId, who, id, mine }: { userId: string; who: DiscipleId; id: string; mine: boolean }): Promise<RestResult> {
  await written(id, who);
  const release = await takeLock(memberLock(userId), 20);
  if (!release) return { ok: false, reason: "busy" };
  try {
    const [member, room, log] = await Promise.all([getMember(userId), readRoom(id, who), pouchLog(userId)]);
    if (!member) return { ok: false, reason: "login" };
    if (!room?.part) {
      const talk = room?.told ? (await recentTalk(userId, who)).find((t) => t.paid === room.told) : null;
      return talk ? { ok: true, answer: talk.answer, next: talk.next, left: await pouchBalance(userId), at: talk.paid } : { ok: false, reason: "gone" };
    }
    const { part } = room;
    // 가입하기 전에 이 질문을 이미 결제했으면 복주머니를 쓰지 않는다. 써 둔 답이 없으면 결제를 취소하고 처음부터 묻게 한다
    const order = part.orderId ? await getOrder(part.orderId) : null;
    const bought = order?.status === "paid";
    if (bought && !part.said) {
      await refundOrder(order!.orderId, "NO_ANSWER");
      await writeRoom(id, who, { birth: room.birth, turns: room.turns });
    }
    if (!part.said) return { ok: false, reason: "gone" };
    const now = new Date();
    const lost = await unanswered(userId, log);
    if (lost) await givePouchBack(userId, lost, now);
    let left = bought ? await pouchBalance(userId) : 0;
    if (!bought) {
      const pouch = await takePouch(userId, who, now);
      if (!pouch.ok) return { ok: false, reason: "pouch" };
      left = pouch.left;
    }
    // 주소로 이어받은 질문은 남이 쓴 것일 수도 있어 회원이 쓰던 생일을 바꾸지 않는다
    if (mine || !birthOf(member)) await changeBirth(member, room.birth, now);
    const paid = now.toISOString();
    await saveTalk(userId, who, { at: paid, question: part.question, ...part.said, paid, birth: birthMark(room.birth) });
    if (bought) await updateOrderStatus(order!.orderId, { status: "answered" });
    // 대화는 이미 저장했다. 표시를 못 남겨도 답은 들려준다(맡아 둔 것은 하루 안에 사라진다)
    await writeRoom(id, who, { birth: room.birth, turns: room.turns, told: paid }).catch(() => undefined);
    return { ok: true, answer: part.said.answer, next: part.said.next, left, at: paid };
  } finally {
    await release();
  }
}

/** 가입하거나 로그인했다: 가입하지 않고 나눈 대화를 회원의 대화로 옮긴다. 앞부분만 들은 질문은 두고, 복주머니로 마저 듣는다(tellRest) */
export async function adoptGuest(userId: string, { id, mine }: { id: string; mine: boolean }): Promise<number> {
  const member = await getMember(userId);
  if (!member) return 0;
  let moved = 0;
  let known = Boolean(birthOf(member));
  for (const who of DISCIPLE_IDS) {
    const room = await readRoom(id, who);
    if (!room?.turns.length) continue;
    for (const t of room.turns) await saveTalk(userId, who, { at: t.at, question: t.question, answer: t.answer, next: t.next, paid: t.paid, birth: t.birth, ...(t.topics ? { topics: t.topics } : {}) });
    await writeRoom(id, who, { ...room, turns: [] });
    moved += room.turns.length;
    // 생일을 아직 모르는 회원이면 물을 때 쓴 생일을 저장한다. 주소로 이어받은 대화는 남의 것일 수도 있어 쓰지 않는다
    if (mine && !known) {
      await changeBirth(member, room.birth);
      known = true;
    }
  }
  return moved;
}
