"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { PaySheet, type PayOrder } from "@/components/PaySheet";
import { DISCIPLE_IDS, DISCIPLES } from "@/config/disciples";
import { DEAL_PACK, DEAL_PERCENT, DEAL_TEXT, POUCH_DEAL, POUCH_PACKS, type PouchPack } from "@/config/pouch";
import { trackAskStep } from "@/lib/analytics-events";
import { safeBack } from "@/lib/member/http";
import { DealClock, useOnSale } from "./DealOffer";
import { DisciplesHeader } from "./DisciplesHeader";
import { LoginPanel } from "./LoginPanel";
import { LOGIN_RESULT_TEXT, PAID_ELSEWHERE, takeLoginResult, takePaid } from "./login-result";
import { useMe } from "./use-me";

const ACCENT = "#C9A35B";
const won = (n: number) => n.toLocaleString("ko-KR");

const FAIL: Record<string, string> = {
  login: "로그인이 풀렸어. 다시 들어와 줘.",
  busy: "너무 자주 눌렀어. 1분 뒤에 다시 해 줘.",
  off: "지금은 충전을 받지 않아.",
  price: "방금 할인이 끝나서 가격이 바뀌었어. 아래에서 다시 봐 줘.",
};

type PackCardProps = { pack: PouchPack; /** 지금 파는 값. 원래 값보다 싸면 원래 값에 줄을 긋는다 */ price: number; on: boolean; /** 이 묶음의 24시간 할인이 끝나는 시각(할인하지 않으면 없음) */ dealEndsAt?: string; onPick: () => void };

/** 복주머니 묶음 하나 */
export function PackCard({ pack: p, price, on, dealEndsAt, onPick }: PackCardProps) {
  const sale = price < p.price;
  return (
    <label className={`pressable block cursor-pointer rounded-2xl border px-4 py-3.5 ${on ? "border-[#E9D08A] bg-[#46365f]" : "border-[rgba(247,239,220,.14)] bg-[#382a50]"}`} data-testid="pouch-pack">
      <span className="flex items-center gap-3">
        <input type="radio" name="pack" className="h-4 w-4 accent-[#E9D08A]" checked={on} onChange={onPick} />
        <span className="min-w-0 flex-1">
          <span className="text-[16px] font-semibold">복주머니 {p.count}개</span>
          <span className="block text-[12.5px] text-white/60">
            {p.note && !sale ? `${p.note} · ` : p.note}
            <span className={sale ? "block" : "whitespace-nowrap"}>1개에 {won(Math.round(price / p.count))}원</span>
          </span>
        </span>
        {sale ? (
          <span className="shrink-0 text-right leading-snug">
            <span className="block text-[13.5px] text-white/55">
              <s>{won(p.price)}원</s> <b className="font-bold text-[#FF6B60]">{DEAL_PERCENT}%</b>
            </span>
            <span className="block text-[16px] font-bold whitespace-nowrap text-[#FF6B60]">기간 한정 {won(price)}원</span>
          </span>
        ) : (
          <span className="text-[16px] font-semibold text-[#E9D08A]">{won(price)}원</span>
        )}
      </span>
      {dealEndsAt ? (
        <span className="mt-2.5 block rounded-lg bg-black/25 py-1.5 text-center text-[13px] text-[#FFC2BA]">
          <DealClock endsAt={dealEndsAt} />
        </span>
      ) : null}
    </label>
  );
}

/**
 * 복주머니 충전: 묶음을 고르고 결제한다. 환불 안내는 화면에 두지 않고 회원 약관 제7조에만 있다(2026-12-31 사용자 결정).
 * 가입 뒤 24시간 동안은 11개 묶음에 할인가와 남은 시간이 보이고, 그 묶음이 골라져 있다(2027-01-01 사용자 결정).
 */
export function PouchScreen() {
  const { me, failed, load } = useMe();
  const [pick, setPick] = useState<PouchPack>(POUCH_PACKS[2]);
  const [order, setOrder] = useState<PayOrder | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resume, setResume] = useState(false);
  const [paid, setPaid] = useState(false);
  /** 충전하고 돌아갈 화면(제자와 이야기하다 왔으면 그 대화창) */
  const [back, setBack] = useState("/pouch");
  const deal = me?.member?.deal;
  const onSale = useOnSale(deal?.endsAt);
  const priceOf = (p: PouchPack) => (onSale && p.id === DEAL_PACK.id ? POUCH_DEAL.price : p.price);

  /** 회원 정보를 읽고, 할인 중이면 그 묶음을 골라 둔다 */
  const open = useCallback(async () => {
    const info = await load();
    if (info?.member?.deal) setPick(DEAL_PACK);
    return info;
  }, [load]);

  useEffect(() => {
    queueMicrotask(() => {
      setBack(safeBack(new URLSearchParams(window.location.search).get("back"), "/pouch"));
      const result = takeLoginResult();
      setResume(result === "again");
      setPaid(takePaid());
      void open().then((info) => {
        if (info?.member) trackAskStep("pouch_view");
        else if (result) setNotice(LOGIN_RESULT_TEXT[result]);
      });
    });
  }, [open]);

  async function pay() {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const res = await fetch("/api/pouch/order", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pack: pick.id, back, shown: priceOf(pick) }) });
      const r = (await res.json()) as Partial<PayOrder> & { ok?: boolean; reason?: string };
      if (r.ok && r.orderId && r.amount && r.orderName && r.clientKey) setOrder({ orderId: r.orderId, amount: r.amount, orderName: r.orderName, clientKey: r.clientKey });
      else {
        setNotice(FAIL[r.reason ?? ""] ?? "결제창을 열지 못했어. 조금 뒤에 다시 눌러 줘.");
        if (r.reason === "login" || r.reason === "price") void load();
      }
    } catch {
      setNotice("결제창을 열지 못했어. 조금 뒤에 다시 눌러 줘.");
    } finally {
      setBusy(false);
    }
  }

  const member = me?.member;
  const card = "rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4";

  return (
    <main className="mx-auto min-h-dvh max-w-[375px] bg-[#2B1E3F] pb-10 text-[#F7EFDC]" data-testid="pouch">
      <DisciplesHeader title="복주머니 충전" balance={member?.balance} back={back === "/pouch" ? "/ask" : back} />
      <div className="space-y-4 px-4">
        {notice ? <p className="rounded-xl bg-white/8 px-3.5 py-3 text-[13.5px] leading-relaxed" role="status">{notice}</p> : null}

        {failed ? (
          <section className={card}>
            <p className="text-[14px]">불러오지 못했어.</p>
            <button type="button" onClick={() => void load()} className="mt-3 rounded-xl border border-white/25 px-4 py-2 text-[13.5px]">
              다시 불러오기
            </button>
          </section>
        ) : !me ? (
          <p className="py-10 text-center text-[13.5px] text-white/60" role="status">불러오는 중</p>
        ) : !me.open ? (
          <section className={card}>
            <p className="text-[14.5px] leading-relaxed">지금은 제자 상담소를 잠깐 쉬고 있어. 가지고 있는 복주머니는 그대로야.</p>
            <Link href="/me" className="mt-3 inline-block text-[13.5px] underline underline-offset-4">내 정보 보기</Link>
          </section>
        ) : !member ? (
          <section className={card}>
            <h2 className="text-[17px] font-semibold">{paid ? PAID_ELSEWHERE.title : "가입하고 복주머니 채우기"}</h2>
            <p className="mt-1 mb-4 text-[13.5px] leading-relaxed text-white/70">{paid ? PAID_ELSEWHERE.sub : `새로 가입하면 ${DEAL_TEXT}. 전에 가입했으면 그대로 이어져.`}</p>
            <LoginPanel
              methods={me}
              back="/pouch"
              accent={ACCENT}
              resume={resume}
              onDone={() => {
                setNotice(null);
                void open();
              }}
            />
          </section>
        ) : (
          <>
            {paid ? (
              <section className={card} data-testid="pouch-paid">
                <p className="text-[16px] font-semibold">결제가 끝났어. 지금 복주머니는 {member.balance}개야.</p>
                <p className="mt-2 mb-2.5 text-[13.5px] text-white/70">누구한테 물어볼래?</p>
                <div className="grid grid-cols-3 gap-2">
                  {DISCIPLE_IDS.map((id) => (
                    <Link key={id} href={`/ask/${id}`} className="pressable rounded-xl border border-[#C9A35B]/60 py-2.5 text-center text-[14px] text-[#E9D08A]">
                      {DISCIPLES[id].name}
                    </Link>
                  ))}
                </div>
              </section>
            ) : null}

            <section>
              <p className="px-1 pb-2 text-[13.5px] text-white/70">질문 하나에 복주머니 1개를 써. 유효기간은 없어.</p>
              <div className="space-y-2" role="radiogroup" aria-label="복주머니 묶음">
                {POUCH_PACKS.map((p) => (
                  <PackCard key={p.id} pack={p} price={priceOf(p)} on={p.id === pick.id} dealEndsAt={p.id === DEAL_PACK.id ? deal?.endsAt : undefined} onPick={() => setPick(p)} />
                ))}
              </div>
            </section>

            <button type="button" onClick={() => void pay()} disabled={busy} className="pressable w-full rounded-xl py-4 text-[16px] font-semibold text-[#2B1E3F] disabled:opacity-50" style={{ background: "linear-gradient(135deg,#E9D08A,#C9A35B)" }} data-testid="pouch-pay">
              {busy ? "여는 중" : `복주머니 ${pick.count}개 · ${won(priceOf(pick))}원 충전하기`}
            </button>
          </>
        )}
      </div>
      {order ? <PaySheet order={order} accent={ACCENT} retryUrl={back === "/pouch" || !back.startsWith("/ask/") ? "/pouch" : `/pouch?back=${back}`} onClose={() => setOrder(null)} /> : null}
    </main>
  );
}
