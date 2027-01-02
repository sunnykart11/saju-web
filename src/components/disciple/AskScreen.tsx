"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { flushSync } from "react-dom";
import Link from "next/link";
import type { DraftInfo } from "@/app/api/ask/draft/route";
import type { GuestInfo } from "@/app/api/ask/guest/route";
import type { TalkInfo, TalkView } from "@/app/api/ask/talk/route";
import { DISCIPLES, type DiscipleId } from "@/config/disciples";
import { QUESTION_WON } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";
import { browserStore } from "@/lib/chat/device";
import { isCrisis } from "@/lib/chat/topics";
import { closeHeard, dropKept, guestHere, guestOrder, heardHeld, keep, keptFor, markGuest, markHeard, markReviewAsked, readKept, reviewAsked, type Kept } from "@/lib/disciple/keep";
import { ASK_BLANK, ASK_CRISIS, ASK_THANKS, bubblesOf, readAnswer } from "@/lib/disciple/lines";
import type { GuestView, Rest } from "@/lib/disciple/guest";
import { isBlank, isNice } from "@/lib/disciple/question";
import { trackMetaLeadOnce } from "@/lib/metaPixel";
import { BIRTH_FAIL, birthText } from "@/lib/member/birth-form";
import type { MemberBirth } from "@/lib/member/members";
import { peopleRows, readPeople, type PersonRow } from "@/lib/people";
import { AskBubbles } from "./AskBubbles";
import { BirthForm } from "./BirthForm";
import { DealOffer } from "./DealOffer";
import { DiscipleBust } from "./DiscipleFace";
import { DisciplesHeader } from "./DisciplesHeader";
import { PaySheet, type PayOrder } from "@/components/PaySheet";
import { GuestJoin } from "./GuestJoin";
import { GuestPay, GuestPayPop } from "./GuestPay";
import { LoginSheet } from "./LoginSheet";
import { LOGIN_RESULT_TEXT, PAID_ELSEWHERE, takeLoginResult, takePaid, type LoginResult } from "./login-result";
import { PreviewCard } from "./PreviewCard";
import { postJson } from "./post";
import { TalkReview } from "./TalkReview";
import { sendPeople, useMe } from "./use-me";

type NewMsg =
  | { from: "me"; text: string; day?: string }
  /** plain: 지난 대화 · heard: 가입 전에 이미 들은 말풍선 수 · call: 상담 전화 버튼을 붙인다 */
  | { from: "ai"; lines: string[]; streaming?: boolean; plain?: boolean; heard?: number; call?: boolean }
  | { from: "note"; text: string; charge?: boolean };
type Msg = NewMsg & { id: number };
/** load: 읽는 중 · open: 물을 수 있음 · wait: 답을 기다림 */
type Phase = "load" | "open" | "wait";
/**
 * 앞부분만 들은 답. ids: 화면에 있는 질문과 답의 번호(앞부분을 들려주지 못했으면 답은 null) · heard: 들려준 앞부분
 * pay: 가입하지 않은 손님이라 질문 하나의 값을 내면 이어서 듣는다 · paid: 이미 결제했다
 */
type Part = { question: string; ids: [number, number | null]; heard?: string[]; pay?: boolean; paid?: boolean };
/** 답 대신 온 말: 거절(reason)이나 상담 전화 안내(kind), 이미 써 둔 답(answer) */
type Fixed = { ok?: boolean; kind?: string; text?: string; reason?: string; answer?: string; next?: string[]; at?: string; status: number };
type GuestPart = NonNullable<GuestView["part"]>;

const ACCENT = "#C9A35B";
const MAX = 100;
const JOIN_TEXT = "가입하면 나눈 대화를 보관해 줄게. 전에 가입했으면 그대로 이어져.";
const JOIN_REST_TEXT = "지금까지 나눈 이야기를 그대로 보관해 줄게. 남은 답은 복주머니 1개로 이어서 들을 수 있어. 전에 가입했으면 그대로 이어져.";
const JOIN_KEEP_TEXT = "지금까지 나눈 이야기를 그대로 보관해 줄게. 언제든 다시 볼 수 있어. 전에 가입했으면 그대로 이어져.";
/** 앞부분이 다 나오고 결제 팝업이 뜨기까지. 들은 데까지 읽을 시간을 준다 */
const PAY_POP_MS = 1200;
/** 연결이 끊긴 뒤 저장된 답을 찾으러 가는 간격과 횟수(서버가 답을 끝낼 2분까지) */
const RETRY_MS = 3000;
const RETRY_MAX = 42;
/** 가입 전에 듣던 앞부분이나 나머지를 받다가 끊겼을 때 다시 가지러 가는 횟수(여러 번 가도 복주머니는 한 번만 쓴다) */
const PART_TRIES = 4;

/** 답의 마지막 말이 다 나오고 할인 창이 뜨기까지. 마저 읽을 시간을 준다 */
const DEAL_AFTER_MS = 5000;

const rest = (ms: number) => new Promise((ok) => setTimeout(ok, ms));
const dayOf = (at: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", year: "numeric", month: "long", day: "numeric" }).format(new Date(at));

async function getTalk(who: DiscipleId, all = false): Promise<TalkInfo | null> {
  try {
    const res = await fetch(`/api/ask/talk?who=${who}${all ? "&all=1" : ""}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as TalkInfo) : null;
  } catch {
    return null;
  }
}
/** 질문을 보내고, 흘러나오는 답을 들어오는 대로 넘긴다(text: 지금까지 받은 글 전부). 답 대신 온 말이 있으면 그것을 준다. 연결이 끊기면 던진다 */
async function sendQuestion(url: string, body: object, on: { start?: (res: Response) => void; text: (raw: string) => void }): Promise<Fixed | null> {
  const res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  if ((res.headers.get("content-type") ?? "").includes("application/json")) return { ...((await res.json()) as Fixed), status: res.status };
  if (!res.ok || !res.body) throw new Error(String(res.status));
  on.start?.(res);
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  for (let raw = ""; ; ) {
    const { done, value } = await reader.read();
    if (done) return null;
    raw += dec.decode(value, { stream: true });
    on.text(raw);
  }
}

/** 카카오로 넘어가기 전에 맡긴 질문(한 번만 꺼낼 수 있다) */
async function takeDraft(): Promise<DraftInfo> {
  try {
    const res = await fetch("/api/ask/draft", { cache: "no-store" });
    return (await res.json()) as DraftInfo;
  } catch {
    return { draft: null, mine: false };
  }
}
/** 가입하지 않고 이 제자와 나눈 대화와 남은 질문 */
async function getGuest(who: DiscipleId): Promise<GuestInfo | null> {
  try {
    const res = await fetch(`/api/ask/guest?who=${who}`, { cache: "no-store" });
    return res.ok ? ((await res.json()) as GuestInfo) : null;
  } catch {
    return null;
  }
}

/**
 * 제자와의 대화창. 제자마다 따로이고 그 제자와 나눈 말만 보인다.
 * 생일(한 번만) → 질문 → 답 → 이어 묻기.
 * 가입하지 않은 손님(2027-01-02 사용자 결정): 첫 답은 끝까지 무료다(폰마다 한 번). 그다음 질문부터는 앞부분을 먼저 듣고, 질문 하나의 값(990원)을 바로 내면 이어서 듣는다.
 *   답을 들을 때마다 가입을 권한다. 가입하면 그때까지의 대화가 회원의 대화로 남고, 앞부분만 들은 답은 복주머니 1개로 마저 듣는다. 창을 닫으면 대화는 다시 보이지 않는다.
 * 회원은 복주머니를 쓰고, 없으면 채우고 돌아온다.
 * 가입하거나 채우러 다녀와도 생일과 질문은 그대로 있고, 화면을 닫거나 연결이 끊겨도 답은 서버에 남아 다시 보인다.
 * 전체 사주의 결제 직전 화면에서 왔으면 보던 사람의 생일과 질문이 이미 들어 있다(AskOneLink).
 * 다른 화면에 다녀오면 처음부터 다시 읽는다(Fresh로 감싸 쓴다).
 */
export function AskScreen({ id }: { id: DiscipleId }) {
  const d = DISCIPLES[id];
  const { me, failed, load } = useMe();
  const [msgs, setMsgs] = useState<Msg[]>([]);
  /** 끝까지 다 나온 제자의 말(앞 말이 다 나와야 다음 말을 그린다) */
  const [done, setDone] = useState<Set<number>>(() => new Set());
  const [phase, setPhase] = useState<Phase>("load");
  const [birth, setBirth] = useState<MemberBirth | null>(null);
  const [form, setForm] = useState<{ problem: string | null } | null>(null);
  /** 혜안아씨에게 등록해 둔 사람들(생일을 처음 물을 때 골라 쓴다) */
  const [people, setPeople] = useState<PersonRow[]>([]);
  const [chips, setChips] = useState<readonly string[]>(d.examples);
  const [input, setInput] = useState("");
  const [sheet, setSheet] = useState<{ title?: string; notice: string | null; resume?: boolean } | null>(null);
  /** 앞부분만 들은 답. 마저 듣거나 다른 것을 묻겠다고 할 때까지 다음 질문을 받지 않는다 */
  const [part, setPart] = useState<Part | null>(null);
  /** 가입하지 않은 손님이 답을 다 봤다: 가입을 권한다 */
  const [joinHint, setJoinHint] = useState(false);
  /** 질문 하나를 바로 사는 결제창 */
  const [order, setOrder] = useState<PayOrder | null>(null);
  const [paying, setPaying] = useState(false);
  /** 결제 안내 팝업. 질문마다 한 번 뜬다(닫으면 같은 카드가 대화 아래에 남는다) */
  const [payPop, setPayPop] = useState(false);
  const [more, setMore] = useState(false);
  /** 답을 받는 동안의 잔액(끝나면 회원 정보를 다시 읽는다) */
  const [left, setLeft] = useState<number | null>(null);
  /** 연결이 끊겨 저장된 답을 다시 찾는 중(다른 앱에 다녀오면 자주 끊긴다) */
  const [retrying, setRetrying] = useState(false);
  /** 이 화면에서 답을 하나 끝까지 들었다. 여기서 막 가입한 손님의 할인 창은 그 뒤에 띄운다 */
  const [heardAll, setHeardAll] = useState(false);
  /** 첫 상담을 마친 뒤의 후기 칸. writing: 쓰는 중이라 할인 창을 미룬다 */
  const [review, setReview] = useState<null | "show" | "writing">(null);

  const nextId = useRef(1);
  const started = useRef(false);
  /** 가입·충전을 마치고 돌아온 결과(주소에서 한 번만 읽는다). here: 이 화면에서 바로 로그인했다(이메일) */
  const landed = useRef<{ result: LoginResult | null; paid?: boolean; here?: boolean } | null>(null);
  /** 화면에 있는 지난 대화 수(이번에 받은 답까지) */
  const talks = useRef(0);
  /** 화면에 있는 마지막 대화를 물은 시각. 이보다 새 답만 이번 질문의 답으로 본다 */
  const seen = useRef<string | null>(null);
  /** 아직 서버에 저장하지 않은 생일. 질문과 함께 보낸다 */
  const typed = useRef<MemberBirth | null>(null);
  /** 가입하거나 채우러 가기 전에 보내려던 질문(브라우저 저장소를 못 쓸 때를 위해 화면에도 둔다) */
  const asked = useRef("");
  const gone = useRef(false);
  /** 결제 팝업을 이미 띄운 질문의 번호 */
  const popped = useRef<number | null>(null);
  const bottom = useRef<HTMLDivElement>(null);
  /** 새 말이 나올 때 아래로 따라가는가. 손님이 위로 올리면 멈춘다 */
  const follow = useRef(true);

  const push = (m: NewMsg): number => {
    const mid = nextId.current++;
    setMsgs((ms) => [...ms, { ...m, id: mid }]);
    return mid;
  };
  const patch = (mid: number, p: { lines?: string[]; streaming?: boolean; call?: boolean }) => setMsgs((ms) => ms.map((m) => (m.id === mid && m.from === "ai" ? { ...m, ...p } : m)));
  const drop = (...ids: number[]) => setMsgs((ms) => ms.filter((m) => !ids.includes(m.id)));
  const note = (text: string, charge = false) => push({ from: "note", text, charge });
  const say = (line: string, call = false) => push({ from: "ai", lines: [line], call });
  /** 상담 전화 안내와 되묻는 말은 답이 나올 자리에 그대로 보인다(복주머니를 쓰지 않는다) */
  const showFixed = (r: Fixed, answer: number): boolean => {
    if (r.kind !== "crisis" && r.reason !== "blank") return false;
    write("");
    patch(answer, { lines: [r.text ?? ASK_BLANK[id]], streaming: false, call: r.kind === "crisis" });
    setPhase("open");
    return true;
  };
  /** 답을 끝까지 들었다: 맡아 둔 질문을 지우고 이어 물을 말을 꺼낸다 */
  const answered = (next: readonly string[]) => {
    asked.current = "";
    dropKept();
    talks.current++;
    // 권할 말을 못 받았어도 다른 고민의 예시를 꺼내지 않는다(하던 이야기가 끊긴다)
    setChips(next);
    setHeardAll(true);
    trackAskStep("ask_answer");
    void askReview();
  };
  /** 아직 후기를 남기지 않은 회원이면 답 아래에 후기 칸을 보여 준다(폰마다 한 번) */
  const askReview = async () => {
    const store = browserStore();
    if (reviewAsked(store)) return;
    try {
      const { ask: wanted } = (await (await fetch("/api/member/review", { cache: "no-store" })).json()) as { ask?: boolean };
      if (!wanted || gone.current) return;
      markReviewAsked(store);
      setReview("show");
    } catch {
      // 다음 답 뒤에 다시 묻는다
    }
  };
  /** 보내기를 누른 질문을 답을 다 받을 때까지 맡아 둔다(가입하거나 채우러 다녀오고, 답이 끊겨도 남게). at: 서버가 받은 시각 */
  const hold = (question: string, at?: string) => {
    asked.current = question;
    keep({ question: { who: id, text: question, sent: true, at } });
  };
  /** 입력칸에 적은 글. 다른 화면에 다녀와도 남지만, 보내기를 누르기 전이라 저절로 보내지는 않는다 */
  const write = (text: string) => {
    asked.current = "";
    setInput(text);
    keep({ question: text.trim() ? { who: id, text } : null });
  };

  /** 지난 대화 → 화면의 말. 날이 바뀔 때마다 날짜를 적는다 */
  const pastMsgs = (list: TalkView[]): Msg[] =>
    list.flatMap((t, i): Msg[] => {
      const day = dayOf(t.at);
      return [
        { id: nextId.current++, from: "me", text: t.question, day: i && dayOf(list[i - 1].at) === day ? undefined : day },
        { id: nextId.current++, from: "ai", lines: bubblesOf(t.answer), plain: true },
      ];
    });

  const scrollDown = useCallback((smooth = true) => {
    if (follow.current) bottom.current?.scrollIntoView({ behavior: smooth ? "smooth" : "instant", block: "end" });
  }, []);

  function openSheet(notice: string | null = null, more: { title?: string; resume?: boolean } = {}) {
    trackAskStep("join_view");
    setSheet({ notice, ...more });
  }

  /**
   * 들어오거나 가입·충전을 마치고 돌아왔을 때: 회원 정보와 지난 대화를 읽고, 보내려던 질문이 있으면 이어 간다.
   * waited: 답을 기다리다 다시 부를 때, 기다리기 전의 마지막 대화를 물은 시각
   */
  async function enter(waited?: string | null) {
    landed.current ??= { result: takeLoginResult(), paid: takePaid() };
    const info = await load();
    if (!info || gone.current) return;
    // 지난 대화와 맡긴 질문을 다 읽을 때까지 누를 것을 보이지 않는다
    setPhase("load");
    const { result, paid, here } = landed.current;
    landed.current = { result: null };
    const { member } = info;
    const joined = Boolean(member) && (result === "new" || result === "ok");
    const kept = readKept();
    const mine = kept.question?.who === id ? kept.question : null;
    /** 조금 전에 앞부분만 들은 폰(다른 것을 묻겠다고 하지 않았다) */
    const hearing = heardHeld(browserStore());
    // 회원: 이미 로그인해 둔 브라우저로 돌아온 손님(again)도 맡긴 질문을 꺼내고, 앞부분만 듣거나 듣다가 나간 폰이면 그 답을 찾아본다
    // 가입하지 않은 손님: 이 창에서 나누던 대화만 찾는다(창을 닫으면 다시 보이지 않는다)
    const seek = member ? Boolean(result) || hearing || Boolean(mine?.sent) : guestHere() || Boolean(result);
    const [guest, drafted, talk] = await Promise.all([seek ? getGuest(id) : null, member && result ? takeDraft() : null, member ? getTalk(id) : null]);
    if (gone.current) return;
    if (!member) return enterGuest(info.open, { result, paid }, kept, guest);
    const waitingPart = guest?.view?.part;
    /** 가입하기 전에 묻던 것. 없으면 카카오로 넘어가기 전에 맡긴 질문 */
    const held = waitingPart && guest?.view ? { draft: { who: id, birth: guest.view.birth, question: waitingPart.question }, mine: guest.mine, heard: waitingPart.heard } : drafted && { ...drafted, heard: undefined };
    const list = talk?.talks ?? [];
    const last = list.at(-1);
    talks.current = list.length;
    seen.current = last?.paid ?? null;

    // 떠나 있는 동안 답이 끝난 질문은 입력칸에 다시 넣지 않는다(모르고 또 보내면 복주머니가 또 나간다). 마저 듣다가 나간 답도 그렇다
    if (mine && (list.some((t) => t.paid === mine.at) || (last?.question === mine.text && (waited !== undefined ? last.paid !== waited : hearing && !held?.draft)))) {
      asked.current = "";
      kept.question = null;
      keep({ question: null });
    }
    /** 이 제자에게 가입 전에 들은 앞부분. 여기서 바로 로그인했으면 그것이 화면에 있을 때만, 그냥 다시 들어왔으면 그 뒤에 다른 것을 묻지 않았을 때만 */
    const heard = held?.draft?.who === id && (here ? part : result || hearing || held.draft.question === mine?.text) ? held.heard : undefined;
    // 여기서 바로 로그인했으면 화면에 있는 질문이 맞다(전에 카카오를 누르며 맡긴 것은 버린다). 다른 제자에게 들은 앞부분도 여기서는 쓰지 않는다
    const draft = heard || (!here && !held?.heard) ? held?.draft : null;
    /** 이 브라우저에서 쓰고 떠난 질문만 저절로 보낸다. 주소로 이어받은 것은 남이 쓴 글일 수도 있어 손님이 보고 누른다 */
    const own = here || Boolean(draft && held?.mine);
    typed.current = (own || !member?.birth ? draft?.birth : null) ?? kept.birth;
    const known = typed.current ?? member?.birth ?? null;
    const wish = draft?.who === id ? { text: draft.question, sent: true } : (keptFor(kept, id) ?? { text: asked.current, sent: true });
    const question = wish.text;
    /** 전체 사주에서 들고 온 질문 */
    const carried = "who" in wish && wish.who === null;
    if (wish.sent) asked.current = question;
    setBirth(known);
    setForm(null);
    setPeople(peopleRows(readPeople(browserStore()), member));
    setMsgs(pastMsgs(list));
    setPart(null);
    setJoinHint(false);
    setMore(talk?.more ?? false);
    // 다른 사람의 생일을 들고 왔으면 앞사람과 하던 이야기의 버튼은 보이지 않는다
    const other = Boolean(typed.current && member?.birth && birthText(typed.current) !== birthText(member.birth));
    setChips(!other && last?.next.length ? last.next : d.examples);
    // 처음 온 손님에게는 맨 위의 그림부터 보인다. 나눈 대화나 보내려던 질문이 있으면 그 자리로 내려간다
    follow.current = Boolean(list.length || question || paid);
    requestAnimationFrame(() => scrollDown(false));

    if (member && !talk) note("지난 대화를 불러오지 못했어. 새로 묻는 건 할 수 있어.");
    if (talk?.state === "returned" || (waited !== undefined && talk?.state === "none" && seen.current === waited)) {
      note(`아까 답이 끊겼더라. 복주머니는 돌려놨어.${question ? " 질문은 아래에 그대로 있어." : ""}`);
      void load();
    }
    if (!info.open) return setPhase("open");
    if (talk?.state === "pending") return void waitForAnswer();
    if (heard) {
      const p: Part = { question, heard, ids: [push({ from: "me", text: question }), push({ from: "ai", lines: heard, heard: heard.length })] };
      setPart(p);
      // 다른 브라우저에서 이어받은 답도 충전하러 다녀와서 다시 찾을 수 있게
      if (!heardHeld(browserStore())) markHeard(browserStore());
      if (joined && own) return void hearRest(p);
    } else if (joined && own && known && question && wish.sent) return void ask(question);
    else if (carried && known) note(`아씨에게 물은 질문을 아래에 넣어 뒀어. ${question.length > MAX ? `한 번에 ${MAX}자까지 물을 수 있으니 조금 줄여서 보내 줘.` : "보내기를 누르면 답해 줄게."}`);
    else if (member && result && known && question) note("아까 쓴 질문을 아래에 넣어 뒀어. 보내기를 누르면 바로 답해 줄게.");
    if (member && paid) note(`복주머니를 채웠어. 지금 ${member.balance}개야.${heard ? " 아래를 누르면 마저 들려줄게." : question ? " 아까 쓴 질문은 아래에 그대로 있어." : ""}`);
    if (!heard) {
      if (question) setInput(question);
      if (!known) say(d.hello.first);
      else if (!question && !paid) say(list.length ? d.hello.again : d.hello.ask);
    }
    setPhase("open");
  }

  /** 가입하지 않은 손님: 이 창에서 나누던 대화를 다시 보여 주고, 결제하고 돌아왔으면 답을 들려준다 */
  async function enterGuest(open: boolean, back: { result: LoginResult | null; paid?: boolean }, kept: Kept, guest: GuestInfo | null) {
    const view = guest?.view ?? null;
    const list = view?.turns ?? [];
    const last = list.at(-1);
    const p = view?.part ?? null;
    talks.current = list.length;
    seen.current = last?.at ?? null;
    typed.current = kept.birth ?? view?.birth ?? null;
    const known = typed.current;
    // 답을 들었거나 답이 남아 있는 질문은 입력칸에 다시 넣지 않는다
    const wish = p || (last && kept.question?.text === last.question) ? null : keptFor(kept, id);
    const question = wish?.text ?? "";
    asked.current = wish?.sent ? question : "";
    setBirth(known);
    setForm(null);
    setPeople(peopleRows(readPeople(browserStore()), null));
    setMsgs(pastMsgs(list.map((t) => ({ ...t, paid: t.at }))));
    setPart(null);
    setMore(false);
    setJoinHint(Boolean(last) && !p);
    setChips(last?.next.length ? last.next : d.examples);
    follow.current = Boolean(list.length || question || p);
    requestAnimationFrame(() => scrollDown(false));
    if (!open) return setPhase("open");
    if (p?.state === "writing") return void waitForGuest(p.question);
    if (p) {
      const part: Part = { question: p.question, heard: p.heard, pay: true, paid: p.state === "paid", ids: [push({ from: "me", text: p.question }), p.heard ? push({ from: "ai", lines: p.heard, heard: p.heard.length }) : null] };
      setPart(part);
      if (part.paid) return void deliver(part);
    } else {
      if (question) setInput(question);
      if (!known) say(d.hello.first);
      else if (!question) say(list.length ? d.hello.again : d.hello.ask);
    }
    setPhase("open");
    if (back.paid) openSheet(PAID_ELSEWHERE.sub, { title: PAID_ELSEWHERE.title });
    else if (back.result && LOGIN_RESULT_TEXT[back.result]) openSheet(LOGIN_RESULT_TEXT[back.result], { resume: back.result === "again" });
  }

  /** 다른 창이나 조금 전 화면에서 보낸 질문에 아직 답하는 중 */
  async function waitForAnswer() {
    setPhase("wait");
    note("아까 보낸 질문에 답하는 중이야. 끝나면 이어서 물을 수 있어.");
    push({ from: "ai", lines: [], streaming: true });
    for (let i = 0; i < RETRY_MAX && !gone.current; i++) {
      await rest(RETRY_MS);
      const t = await getTalk(id);
      if (t && t.state !== "pending") break;
    }
    if (!gone.current) void enter(seen.current);
  }

  /** 질문을 보내고 답을 받는다. 가입과 생일은 이미 마친 상태다 */
  async function ask(question: string) {
    setPhase("wait");
    setInput("");
    setSheet(null);
    hold(question);
    follow.current = true;
    const mine = push({ from: "me", text: question });
    const answer = push({ from: "ai", lines: [], streaming: true });
    /** 보내지 못했다: 질문을 입력칸으로 돌려놓는다 */
    const undo = () => {
      drop(mine, answer);
      setInput(question);
      setPhase("open");
    };
    let raw = "";
    /** 서버가 질문을 받은 시각. 없으면 아직 받지 않았거나 답을 못 들었다 */
    let accepted = null as string | null;
    try {
      // 등록한 사람을 회원 정보로 옮기는 중이면 그것부터 마친다(서버는 한 회원의 일을 한 번에 하나만 한다. 막 가입한 손님의 첫 질문이 여기 걸린다)
      await sendPeople();
      const fixed = await sendQuestion("/api/ask", { who: id, question, ...(typed.current ? { birth: typed.current } : {}) }, {
        start: (res) => {
          accepted = seen.current = res.headers.get("x-ask-at") ?? "";
          typed.current = null;
          keep({ birth: null });
          hold(question, accepted);
          setLeft(Number(res.headers.get("x-pouch-left")));
        },
        text: (t) => patch(answer, { lines: readAnswer((raw = t)).bubbles }),
      });
      if (fixed) {
        if (showFixed(fixed, answer)) return;
        undo();
        return void refused(question, fixed.reason ?? "", fixed.status);
      }
    } catch {
      // 연결이 끊겼다: 아래에서 저장된 답을 찾는다
    }
    if (gone.current) return;
    let r = readAnswer(raw);
    let problem = "답이 끊겼어. 복주머니는 돌려놨어. 한 번만 다시 보내 줘.";
    if (!r.ended) {
      setRetrying(true);
      const saved = await findAnswer(question, accepted);
      if (gone.current) return;
      setRetrying(false);
      if (saved === null && accepted === null) {
        undo();
        return void note("질문이 가지 않았어. 다시 보내 줘.");
      }
      if (saved && saved !== "lost") {
        seen.current = saved.paid;
        typed.current = null;
      }
      if (saved === "lost") problem = "연결이 자꾸 끊겨. 조금 뒤에 다시 들어와 봐. 답이 나왔으면 여기에 남아 있고, 못 나왔으면 복주머니를 돌려놓을게.";
      r = saved && saved !== "lost" ? { ...r, bubbles: bubblesOf(saved.answer), next: saved.next, failed: false, free: false } : { ...r, failed: true };
    }
    if (r.bubbles.length) patch(answer, { lines: r.bubbles, streaming: false, call: r.free });
    else drop(answer);
    if (r.failed) {
      note(problem);
      setInput(question);
    } else if (r.free) {
      write("");
      setHeardAll(false);
      note("이 답에는 복주머니를 받지 않았어.");
    } else answered(r.next);
    setPhase("open");
    if (await load()) setLeft(null);
  }

  /** 가입하지 않고 묻는다. 첫 답은 끝까지 듣고, 그다음부터는 앞부분을 먼저 듣고 결제하거나 가입해서 이어 듣는다 */
  async function askGuest(question: string) {
    setPhase("wait");
    setInput("");
    setJoinHint(false);
    markGuest();
    const mine = push({ from: "me", text: question });
    const answer = push({ from: "ai", lines: [], streaming: true });
    let raw = "";
    let fixed = null as Fixed | null;
    try {
      fixed = await sendQuestion("/api/ask/guest", { who: id, question, birth: typed.current }, { text: (t) => patch(answer, { lines: readAnswer((raw = t)).bubbles }) });
    } catch {
      // 연결이 끊겼다: 아래에서 서버가 쓴 답을 다시 찾는다
    }
    if (gone.current || (fixed && showFixed(fixed, answer))) return;
    /** 앞부분을 들려줬거나(heard) 못 들려준 질문을 결제하면 이어서 듣게 둔다 */
    const wait = (heard?: string[]) => {
      if (heard) {
        patch(answer, { lines: heard, streaming: false });
        markHeard(browserStore());
        asked.current = "";
        keep({ question: null });
      } else drop(answer);
      setPart({ question, heard, pay: true, ids: [mine, heard ? answer : null] });
      setPhase("open");
    };
    if (fixed) {
      if (fixed.reason === "pay") return wait();
      drop(mine, answer);
      setInput(question);
      setPhase("open");
      return void refused(question, fixed.reason ?? "", fixed.status);
    }
    let r: { bubbles: string[]; next: string[]; more: boolean; free: boolean; failed: boolean; ended: boolean } = readAnswer(raw);
    if (!r.ended) {
      setRetrying(true);
      const found = await findGuest(question);
      if (gone.current) return;
      setRetrying(false);
      if (found?.part) return wait(found.part.heard);
      r = found?.turn ? { ...r, bubbles: bubblesOf(found.turn.answer), next: found.turn.next } : { ...r, failed: true };
    }
    if (r.more) return wait(r.bubbles);
    if (r.bubbles.length) patch(answer, { lines: r.bubbles, streaming: false, call: r.free });
    else drop(answer);
    if (r.failed) {
      note("답이 끊겼어. 한 번만 다시 보내 줘.");
      setInput(question);
    } else if (r.free) {
      write("");
      setHeardAll(false);
    } else {
      answered(r.next);
      setJoinHint(true);
    }
    setPhase("open");
    void load();
  }

  /** 끊긴 답을 서버가 다 쓸 때까지 찾는다. turn: 끝까지 쓴 답 · part: 앞부분만 쓴 답. 답이 못 됐거나 질문이 가지 않았으면 null */
  async function findGuest(question: string): Promise<{ turn?: GuestView["turns"][number]; part?: GuestPart } | null> {
    for (let i = 0; i < RETRY_MAX && !gone.current; i++) {
      await rest(i ? RETRY_MS : 800);
      const g = await getGuest(id);
      if (!g) continue;
      const turn = g.view?.turns.at(-1);
      if (turn?.question === question && turn.at !== seen.current) {
        seen.current = turn.at;
        return { turn };
      }
      const p = g.view?.part;
      if (p?.question !== question) return null;
      if (p.state !== "writing") return { part: p };
    }
    return null;
  }

  /** 다시 들어왔는데 아직 답을 쓰는 중 */
  async function waitForGuest(question: string) {
    setPhase("wait");
    push({ from: "me", text: question });
    push({ from: "ai", lines: [], streaming: true });
    await findGuest(question);
    if (!gone.current) void enter();
  }

  /** 질문 하나를 바로 사는 결제창을 연다. 이미 결제했으면 답을 듣는다 */
  async function pay() {
    if (!part || paying) return;
    if (part.paid) return void deliver(part);
    setPaying(true);
    const r = await postJson<PayOrder>("/api/ask/guest/order", { who: id });
    if (gone.current) return;
    setPaying(false);
    if (r.ok && r.orderId && r.amount && r.orderName && r.clientKey) return setOrder({ orderId: r.orderId, amount: r.amount, orderName: r.orderName, clientKey: r.clientKey });
    if (r.reason === "paid") return void deliver({ ...part, paid: true });
    if (r.reason === "gone") {
      const { question } = part;
      setPart(null);
      setInput(question);
      return void note("시간이 지나서 이 질문이 지워졌어. 한 번만 다시 보내 줘.");
    }
    note(r.reason === "busy" ? "너무 자주 눌렀어. 1분 뒤에 다시 눌러 줘." : "결제창을 열지 못했어. 조금 뒤에 다시 눌러 줘.");
  }

  /** 결제 카드와 팝업의 두 버튼 */
  function payNow() {
    setPayPop(false);
    void pay();
  }
  function keepTalk() {
    setPayPop(false);
    openSheet();
  }

  /** 결제한 질문의 답을 듣는다. 써 둔 답이면 바로 나오고, 아니면 지금 쓴다. 만들지 못하면 서버가 바로 결제를 취소한다 */
  async function deliver(p: Part) {
    setPhase("wait");
    setPart(null);
    follow.current = true;
    const answer = p.ids[1] ?? push({ from: "ai", lines: [], streaming: true });
    if (p.ids[1] !== null) {
      // 나머지가 다 나올 때까지 다음 말을 그리지 않는다
      setDone((s) => new Set([...s].filter((x) => x !== answer)));
      patch(answer, { streaming: true });
    }
    let raw = "";
    let fixed = null as Fixed | null;
    let cut = false;
    for (let i = 0; i < PART_TRIES && !gone.current; i++) {
      raw = "";
      cut = false;
      try {
        fixed = await sendQuestion("/api/ask/guest/answer", { who: id, orderId: guestOrder() }, { text: (t) => patch(answer, { lines: readAnswer((raw = t)).bubbles }) });
      } catch {
        fixed = null;
        cut = true;
      }
      if (fixed?.reason !== "busy") break;
      await rest(RETRY_MS);
    }
    if (gone.current) return;
    const r = readAnswer(raw);
    let told = fixed?.ok && fixed.answer ? { lines: bubblesOf(fixed.answer), next: fixed.next ?? [] } : !fixed && r.ended && !r.failed && !r.free ? { lines: r.bubbles, next: r.next } : null;
    if (!told && !fixed && !r.ended) {
      // 연결이 끊겼다: 서버는 끝까지 써서 대화에 넣는다
      setRetrying(true);
      const found = await findGuest(p.question);
      if (gone.current) return;
      setRetrying(false);
      if (found?.turn) told = { lines: bubblesOf(found.turn.answer), next: found.turn.next };
      else if (!found) fixed = { status: 0, reason: cut ? "lost" : "refunded" };
    }
    if (told) {
      patch(answer, { lines: told.lines, streaming: false });
      if (fixed?.at) seen.current = fixed.at;
      closeHeard(browserStore());
      answered(told.next);
      setJoinHint(true);
      setPhase("open");
      return void load();
    }
    if (p.heard) patch(answer, { lines: p.heard, streaming: false });
    else if (r.free) patch(answer, { lines: r.bubbles, streaming: false, call: true });
    else drop(answer);
    setPhase("open");
    if (r.free) return void note("이 답에는 돈을 받지 않았어. 결제는 바로 취소했어.");
    if (r.failed || fixed?.reason === "refunded") {
      setInput(p.question);
      return void note("답을 만들지 못해서 결제를 바로 취소했어. 돈은 나가지 않아. 질문은 아래에 넣어 뒀으니 다시 보내 줘.");
    }
    if (fixed?.reason === "gone") {
      setInput(p.question);
      return void note("이 질문의 답이 남아 있지 않아. 결제했다면 15분 안에 저절로 취소돼. 다시 보내 줘.");
    }
    // 결제는 됐고 답은 서버에 있다(아직 쓰는 중이거나 연결이 안 된다). 결제가 확인되지 않았으면 다시 결제할 수 있게 둔다
    setPart({ ...p, ids: [p.ids[0], p.heard ? answer : null], paid: fixed?.reason !== "unpaid" });
    note(fixed?.reason === "unpaid" ? "결제가 아직 확인되지 않았어. 결제했다면 조금 뒤에 아래를 다시 눌러 줘." : "결제는 됐어. 조금 뒤에 아래를 다시 누르면 답을 이어서 보여 줄게.");
  }

  /** 앞부분만 들은 답을 마저 듣는다(복주머니 1개). 서버가 아직 쓰는 중이면 다 쓸 때까지 기다렸다가 준다 */
  async function hearRest(p: Part) {
    const mine = p.ids[0];
    const answer = p.ids[1]!;
    setPhase("wait");
    follow.current = true;
    // 나머지가 다 나올 때까지 다음 말을 그리지 않는다
    setDone((s) => new Set([...s].filter((x) => x !== answer)));
    patch(answer, { streaming: true });
    // 막 가입한 손님이면 등록한 사람을 옮기는 일부터 마친다(ask와 같다)
    await sendPeople();
    let r = await postJson<Rest>("/api/ask/rest", { who: id });
    for (let i = 0; i < PART_TRIES && !r.ok && (!r.reason || r.reason === "busy") && !gone.current; i++) {
      await rest(RETRY_MS);
      r = await postJson<Rest>("/api/ask/rest", { who: id });
    }
    if (gone.current) return;
    if (r.reason === "gone") {
      // 하루가 지났거나 답이 끝맺지 못했다: 같은 질문에 처음부터 답한다
      closeHeard(browserStore());
      setPart(null);
      drop(mine, answer);
      return void ask(p.question);
    }
    patch(answer, { streaming: false, ...(r.answer ? { lines: bubblesOf(r.answer) } : {}) });
    setPhase("open");
    if (!r.answer) return r.reason && r.reason !== "busy" ? void refused(p.question, r.reason, 0, true) : void note("연결이 자꾸 끊겨. 조금 뒤에 아래를 다시 눌러 줘.");
    closeHeard(browserStore());
    setPart(null);
    typed.current = null;
    seen.current = r.at ?? null;
    answered(r.next ?? []);
    setLeft(r.left ?? null);
    if (await load()) setLeft(null);
  }

  /** 앞부분만 듣고 다른 것을 묻는다. 들은 말은 화면에 둔다 */
  function askOther() {
    closeHeard(browserStore());
    setPart(null);
    write("");
  }

  /**
   * 연결이 끊긴 답을 서버에서 다시 찾는다. null: 답이 없다(복주머니는 서버가 돌려줬다) · lost: 끝내 연결하지 못했다.
   * 서버가 받은 시각을 알면 그 질문의 답만, 모르면 같은 질문에 새로 나온 답만 고른다(전에 같은 것을 물었던 답을 새 답처럼 보여 주지 않게)
   */
  async function findAnswer(question: string, accepted: string | null): Promise<TalkView | null | "lost"> {
    for (let i = 0; i < RETRY_MAX && !gone.current; i++) {
      await rest(accepted !== null && !i ? 800 : RETRY_MS);
      const t = await getTalk(id);
      if (!t || t.state === "pending") continue;
      const last = t.talks.at(-1);
      return last && (accepted !== null ? last.paid === accepted : last.question === question && last.paid !== seen.current) ? last : null;
    }
    return "lost";
  }

  /** more: 앞부분만 들은 답을 마저 들으려던 것이다(복주머니가 없다는 말과 채우러 가는 버튼은 아래 카드에 있다) */
  async function refused(question: string, reason: string, status: number, more = false) {
    const info = await load();
    if (reason === "login") {
      hold(question);
      return openSheet("로그인이 풀렸어. 다시 들어오면 이 질문부터 이어 줄게.");
    }
    if (reason === "birth" || reason === "age") return setForm({ problem: BIRTH_FAIL[reason === "age" ? "age" : "invalid"] });
    if (reason === "pouch") {
      hold(question);
      // 여러 번 눌러도 안내는 하나만
      setMsgs((ms) => ms.filter((m) => m.from !== "note" || !m.charge));
      const gift = info?.member?.gift;
      if (gift === "later") return void note("오늘 줄 선물이 다 나갔어. 내일 다시 오면 하나 넣어 줄게. 지금 듣고 싶으면 복주머니를 채워 줘.", !more);
      if (!more) note("복주머니가 없어. 채우고 오면 이 질문에 바로 답해 줄게.", true);
      return;
    }
    if (reason === "off") return;
    if (reason === "tired") return void note("오늘은 답이 자꾸 끊겨서 여기까지만 할게. 내일 다시 물어봐 줘. 복주머니는 그대로 있어.");
    note(status === 409 ? "아직 앞 질문에 답하는 중이야. 끝나면 다시 보내 줘." : status === 429 ? "너무 자주 보냈어. 1분 뒤에 다시 보내 줘." : "잠깐 문제가 생겼어. 조금 뒤에 다시 보내 줘.");
  }

  function send(text: string) {
    const question = text.replace(/\s+/g, " ").trim();
    // 넘치는 글은 말없이 자르지 않는다. 보내기를 막고 글자 수를 빨갛게 보인다
    if (!question || question.length > MAX || !canAsk) return;
    follow.current = true;
    // 후기 칸을 두고 다음 것을 적어 보내면 거둔다
    setReview(null);
    // 힘든 사람과 뜻을 알 수 없는 글은 가입을 권하기 전에 여기서 답한다
    const crisis = isCrisis(question);
    if (crisis || isBlank(question, talks.current > 0)) {
      write("");
      // 상담 전화를 안내한 다음에 할인 창이 뜨지 않게 한다
      if (crisis) setHeardAll(false);
      push({ from: "me", text: question });
      return void say(crisis ? ASK_CRISIS : talks.current > 0 && isNice(question) ? ASK_THANKS[id] : ASK_BLANK[id], crisis);
    }
    trackAskStep("ask_send");
    // 이 제자에게 처음 묻는 사람만. 이어서 묻는 회원은 새 손님이 아니다
    if (!talks.current) trackMetaLeadOnce("제자 상담소");
    if (me?.member) return void ask(question);
    hold(question);
    void askGuest(question);
  }

  /** 카카오로 넘어가기 직전: 생일과 질문을 맡긴다. 생일이 잘못됐으면 입력칸으로 돌아간다. 앞부분을 들은 답은 이미 서버가 맡아 두고 있다 */
  async function beforeKakao(): Promise<boolean> {
    if (!asked.current || part) return true;
    const r = await postJson("/api/ask/draft", { who: id, birth: typed.current, question: asked.current });
    if (r.reason === "invalid" || r.reason === "age") {
      setSheet(null);
      setForm({ problem: BIRTH_FAIL[r.reason] });
    }
    return r.ok === true;
  }

  async function saveBirth(b: MemberBirth): Promise<string | null> {
    // 바꾼 것이 없으면 닫기만 한다(나누던 이야기와 이어 묻기 버튼을 그대로 둔다)
    if (birth && !form?.problem && birthText(b) === birthText(birth)) {
      setForm(null);
      return null;
    }
    if (me?.member) {
      const r = await postJson("/api/member/birth", { birth: b });
      if (!r.ok) return BIRTH_FAIL[r.reason ?? ""] ?? "저장하지 못했어. 조금 뒤에 다시 눌러 줘.";
      typed.current = null;
      keep({ birth: null });
      void load();
    } else {
      typed.current = b;
      keep({ birth: b });
    }
    if (!birth) trackAskStep("ask_birth");
    if (!birth && !input) say(d.hello.ask);
    // 생일을 고치면 앞에서 나눈 말을 이어 볼 수 없다. '그 이야기 들려 줘' 버튼도 거둔다
    setChips(d.examples);
    setBirth(b);
    setForm(null);
    // 다음 할 일(질문 칸)이 보이게 내려간다
    follow.current = true;
    return null;
  }

  async function showAll() {
    const t = await getTalk(id, true);
    if (!t) return;
    const older = pastMsgs(t.talks.slice(0, Math.max(0, t.talks.length - talks.current)));
    talks.current = t.talks.length;
    const before = document.documentElement.scrollHeight;
    // 위에 붙이는 만큼 화면을 내려, 보던 자리를 지킨다
    flushSync(() => {
      setMsgs((ms) => [...older, ...ms]);
      setMore(false);
    });
    window.scrollBy(0, document.documentElement.scrollHeight - before);
  }

  useEffect(() => {
    gone.current = false;
    if (!started.current) {
      started.current = true;
      queueMicrotask(() => void enter());
    }
    let last = window.scrollY;
    const onScroll = () => {
      const y = window.scrollY;
      if ((bottom.current?.getBoundingClientRect().bottom ?? 0) < window.innerHeight + 80) follow.current = true;
      else if (y < last - 4) follow.current = false;
      last = y;
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      gone.current = true;
      window.removeEventListener("scroll", onScroll);
    };
    // 들어올 때 한 번만 읽는다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 그릴 말: 아직 다 나오지 않은 제자의 말까지(그 뒤 말은 기다린다)
  const waiting = msgs.findIndex((m) => m.from === "ai" && !m.plain && !done.has(m.id));
  const visible = waiting < 0 ? msgs : msgs.slice(0, waiting + 1);
  const ready = phase === "open" && waiting < 0 && Boolean(me?.open);
  const asking = ready && !part && (!birth || form !== null);
  const canAsk = ready && !part && !asking;
  /** 가입하지 않아도 이번 답은 끝까지 무료다(폰마다 한 번) */
  const freeAsk = Boolean(me?.preview);

  useEffect(() => {
    scrollDown();
  }, [msgs, done, canAsk, asking, part, review, scrollDown]);

  // 앞부분이 다 나오면 결제 팝업을 띄운다. 가입 창이나 결제창이 열려 있으면 닫힌 다음에
  const toPay = part?.pay && !part.paid && ready && !sheet && !order ? part.ids[0] : null;
  useEffect(() => {
    if (toPay === null || popped.current === toPay) return;
    const t = setTimeout(() => {
      popped.current = toPay;
      setPayPop(true);
    }, PAY_POP_MS);
    return () => clearTimeout(t);
  }, [toPay]);

  const balance = left ?? me?.member?.balance;
  const card = "rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4";
  const payLook = { heard: Boolean(part?.heard), paid: Boolean(part?.paid), accent: ACCENT, busy: paying };

  return (
    <main className="mx-auto min-h-dvh max-w-[375px] bg-[#2B1E3F] pb-8 text-[#F7EFDC]" style={{ overflowAnchor: "none" }} data-testid="ask" data-who={id}>
      <DisciplesHeader title={d.name} balance={balance} />
      <DiscipleBust id={id} />

      <div className="space-y-3 px-4">
        {more ? (
          <button type="button" onClick={() => void showAll()} disabled={phase === "wait"} className="mx-auto block rounded-full border border-white/20 px-3.5 py-1.5 text-[12.5px] text-white/70 disabled:opacity-40">
            이전 대화 더 보기
          </button>
        ) : null}

        <div className="space-y-3" role="log" aria-live="polite">
          {visible.map((m) =>
            m.from === "ai" ? (
              <div key={m.id}>
                <AskBubbles who={id} lines={m.lines} streaming={m.streaming} plain={m.plain} heard={m.heard} onGrow={scrollDown} onDone={() => setDone((s) => new Set(s).add(m.id))} />
                {m.call && done.has(m.id) ? (
                  <a href="tel:109" className="pressable mt-2 ml-[42px] inline-block rounded-xl bg-[#F7EFDC] px-4 py-2.5 text-[14px] font-semibold text-[#2B1E3F]">
                    109에 전화하기
                  </a>
                ) : null}
              </div>
            ) : m.from === "me" ? (
              <div key={m.id}>
                {m.day ? <p className="py-1 text-center text-[11.5px] text-white/45">{m.day}</p> : null}
                <div className="flex justify-end">
                  <p className="max-w-[78%] rounded-2xl rounded-tr-sm px-3.5 py-2.5 text-[14.5px] leading-relaxed break-keep [overflow-wrap:anywhere] text-[#2B1E3F]" style={{ background: ACCENT }}>
                    {m.text}
                  </p>
                </div>
              </div>
            ) : (
              <div key={m.id} className="rounded-xl bg-white/8 px-3.5 py-3 text-center text-[13.5px] leading-relaxed break-keep" role="status">
                {m.text}
                {m.charge ? (
                  <Link href={`/pouch?back=/ask/${id}`} className="pressable mt-2.5 block rounded-xl py-3 text-[14.5px] font-semibold text-[#2B1E3F]" style={{ background: ACCENT }} data-testid="ask-charge">
                    복주머니 채우기
                  </Link>
                ) : null}
              </div>
            ),
          )}
          {!me && !failed ? <AskBubbles who={id} lines={[]} streaming /> : null}
          {retrying ? (
            <p className="text-center text-[12.5px] text-white/60" role="status">
              연결이 끊겨서 답을 다시 불러오는 중이야
            </p>
          ) : null}
        </div>

        {failed && !me ? (
          <section className={card}>
            <p className="text-[14px]">불러오지 못했어.</p>
            <button type="button" onClick={() => void enter()} className="mt-3 rounded-xl border border-white/25 px-4 py-2 text-[13.5px]">
              다시 불러오기
            </button>
          </section>
        ) : null}

        {me && !me.open ? (
          <section className={card}>
            <p className="text-[14.5px] leading-relaxed">지금은 제자 상담소를 잠깐 쉬고 있어. {me.member ? "가지고 있는 복주머니와 지난 대화는 그대로야." : "조금 뒤에 다시 와 줘."}</p>
          </section>
        ) : null}

        {part && ready && part.pay ? (
          <GuestPay {...payLook} onPay={payNow} onLogin={keepTalk} onOther={askOther} />
        ) : part && ready ? (
          <PreviewCard balance={balance ?? 0} accent={ACCENT} charge={`/pouch?back=/ask/${id}`} onMore={() => void hearRest(part)} onOther={askOther} />
        ) : null}

        {asking && !birth && people.length ? (
          <section className={card} data-testid="ask-people">
            <p className="text-[14px]">등록해 둔 사주로 물어볼래?</p>
            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {people.map((p) => (
                <button key={p.id} type="button" onClick={() => void saveBirth(p.birth).then((problem) => problem && setForm({ problem }))} className="pressable rounded-2xl border border-[#C9A35B]/55 px-3 py-2 text-left text-[13.5px]">
                  <b className="font-semibold">{p.name}</b>
                  <span className="block text-[11.5px] text-white/60">{birthText(p.birth)}</span>
                </button>
              ))}
            </div>
          </section>
        ) : null}
        {asking ? (
          <BirthForm key={form?.problem ?? "birth"} initial={birth} accent={ACCENT} problem={form?.problem} onSubmit={saveBirth} />
        ) : null}

        {joinHint && canAsk && !me?.member ? <GuestJoin accent={ACCENT} onJoin={() => openSheet()} /> : null}
        {review && canAsk ? <TalkReview who={id} accent={ACCENT} onWriting={(on) => setReview(on ? "writing" : "show")} onClose={() => setReview(null)} /> : null}

        {canAsk ? (
          <div className="space-y-2.5 pt-1" data-testid="ask-composer">
            <div className="flex flex-wrap gap-1.5">
              {chips.map((q) => (
                <button key={q} type="button" onClick={() => send(q)} className="pressable rounded-2xl border border-[#C9A35B]/55 px-3 py-2 text-left text-[13.5px] text-[#F7EFDC]">
                  {q}
                </button>
              ))}
            </div>
            <div className="flex items-end gap-2">
              <textarea
                value={input}
                onChange={(e) => write(e.target.value)}
                maxLength={MAX}
                rows={2}
                placeholder="직접 물어봐도 돼 (100자)"
                aria-label={`${d.name}에게 묻기`}
                className="min-h-[60px] flex-1 resize-none rounded-xl border border-white/20 bg-white/5 px-3 py-2 text-[16px] leading-snug text-white outline-none placeholder:text-white/40 focus:border-[#C9A35B]"
              />
              <button type="button" onClick={() => send(input)} disabled={!input.trim() || input.length > MAX} className="pressable h-[60px] shrink-0 rounded-xl px-4 text-[14.5px] font-semibold text-[#2B1E3F] disabled:opacity-40" style={{ background: ACCENT }}>
                보내기
              </button>
            </div>
            <div className="flex justify-between gap-3 text-[11.5px] text-white/50">
              {balance === undefined ? (
                <span>{freeAsk ? "첫 답은 가입하지 않아도 끝까지 무료야." : `가입하지 않으면 질문 하나에 ${QUESTION_WON}이야.`}</span>
              ) : balance > 0 ? (
                <span>질문 하나에 복주머니 1개 · {QUESTION_WON}</span>
              ) : (
                <span>
                  복주머니가 없어.{" "}
                  <Link href={`/pouch?back=/ask/${id}`} className="text-[#E9D08A] underline underline-offset-2">
                    채우기
                  </Link>
                </span>
              )}
              <span className={`shrink-0 ${input.length > MAX ? "font-semibold text-[#FF8A7A]" : ""}`}>
                {input.length}/{MAX}
              </span>
            </div>
            {me && !me.member ? (
              <p className="text-[11.5px] leading-relaxed break-keep text-white/50">
                보내면 생일과 질문이 답을 쓰는 AI 회사(미국)로 가. 이름은 보내지 않아.{" "}
                <Link href="/privacy" className="underline underline-offset-2">
                  자세히
                </Link>
              </p>
            ) : null}
            {birth ? (
              <p className="border-t border-white/10 pt-2.5 text-[11.5px] text-white/50">
                {birthText(birth)}{" "}
                <button
                  type="button"
                  onClick={() => {
                    follow.current = true;
                    setForm({ problem: null });
                  }}
                  className="underline underline-offset-2"
                >
                  고치기
                </button>
              </p>
            ) : null}
          </div>
        ) : null}
        <div ref={bottom} />
      </div>

      {sheet && me ? (
        <LoginSheet
          title={sheet.title ?? (sheet.resume ? "거의 다 왔어" : part ? "로그인하고 대화 보관하기" : joinHint ? "가입하면 이 답을 보관해 줄게" : "로그인하고 이어 가기")}
          sub={sheet.notice ?? (part ? JOIN_REST_TEXT : joinHint ? JOIN_KEEP_TEXT : JOIN_TEXT)}
          methods={me}
          back={`/ask/${id}`}
          accent={ACCENT}
          beforeKakao={beforeKakao}
          resume={sheet.resume}
          onDone={() => {
            setSheet(null);
            landed.current = { result: "ok", here: true };
            void enter();
          }}
          onClose={() => setSheet(null)}
        />
      ) : null}
      {payPop && toPay !== null ? <GuestPayPop {...payLook} onPay={payNow} onLogin={keepTalk} onClose={() => setPayPop(false)} /> : null}
      {order ? <PaySheet order={order} accent={ACCENT} retryUrl={`/ask/${id}`} onClose={() => setOrder(null)} /> : null}
      <DealOffer me={me} on={heardAll && canAsk && !sheet && !input.trim() && review !== "writing"} delay={DEAL_AFTER_MS} />
    </main>
  );
}
