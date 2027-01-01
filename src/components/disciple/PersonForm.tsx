"use client";

import { useState } from "react";
import type { MemberBirth } from "@/lib/member/members";
import { BirthForm } from "./BirthForm";

/** 이름이 빠졌으면 손님에게 할 말 */
export const nameProblem = (name: string): string | null => (name.trim() ? null : "뭐라고 부를지 알려 줘.");

/** 이름(호칭)을 받는 칸 */
export function NameField({ value, onChange }: { value: string; onChange: (next: string) => void }) {
  return (
    <label className="block text-[13.5px] text-white/80">
      뭐라고 부를까?
      <input
        className="mt-1.5 w-full rounded-xl border border-white/20 bg-white/5 px-3.5 py-3 text-[16px] text-white outline-none placeholder:text-white/40 focus:border-[#C9A35B]"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={20}
        autoComplete="off"
        placeholder="이름이나 애칭"
      />
    </label>
  );
}

type Props = { accent: string; save: string; /** 받지 못하면 손님에게 할 말을 돌려준다 */ onSave: (p: { name: string; birth: MemberBirth }) => Promise<string | null> };

/**
 * 사주 등록하기('내 정보', 회원만, 2027-01-01 사용자 결정): 이름과 생일·시간·성별만 한 장에서 받는다. 동의는 가입할 때 받았다.
 * 요즘 마음에 걸리는 것(고민)은 여기서 묻지 않고, 전체 사주를 보러 갈 때 한 번 고른다(PeopleSheet NameSheet)
 */
export function PersonForm({ accent, save, onSave }: Props) {
  const [name, setName] = useState("");
  return (
    <BirthForm
      initial={null}
      accent={accent}
      save={save}
      check={() => nameProblem(name)}
      top={
        <>
          <NameField value={name} onChange={setName} />
          <p className="pt-4 text-[13.5px] text-white/80">언제 태어났어?</p>
        </>
      }
      onSubmit={(birth) => onSave({ name: name.trim(), birth })}
    />
  );
}
