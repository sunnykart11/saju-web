"use client";

import { useState } from "react";
import { HOUR_OPTIONS, MINUTE_OPTIONS } from "@/lib/birth";
import { draftOf, readDraft, type BirthDraft } from "@/lib/member/birth-form";
import type { MemberBirth } from "@/lib/member/members";

type Props = {
  /** 고칠 때는 지금 값 */
  initial: MemberBirth | null;
  accent: string;
  submitLabel: string;
  /** 처음부터 보여 줄 말(서버가 이 생일을 받지 않았을 때) */
  problem?: string | null;
  /** 받지 못하면 손님에게 할 말을 돌려준다 */
  onSubmit: (birth: MemberBirth) => Promise<string | null>;
  onCancel?: () => void;
};

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
const MONTHS = range(1, 12);

/** 생일 정보 한 장: 달력·날짜·시간·성별. 잘못 넘어가지 않게 고르기 전에는 비워 둔다 */
export function BirthForm({ initial, accent, submitLabel, problem = null, onSubmit, onCancel }: Props) {
  const [draft, setDraft] = useState<BirthDraft>(() => draftOf(initial));
  // 만 14세부터 쓸 수 있어 그보다 뒤에 태어난 해는 보여 주지 않는다
  const [years] = useState(() => range(1920, new Date().getFullYear() - 14).reverse());
  const [notice, setNotice] = useState<string | null>(problem);
  const [busy, setBusy] = useState(false);

  const patch = (p: Partial<BirthDraft>) => {
    setNotice(null);
    setDraft((d) => ({ ...d, ...p }));
  };

  async function submit() {
    if (busy) return;
    const r = readDraft(draft);
    if ("problem" in r) return setNotice(r.problem);
    setBusy(true);
    const refused = await onSubmit(r.birth);
    setBusy(false);
    setNotice(refused);
  }

  const field = "w-full rounded-xl border border-white/15 bg-white/5 px-2.5 py-3 text-[16px] text-white outline-none focus:border-[var(--accent)] disabled:opacity-40";
  const pill = (on: boolean) => ({ className: `pressable rounded-xl border py-2.5 text-[14.5px] ${on ? "border-transparent font-semibold text-[#2B1E3F]" : "border-white/20 text-white/75"}`, style: on ? { background: accent } : undefined, "aria-pressed": on });
  const select = (label: string, empty: string, value: number | null, options: number[], unit: string, set: (n: number | null) => void, disabled = false) => (
    <select className={field} value={value ?? ""} disabled={disabled} onChange={(e) => set(e.target.value === "" ? null : Number(e.target.value))} aria-label={label}>
      <option value="" className="text-black">
        {empty}
      </option>
      {options.map((n) => (
        <option key={n} value={n} className="text-black">
          {n}
          {unit}
        </option>
      ))}
    </select>
  );

  return (
    <section className="space-y-2.5 rounded-2xl border border-[rgba(247,239,220,.14)] bg-[#382a50] p-4" style={{ "--accent": accent } as React.CSSProperties} aria-label="태어난 날" data-testid="birth-form">
      <div className="grid grid-cols-2 gap-2">
        <button type="button" {...pill(draft.calendar === "solar")} onClick={() => patch({ calendar: "solar", isLeapMonth: false })}>
          양력
        </button>
        <button type="button" {...pill(draft.calendar === "lunar")} onClick={() => patch({ calendar: "lunar", day: draft.day === 31 ? null : draft.day })}>
          음력
        </button>
      </div>
      <div className="grid grid-cols-[1.25fr_1fr_1fr] gap-2">
        {select("태어난 해", "연도", draft.year, years, "년", (year) => patch({ year }))}
        {select("태어난 달", "월", draft.month, MONTHS, "월", (month) => patch({ month }))}
        {select("태어난 날", "일", draft.day, range(1, draft.calendar === "lunar" ? 30 : 31), "일", (day) => patch({ day }))}
      </div>
      {draft.calendar === "lunar" ? (
        <label className="flex items-center gap-2 px-0.5 text-[13.5px] text-white/75">
          <input type="checkbox" className="h-4 w-4" checked={draft.isLeapMonth} onChange={(e) => patch({ isLeapMonth: e.target.checked })} />
          윤달에 태어났어
        </label>
      ) : null}
      <div className="grid grid-cols-2 gap-2">
        {select("태어난 시", "시", draft.timeUnknown ? null : draft.hour, HOUR_OPTIONS, "시", (hour) => patch({ hour, minute: draft.minute ?? 0 }), draft.timeUnknown)}
        {select("태어난 분", "분", draft.timeUnknown ? null : draft.minute, MINUTE_OPTIONS, "분", (minute) => patch({ minute }), draft.timeUnknown)}
      </div>
      <label className="flex items-center gap-2 px-0.5 text-[13.5px] text-white/75">
        <input type="checkbox" className="h-4 w-4" checked={draft.timeUnknown} onChange={(e) => patch({ timeUnknown: e.target.checked })} />
        시간은 몰라
      </label>
      <div className="grid grid-cols-2 gap-2">
        <button type="button" {...pill(draft.gender === "F")} onClick={() => patch({ gender: "F" })}>
          여자
        </button>
        <button type="button" {...pill(draft.gender === "M")} onClick={() => patch({ gender: "M" })}>
          남자
        </button>
      </div>
      {notice ? <p className="text-[13px] leading-relaxed text-red-300" role="alert">{notice}</p> : null}
      <div className="flex gap-2 pt-1">
        {onCancel ? (
          <button type="button" onClick={onCancel} disabled={busy} className="flex-1 rounded-xl border border-white/25 py-3.5 text-[15px] text-white/85">
            그대로 둘게
          </button>
        ) : null}
        <button type="button" onClick={() => void submit()} disabled={busy} className="pressable flex-[1.4] rounded-xl py-3.5 text-[15px] font-semibold text-[#2B1E3F] disabled:opacity-50" style={{ background: accent }} data-testid="birth-submit">
          {busy ? "확인하는 중" : submitLabel}
        </button>
      </div>
    </section>
  );
}
