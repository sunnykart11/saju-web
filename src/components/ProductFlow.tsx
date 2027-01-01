"use client";

import { useEffect, useRef, useState } from "react";
import { getCharacter } from "@/config/characters";
import {
  formatProductTitle,
  getProduct,
  type ProductId,
} from "@/config/products";
import {
  DEFAULT_BIRTH_VALUES,
  DEFAULT_EXTRAS,
  INPUT_STORAGE_KEY,
  toPreviewPayload,
  withExtras,
  type BirthFormValues,
  type Concern,
  type ReportExtras,
} from "@/lib/birth";
import {
  inputHash,
  loadLastPrepay,
  loadPrepay,
  savePrepay,
  trackOnce,
  type PreviewResponse,
} from "@/lib/prepay-cache";
import type { ReportYears } from "@/lib/years";
import { ANALYZING_MIN_MS } from "@/lib/analyzing";
import { browserStore } from "@/lib/chat/device";
import { loadFinishedChat } from "@/lib/chat/snapshot";
import { surelyTooYoung } from "@/lib/member/birth-form";
import { birthIn, EXTRAS_STORAGE_KEY, findPerson, INTAKE_STORAGE_KEY, loadJson, rememberPerson, saveJson } from "@/lib/people";
import { AnalyzingLoader } from "./AnalyzingLoader";
import { INTAKE_ORDER, IntakeSteps, type IntakeStep } from "./IntakeSteps";
import { Landing } from "./Landing";
import { PaySheet, type PayOrder } from "./PaySheet";
import { PrePayScreen } from "./PrePayScreen";
import { ReportView } from "./ReportView";

/** 초대 링크 코드(이 탭에서만 기억) */
const INVITE_STORAGE_KEY = "saju-web:invite";

type Step = "landing" | "form" | "analyzing" | "prepay" | "report";

type Props = {
  productId: ProductId;
  years: ReportYears;
  /** 제자 상담소가 열려 있는가(서버가 정한다). 열려 있으면 결제 직전 화면에 질문 하나만 제자에게 묻는 길을 둔다 */
  askOpen: boolean;
};

function scrollToTop() {
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

function isPreviewResult(data: unknown): data is PreviewResponse {
  if (!data || typeof data !== "object") return false;
  const d = data as Record<string, unknown>;
  return (
    d.chart != null &&
    typeof d.chart === "object" &&
    d.prepay != null &&
    typeof (d.prepay as Record<string, unknown>).hook === "string"
  );
}

export function ProductFlow({ productId, years, askOpen }: Props) {
  const product = getProduct(productId);
  const character = product ? getCharacter(product.character) : undefined;
  const productTitle = product ? formatProductTitle(product.title, years) : "";

  const [step, setStep] = useState<Step>("landing");
  const [formValues, setFormValues] = useState<BirthFormValues | null>(null);
  const [previewBody, setPreviewBody] = useState<unknown>(null);
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [hash, setHash] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [devOrder, setDevOrder] = useState<{
    orderId: string;
    viewToken: string;
  } | null>(null);
  const [payOrder, setPayOrder] = useState<PayOrder | null>(null);
  const [paying, setPaying] = useState(false);
  /** 입력 단계를 어디서부터 보여 줄지(새로고침·결제 전 화면에서 뒤로) */
  const [intakeStart, setIntakeStart] = useState<IntakeStep>("birth");
  /** 결제 전 화면에서 고른 선택 항목. 주문을 만들 때 합친다 */
  const [extras, setExtras] = useState<ReportExtras>(DEFAULT_EXTRAS);
  /** 초대 링크(?invite=코드)로 들어왔고 아직 쓸 수 있는 코드. 있으면 결제 버튼 대신 '초대받아 무료로 받기' */
  const [invite, setInvite] = useState<string | null>(null);
  /** 사주 목록에서 고른 사람이라 계산이 끝나는 대로 결제 직전 화면으로 간다 */
  const [picked, setPicked] = useState(false);
  /** 회원이 사주 목록에서 골랐다: 혜안아씨가 정보를 묻는 화면과 무료 답 없이, 물어 둔 질문이 없을 때만 질문을 받는다(2027-01-01 사용자 결정) */
  const [member, setMember] = useState(false);
  /** 질문 화면을 고른 사람마다 새로 그린다(이 화면은 떠나도 지워지지 않아 앞사람의 값이 남아 있다) */
  const [round, setRound] = useState(0);
  /** 사주 목록에 적어 둔 지금 사람. 뒤로 가서 고치면 새 사람을 만들지 않고 이 사람을 고친다 */
  const person = useRef<string | null>(null);

  // 초대 코드: 주소의 ?invite= 를 이 탭에 기억해 두고(입력 화면을 오가도 유지), 서버에 아직 쓸 수 있는지 묻는다
  useEffect(() => {
    let alive = true;
    let code: string | null = null;
    try {
      code = new URL(window.location.href).searchParams.get("invite") || sessionStorage.getItem(INVITE_STORAGE_KEY);
    } catch {
      code = null;
    }
    if (!code) return;
    fetch(`/api/invite?code=${encodeURIComponent(code)}`)
      .then((r) => r.json() as Promise<{ ok: boolean }>)
      .then((d) => {
        if (!alive) return;
        try {
          if (d.ok) sessionStorage.setItem(INVITE_STORAGE_KEY, code!);
          else sessionStorage.removeItem(INVITE_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        setInvite(d.ok ? code : null);
      })
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => {
    scrollToTop();
  }, [step]);

  // 들어올 때(다른 화면에 다녀와도): 사주 목록에서 왔으면 고른 대로 연다.
  // 새로고침: 결제 직전 화면까지 갔던 입력이면 같은 해시의 저장본으로 그 화면을 복원한다(다시 요청하지 않는다)
  useEffect(() => {
    let alive = true;
    queueMicrotask(() => {
      if (!alive) return;
      try {
        const mid = loadJson<{ values: BirthFormValues; step: IntakeStep | "landing" | "prepay" | "ask"; member?: boolean }>(INTAKE_STORAGE_KEY);
        setMember(mid?.member === true);
        if (mid?.step === "landing" || mid?.step === "prepay" || mid?.step === "ask") {
          // 이 화면은 떠나도 지워지지 않아 앞사람 것이 남아 있을 수 있다
          person.current = null;
          setPayOrder(null);
          setError(null);
          setExtras({ ...DEFAULT_EXTRAS, ...(loadJson<ReportExtras>(EXTRAS_STORAGE_KEY) ?? {}) });
          if (mid.step === "landing") {
            setFormValues(null);
            return setStep("landing");
          }
          saveJson(INTAKE_STORAGE_KEY, { ...mid, step: "question" });
          if (mid.step === "prepay") return showPrepay(mid.values, true);
          setFormValues(mid.values);
          setIntakeStart("question");
          setRound((n) => n + 1);
          return setStep("form");
        }
        const last = loadLastPrepay();
        const raw = sessionStorage.getItem(INPUT_STORAGE_KEY);
        if (!last?.onPrepay || !raw) {
          // 입력 단계 중간이었으면 그 단계부터 이어 간다
          if (mid?.values && (INTAKE_ORDER as readonly string[]).includes(mid.step)) {
            person.current = findPerson(browserStore(), mid.values)?.id ?? null;
            setFormValues({ ...DEFAULT_BIRTH_VALUES, ...mid.values });
            setIntakeStart(mid.step);
            setStep("form");
            return;
          }
          // 같은 폰으로 다시 접속: 이 기기에서 끝낸 무료 대화가 있으면 그 대화의 [응, 알려줘] 화면으로(AI를 다시 부르지 않는다)
          const finished = loadFinishedChat(browserStore());
          if (finished) {
            person.current = findPerson(browserStore(), finished)?.id ?? null;
            setFormValues({ ...DEFAULT_BIRTH_VALUES, ...finished });
            setIntakeStart("question");
            setStep("form");
          }
          return;
        }
        const values = JSON.parse(raw) as BirthFormValues;
        const body = toPreviewPayload(values, new Date());
        const h = inputHash(body);
        if (h !== last.hash) return;
        person.current = findPerson(browserStore(), values)?.id ?? null;
        setFormValues(values);
        setPreviewBody(body);
        setHash(h);
        setPreview(last.preview);
        setExtras({ ...DEFAULT_EXTRAS, ...(loadJson<ReportExtras>(EXTRAS_STORAGE_KEY) ?? {}) });
        setStep("prepay");
      } catch {
        /* ignore: 복원 실패는 처음 화면으로 */
      }
    });
    return () => {
      alive = false;
    };
  }, []);

  if (!product || !product.enabled || !character) {
    return (
      <main className="flex min-h-dvh items-center justify-center text-sm text-white/70">
        상품을 찾을 수 없어.
      </main>
    );
  }

  const shellStyle = {
    ["--accent" as string]: product.theme.accent,
    background: product.theme.main,
  };

  /** 첫 화면에서 고민을 고르면 입력 단계(생년월일)로 */
  function startIntake(concern: Concern) {
    const values = { ...(formValues ?? DEFAULT_BIRTH_VALUES), concern };
    setFormValues(values);
    setIntakeStart("birth");
    saveJson(INTAKE_STORAGE_KEY, { values, step: "birth" });
    setStep("form");
  }

  function changeExtras(next: ReportExtras) {
    setExtras(next);
    saveJson(EXTRAS_STORAGE_KEY, next);
  }

  /** 결제 직전 화면으로. fromList: 사주 목록에서 골랐다(입력을 마치고 왔을 때만 3초 연출을 보여 준다) */
  function showPrepay(values: BirthFormValues, fromList = false) {
    const body = toPreviewPayload(values, new Date());
    saveJson(INPUT_STORAGE_KEY, values);
    person.current = rememberPerson(browserStore(), values, person.current, values.question);
    setPicked(fromList);
    setFormValues(values);
    setPreviewBody(body);
    setError(null);
    // 같은 입력값이면 저장된 미리보기를 그대로 쓴다. 입력값이 바뀌면(해시가 다르면) 새로 받는다
    const h = inputHash(body);
    setHash(h);
    const cached = loadPrepay(h);
    if (cached) {
      setPreview(cached.preview);
      savePrepay({ hash: h, onPrepay: true });
      setStep("prepay");
      return;
    }
    setStep("analyzing");
  }

  /** 개발 환경 전용: 결제 단계 대신 입력값으로 바로 리포트 생성을 시작한다(/api/dev/start). 운영에서는 이 함수를 쓰지 않는다 */
  async function handleDevPay(devAsOf?: string) {
    if (!previewBody || typeof previewBody !== "object") return;
    setError(null);
    // asOf: 개발 입력칸 값이 있으면 그 시각, 없으면 서버가 정한다(DEV_NOW가 있으면 그 시각)
    const { asOf: _omit, ...base } = previewBody as Record<string, unknown>;
    void _omit;
    const withSel = withExtras(base, extras);
    const rest = devAsOf ? { ...withSel, asOf: devAsOf } : withSel;
    try {
      const res = await fetch("/api/dev/start", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(rest),
      });
      if (!res.ok) throw new Error("start failed");
      const data = (await res.json()) as { orderId: string; viewToken: string };
      setDevOrder({ orderId: data.orderId, viewToken: data.viewToken });
      // 개발 모드에서는 이 시작이 결제 완료를 대신한다. 실제 결제에서는 결제 확정 서버 처리에서 같은 이벤트를 기록한다
      trackOnce(
        hash,
        "pay_complete",
        loadPrepay(hash)?.firstWords?.mode ?? "code",
      );
      setStep("report");
    } catch {
      setError("리포트 생성을 시작하지 못했어.");
    }
  }

  /** 결제: 서버에 주문(pending)을 만들고 결제 시트를 연다. 금액·주문번호는 서버가 정한다 */
  async function handlePay() {
    if (paying || !previewBody || typeof previewBody !== "object") return;
    setError(null);
    setPaying(true);
    const { asOf: _omit, ...base } = previewBody as Record<string, unknown>;
    void _omit;
    try {
      const res = await fetch("/api/order/create", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...withExtras(base, extras), productId, agreed: true }),
      });
      if (res.status === 429) throw new Error("rate");
      if (!res.ok) throw new Error("create failed");
      const data = (await res.json()) as PayOrder;
      setPayOrder(data);
    } catch (e) {
      setError(e instanceof Error && e.message === "rate" ? "요청이 너무 많아." : "결제를 준비하지 못했어.");
    } finally {
      setPaying(false);
    }
  }

  /** 초대 링크로 받기: 결제 없이 주문을 만들고 바로 리포트 화면으로 간다. 코드를 다 썼으면 결제 버튼으로 돌아간다 */
  async function handleInvite() {
    if (paying || !invite || !previewBody || typeof previewBody !== "object") return;
    setError(null);
    setPaying(true);
    const { asOf: _omit, ...base } = previewBody as Record<string, unknown>;
    void _omit;
    try {
      const res = await fetch("/api/order/invite", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ...withExtras(base, extras), productId, agreed: true, invite }),
      });
      if (res.status === 409) {
        setInvite(null);
        try {
          sessionStorage.removeItem(INVITE_STORAGE_KEY);
        } catch {
          /* ignore */
        }
        throw new Error("used");
      }
      if (res.status === 429) throw new Error("rate");
      if (!res.ok) throw new Error("failed");
      const data = (await res.json()) as { reportUrl: string };
      try {
        sessionStorage.removeItem(INVITE_STORAGE_KEY);
      } catch {
        /* ignore */
      }
      window.location.assign(data.reportUrl);
    } catch (e) {
      const m = e instanceof Error ? e.message : "";
      setError(m === "used" ? "초대 링크를 이미 다 썼어." : m === "rate" ? "요청이 너무 많아." : "리포트를 시작하지 못했어.");
      setPaying(false);
    }
  }

  const birth = formValues && birthIn(formValues);

  function handlePreviewDone(data: unknown) {
    if (!isPreviewResult(data)) {
      setError("팔자를 읽는 중 문제가 생겼어. 다시 한번 해볼래?");
      setStep("form");
      return;
    }
    savePrepay({ hash, preview: data, at: Date.now(), onPrepay: true });
    setPreview(data);
    setStep("prepay");
  }

  return (
    <div
      className="flex min-h-dvh justify-center"
      style={{ background: "#1a1228" }}
    >
      <div
        key={step}
        className="screen-enter relative w-full max-w-[375px] min-h-dvh shadow-2xl"
        style={shellStyle}
      >
        {step === "landing" && (
          <Landing
            product={product}
            character={character}
            productTitle={productTitle}
            mainYear={years.main}
            onPickConcern={startIntake}
          />
        )}

        {step === "form" && (
          <>
            <IntakeSteps
              key={round}
              product={product}
              character={character}
              productTitle={productTitle}
              initial={formValues ?? DEFAULT_BIRTH_VALUES}
              startStep={intakeStart}
              member={member}
              onProgress={(values, s) => {
                setFormValues(values);
                saveJson(INTAKE_STORAGE_KEY, { values, step: s });
                // 이름과 필수 동의까지 마쳤다: 사주 목록에 적어 둔다
                if (s === "question") person.current = rememberPerson(browserStore(), values, person.current);
              }}
              onSubmit={(values) => showPrepay(values)}
              onBack={() => setStep("landing")}
            />
            {error ? (
              <p
                className="px-5 pb-6 text-center text-[13px] text-red-300"
                role="alert"
              >
                {error}
              </p>
            ) : null}
          </>
        )}

        {step === "analyzing" && previewBody != null ? (
          <AnalyzingLoader
            key={hash}
            product={product}
            character={character}
            productTitle={productTitle}
            requestBody={previewBody}
            minMs={picked ? 0 : ANALYZING_MIN_MS}
            onDone={handlePreviewDone}
          />
        ) : null}

        {step === "prepay" && preview ? (
          <PrePayScreen
            key={hash}
            product={product}
            character={character}
            productTitle={productTitle}
            preview={preview}
            hash={hash}
            requestBody={previewBody}
            onBack={() => {
              savePrepay({ hash, onPrepay: false });
              setIntakeStart("question");
              setStep("form");
            }}
            extras={extras}
            onExtrasChange={changeExtras}
            noQuestion={!formValues?.question?.trim()}
            picked={picked}
            onPay={handlePay}
            onInvite={invite ? handleInvite : undefined}
            askBirth={askOpen && birth && !surelyTooYoung(birth) ? birth : null}
            onDevPay={process.env.NODE_ENV !== "production" ? handleDevPay : undefined}
            payError={error}
          />
        ) : null}

        {step === "report" && devOrder ? (
          <ReportView
            orderId={devOrder.orderId}
            viewToken={devOrder.viewToken}
          />
        ) : null}
      </div>
      {/* 결제 시트는 화면 전환 애니메이션(transform) 밖에 둬서 화면 전체를 덮게 한다 */}
      {step === "prepay" && payOrder ? (
        <PaySheet
          order={payOrder}
          accent={product.theme.accent}
          onClose={() => setPayOrder(null)}
        />
      ) : null}
    </div>
  );
}
