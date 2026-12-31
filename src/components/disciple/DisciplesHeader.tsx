import Link from "next/link";

/** 제자 상담소 화면의 머리: 뒤로(새 첫 화면) · 제목 · 복주머니 잔액 */
export function DisciplesHeader({ title, balance, back = "/ask" }: { title: string; balance?: number | null; back?: string }) {
  return (
    <header className="flex items-center gap-2 px-4 py-3">
      <Link href={back} className="pressable -ml-1 rounded-full px-2 py-1 text-[15px] text-white/75" aria-label="뒤로">
        ←
      </Link>
      <h1 className="flex-1 truncate text-[15.5px] font-semibold">{title}</h1>
      {typeof balance === "number" ? (
        <Link href="/me" className="rounded-full border border-[#C9A35B]/60 px-3 py-1 text-[12.5px] text-[#E9D08A]" data-testid="pouch-balance">
          복주머니 {balance}
        </Link>
      ) : null}
    </header>
  );
}
