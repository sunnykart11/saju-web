/**
 * 무료 대화 장면 저장(이 기기 브라우저 저장소, 서버 저장 없음, 7일). 뒤로 가기·새로고침·다시 접속해도 AI를 다시 부르지 않고 같은 대화를 그대로 보여 준다.
 * 같은 사람·같은 고민(생년월일·시간·성별·호칭·분야가 같을 때)만 복원한다.
 */
import type { BirthFormValues, Concern } from "../birth";
import { CHAT_HOLD } from "./lines";

export const CHAT_SNAPSHOT_KEY = "saju-web:chat:v2";
/** 2턴 시절(~2026-12-24) 저장본 키: 모양이 달라 복원하지 않고 지운다 */
const LEGACY_KEY = "saju-web:chat";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;

export type ChatMsg = { id: number; from: "ai" | "me"; text: string };
export type ChatPhase = "ask1" | "ask2" | "hold" | "done";
export type ChatSnapshot = {
  msgs: ChatMsg[];
  phase: ChatPhase;
  examples: string[];
  first: { question: string; answer: string } | null;
  /** 두 번째 질문(답은 결제 후 리포트에서). hold 상태의 '내 풀이 먼저 보기'가 넘긴다. 첫 답을 기다리다 건너뛰면 그때 쓴 질문이 들어간다 */
  question2: string | null;
};
type Record_ = { key: string; savedAt: number; values: BirthFormValues; snapshot: ChatSnapshot };

/** 답 없이 질문만 받아 둔 장면. 저장하지 않고 그때마다 그린다(저장하면 먼저 무료 답을 받은 사람의 대화가 지워진다) */
export const askedScene = (opening: string, question: string): ChatSnapshot => ({
  msgs: [
    { id: 1, from: "ai", text: opening },
    { id: 2, from: "me", text: question },
    { id: 3, from: "ai", text: CHAT_HOLD },
  ],
  phase: "hold",
  examples: [],
  first: null,
  question2: question,
});

type KV = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/** 대화 주인 열쇠: 같은 사람·같은 고민인지 */
export function chatKey(v: Pick<BirthFormValues, "name" | "gender" | "calendar" | "year" | "month" | "day" | "isLeapMonth" | "hour" | "minute" | "timeUnknown"> & { concern: Concern }): string {
  return [v.name.trim(), v.gender, v.calendar, v.year, v.month, v.day, v.isLeapMonth ? 1 : 0, v.timeUnknown ? "-" : `${v.hour}:${v.minute}`, v.concern].join("|");
}

function read(store: KV | null, now: number): Record_ | null {
  try {
    store?.removeItem(LEGACY_KEY);
    const raw = store?.getItem(CHAT_SNAPSHOT_KEY);
    if (!raw) return null;
    const r = JSON.parse(raw) as Record_;
    if (!r?.snapshot || now - r.savedAt > KEEP_MS) {
      store?.removeItem(CHAT_SNAPSHOT_KEY);
      return null;
    }
    return r;
  } catch {
    return null;
  }
}

export function saveChatSnapshot(store: KV | null, values: BirthFormValues, snapshot: ChatSnapshot, now = Date.now()): void {
  try {
    store?.setItem(CHAT_SNAPSHOT_KEY, JSON.stringify({ key: chatKey(values), savedAt: now, values, snapshot } satisfies Record_));
  } catch {
    /* 저장 못 하면 복원만 안 된다 */
  }
}

/** 이 사람·이 고민의 저장된 대화(없으면 null) */
export function loadChatSnapshot(store: KV | null, values: BirthFormValues, now = Date.now()): ChatSnapshot | null {
  const r = read(store, now);
  return r && r.key === chatKey(values) ? r.snapshot : null;
}

/** 다시 접속했을 때: 끝난 대화가 있으면 그 입력값(대화 끝 화면으로 바로 보낸다) */
export function loadFinishedChat(store: KV | null, now = Date.now()): BirthFormValues | null {
  const r = read(store, now);
  return r && (r.snapshot.phase === "done" || r.snapshot.phase === "hold") ? r.values : null;
}
