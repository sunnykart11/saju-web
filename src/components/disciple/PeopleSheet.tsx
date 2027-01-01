"use client";

import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import Link from "next/link";
import { trackHomeStep } from "@/lib/analytics-events";
import { browserStore } from "@/lib/chat/device";
import { birthText } from "@/lib/member/birth-form";
import { CONCERN_BUTTONS } from "@/config/intake-lines";
import { changeSaved, isNameless, peopleRows, readPeople, rememberPerson, startNew, startWith, valuesOf, type PersonRow, type SavedPerson } from "@/lib/people";
import { useHomeMember } from "./HomeTop";
import { NameField, nameProblem } from "./PersonForm";
import { Sheet } from "./Sheet";

/** 혜안아씨 전체 사주가 열리는 주소 */
const READING = "/lifetime";
/** 회원이 사주를 등록하는 곳('내 정보'의 사주 목록, 2027-01-01 사용자 결정) */
const REGISTER = "/me?add=1";
const GOLD = "#C9A35B";

/**
 * 첫 화면의 혜안아씨 전체 사주 카드(2026-12-31). 등록한 사람이 있으면 누구 사주를 볼지 먼저 묻는다.
 * 없으면 가입하지 않은 손님은 혜안아씨가 하나씩 묻는 화면으로, 회원은 사주를 등록하는 화면으로 간다.
 */
export function MasterLink({ className, style, children }: { className?: string; style?: CSSProperties; children: ReactNode }) {
  const { me, failed } = useHomeMember();
  const [device, setDevice] = useState<SavedPerson[]>([]);
  const [open, setOpen] = useState(false);
  /** 회원 정보를 읽기 전에 눌렀다. 읽고 나서 연다 */
  const [wanted, setWanted] = useState(false);
  const link = useRef<HTMLAnchorElement>(null);
  const pass = useRef(false);
  const rows = peopleRows(device, me?.member);
  const ready = me !== null || failed;

  useEffect(() => {
    if (!wanted) return;
    // 회원 정보가 늦게 오면 기다리게 하지 않고 입력 화면으로 간다
    const t = setTimeout(
      () => {
        setWanted(false);
        if (rows.length) return setOpen(true);
        pass.current = true;
        link.current?.click();
      },
      ready ? 0 : 1500,
    );
    return () => clearTimeout(t);
  }, [wanted, ready, rows.length]);

  // 떠난 화면은 지워지지 않고 숨어 있다. 돌아왔을 때 목록이 열려 있지 않게 한다
  useEffect(() => () => queueMicrotask(() => setOpen(false)), []);

  return (
    <>
      <Link
        ref={link}
        href={me?.member ? REGISTER : READING}
        className={`${className ?? ""} aria-busy:opacity-70`}
        style={style}
        data-testid="home-master"
        aria-busy={wanted}
        onClick={(e) => {
          if (pass.current) return void (pass.current = false);
          trackHomeStep("home_full");
          const saved = readPeople(browserStore());
          setDevice(saved);
          if (peopleRows(saved, me?.member).length) setOpen(true);
          else if (ready) return;
          else setWanted(true);
          e.preventDefault();
        }}
      >
        {children}
      </Link>
      {open ? <PeopleSheet rows={rows} member={Boolean(me?.member)} onChange={() => setDevice(readPeople(browserStore()))} onClose={() => setOpen(false)} /> : null}
    </>
  );
}

type SheetProps = { rows: PersonRow[]; member: boolean; /** 이 기기의 목록이 바뀌었다 */ onChange: () => void; onClose: () => void };

/** 사주 목록: 등록한 사람을 고르면 결제 직전 화면으로(회원은 물어 둔 질문이 없으면 질문부터), 새로운 사람이면 등록하러 */
export function PeopleSheet({ rows, member, onChange, onClose }: SheetProps) {
  /** 고민을 아직 고르지 않은 사람('내 정보'에서 등록했거나, 제자에게만 생일을 알려 준 나)을 골랐다 */
  const [naming, setNaming] = useState<PersonRow | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  if (naming) return <NameSheet row={naming} onClose={onClose} />;
  return (
    <Sheet title="사주 목록" sub="누구 사주를 볼지 골라 줘." label="사주 목록" testId="people-sheet" onClose={onClose}>
      <ul className="space-y-2">
        {rows.map((p) => {
          const { concern } = p;
          const face = (
            <>
              <b className="block truncate text-[15.5px] font-semibold">{p.name}</b>
              <span className="mt-0.5 block text-[12.5px] text-white/65">{birthText(p.birth)}</span>
            </>
          );
          const box = "pressable block min-w-0 flex-1 py-3 pl-4 text-left";
          return (
            <li key={p.id} className="rounded-2xl border border-[rgba(247,239,220,.18)] bg-white/5" data-testid="person">
              <div className="flex items-center">
                {concern ? (
                  <Link href={READING} onClick={() => startWith({ ...p, concern }, browserStore(), member)} className={box}>
                    {face}
                  </Link>
                ) : (
                  <button type="button" onClick={() => setNaming(p)} className={box}>
                    {face}
                  </button>
                )}
                {p.saved ? (
                  <span aria-hidden className="shrink-0 px-4 text-[18px] text-[#C9A35B]">
                    ›
                  </span>
                ) : (
                  <button type="button" onClick={() => setRemoving(p.id)} className="shrink-0 px-4 py-3 text-[12.5px] text-white/55 underline underline-offset-2" aria-label={`${p.name} 지우기`}>
                    지우기
                  </button>
                )}
              </div>
              {removing === p.id ? (
                <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 py-2.5 text-[13px]" role="alertdialog" aria-label="지우기 확인">
                  <span>목록에서 지울까?</span>
                  <span className="flex gap-2">
                    <button type="button" onClick={() => setRemoving(null)} className="rounded-lg border border-white/25 px-3 py-1.5">
                      그만두기
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        changeSaved(browserStore(), p, null);
                        setRemoving(null);
                        onChange();
                      }}
                      className="rounded-lg bg-red-300 px-3 py-1.5 font-semibold text-[#2B1E3F]"
                    >
                      지우기
                    </button>
                  </span>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
      <Link href={member ? REGISTER : READING} onClick={() => member || startNew()} className="pressable mt-3 block rounded-xl py-3.5 text-center text-[15px] font-semibold text-[#2B1E3F]" style={{ background: GOLD }} data-testid="person-new">
        새로운 사람 등록하기
      </Link>
      <p className="mt-3 text-center text-[12px] leading-relaxed text-white/55">
        {member ? "고치거나 지우는 건 " : "이 폰에서 7일 동안 기억해. 로그인하면 계속 남아. "}
        <Link href="/me" className="underline underline-offset-2">
          {member ? "내 정보" : "로그인"}
        </Link>
        {member ? "에서 할 수 있어." : null}
      </p>
    </Sheet>
  );
}

/**
 * 회원이 고민을 아직 고르지 않은 사람의 전체 사주를 볼 때: 리포트가 무엇을 중심으로 풀지(고민)만 마저 받는다. 고르면 바로 넘어간다.
 * 제자에게만 알려 준 생일이라 이름을 모르면 이름도 받는다(나머지 동의는 가입할 때 받았다)
 */
export function NameSheet({ row, onClose }: { row: PersonRow; onClose: () => void }) {
  const known = !isNameless(row);
  const [name, setName] = useState(known ? row.name : "");
  const [notice, setNotice] = useState<string | null>(null);
  return (
    <Sheet title={known ? "하나만 더 알려 줘" : "두 가지만 더 알려 줘"} sub={known ? `${row.name} · ${birthText(row.birth)}` : birthText(row.birth)} label={known ? "고민" : "이름과 고민"} testId="person-name" onClose={onClose}>
      <div className="space-y-4">
        {known ? null : (
          <NameField
            value={name}
            onChange={(next) => {
              setNotice(null);
              setName(next);
            }}
          />
        )}
        <div>
          <p className="text-[13.5px] text-white/80">요즘 가장 마음에 걸리는 건?</p>
          <div className="mt-1.5 grid grid-cols-3 gap-2">
            {CONCERN_BUTTONS.map((b) => (
              <Link
                key={b.value}
                href={READING}
                className="pressable rounded-xl border border-[#C9A35B]/55 px-1 py-3 text-center text-[13.5px] font-semibold break-keep text-[#F7EFDC]"
                data-testid="person-go"
                onClick={(e) => {
                  const missing = nameProblem(name);
                  if (missing) {
                    e.preventDefault();
                    return setNotice(missing);
                  }
                  const person = { name: name.trim(), birth: row.birth, concern: b.value, question: "" };
                  rememberPerson(browserStore(), valuesOf(person));
                  startWith(person, browserStore(), true);
                }}
              >
                {b.label}
              </Link>
            ))}
          </div>
        </div>
        {notice ? <p className="text-[13px] text-red-300" role="alert">{notice}</p> : null}
        <p className="text-center text-[12px] leading-relaxed break-keep text-white/55">누르면 바로 넘어가. 리포트가 이걸 중심으로 풀어 줘.</p>
      </div>
    </Sheet>
  );
}
