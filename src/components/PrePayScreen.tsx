"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { DELIVERABLES } from "@/config/chapter-guide";
import { sectionTitle } from "@/lib/saju/preview";
import type { FirstWords } from "@/lib/saju/first-words";
import { devAsOfLocalToIso } from "@/lib/dev-asof";
import { fetchFirstWords, loadPrepay, trackOnce, type PreviewResponse } from "@/lib/prepay-cache";
import { A4Gallery } from "./A4Gallery";
import { HyeanVideo } from "./HyeanVideo";
import { PROFILE_IMAGE } from "@/config/profile";

const REFUND_NOTICE =
  "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한되며, 미발송·오류는 전액 환불됩니다.";
const EXTRA_LINE = "보통 3분 안에 완성돼(늦어지면 완성 즉시 메일로 보내줄게). 화면과 메일 둘 다로 받아.";

/** 오행 색(어두운 바탕에서 잘 보이는 값). 한글 한 글자(목·화·토·금·수)로 찾는다 */
const EL_COLOR: Record<string, string> = { 목: "#7BC99A", 화: "#EE7B6E", 토: "#DDB964", 금: "#D5DAE4", 수: "#6FA8EA" };
const EL_NAME_COLOR: Record<string, string> = { 나무: EL_COLOR.목, 불: EL_COLOR.화, 흙: EL_COLOR.토, 쇠: EL_COLOR.금, 물: EL_COLOR.수 };
const MONTH_CHIP: Record<string, { fg: string; bg: string }> = {
  "좋은 달": { fg: "#8FE0AE", bg: "rgba(123,201,154,.16)" },
  "다지기 달": { fg: "#E9D08A", bg: "rgba(221,185,100,.15)" },
  "쉬어 가는 달": { fg: "#AFC3E8", bg: "rgba(111,168,234,.14)" },
  "조심할 달": { fg: "#F2A29A", bg: "rgba(238,123,110,.16)" },
  "지난 달": { fg: "rgba(255,255,255,.4)", bg: "rgba(255,255,255,.06)" },
};

type Props = {
  product: Product;
  character: Character;
  productTitle: string;
  preview: PreviewResponse;
  /** 미리보기 요청 본문 해시(첫마디 캐시·측정 중복 방지 키) */
  hash: string;
  /** 첫마디 요청 본문 */
  requestBody: unknown;
  /** 질문을 쓰지 않았으면 질문 장 제목이 달라진다 */
  noQuestion?: boolean;
  married?: boolean;
  onBack: () => void;
  /** 개발 환경 전용: 결제 대신 바로 리포트 생성을 시작한다 */
  onDevPay?: (devAsOf?: string) => void | Promise<void>;
};

function isValidEmail(v: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
}
const won = (n: number) => n.toLocaleString("ko-KR");

function LockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 14h8a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12 6h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 5H6V4.5a2 2 0 1 1 4 0V6Z" />
    </svg>
  );
}

/** 이 장에서 잠긴 것의 이름은 읽히고, 내용 자리는 흐린 막대로만 보인다 */
function LockedRow({ items, accent }: { items: string[]; accent: string }) {
  return (
    <div className="mt-3 rounded-xl bg-black/25 px-3 py-2.5">
      <div className="flex flex-wrap gap-1.5">
        {items.map((t) => (
          <span key={t} className="inline-flex items-center gap-1 rounded-full px-2 py-[3px] text-[11.5px] text-white/75" style={{ background: "rgba(255,255,255,.08)" }}>
            <LockIcon className="h-3 w-3" />
            {t}
          </span>
        ))}
      </div>
      <div className="mt-2 space-y-1.5 select-none" aria-hidden>
        <div className="h-2 w-[92%] rounded-full blur-[3px]" style={{ background: accent, opacity: 0.45 }} />
        <div className="h-2 w-[70%] rounded-full blur-[3px]" style={{ background: accent, opacity: 0.3 }} />
      </div>
      <p className="mt-2 text-[11px] text-white/45">결제하면 열려요</p>
    </div>
  );
}

export function PrePayScreen({ product, character, productTitle, preview, hash, requestBody, noQuestion = false, married = false, onBack, onDevPay }: Props) {
  const { theme } = product;
  const { prepay } = preview;
  const years = preview.years;
  const accent = theme.accent;

  // ----- 첫마디(한 번 받으면 해시와 함께 저장 → 새로고침·뒤로 가기에서 다시 요청하지 않는다)
  const [first, setFirst] = useState<FirstWords | null>(() => loadPrepay(hash)?.firstWords ?? null);
  const [firstFailed, setFirstFailed] = useState(false);
  useEffect(() => {
    if (first) return;
    let alive = true;
    fetchFirstWords(hash, requestBody)
      .then((d) => alive && setFirst(d))
      .catch(() => alive && setFirstFailed(true));
    return () => {
      alive = false;
    };
  }, [first, hash, requestBody]);

  const mode: "code" | "ai" = first?.mode ?? "code";
  const settled = first != null || firstFailed;

  // ----- 전환 측정: 미리보기 표시 · 장 목록까지 스크롤
  useEffect(() => {
    if (settled) trackOnce(hash, "preview_view", mode);
  }, [settled, hash, mode]);
  const chaptersRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    const el = chaptersRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((es) => {
      if (es.some((e) => e.isIntersecting)) {
        trackOnce(hash, "chapters_scroll", mode);
        io.disconnect();
      }
    });
    io.observe(el);
    return () => io.disconnect();
  }, [hash, mode]);

  // ----- 결제
  const [email, setEmail] = useState("");
  const [emailConfirm, setEmailConfirm] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  const [devAsOf, setDevAsOf] = useState("");
  const emailBoxRef = useRef<HTMLElement | null>(null);
  const emailsMatch = email.trim() === emailConfirm.trim();
  const canPay = useMemo(() => isValidEmail(email.trim()) && emailsMatch, [email, emailsMatch]);

  function handlePay() {
    trackOnce(hash, "pay_click", mode);
    if (!canPay) {
      setNotice("리포트를 받을 이메일을 먼저 적어 줘.");
      emailBoxRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    if (onDevPay && process.env.NODE_ENV !== "production") {
      setNotice("개발 모드: 결제 없이 리포트 생성을 시작해");
      void onDevPay(devAsOfLocalToIso(devAsOf) ?? undefined);
      return;
    }
    setNotice("결제 준비 중");
  }

  const pillars = preview.chart.pillars;
  const cols: { label: string; p: (typeof pillars)["year"] | null; me?: boolean }[] = [
    { label: "연주", p: pillars.year },
    { label: "월주", p: pillars.month },
    { label: "일주", p: pillars.day, me: true },
    { label: "시주", p: pillars.hour },
  ];
  const maxEl = Math.max(1, ...prepay.elements.map((e) => e.n));
  const cardBg = "rgba(255,255,255,0.05)";

  return (
    <div className="relative flex min-h-dvh flex-col" style={{ color: "#F5F0E8" }}>
      {/* a. 후킹 한 줄 */}
      <section className="fade-up px-6 pt-12 text-center">
        <button type="button" onClick={onBack} className="pressable absolute top-3 left-3 rounded-full bg-black/35 px-3 py-1.5 text-[13px] text-white/85 backdrop-blur">
          ← 뒤로
        </button>
        <p className="text-[11px] tracking-wide text-white/55">{productTitle}</p>
        <h1 className="mt-4 font-serif text-[27px] leading-[1.35] font-semibold tracking-tight" data-testid="hook-line">
          “{prepay.hook}”
        </h1>
        <p className="mt-2 text-[12px] text-white/50">네 명식에서 먼저 눈에 들어온 한 줄이야.</p>
      </section>

      {/* b. 아씨 영상 */}
      <div className="relative mt-3">
        <HyeanVideo name="greet" mode="once" background={theme.main} feather alt={character.name} className="h-auto w-full" style={{ aspectRatio: "3 / 4" }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20" style={{ background: `linear-gradient(to top, ${theme.main}, transparent)` }} />
      </div>

      {/* c. 사주팔자 명식 */}
      <section className="relative z-10 -mt-4 px-5">
        <h2 className="font-serif text-[16px] font-semibold">네 사주팔자 명식</h2>
        <p className="mt-1 text-[12px] text-white/55">
          <span style={{ color: accent }}>{preview.chart.ilju}일주</span>가 너 자신이야. 가운데 일주 위쪽 글자가 중심이고.
        </p>
        <div className="mt-3 grid grid-cols-4 gap-2" data-testid="pillars">
          {cols.map(({ label, p, me }) => (
            <div key={label} className="rounded-2xl px-1.5 py-3 text-center" style={{ background: me ? "rgba(255,255,255,0.1)" : cardBg, boxShadow: me ? `inset 0 0 0 1px ${accent}88` : undefined }}>
              <p className="text-[11px] text-white/55">{label}</p>
              {p ? (
                <>
                  <div className="mt-2">
                    <p className="font-serif text-[30px] leading-none" style={{ color: EL_COLOR[p.element[0]] ?? "#fff" }}>{p.stem}</p>
                    <p className="mt-1 text-[11px] text-white/70">{p.stemKo}·{p.element[0]}</p>
                  </div>
                  <div className="mt-3 border-t border-white/10 pt-3">
                    <p className="font-serif text-[30px] leading-none" style={{ color: EL_COLOR[p.element[1]] ?? "#fff" }}>{p.branch}</p>
                    <p className="mt-1 text-[11px] text-white/70">{p.branchKo}·{p.element[1]}</p>
                  </div>
                </>
              ) : (
                <div className="mt-2 flex h-[122px] items-center justify-center text-[14px] text-white/45">모름</div>
              )}
            </div>
          ))}
        </div>
        {!pillars.hour ? <p className="mt-2 text-[11.5px] text-white/45">태어난 시간을 몰라서 시주는 비워 뒀어. 나머지 여섯 글자로 풀어.</p> : null}
      </section>

      {/* d. 오행 분포 */}
      <section className="mt-8 px-5">
        <h2 className="font-serif text-[16px] font-semibold">오행 분포</h2>
        <div className="mt-3 rounded-2xl px-4 py-4" style={{ background: cardBg }} data-testid="elements">
          <div className="space-y-2.5">
            {prepay.elements.map((e) => (
              <div key={e.name} className="flex items-center gap-3 text-[12.5px]">
                <span className="w-7 shrink-0 text-white/80">{e.name}</span>
                <div className="h-3 flex-1 overflow-hidden rounded-full bg-white/8" style={{ background: "rgba(255,255,255,.07)" }}>
                  <div className="h-full rounded-full" style={{ width: `${(e.n / maxEl) * 100}%`, background: EL_NAME_COLOR[e.name], minWidth: e.n ? 8 : 0 }} />
                </div>
                <span className="w-5 shrink-0 text-right tabular-nums text-white/70">{e.n}</span>
              </div>
            ))}
          </div>
          <p className="mt-3.5 text-[13px] leading-relaxed text-white/80">{prepay.elementLine}</p>
        </div>
      </section>

      {/* e. 혜안아씨의 첫마디 */}
      <section className="mt-8 px-5" data-testid="first-words">
        <h2 className="font-serif text-[16px] font-semibold">혜안아씨의 첫마디</h2>
        {first ? (
          <div className="fade-up mt-3 flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={PROFILE_IMAGE} alt={character.name} width={40} height={40} className="h-10 w-10 shrink-0 rounded-full object-cover ring-2" style={{ ["--tw-ring-color" as string]: accent }} />
            <div className="min-w-0 flex-1">
              <div className="rounded-2xl rounded-tl-sm px-4 py-3.5 text-[14.5px] leading-[1.75]" style={{ background: cardBg }}>
                {first.sentences.map((s, i) => (
                  <p key={i} className={i ? "mt-2" : ""}>{s}</p>
                ))}
                <p className="mt-3 font-semibold" style={{ color: accent }}>{first.bridge}</p>
              </div>
              <div className="mt-2 rounded-2xl rounded-tl-sm px-4 py-3" style={{ background: "rgba(255,255,255,.035)" }}>
                <p className="flex items-center gap-1.5 text-[12px] text-white/75"><LockIcon /> 첫마디의 이어지는 이야기는 결제하면 열려요</p>
                <div className="mt-2 space-y-1.5 select-none" aria-hidden>
                  <div className="h-2.5 w-[95%] rounded-full blur-[4px]" style={{ background: accent, opacity: 0.4 }} />
                  <div className="h-2.5 w-[78%] rounded-full blur-[4px]" style={{ background: accent, opacity: 0.3 }} />
                  <div className="h-2.5 w-[55%] rounded-full blur-[4px]" style={{ background: accent, opacity: 0.2 }} />
                </div>
              </div>
            </div>
          </div>
        ) : firstFailed ? (
          <p className="mt-3 rounded-2xl px-4 py-3.5 text-[13.5px] leading-relaxed text-white/70" style={{ background: cardBg }}>
            첫마디를 불러오지 못했어. 아래 풀이 구성은 그대로 볼 수 있어.
          </p>
        ) : (
          <div className="mt-3 flex items-center gap-3 rounded-2xl px-4 py-3" style={{ background: cardBg }} role="status" aria-live="polite">
            <HyeanVideo name="writing" mode="loop" background="#1b1229" feather alt="" className="h-auto w-[56px] shrink-0" style={{ aspectRatio: "3 / 4" }} />
            <p className="text-[13.5px] text-white/80">아씨가 네 명식을 읽는 중…</p>
          </div>
        )}
      </section>

      {/* f. 13개 장 */}
      <section className="mt-10 px-5" ref={chaptersRef}>
        <h2 className="font-serif text-[16px] font-semibold">풀이 {prepay.chapters.length}개 장</h2>
        <p className="mt-1 text-[12px] text-white/55">장마다 네 명식에서 나온 사실 한두 줄은 열어 뒀어. 결론과 조언은 결제 뒤에 열려.</p>
        <ol className="mt-3 space-y-2.5" data-testid="chapters">
          {prepay.chapters.map((c, i) => (
            <li key={c.id} className="rounded-2xl px-4 py-4" style={{ background: cardBg }}>
              <div className="flex items-baseline gap-2.5">
                <span className="w-5 shrink-0 text-right text-[12px]" style={{ color: accent }}>{i + 1}</span>
                <h3 className="font-serif text-[15px] leading-snug font-semibold">{sectionTitle(c.id, years.main, married, noQuestion)}</h3>
              </div>
              <p className="mt-1.5 pl-[30px] text-[12.5px] leading-relaxed text-white/60">{c.what}</p>
              {c.open.length ? (
                <div className="mt-2.5 pl-[30px]">
                  {c.open.map((t) => (
                    <p key={t} className="text-[13.5px] leading-relaxed text-white/90">· {t}</p>
                  ))}
                </div>
              ) : null}
              <div className="pl-[30px]"><LockedRow items={c.locked} accent={accent} /></div>
            </li>
          ))}
        </ol>
      </section>

      {/* g. 열두 달 표 */}
      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">{years.main}년 열두 달 운세 표</h2>
        <p className="mt-1 text-[12px] text-white/55">달 이름과 별점은 보여 줄게. 그 달에 무엇을 하면 좋은지는 잠겨 있어.</p>
        <div className="mt-3 overflow-hidden rounded-2xl" style={{ background: cardBg }} data-testid="months">
          {prepay.months.map((m) => {
            const chip = MONTH_CHIP[m.label];
            return (
              <div key={m.month} className="flex items-center gap-3 border-b border-white/5 px-4 py-2.5 text-[12.5px] last:border-b-0">
                <span className="w-9 shrink-0 text-white/80">{m.month}월</span>
                <span className="w-[84px] shrink-0 rounded-full px-2 py-[3px] text-center text-[11.5px]" style={{ color: chip.fg, background: chip.bg }}>{m.label}</span>
                <span className="w-[62px] shrink-0 tracking-tight" style={{ color: accent }} aria-label={m.star ? `별 ${m.star}개` : undefined}>
                  {m.star ? "★".repeat(m.star) + "☆".repeat(5 - m.star) : ""}
                </span>
                <span className="flex flex-1 items-center justify-end gap-1.5 text-white/45"><LockIcon className="h-3 w-3" /><span className="select-none blur-[4px]" aria-hidden>이 달의 한 줄 조언</span></span>
              </div>
            );
          })}
        </div>
      </section>

      {/* h. 편지·배경화면·캘린더·30일 열람 + A4 갤러리 */}
      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">미래의 나에게서 온 편지</h2>
        <div className="mt-3 rounded-md px-5 py-5" style={{ background: "linear-gradient(180deg,#f7efdc,#f1e6cc)", color: "#3a2d1e", borderTop: `4px solid ${accent}` }}>
          <p className="text-center text-[11px] tracking-[0.1em]" style={{ color: "#8a6f3b" }}>{years.main}년 12월 31일의 나에게서</p>
          <p className="mt-3 font-serif text-[14.5px] leading-[1.9]">
            여기까지 오느라 고생 많았어.
            <span className="select-none blur-[4px]" aria-hidden> 돌아보니 그해에 네가 해낸 일들이 하나씩 떠올라서 이 편지를 써.</span>
          </p>
        </div>
      </section>
      <section className="mt-6 grid grid-cols-1 gap-3 px-5">
        {DELIVERABLES.filter((d) => d.key === "wallpaper" || d.key === "ics" || d.key === "keep").map((d) => (
          <div key={d.key} className="flex items-center gap-4 rounded-2xl px-4 py-4" style={{ background: cardBg }}>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold" style={{ background: `${accent}26`, color: accent }} aria-hidden>
              {d.key === "wallpaper" ? "배경화면" : d.key === "ics" ? ".ics" : "30일"}
            </div>
            <div>
              <h3 className="font-serif text-[15px] font-semibold">{d.title}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">{d.key === "wallpaper" ? `${years.main}년 열두 달을 폰 잠금화면 이미지로 줘. 이번 달 흐름이 늘 눈에 보여.` : d.key === "keep" ? "메일로 받은 링크를 30일 동안 다시 열어 볼 수 있어. HTML·PDF 파일은 저장해 두면 계속 볼 수 있고." : d.what}</p>
            </div>
          </div>
        ))}
      </section>

      <A4Gallery accent={accent} />
      <p className="mt-6 px-5 text-[12px] leading-relaxed text-white/55">{EXTRA_LINE}</p>

      {/* i. 가격·이메일·약관·결제 */}
      <section className="mt-8 px-5">
        <p className="font-serif text-[28px] font-semibold tracking-tight">
          {won(product.price)}
          <span className="ml-1 text-[16px] font-medium text-white/70">원</span>
        </p>
      </section>

      <section className="mt-6 space-y-3 px-5" ref={emailBoxRef}>
        <label className="block">
          <span className="text-[12px] text-white/55">리포트 받을 이메일</span>
          <input type="email" autoComplete="email" value={email} onChange={(e) => { setEmail(e.target.value); setNotice(null); }} className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-[14px] outline-none focus:border-white/35" placeholder="you@example.com" />
        </label>
        <label className="block">
          <span className="text-[12px] text-white/55">이메일 확인</span>
          <input type="email" autoComplete="email" value={emailConfirm} onChange={(e) => { setEmailConfirm(e.target.value); setNotice(null); }} className="mt-1.5 w-full rounded-xl border border-white/15 bg-white/5 px-3 py-3 text-[14px] outline-none focus:border-white/35" placeholder="한 번 더 입력" />
        </label>
        {onDevPay && process.env.NODE_ENV !== "production" ? (
          <label className="block rounded-xl border border-dashed border-white/25 p-3" data-dev-only="asof">
            <span className="text-[12px] text-white/55">[개발 전용] 결제 시각(한국 시간, 비우면 서버 기준)</span>
            <input type="datetime-local" value={devAsOf} onChange={(e) => setDevAsOf(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[13px] outline-none" />
          </label>
        ) : null}
        {emailConfirm.trim() && !emailsMatch ? <p className="text-[12px] text-red-300" role="alert">두 이메일이 달라. 다시 확인해 줘.</p> : null}
        <p className="pt-2 text-[11px] leading-relaxed text-white/45">{REFUND_NOTICE}</p>
      </section>

      {/* 결제 버튼: 화면 아래에 붙어 스크롤 중에도 보인다. 약관 동의 자리는 버튼 바로 위 */}
      <div className="sticky bottom-0 z-20 mt-6 px-4 pt-3 pb-4" style={{ background: `linear-gradient(to top, ${theme.main} 70%, transparent)` }}>
        {notice ? <p className="mb-2 text-center text-[12.5px]" style={{ color: accent }} role="status">{notice}</p> : null}
        {/* 약관 동의 체크박스 자리(나중에 채운다) */}
        <div data-slot="terms-agreement" aria-hidden />
        <button type="button" onClick={handlePay} className="pressable w-full rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] shadow-lg" style={{ background: accent }} data-testid="pay-button">
          내 {years.main}년 전체 풀이 받기 · {won(product.price)}원
        </button>
      </div>
    </div>
  );
}
