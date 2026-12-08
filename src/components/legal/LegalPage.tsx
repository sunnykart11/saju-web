import Link from "next/link";
import type { ReactNode } from "react";

/** 이용약관·개인정보처리방침·환불 규정 공통 틀(모바일 한 단, 어두운 바탕) */
export function LegalPage({ title, children }: { title: string; children: ReactNode }) {
  return (
    <main className="mx-auto min-h-dvh max-w-[420px] px-5 pt-8 pb-12 text-[13.5px] leading-[1.8] text-[#F5F0E8]">
      <Link href="/" className="text-[12px] text-white/50 underline-offset-4 hover:underline">
        ← 혜안아씨로 돌아가기
      </Link>
      <h1 className="mt-4 font-serif text-[21px] font-semibold">{title}</h1>
      <div className="legal mt-6 space-y-4 text-white/85">{children}</div>
    </main>
  );
}

export function Art({ n, title, children }: { n?: number; title: string; children?: ReactNode }) {
  return (
    <section className="pt-2">
      <h2 className="mb-1.5 text-[14.5px] font-semibold text-[#E9D08A]">{n ? `제${n}조 (${title})` : title}</h2>
      {children}
    </section>
  );
}

export function Ol({ items }: { items: ReactNode[] }) {
  return (
    <ol className="list-decimal space-y-1 pl-5 marker:text-white/45">
      {items.map((it, i) => (
        <li key={i}>{it}</li>
      ))}
    </ol>
  );
}

export function Table({ head, rows }: { head: string[]; rows: ReactNode[][] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-[12.5px] leading-[1.6]">
        <thead>
          <tr>
            {head.map((h) => (
              <th key={h} className="border border-white/15 bg-white/5 px-2 py-1.5 text-left font-semibold whitespace-nowrap">
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j} className="border border-white/15 px-2 py-1.5 align-top">
                  {c}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
