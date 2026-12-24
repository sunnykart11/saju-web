/** 자주 묻는 질문(결제 직전 화면 맨 아래) */
const FAQS = [
  {
    q: "태어난 시간 몰라도 돼?",
    a: "괜찮아. 시주를 빼고 삼주로 풀어줄게. 다만 자녀운·말년운은 출생시를 알면 더 정확해져.",
  },
  {
    q: "언제 받아?",
    a: "결제하면 바로 만들기 시작해서 보통 3분 안에 화면에 떠. 이메일을 적어 두면 PDF도 보내줄게.",
  },
  {
    q: "내 정보 저장돼?",
    a: "발송이 끝나면 입력한 사주 정보는 바로 지워. 리포트는 메일 링크가 열려 있는 30일 동안만 보관하고, 그 뒤엔 자동으로 삭제돼.",
  },
  {
    q: "환불은?",
    a: "AI 리포트 생성이 시작되면 디지털 콘텐츠 특성상 청약철회가 제한돼. 다만 미발송 오류는 전액 환불해.",
  },
] as const;

export function Faq() {
  return (
    <section className="mt-12 px-5 pb-28" data-testid="faq">
      <h2 className="font-serif text-[17px] font-semibold">자주 묻는 질문</h2>
      <ul className="mt-3 divide-y divide-white/10">
        {FAQS.map((item) => (
          <li key={item.q}>
            <details className="group py-3">
              <summary className="cursor-pointer list-none text-[14px] font-medium marker:content-none">
                <span className="flex items-center justify-between gap-3">
                  {item.q}
                  <span className="text-white/40 transition group-open:rotate-45">+</span>
                </span>
              </summary>
              <p className="mt-2 text-[13px] leading-relaxed text-white/65">{item.a}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  );
}
