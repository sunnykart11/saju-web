"use client";

import { useEffect, useState } from "react";

const LIMITS = { nameMax: 12, textMin: 10, textMax: 300 };

/**
 * 리포트 화면 맨 아래 '후기 남기기'(발송이 끝난 주문만). 주문 1건에 1개, 다시 쓰면 고쳐지고 다시 확인을 거친다.
 * 첫 화면에는 본인이 동의하고 운영자가 확인한 후기만 보인다.
 */
export function ReviewForm({ orderId, viewToken, defaultName }: { orderId: string; viewToken: string; defaultName: string }) {
  const [rating, setRating] = useState(0);
  const [name, setName] = useState(defaultName);
  const [text, setText] = useState("");
  const [consent, setConsent] = useState(true);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // 이미 남긴 후기가 있으면 채워 둔다
  useEffect(() => {
    let alive = true;
    fetch(`/api/review?orderId=${encodeURIComponent(orderId)}&t=${encodeURIComponent(viewToken)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { review: { rating: number; name: string; text: string; consent: boolean } | null } | null) => {
        if (!alive || !d?.review) return;
        setRating(d.review.rating);
        setName(d.review.name);
        setText(d.review.text);
        setConsent(d.review.consent);
        setSaved(true);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [orderId, viewToken]);

  const len = [...text.trim()].length;
  const ready = rating >= 1 && name.trim().length > 0 && len >= LIMITS.textMin && len <= LIMITS.textMax;

  async function submit() {
    if (!ready || busy) {
      if (!ready) setMsg(rating < 1 ? "별점을 골라 줘." : len < LIMITS.textMin ? `후기를 ${LIMITS.textMin}자 이상 적어 줘.` : "이름을 적어 줘.");
      return;
    }
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ orderId, t: viewToken, rating, name: name.trim(), text: text.trim(), consent }),
      });
      if (!res.ok) throw new Error(String(res.status));
      setSaved(true);
      setMsg("고마워! 후기 잘 받았어.");
    } catch {
      setMsg("후기를 저장하지 못했어. 잠시 뒤 다시 눌러 줘.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto mt-6 max-w-[340px] rounded-2xl border border-white/10 bg-white/5 px-4 py-4 text-left" data-review-form>
      <p className="text-center text-[15px] font-semibold text-[#F5F0E8]">{saved ? "남긴 후기 고치기" : "후기 남기기"}</p>
      <p className="mt-1 text-center text-[12px] leading-relaxed text-white/55">리포트가 어땠는지 한마디 남겨 줘.</p>
      <div className="mt-3 flex justify-center gap-2" role="radiogroup" aria-label="별점">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" role="radio" aria-checked={rating === n} aria-label={`${n}점`} onClick={() => setRating(n)} className="px-0.5" style={{ color: n <= rating ? "#C9A35B" : "rgba(255,255,255,.25)" }}>
            {/* 버튼에 바로 준 글자 크기는 globals.css의 font: inherit에 눌려 별이 16px로 나왔다(2027-01-01) */}
            <span className="block text-[40px] leading-none">★</span>
          </button>
        ))}
      </div>
      <label className="mt-3 block text-[12px] text-white/60">
        보여 줄 이름
        <input value={name} maxLength={LIMITS.nameMax} onChange={(e) => setName(e.target.value)} placeholder="예: 지민, 30대 직장인" className="mt-1 block w-full rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-[14px] text-[#F5F0E8] placeholder:text-white/30" />
      </label>
      <label className="mt-3 block text-[12px] text-white/60">
        후기 ({len}/{LIMITS.textMax}자)
        <textarea value={text} maxLength={LIMITS.textMax} rows={4} onChange={(e) => setText(e.target.value)} placeholder="가장 와닿았던 부분이나 맞았던 이야기를 적어 줘." className="mt-1 block w-full resize-none rounded-lg border border-white/15 bg-black/20 px-3 py-2 text-[14px] leading-relaxed text-[#F5F0E8] placeholder:text-white/30" />
      </label>
      <label className="mt-3 flex items-start gap-2 text-[12.5px] leading-snug text-white/75">
        <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5" />
        첫 화면에 내 후기를 보여 줘도 돼요(보여 줄 이름·별점·후기만)
      </label>
      {msg ? <p className="mt-2 text-center text-[12.5px] text-[#E9D08A]" role="status">{msg}</p> : null}
      <div className="mt-3 text-center">
        <button type="button" onClick={submit} disabled={busy} className="rd-btn disabled:opacity-50" data-testid="review-submit">
          {busy ? "저장하는 중…" : saved ? "후기 고치기" : "후기 남기기"}
        </button>
      </div>
    </section>
  );
}
