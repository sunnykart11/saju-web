"use client";

import { useCallback, useEffect, useState } from "react";
import { DISCIPLES } from "@/config/disciples";
import type { Review } from "@/lib/reviews";

const KEY_STORAGE = "saju-web:admin-key";

type Budget = {
  date: string;
  spentUsd: number;
  budgetUsd: number;
  budgetFromEnv: boolean;
  percent: number;
  enabled: boolean;
  alerted: { 80: boolean; 100: boolean };
  approxChats: number;
};
/** 본인이 동의한 후기는 쓰자마자 보이고, 숨긴 것만 내려간다(lib/reviews.ts의 visible과 같아야 한다) */
const stateOf = (r: Review) => (r.status === "hidden" ? "숨김" : r.consent ? "노출 중" : "안 보임");

/** 후기 관리: 노출·숨김. 열쇠는 이 탭에만 기억한다(Vercel 환경변수 ADMIN_KEY) */
export default function AdminReviewsPage() {
  const [key, setKey] = useState("");
  const [input, setInput] = useState("");
  const [reviews, setReviews] = useState<Review[] | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  /** 오늘 무료 대화 AI 비용 / 지금 적용된 하루 상한(2026-12-24) */
  const [budget, setBudget] = useState<Budget | null>(null);

  const load = useCallback(async (k: string) => {
    setMsg(null);
    const res = await fetch("/api/admin/reviews", { headers: { "x-admin-key": k } });
    if (res.status === 403 || res.status === 404) {
      setMsg(res.status === 404 ? "관리 기능이 꺼져 있어요(ADMIN_KEY 없음)." : "열쇠가 맞지 않아요.");
      setReviews(null);
      return;
    }
    if (!res.ok) return setMsg("불러오지 못했어요.");
    setReviews(((await res.json()) as { reviews: Review[] }).reviews);
    const b = await fetch("/api/admin/chat-budget", { headers: { "x-admin-key": k } }).catch(() => null);
    setBudget(b?.ok ? ((await b.json()) as Budget) : null);
    try {
      sessionStorage.setItem(KEY_STORAGE, k);
    } catch {
      /* ignore */
    }
    setKey(k);
  }, []);

  useEffect(() => {
    let k: string | null = null;
    try {
      k = sessionStorage.getItem(KEY_STORAGE);
    } catch {
      k = null;
    }
    if (k) queueMicrotask(() => void load(k!));
  }, [load]);

  async function setStatus(orderId: string, status: Review["status"]) {
    const res = await fetch("/api/admin/reviews", { method: "POST", headers: { "content-type": "application/json", "x-admin-key": key }, body: JSON.stringify({ orderId, status }) });
    if (!res.ok) return setMsg(res.status === 409 ? "노출에 동의하지 않은 후기는 노출할 수 없어요." : "바꾸지 못했어요.");
    setReviews((rs) => rs?.map((r) => (r.orderId === orderId ? { ...r, status } : r)) ?? null);
  }

  if (!key) {
    return (
      <main className="mx-auto max-w-[480px] p-6 text-[#F5F0E8]">
        <h1 className="text-lg font-semibold">후기 관리</h1>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            void load(input.trim());
          }}
        >
          <input type="password" value={input} onChange={(e) => setInput(e.target.value)} placeholder="관리 열쇠" className="flex-1 rounded border border-white/20 bg-black/30 px-3 py-2" />
          <button className="rounded bg-[#C9A35B] px-4 py-2 font-semibold text-[#2B1E3F]">열기</button>
        </form>
        {msg ? <p className="mt-3 text-sm text-red-300">{msg}</p> : null}
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-[720px] p-6 text-[#F5F0E8]">
      {budget ? (
        <section className="mb-6 rounded-xl border border-white/15 bg-white/5 p-4 text-[13px]" data-testid="chat-budget">
          <p className="font-semibold">무료 대화 AI 비용 · {budget.date}(한국 시간)</p>
          <p className="mt-1">
            오늘 <b>${budget.spentUsd.toFixed(2)}</b> / 하루 상한 <b>${budget.budgetUsd}</b>{" "}
            <span className={budget.percent >= 100 ? "text-red-300" : budget.percent >= 80 ? "text-[#E9D08A]" : "text-white/60"}>({budget.percent}%)</span> · 대화 약 {budget.approxChats}번
          </p>
          <p className="mt-1 text-[12px] text-white/55">
            상한은 {budget.budgetFromEnv ? "Vercel 환경변수 FREE_CHAT_DAILY_USD 값" : "환경변수가 없어 코드 기본값($10)"}이에요.
            {budget.enabled ? "" : " 지금 무료 대화가 꺼져 있어요(FREE_CHAT=0)."}
            {budget.percent >= 100 ? " 지금 상한에 닿아 무료 대화가 멈춰 있어요(상한을 올리면 바로 다시 열려요)." : ""}
            {budget.alerted[100] ? " 오늘 100% 알림 메일을 보냈어요." : budget.alerted[80] ? " 오늘 80% 알림 메일을 보냈어요." : ""}
          </p>
        </section>
      ) : null}
      <h1 className="text-lg font-semibold">후기 관리 ({reviews?.length ?? 0})</h1>
      <p className="mt-1 text-[12px] leading-relaxed text-white/55">
        본인이 동의한 후기는 쓰자마자 보여요. [숨김]을 누르면 10초 안에 내려가고(이미 열어 둔 화면은 새로 열어야 바뀌어요), 손님이 고쳐 써도 다시 뜨지 않아요. 첫 화면의 후기 줄에는 최근 30개가 한 줄씩, 결제 직전 화면에는 리포트 후기 최근 6개가 나와요.
      </p>
      {msg ? <p className="mt-3 text-sm text-red-300">{msg}</p> : null}
      <ul className="mt-4 space-y-3">
        {(reviews ?? []).map((r) => (
          <li key={r.orderId} className="rounded-xl border border-white/10 bg-white/5 p-4">
            <div className="flex flex-wrap items-center gap-2 text-[12.5px] text-white/60">
              <span className="text-[#C9A35B]">{"★".repeat(r.rating)}</span>
              <span className="text-[#F5F0E8]">{r.who ? `${DISCIPLES[r.who].name} 상담` : r.name}</span>
              <span>{r.createdAt.slice(0, 10)}</span>
              {r.invited ? <span className="rounded bg-white/10 px-1.5">초대 주문</span> : null}
              {!r.consent ? <span className="rounded bg-red-500/20 px-1.5 text-red-200">노출 동의 안 함</span> : null}
              <span className="ml-auto">{stateOf(r)}</span>
            </div>
            <p className="mt-2 text-[14px] leading-relaxed whitespace-pre-wrap">{r.text}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" disabled={!r.consent || r.status !== "hidden"} onClick={() => void setStatus(r.orderId, "approved")} className="rounded bg-[#C9A35B] px-3 py-1 text-[13px] font-semibold text-[#2B1E3F] disabled:opacity-40">
                노출
              </button>
              <button type="button" disabled={r.status === "hidden"} onClick={() => void setStatus(r.orderId, "hidden")} className="rounded border border-white/25 px-3 py-1 text-[13px] disabled:opacity-40">
                숨김
              </button>
            </div>
          </li>
        ))}
      </ul>
    </main>
  );
}
