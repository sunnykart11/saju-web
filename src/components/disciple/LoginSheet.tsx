"use client";

import type { ReactNode } from "react";
import { LoginPanel, type LoginMethods } from "./LoginPanel";
import { Sheet } from "./Sheet";

type Props = {
  title: string;
  sub: ReactNode;
  methods: LoginMethods;
  back: string;
  accent: string;
  beforeKakao?: () => Promise<boolean>;
  /** 카카오톡을 거쳐 다른 브라우저로 돌아온 손님: '여기서 이어서 하기'를 먼저 보여 준다 */
  resume?: boolean;
  onDone: (created: boolean) => void;
  onClose: () => void;
};

/** 아래에서 올라오는 가입 화면(답을 듣기 직전, 전체 사주를 결제하고 기다리는 동안) */
export function LoginSheet({ title, sub, onClose, ...panel }: Props) {
  return (
    <Sheet title={title} sub={sub} label="가입하기" testId="login-sheet" onClose={onClose}>
      <LoginPanel {...panel} />
    </Sheet>
  );
}
