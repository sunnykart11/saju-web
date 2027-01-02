import type { ReactNode } from "react";

type Props = { /** 없으면 닫기만 보인다 */ title?: string; sub?: ReactNode; label: string; testId: string; onClose: () => void; children: ReactNode };

/** 아래에서 올라오는 창(가입하기·사주 목록·질문 하나 결제). 바깥을 누르거나 '닫기'를 누르면 닫힌다 */
export function Sheet({ title, sub, label, testId, onClose, children }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-label={label} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="screen-enter max-h-[92dvh] w-full max-w-[375px] overflow-y-auto rounded-t-2xl bg-[#382a50] px-5 pt-5 pb-7 text-[#F7EFDC]" data-testid={testId}>
        <div className="flex items-start justify-between gap-3">
          {title ? <h2 className="text-[18px] leading-snug font-semibold">{title}</h2> : <span />}
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 shrink-0 px-2 py-1 text-[14px] text-white/60">
            닫기
          </button>
        </div>
        {sub ? <p className="mt-1 text-[13.5px] leading-relaxed break-keep text-white/70">{sub}</p> : null}
        <div className="mt-4">{children}</div>
      </div>
    </div>
  );
}
