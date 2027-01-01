"use client";

import { useCallback, useState } from "react";
import type { MeInfo } from "@/app/api/member/me/route";
import { browserStore } from "@/lib/chat/device";
import { markSent, readPeople, type Person } from "@/lib/people";
import { postJson } from "./post";

async function movePeople(): Promise<Person[] | null> {
  const store = browserStore();
  const waiting = readPeople(store).filter((p) => !p.sent);
  if (!waiting.length) return null;
  const r = await postJson<{ people: Person[] }>("/api/member/people", { add: waiting.map(({ id, name, birth, concern, at }) => ({ id, name, birth, concern, at })) });
  if (!r.ok || !r.people) return null;
  markSent(store, waiting, r.people);
  return r.people;
}
let sending: Promise<Person[] | null> | null = null;
/**
 * 이 기기에만 적어 둔 사람(사주 목록)을 회원 정보로 옮긴다. 옮기지 않았으면 null이고, 못 옮긴 것은 다음에 화면을 열 때 다시 한다.
 * 이미 옮기는 중이면 그것이 끝나기를 함께 기다린다
 */
export const sendPeople = (): Promise<Person[] | null> => (sending ??= movePeople().finally(() => (sending = null)));

/**
 * 지금 로그인한 회원 정보. load()를 불러야 읽는다(처음 한 번, 로그인·충전 뒤에 다시).
 * shop: 24시간 할인을 보여 주는 화면인가(첫 화면·내 정보·충전·대화창). 할인이 열린 적 없는 회원이면 서버가 이때부터 연다.
 * 할인을 보여 주지 않는 화면(결제 직전 화면)은 false로 불러, 손님이 보지도 못한 채 시간이 흐르지 않게 한다
 */
export function useMe(withLog = false, shop = true) {
  const [me, setMe] = useState<MeInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const load = useCallback(async (): Promise<MeInfo | null> => {
    try {
      const query = [shop ? "deal=1" : "", withLog ? "log=1" : ""].filter(Boolean).join("&");
      const res = await fetch(`/api/member/me${query ? `?${query}` : ""}`, { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const info = (await res.json()) as MeInfo;
      const deal = info.member?.deal;
      if (deal) deal.endsAt = new Date(Date.now() + deal.left).toISOString();
      setMe(info);
      setFailed(false);
      if (info.member) void sendPeople().then((people) => people && setMe((m) => (m?.member ? { ...m, member: { ...m.member, people } } : m)));
      return info;
    } catch {
      setFailed(true);
      return null;
    }
  }, [withLog, shop]);
  return { me, failed, load };
}
