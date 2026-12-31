"use client";

import { LoginPanel, type LoginMethods } from "./LoginPanel";
import { Sheet } from "./Sheet";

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
export function LoginSheet({ title, sub, onClose, ...panel }: Props) {
  return (
    <Sheet title={title} sub={sub} label="가입하기" testId="login-sheet" onClose={onClose}>
      <LoginPanel {...panel} />
    </Sheet>
  );
}
