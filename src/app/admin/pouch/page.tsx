"use client";

import { useCallback, useEffect, useState } from "react";
import type { PouchOrderRow, PouchRefundResult } from "@/lib/pay/pouch-orders";

/** 후기 관리와 같은 열쇠를 이 탭에만 기억한다(Vercel 환경변수 ADMIN_KEY) */
const KEY_STORAGE = "saju-web:admin-key";
const won = (n: number) => `${n.toLocaleString("ko-KR")}원`;
const when = (iso: string) => new Intl.DateTimeFormat("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(new Date(iso));
const FAIL: Record<string, string> = {
  used: "다 써서 돌려줄 것이 없어요. 그래도 돌려주려면 전액 환불을 눌러 주세요.",
  busy: "이 회원이 답을 받는 중이에요. 조금 뒤에 다시 눌러 주세요.",
  pending: "토스의 답을 못 받았어요. 10분마다 저절로 다시 확인해요.",
  toss: "토스가 취소를 거절했어요. 복주머니는 되돌려 놨어요. 토스 상점관리자에서 확인해 주세요.",
};

/** 복주머니 환불(운영자). 손님은 고객센터 이메일로 신청한다(회원 약관 제7조). 결제한 시각과 금액으로 주문을 찾아 누른다 */
export default function AdminPouchPage() {
  const [key, setKey] = useState("");
  const [input, setInput] = useState("");
  const [orders, setOrders] = useState<PouchOrderRow[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  /** 한 번 더 묻는 중인 환불 */
  const [asking, setAsking] = useState<{ row: PouchOrderRow; full: boolean } | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async (k: string) => {
    const res = await fetch("/api/admin/pouch", { headers: { "x-admin-key": k }, cache: "no-store" }).catch(() => null);
    if (!res?.ok) return setMsg(res?.status === 404 ? "관리 기능이 꺼져 있어요(ADMIN_KEY 없음)." : res?.status === 403 ? "열쇠가 맞지 않아요." : "불러오지 못했어요.");
    setOrders(((await res.json()) as { orders: PouchOrderRow[] }).orders);
    setKey(k);
    try {
      sessionStorage.setItem(KEY_STORAGE, k);
    } catch {
      /* 이 화면에 있는 동안만 기억한다 */
    }
  }, []);

  useEffect(() => {
    queueMicrotask(() => {
      try {
        const k = sessionStorage.getItem(KEY_STORAGE);
        if (k) void load(k);
      } catch {
        /* 열쇠를 다시 넣으면 된다 */
      }
    });
  }, [load]);

  async function refund() {
    if (!asking || busy) return;
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/admin/pouch", { method: "POST", headers: { "content-type": "application/json", "x-admin-key": key }, body: JSON.stringify({ orderId: asking.row.orderId, full: asking.full }) });
      const r = (await res.json()) as PouchRefundResult;
      setMsg(r.ok ? `${won(r.amount)}을 환불했어요.` : (FAIL[r.reason] ?? "환불하지 못했어요. 새로 고친 뒤 다시 해 주세요."));
    } catch {
      setMsg("답을 못 받았어요. 새로 고쳐서 환불됐는지 먼저 봐 주세요.");
    }
    setAsking(null);
    setBusy(false);
    await load(key);
  }

  if (!orders) {
    return (
      <main className="mx-auto max-w-[480px] p-6 text-[#F5F0E8]">
        <h1 className="text-lg font-semibold">복주머니 환불</h1>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            setMsg(null);
            void load(input.trim());
          }}
        >
          <input type="password" value={input} onChange={(e) => setInput(e.target.value)} placeholder="관리 열쇠" aria-label="관리 열쇠" className="flex-1 rounded border border-white/20 bg-black/30 px-3 py-2" />
          <button className="rounded bg-[#C9A35B] px-4 py-2 font-semibold text-[#2B1E3F]">열기</button>
        </form>
        {msg ? <p className="mt-3 text-sm text-red-300">{msg}</p> : null}
      </main>
    );
  }

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
  return (
    <main className="mx-auto max-w-[720px] p-6 text-[#F5F0E8]">
      <h1 className="text-lg font-semibold">복주머니 환불</h1>
      <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">최근 결제 50건이에요. 메일에 적힌 결제 시각과 금액으로 찾아 주세요. 환불하면 안 쓴 복주머니를 거두고 결제를 취소해요.</p>
      {msg ? <p className="mt-3 rounded bg-white/10 px-3 py-2 text-sm" role="status">{msg}</p> : null}
      <ul className="mt-4 space-y-3">
        {orders.map((o) => (
          <li key={o.orderId} className="rounded-xl border border-white/10 bg-white/5 p-4 text-[13.5px]" data-testid="admin-pouch-order">
            <p className="flex flex-wrap items-baseline justify-between gap-x-3">
              <b className="text-[15px]">
                {when(o.at)} · 복주머니 {o.count}개 · {won(o.price)}
              </b>
              <span className="text-white/60">{o.who}</span>
            </p>
            {o.state === "refunded" ? (
              <p className="mt-1 text-white/60">{won(o.amount)} 환불함</p>
            ) : o.state === "refunding" ? (
              <p className="mt-1 text-[#E9D08A]">{won(o.amount)} 환불하는 중(10분마다 저절로 이어서 해요)</p>
            ) : (
              <>
                <p className="mt-1 text-white/70">
                  {o.used}개 썼어요 · 신청 기한 {o.until}
                  {today > o.until ? <span className="text-red-300"> (지남)</span> : null}
                </p>
                {asking?.row.orderId === o.orderId ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2" role="alertdialog" aria-label="환불 확인">
                    <span>{won(asking.full ? o.price : o.amount)}을 정말 환불할까요?</span>
                    <button type="button" onClick={() => void refund()} disabled={busy} className="rounded bg-[#C9A35B] px-3 py-1.5 font-semibold text-[#2B1E3F] disabled:opacity-40">
                      {busy ? "환불하는 중" : "환불하기"}
                    </button>
                    <button type="button" onClick={() => setAsking(null)} disabled={busy} className="rounded border border-white/25 px-3 py-1.5">
                      그만두기
                    </button>
                  </div>
                ) : (
                  <div className="mt-3 flex gap-2">
                    <button type="button" onClick={() => setAsking({ row: o, full: false })} disabled={busy || o.amount <= 0} className="rounded border border-[#C9A35B] px-3 py-1.5 disabled:opacity-40">
                      안 쓴 만큼 {won(o.amount)}
                    </button>
                    <button type="button" onClick={() => setAsking({ row: o, full: true })} disabled={busy} className="rounded border border-white/25 px-3 py-1.5 text-white/75">
                      전액(미성년자 등)
                    </button>
                  </div>
                )}
              </>
            )}
          </li>
        ))}
        {orders.length ? null : <li className="text-white/60">아직 결제가 없어요.</li>}
      </ul>
    </main>
  );
}
