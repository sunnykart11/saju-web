"use client";

import { useState } from "react";
import { CONCERN_BUTTONS } from "@/config/intake-lines";
import type { Concern } from "@/lib/birth";
import type { MemberBirth } from "@/lib/member/members";
import { BirthForm } from "./BirthForm";

export type PersonDraft = { name: string; concern: Concern | null };
export const EMPTY_PERSON: PersonDraft = { name: "", concern: null };

/** 이름이나 고민이 빠졌으면 손님에게 할 말 */
export const personProblem = ({ name, concern }: PersonDraft): string | null => (!name.trim() ? "뭐라고 부를지 알려 줘." : concern ? null : "마음에 걸리는 걸 하나 골라 줘.");

/** 이름과 고민을 받는 칸 */
export function PersonFields({ value, accent, onChange }: { value: PersonDraft; accent: string; onChange: (next: PersonDraft) => void }) {
  return (
    <div className="space-y-4">
      <label className="block text-[13.5px] text-white/80">
        뭐라고 부를까?
        <input
          className="mt-1.5 w-full rounded-xl border border-white/20 bg-white/5 px-3.5 py-3 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-[#C9A35B]"
          value={value.name}
          onChange={(e) => onChange({ ...value, name: e.target.value })}
          maxLength={20}
          autoComplete="off"
          placeholder="이름이나 애칭"
        />
      </label>
      <div>
        <p className="text-[13.5px] text-white/80">요즘 가장 마음에 걸리는 건?</p>
        <div className="mt-1.5 grid grid-cols-3 gap-2">
          {CONCERN_BUTTONS.map((b) => (
            <button
              key={b.value}
              type="button"
              aria-pressed={value.concern === b.value}
              onClick={() => onChange({ ...value, concern: b.value })}
              className={`pressable rounded-xl border px-1 py-2.5 text-[13px] break-keep ${value.concern === b.value ? "border-transparent font-semibold text-[#2B1E3F]" : "border-white/20 text-white/80"}`}
              style={value.concern === b.value ? { background: accent } : undefined}
            >
              {b.label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

type Props = { accent: string; save: string; /** 받지 못하면 손님에게 할 말을 돌려준다 */ onSave: (p: { name: string; concern: Concern; birth: MemberBirth }) => Promise<string | null> };

/** 사주 등록하기('내 정보', 회원만, 2027-01-01 사용자 결정): 혜안아씨가 하나씩 묻던 이름·고민·생일을 한 장에서 받는다. 동의는 가입할 때 받았다 */
export function PersonForm({ accent, save, onSave }: Props) {
  const [who, setWho] = useState<PersonDraft>(EMPTY_PERSON);
  return (
    <BirthForm
      initial={null}
      accent={accent}
      save={save}
      check={() => personProblem(who)}
      top={
        <>
          <PersonFields value={who} accent={accent} onChange={setWho} />
          <p className="pt-4 text-[13.5px] text-white/80">언제 태어났어?</p>
        </>
      }
      onSubmit={(birth) => onSave({ name: who.name.trim(), concern: who.concern!, birth })}
    />
  );
}
