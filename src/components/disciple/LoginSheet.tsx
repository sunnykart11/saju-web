"use client";

import { LoginPanel, type LoginMethods } from "./LoginPanel";

type Props = {
  title: string;
  sub: string;
  methods: LoginMethods;
  back: string;
  accent: string;
  beforeKakao?: () => Promise<boolean>;
  /** 카카오톡을 거쳐 다른 브라우저로 돌아온 손님: '여기서 이어서 하기'를 먼저 보여 준다 */
  resume?: boolean;
  onDone: () => void;
  onClose: () => void;
};

/** 답을 듣기 직전에 아래에서 올라오는 가입 화면 */
export function LoginSheet({ title, sub, methods, back, accent, beforeKakao, resume, onDone, onClose }: Props) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60" role="dialog" aria-modal="true" aria-label="가입하기" onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="screen-enter max-h-[92dvh] w-full max-w-[375px] overflow-y-auto rounded-t-2xl bg-[#382a50] px-5 pt-5 pb-7 text-[#F7EFDC]" data-testid="login-sheet">
        <div className="flex items-start justify-between gap-3">
          <h2 className="text-[18px] leading-snug font-semibold">{title}</h2>
          <button type="button" onClick={onClose} className="-mt-1 -mr-2 px-2 py-1 text-[14px] text-white/60" aria-label="닫기">
            닫기
          </button>
        </div>
        <p className="mt-1 mb-4 text-[13.5px] leading-relaxed text-white/70">{sub}</p>
        <LoginPanel methods={methods} back={back} accent={accent} beforeKakao={beforeKakao} resume={resume} onDone={onDone} />
      </div>
    </div>
  );
}
