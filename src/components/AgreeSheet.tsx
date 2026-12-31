import { Sheet } from "./disciple/Sheet";

/**
 * 결제 전 필수 동의(모두 동의해야 결제로 넘어간다). href가 있으면 "보기"로 해당 문서를 새 탭에 연다.
 * 개인정보 수집·국외 이전 동의와 AI 전송 안내는 입력 화면에서 받는다. 청약철회 제한은 결제 전에 보여야 해서 약관 줄에 함께 적는다
 */
export const AGREE_ITEMS = [
  { key: "age", label: "(필수) 만 14세 이상이며, 만 19세 미만이면 법정대리인의 동의를 받았어요." },
  { key: "terms", label: "(필수) 이용약관에 동의해요. 결제 즉시 제작이 시작되어 단순 변심 환불은 안 돼요.", href: "/terms" },
] as const;
export type AgreeKey = (typeof AGREE_ITEMS)[number]["key"];

type Props = { invited: boolean; accent: string; onAgree: () => void; onClose: () => void };

/**
 * 동의하지 않고 결제 버튼을 누르면 아래에서 올라오는 창(2026-12-31). 두 항목을 보여 주고 버튼 한 번으로 동의와 결제를 함께 한다.
 * 동의는 이 버튼을 누를 때만 생긴다(미리 체크해 두지 않고, 닫으면 아무것도 바뀌지 않는다).
 */
export function AgreeSheet({ invited, accent, onAgree, onClose }: Props) {
  return (
    <Sheet title={`${invited ? "받기" : "결제"} 전에 두 가지만 확인해 줘`} label="필수 동의" testId="agree-sheet" onClose={onClose}>
      <ul className="space-y-3">
        {AGREE_ITEMS.map((it) => (
          <li key={it.key} className="flex items-start gap-3 text-[13.5px] leading-relaxed text-white/85">
            <span className="flex-1 break-keep">{it.label}</span>
            {"href" in it ? (
              <a href={it.href} target="_blank" rel="noopener noreferrer" className="shrink-0 text-white/60 underline underline-offset-2">
                보기
              </a>
            ) : null}
          </li>
        ))}
      </ul>
      <button type="button" onClick={onAgree} className="pressable mt-5 w-full rounded-xl py-3.5 text-[15.5px] font-semibold text-[#2B1E3F]" style={{ background: accent }} data-testid="agree-all">
        모두 동의하고 {invited ? "받기" : "결제하기"}
      </button>
    </Sheet>
  );
}
