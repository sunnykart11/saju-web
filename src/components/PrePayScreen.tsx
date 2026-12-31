"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Character } from "@/config/characters";
import type { Product } from "@/config/products";
import { DELIVERABLES } from "@/config/chapter-guide";
import { sectionTitle } from "@/lib/report-v2/outline";
import { asksLoveStatus, CHILDREN_LABEL, JOB_LABEL, LOVE_LABEL, MARITAL_LABEL, type ChildrenStatus, type JobStatus, type LoveStatus, type MaritalStatus } from "@/lib/saju/marital";
import type { ReportExtras } from "@/lib/birth";
import { WordReveal } from "./WordReveal";
import { LandingReviews } from "./LandingReviews";
import type { FirstWords } from "@/lib/saju/first-words";
import { devAsOfLocalToIso } from "@/lib/dev-asof";
import { fetchFirstWords, loadPrepay, trackOnce, type PreviewResponse } from "@/lib/prepay-cache";
import { trackAgreePrompt, trackPayClick } from "@/lib/analytics-events";
import { CONCERN_WORD } from "@/lib/chat/lines";
import type { Concern } from "@/lib/birth";
import { displayPrice, priceInfo } from "@/config/pricing";
import type { MemberBirth } from "@/lib/member/members";
import { AGREE_ITEMS, AgreeSheet, type AgreeKey } from "./AgreeSheet";
import { AskOneLink } from "./disciple/AskOneLink";
import { SaleCountdown, useSaleNow } from "./SaleCountdown";
import { A4Gallery } from "./A4Gallery";
import { WallpaperExample } from "./WallpaperExample";
import { Faq } from "./Faq";
import { TeaserText } from "./TeaserText";
import { HyeanVideo } from "./HyeanVideo";
import { PROFILE_IMAGE } from "@/config/profile";

const EXTRA_LINE = "결제하면 바로 만들기 시작해서 보통 3분 안에 화면에 떠. 결제 뒤 이메일을 적어 두면 PDF도 보내줄게.";

/** 오행 색(어두운 바탕에서 잘 보이는 값). 한글 한 글자(목·화·토·금·수)로 찾는다 */
const EL_COLOR: Record<string, string> = { 목: "#7BC99A", 화: "#EE7B6E", 토: "#DDB964", 금: "#D5DAE4", 수: "#6FA8EA" };
const EL_NAME_COLOR: Record<string, string> = { 나무: EL_COLOR.목, 불: EL_COLOR.화, 흙: EL_COLOR.토, 쇠: EL_COLOR.금, 물: EL_COLOR.수 };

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
  /** 사주 목록에서 골라 왔다(질문은 전에 한 것) */
  picked?: boolean;
  /** 리포트를 더 정확하게(선택): 결혼 여부·자녀·연애·직업. 혼인 상태에 따라 장 제목이 바뀐다 */
  extras: ReportExtras;
  onExtrasChange: (next: ReportExtras) => void;
  onBack: () => void;
  /** 결제: 주문을 만들고 결제 시트를 연다(필수 동의를 확인한 뒤 부른다). 이메일은 결제 뒤 결제 완료 화면에서 받는다(2026-12-24) */
  onPay?: () => void | Promise<void>;
  /** 초대 링크로 들어왔을 때만: 결제 대신 무료로 받기 */
  onInvite?: () => void | Promise<void>;
  /** 이 질문 하나만 제자에게 물으러 갈 때 들고 갈 생일. 제자 상담소가 열려 있지 않거나 제자에게 물을 수 없는 나이면 null이고, 그 버튼을 두지 않는다 */
  askBirth?: MemberBirth | null;
  /** 개발 환경 전용: 결제 대신 바로 리포트 생성을 시작한다 */
  onDevPay?: (devAsOf?: string) => void | Promise<void>;
  /** 결제·생성 시작 실패 메시지 */
  payError?: string | null;
};

const won = (n: number) => n.toLocaleString("ko-KR");

/** 미리보기 요청 본문에서 고민 분야(질문 카드용). 값이 이상하면 '방향' */
function concernOf(body: unknown): Concern {
  const c = (body as { concern?: unknown } | null)?.concern;
  return typeof c === "string" && c in CONCERN_WORD ? (c as Concern) : "방향";
}

/** 미리보기 요청 본문에서 마지막 질문(무료 대화의 두 번째 질문 → 없으면 첫 질문). 없으면 빈 문자열 */
function questionOf(body: unknown): string {
  const q = (body as { question?: unknown } | null)?.question;
  return typeof q === "string" ? q.trim() : "";
}

function LockIcon({ className = "h-3.5 w-3.5" }: { className?: string }) {
  return (
    <svg viewBox="0 0 16 16" className={className} fill="currentColor" aria-hidden>
      <path d="M8 1a3.5 3.5 0 0 0-3.5 3.5V6H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 14h8a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12 6h-.5V4.5A3.5 3.5 0 0 0 8 1Zm2 5H6V4.5a2 2 0 1 1 4 0V6Z" />
    </svg>
  );
}

/** 선택 칩 한 줄 */
function ExtraChips({ label, value, options, accent, onPick }: { label: string; value: string; options: Record<string, string>; accent: string; onPick: (v: string) => void }) {
  return (
    <div className="mt-3">
      <p className="mb-1.5 text-[12px] text-white/60">{label}</p>
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(options).map(([code, text]) => (
          <button key={code} type="button" onClick={() => onPick(code)} className={`rounded-full border px-3 py-1.5 text-[12.5px] ${value === code ? "border-transparent text-[#2B1E3F]" : "border-white/20 text-white/80"}`} style={value === code ? { background: accent } : undefined}>
            {text}
          </button>
        ))}
      </div>
    </div>
  );
}

export function PrePayScreen({ product, character, productTitle, preview, hash, requestBody, noQuestion = false, picked = false, extras, onExtrasChange, onBack, onPay, onInvite, askBirth, onDevPay, payError }: Props) {
  const { theme } = product;
  const { prepay } = preview;
  const lastQuestion = questionOf(requestBody);
  const years = preview.years;
  const accent = theme.accent;

  // ----- 첫마디(한 번 받으면 해시와 함께 저장 → 새로고침·뒤로 가기에서 다시 요청하지 않는다)
  const [first, setFirst] = useState<FirstWords | null>(() => loadPrepay(hash)?.firstWords ?? null);
  /** 첫마디가 끝까지 나왔는가(다리 문장·후킹 카드를 그 뒤에 보인다) */
  const [firstShown, setFirstShown] = useState(false);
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

  const mode: "bank" | "code" = first?.mode ?? "bank";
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
  const [notice, setNotice] = useState<string | null>(null);
  const [devAsOf, setDevAsOf] = useState("");
  const [agree, setAgree] = useState<Record<AgreeKey, boolean>>({ age: false, terms: false });
  const agreedAll = AGREE_ITEMS.every((it) => agree[it.key]);
  /** 동의하지 않고 결제 버튼을 눌러 동의 창이 떠 있는가 */
  const [asking, setAsking] = useState(false);
  // 떠난 화면은 지워지지 않고 숨어 있다. 돌아왔을 때 창이 떠 있지 않게 한다
  useEffect(() => () => queueMicrotask(() => setAsking(false)), []);
  // 가격: 서버가 준 값(미리보기 응답). 특가가 끝나는 시각이 지나면 화면에서도 정가로 바꾼다(이 화면을 연 채 자정을 넘긴 경우)
  const [openedAt] = useState(() => Date.now());
  const serverPrice = preview.price ?? priceInfo(product.id)!;
  const price = displayPrice(serverPrice, new Date(useSaleNow(serverPrice.promoEndsAt, openedAt, "end")));

  function handlePay() {
    // 버튼을 누른 것 자체를 센다(동의 확인보다 먼저)
    trackPayClick();
    if (!onInvite) trackOnce(hash, "pay_click", mode);
    if (agreedAll) return goPay();
    trackAgreePrompt();
    setNotice(null);
    setAsking(true);
  }

  /** 필수 동의를 마친 뒤: 결제 시트를 열거나, 초대받은 사람이면 바로 받는다(이메일은 결제 뒤에 받는다) */
  function goPay() {
    setNotice(null);
    if (onInvite) return void onInvite();
    if (!onPay) return setNotice("결제 준비 중");
    void onPay();
  }

  /** 동의 창의 버튼: 두 항목을 체크한 것으로 하고 바로 결제로 */
  function agreeAndPay() {
    setAgree({ age: true, terms: true });
    setAsking(false);
    goPay();
  }

  /** 개발 환경 전용: 결제 없이 바로 리포트 생성을 시작한다 */
  function handleDevPay() {
    if (!onDevPay || process.env.NODE_ENV === "production") return;
    if (!agreedAll) return setNotice("아래 동의 항목에 모두 체크해 줘.");
    setNotice("개발 모드: 결제 없이 리포트 생성을 시작해");
    void onDevPay(devAsOfLocalToIso(devAsOf) ?? undefined);
  }

  const pillars = preview.chart.pillars;
  const cols: { label: string; p: (typeof pillars)["year"] | null; me?: boolean }[] = [
    // 명식 표는 왼쪽부터 시주 · 일주 · 월주 · 연주(리포트 화면·A4와 같은 순서). 시간 모름이면 시주 칸에 "모름"
    { label: "시주", p: pillars.hour },
    { label: "일주", p: pillars.day, me: true },
    { label: "월주", p: pillars.month },
    { label: "연주", p: pillars.year },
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
        {/* 질문 카드(2026-12-25): 무료 대화의 마지막 질문(없으면 고른 고민) + 엔진 사실 + 전체 풀이 예고. 아씨의 말("후킹 한 줄") 위 */}
        <div className="mx-auto mt-5 max-w-[340px] rounded-2xl border border-white/15 bg-white/5 px-4 py-3.5 text-left" data-testid="chat-card">
          <p className="text-[11px] tracking-wide text-white/50">{lastQuestion ? (picked ? "전에 네가 물은 것" : "방금 네가 물은 것") : "네가 고른 고민"}</p>
          <p className="mt-1 text-[14.5px] leading-snug font-semibold" style={{ color: accent }}>
            {lastQuestion ? `“${lastQuestion}”` : CONCERN_WORD[concernOf(requestBody)]}
          </p>
          {(prepay.chatCard ?? []).length ? <p className="mt-1.5 text-[13px] leading-relaxed text-white/85">{(prepay.chatCard ?? []).join(" ")}</p> : null}
        </div>
        {/* 낱말 중간에서 끊지 않는다. 25px이면 문장 은행 60개가 폭 360px에서도 두세 줄에 들어간다(2027-01-01) */}
        <h1 className="mt-4 font-serif text-[25px] leading-[1.35] font-semibold tracking-tight text-balance break-keep" data-testid="hook-line">
          “{prepay.hook}”
        </h1>
        <p className="mt-2 text-[12px] text-white/50">네 명식에서 먼저 눈에 들어온 한 줄이야.</p>
      </section>

      {/* e. 혜안아씨의 첫마디: 후킹 한 줄 바로 아래(2026-12-20 — 명식표보다 먼저 아씨가 말을 건다) */}
      <section className="mt-6 px-5" data-testid="first-words">
        <h2 className="font-serif text-[16px] font-semibold">혜안아씨의 첫마디</h2>
        {first ? (
          <div className="fade-up mt-3 flex items-start gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={PROFILE_IMAGE} alt={character.name} width={40} height={40} className="h-10 w-10 shrink-0 rounded-full object-cover ring-2" style={{ ["--tw-ring-color" as string]: accent }} />
            <div className="min-w-0 flex-1">
              <div className="rounded-2xl rounded-tl-sm px-4 py-3.5 text-[14.5px] leading-[1.75]" style={{ background: cardBg }}>
                {/* 첫마디는 한 어절씩(0.15초), 다 나오면 노란 다리 문장과 후킹 카드가 이어진다 */}
                <WordReveal text={first.sentences.join(" ")} msPerWord={150} onDone={() => setFirstShown(true)} />
                <p className="mt-3 font-semibold transition-opacity duration-500" style={{ color: accent, opacity: firstShown ? 1 : 0 }}>{first.bridge}</p>
              </div>
              {(firstShown ? (prepay.hookCards ?? []) : []).map((t, i) => (
                <div key={i} className="mt-2 rounded-2xl rounded-tl-sm px-4 py-3 text-[13.5px] leading-[1.7]" style={{ background: cardBg }} data-testid="hook-card">
                  <TeaserText text={t} accent={accent} />
                </div>
              ))}
              <div className="mt-2 rounded-2xl rounded-tl-sm px-4 py-3" style={{ background: "rgba(255,255,255,.035)" }}>
                <p className="flex items-center gap-1.5 text-[12px] text-white/75"><LockIcon /> 첫마디의 이어지는 이야기는 결제하면 열려요</p>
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

      {/* b. 아씨 영상 */}
      <div className="relative mt-3">
        <HyeanVideo name="greet" mode="once" background={theme.main} feather alt={character.name} className="h-auto w-full" style={{ aspectRatio: "3 / 4" }} />
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-20" style={{ background: `linear-gradient(to top, ${theme.main}, transparent)` }} />
      </div>

      {/* c. 사주팔자 명식 */}
      <section className="relative z-10 -mt-4 px-5">
        <h2 className="font-serif text-[16px] font-semibold">네 사주팔자 명식</h2>
        <p className="mt-1 text-[12px] text-white/55">
          <span style={{ color: accent }}>{preview.chart.ilju}일주</span>가 너 자신이야. 일주 위쪽 글자가 중심이고.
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

      {/* f. 13개 장 */}
      <section className="mt-10 px-5" ref={chaptersRef}>
        <h2 className="font-serif text-[16px] font-semibold">풀이 {prepay.chapters.length}개 장</h2>
        <p className="mt-1 text-[12px] text-white/55">결제하면 이 {prepay.chapters.length}개 장을 모두 받아.</p>
        <ol className="mt-3 space-y-2.5" data-testid="chapters">
          {prepay.chapters.map((c, i) => (
            <li key={c.id} className="rounded-2xl px-4 py-4" style={{ background: cardBg }}>
              <div className="flex items-baseline gap-2.5">
                <span className="w-5 shrink-0 text-right text-[12px]" style={{ color: accent }}>{i + 1}</span>
                <h3 className="font-serif text-[15px] leading-snug font-semibold">{sectionTitle(c.id, years.main, extras.maritalStatus, noQuestion)}</h3>
              </div>
              <p className="mt-1.5 pl-[30px] text-[12.5px] leading-relaxed text-white/60">{c.what}</p>
              <p className="mt-2.5 pl-[30px] text-[13.5px] leading-[1.75] text-white/90" data-testid="teaser"><TeaserText text={c.teaser} accent={accent} /></p>
            </li>
          ))}
        </ol>
      </section>

      {/* g. 열두 달 표 */}
      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">{years.main}년 열두 달 운세 표</h2>
        <p className="mt-1 text-[12px] text-white/55">달마다 어떤 달인지, 별점과 한 줄 조언은 결제하면 열려.</p>
        <div className="mt-3 grid grid-cols-4 gap-1.5 overflow-hidden rounded-2xl p-3" style={{ background: cardBg }} data-testid="months">
          {prepay.months.map((m) => (
            <div key={m} className="flex h-12 flex-col items-center justify-center rounded-md text-[12px]" style={{ background: "rgba(255,255,255,0.06)" }}>
              <span className="text-white/80">{m}월</span>
              <LockIcon className="mt-1 h-3 w-3 text-white/45" />
            </div>
          ))}
        </div>
      </section>

      {/* h. 편지·배경화면 예시·캘린더·30일 열람 + A4 갤러리 */}
      <section className="mt-10 px-5">
        <h2 className="font-serif text-[16px] font-semibold">미래의 나에게서 온 편지</h2>
        <div className="mt-3 rounded-md px-5 py-5" style={{ background: "linear-gradient(180deg,#f7efdc,#f1e6cc)", color: "#3a2d1e", borderTop: `4px solid ${accent}` }}>
          <p className="text-center text-[11px] tracking-[0.1em]" style={{ color: "#8a6f3b" }}>{years.main}년 12월 31일의 나에게서</p>
          <p className="mt-3 font-serif text-[14.5px] leading-[1.9]">
            여기까지 오느라 고생 많았어.
            <span className="block text-[12.5px]" style={{ color: "#8a6f3b" }}>이어지는 편지는 결제하면 열려.</span>
          </p>
        </div>
      </section>
      {/* 배경화면 달력: 결제 후 받는 것과 같은 그리기로 그린 예시 한 장 */}
      <WallpaperExample year={years.main} accent={accent} />
      <section className="mt-6 grid grid-cols-1 gap-3 px-5">
        {DELIVERABLES.filter((d) => d.key === "ics" || d.key === "keep").map((d) => (
          <div key={d.key} className="flex items-center gap-4 rounded-2xl px-4 py-4" style={{ background: cardBg }}>
            <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-xl text-[13px] font-bold" style={{ background: `${accent}26`, color: accent }} aria-hidden>
              {d.key === "ics" ? ".ics" : "30일"}
            </div>
            <div>
              <h3 className="font-serif text-[15px] font-semibold">{d.title}</h3>
              <p className="mt-1 text-[12.5px] leading-relaxed text-white/60">{d.key === "keep" ? "리포트 화면은 30일 동안 다시 열어 볼 수 있어. PDF로 받아 두면 계속 볼 수 있고." : d.what}</p>
            </div>
          </div>
        ))}
      </section>

      <A4Gallery accent={accent} />

      {/* 결제 후 사주 화면: 전문 용어를 누르면 풀이 상자가 뜬다 */}
      <section className="mt-10 px-5" data-testid="term-preview">
        <h2 className="font-serif text-[16px] font-semibold">어려운 말은 눌러 봐</h2>
        <p className="mt-1 text-[12px] text-white/55">결제 후 화면에서 점선 밑줄이 있는 사주 용어를 누르면 바로 풀이가 떠. 아래는 다른 사람 예시 화면이야.</p>
        {/* eslint-disable-next-line @next/next/no-img-element -- 정적 예시 이미지 */}
        <img
          src="/samples/report-term.jpg"
          alt="결제 후 사주 화면에서 '일간'을 눌러 풀이 상자가 뜬 모습"
          width={750}
          height={1400}
          loading="lazy"
          className="mx-auto mt-3 h-auto w-full max-w-[320px] rounded-2xl shadow-lg ring-1 ring-white/10"
        />
      </section>
      <p className="mt-6 px-5 text-[12px] leading-relaxed text-white/55">{EXTRA_LINE}</p>

      {/* i. 가격·약관·결제(이메일은 결제 뒤에 받는다) */}
      <section className="mt-8 px-5" data-testid="price">
        {price.listPrice != null && price.promoLabel ? (
          <div className="flex items-center gap-2">
            <span className="rounded-full px-2.5 py-0.5 text-[12px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="promo-label">
              {price.promoLabel}
            </span>
            <s className="text-[15px] text-white/50" data-testid="list-price">
              {won(price.listPrice)}원
            </s>
            {price.discountPercent != null ? (
              <span className="text-[15px] font-bold text-[#FF8A7A]" data-testid="discount-percent">
                {price.discountPercent}% 할인
              </span>
            ) : null}
          </div>
        ) : null}
        <p className={`font-serif font-semibold tracking-tight ${price.listPrice != null ? "mt-1 text-[34px]" : "text-[28px]"}`} data-testid="price-amount">
          {won(price.amount)}
          <span className="ml-1 text-[16px] font-medium text-white/70">원</span>
        </p>
        {onInvite ? null : <SaleCountdown price={price} start={openedAt} look="box" accent={accent} />}
      </section>

      {/* 흐르는 후기: 첫 화면과 같은 칸·같은 모양(2026-12-20) — '리포트를 더 정확하게' 바로 위 */}
      <LandingReviews accent={accent} className="mt-8" title={null} />

      {/* 리포트를 더 정확하게(선택): 입력 단계에서 빼고 여기서 고른다(2026-12-20). 고르면 장 제목이 바로 바뀐다 */}
      <section className="mt-8 px-5" data-testid="report-extras">
        <h2 className="font-serif text-[15px] font-semibold">리포트를 더 정확하게 (선택)</h2>
        <p className="mt-1 text-[12px] text-white/55">골라 주면 연애·결혼·일 장을 네 상황에 맞춰 써. 안 골라도 돼.</p>
        <ExtraChips label="결혼 여부" value={extras.maritalStatus} options={MARITAL_LABEL} accent={accent} onPick={(v) => onExtrasChange({ ...extras, maritalStatus: v as MaritalStatus })} />
        <ExtraChips label="자녀" value={extras.children} options={CHILDREN_LABEL} accent={accent} onPick={(v) => onExtrasChange({ ...extras, children: v as ChildrenStatus })} />
        {asksLoveStatus(extras.maritalStatus) ? <ExtraChips label="연애 상태" value={extras.loveStatus} options={LOVE_LABEL} accent={accent} onPick={(v) => onExtrasChange({ ...extras, loveStatus: v as LoveStatus })} /> : null}
        <ExtraChips label="지금 하는 일" value={extras.jobStatus} options={JOB_LABEL} accent={accent} onPick={(v) => onExtrasChange({ ...extras, jobStatus: v as JobStatus })} />
      </section>

      {/* 필수 동의(결제 전에 꼭 받는다). 이메일은 결제 뒤 결제 완료 화면에서 받는다(2026-12-24) */}
      <section className="mt-6 space-y-2.5 px-5" data-testid="agree-box">
        {onDevPay && process.env.NODE_ENV !== "production" ? (
          <label className="block rounded-xl border border-dashed border-white/25 p-3" data-dev-only="asof">
            <span className="text-[12px] text-white/55">[개발 전용] 결제 시각(한국 시간, 비우면 서버 기준)</span>
            <input type="datetime-local" value={devAsOf} onChange={(e) => setDevAsOf(e.target.value)} className="mt-1.5 w-full rounded-lg border border-white/15 bg-white/5 px-3 py-2 text-[13px] outline-none" />
            <button type="button" onClick={handleDevPay} className="mt-2 w-full rounded-lg border border-white/25 py-2 text-[12.5px] text-white/80" data-testid="dev-pay-button">
              [개발 전용] 결제 없이 리포트 시작
            </button>
          </label>
        ) : null}
        <div className="rounded-xl border border-white/12 px-3 py-2" data-slot="terms-agreement">
          <label className="flex items-center gap-2 border-b border-white/10 pb-1.5 text-[13.5px] font-semibold">
            <input
              type="checkbox"
              className="size-[18px] shrink-0"
              style={{ accentColor: accent }}
              checked={agreedAll}
              onChange={(e) => {
                const v = e.target.checked;
                setAgree({ age: v, terms: v });
                setNotice(null);
              }}
            />
            전체 동의
          </label>
          <ul className="mt-1.5 space-y-1">
            {AGREE_ITEMS.map((it) => (
              <li key={it.key} className="flex items-start gap-2 text-[12px] leading-snug text-white/75">
                <input
                  type="checkbox"
                  id={`agree-${it.key}`}
                  className="mt-px size-4 shrink-0"
                  style={{ accentColor: accent }}
                  checked={agree[it.key]}
                  onChange={(e) => {
                    setAgree((a) => ({ ...a, [it.key]: e.target.checked }));
                    setNotice(null);
                  }}
                />
                <label htmlFor={`agree-${it.key}`} className="flex-1">
                  {it.label}
                </label>
                {"href" in it ? (
                  <a href={it.href} target="_blank" rel="noopener noreferrer" className="shrink-0 text-white/50 underline underline-offset-2">
                    보기
                  </a>
                ) : null}
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* 결제 버튼: 화면 아래에 붙어 스크롤 중에도 보인다. 필수 동의는 바로 위에 있다 */}
      <div className="sticky bottom-0 z-20 mt-6 px-4 pt-3 pb-4" style={{ background: `linear-gradient(to top, ${theme.main} 70%, transparent)` }}>
        {onInvite ? null : <SaleCountdown price={price} start={openedAt} look="line" accent={accent} />}
        {payError ? <p className="mb-2 text-center text-[12.5px] text-red-300" role="alert">{payError} 잠시 뒤 다시 눌러 줘.</p> : notice ? <p className="mb-2 text-center text-[12.5px]" style={{ color: accent }} role="status">{notice}</p> : null}
        <button type="button" onClick={handlePay} className="pressable w-full rounded-xl py-3 text-[15px] font-semibold text-[#2B1E3F] shadow-lg" style={{ background: accent }} data-testid="pay-button">
          {onInvite ? (
            `초대받아 무료로 받기 · ${years.main}년 전체 풀이`
          ) : price.listPrice != null && price.promoLabel ? (
            // 특가 중: 위 줄 문구, 아래 줄 [특가 문구] 정가 취소선 → 특가(크게, 흰색). 1/1부터는 아래 한 줄 버튼으로 자동 복귀
            <span className="flex flex-col items-center leading-tight">
              <span>내 {years.main}년 전체 풀이 받기</span>
              {/* 한 줄로 끝나게(2026-12-24: 인스타 앱 안 브라우저에서 특가 금액이 다음 줄로 넘어갔다): 줄바꿈 금지 + 폰 폭에 맞춰 글자 크기를 줄인다 */}
              <span className="mt-1 flex flex-nowrap items-center gap-[clamp(3px,1.2vw,6px)] whitespace-nowrap" data-testid="pay-button-promo">
                <span className="shrink-0 rounded-full bg-[#2B1E3F]/85 px-[clamp(5px,1.6vw,8px)] py-0.5 text-[clamp(9px,2.7vw,11px)] font-semibold text-[#E9D08A]">{price.promoLabel}</span>
                <s className="shrink-0 text-[clamp(10.5px,3.2vw,13px)] font-medium text-[#2B1E3F]/60">{won(price.listPrice)}원</s>
                {price.discountPercent != null ? <span className="shrink-0 text-[clamp(10.5px,3.2vw,13px)] font-bold text-[#B3261E]">{price.discountPercent}%</span> : null}
                <span className="shrink-0 text-[clamp(15px,4.8vw,20px)] font-bold text-white" style={{ textShadow: "0 1px 2px rgba(43,30,63,.45)" }}>
                  {won(price.amount)}원
                </span>
              </span>
            </span>
          ) : (
            `내 ${years.main}년 전체 풀이 받기 · ${won(price.amount)}원`
          )}
        </button>
        {askBirth && !onInvite ? <AskOneLink birth={askBirth} question={lastQuestion} /> : null}
      </div>

      <Faq />
      {/* 동의 창은 화면 전환 애니메이션(transform) 밖에 둬서 화면 전체를 덮게 한다 */}
      {asking ? createPortal(<AgreeSheet invited={Boolean(onInvite)} accent={accent} onAgree={agreeAndPay} onClose={() => setAsking(false)} />, document.body) : null}
    </div>
  );
}
