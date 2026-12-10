/**
 * 리포트 A4 문서(표지·목차·장 구분·쪽 번호). 같은 장 본문 렌더러(ChapterBody)를 쓰고 종이 바탕으로만 바꾼다.
 * 메일 첨부 PDF와 결제 직전 화면의 A4 미리보기(썸네일)가 모두 이 문서를 쓴다.
 */
import { ChapterBody, type DocChart } from "@/components/report/ReportDocument";
import { renderStatic } from "@/lib/mail/static-markup";
import { termsIn } from "@/lib/glossary-match";
import { sinsalSpotlight } from "@/config/glossary";
import { BUSINESS } from "@/config/business";
import { A4_DOC_CSS } from "./a4-css";

function escapeHtml(raw: string): string {
  return raw.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;").replaceAll('"', "&quot;");
}

type A4Args = {
  docTitle: string;
  name: string;
  chart: DocChart | null;
  oneLine: string | null;
  toc: { id: string; title: string }[];
  sections: Record<string, string>;
  /** 이 사람 원국의 신살 이름(엔진 계산). '자주 듣는 신살' 칸에 '네 사주에 있어' 표시를 붙인다 */
  sinsalNames?: string[];
};

/** 용어 밑줄을 긋지 않는 장(첫마디·편지) — 용어 풀이 쪽에도 이 장의 용어는 모으지 않는다 */
const NO_TERM_IDS = new Set(["intro", "futureLetters"]);

function A4Document(p: A4Args) {
  const p4 = p.chart?.pillars;
  const spotlight = sinsalSpotlight(p.sinsalNames ?? []);
  const shown = new Set(spotlight.map((s) => s.entry.term));
  // 신살 칸에 이미 긴 풀이가 있는 용어는 아래 목록에서 뺀다
  const terms = termsIn(p.toc.filter((t) => !NO_TERM_IDS.has(t.id)).map((t) => p.sections[t.id] ?? "")).filter((e) => !shown.has(e.term));
  return (
    <div className="a4">
      <section className="a4-cover">
        <div>
          <p className="eyebrow">혜안아씨 리포트</p>
          <h1 className="a4-serif">{p.docTitle}</h1>
          <p className="for">{p.name}의 풀이</p>
          {p.chart && p4 ? (
            <div className="pillars">
              {(
                [
                  ["시", p4.hour],
                  ["일", p4.day],
                  ["월", p4.month],
                  ["년", p4.year],
                ] as const
              ).map(([label, pl]) => (
                <div className="pillar" key={label}>
                  <small>{label}</small>
                  <b className="a4-serif">{pl ? `${pl.stem}${pl.branch}` : "모름"}</b>
                </div>
              ))}
            </div>
          ) : null}
        </div>
        <div>
          {p.oneLine ? <p className="core a4-serif">{p.oneLine}</p> : null}
        </div>
        <p className="brand">혜안아씨 · 명리학에 기반한 참고용 콘텐츠</p>
      </section>

      <section className="a4-toc">
        <h2 className="a4-serif">목차</h2>
        <ol>
          {p.toc.map((t, i) => (
            <li key={t.id}>
              <em>{i + 1}</em>
              <span>{t.title}</span>
            </li>
          ))}
        </ol>
      </section>

      {p.toc.map((t, i) => (
        <section className="a4-ch" key={t.id}>
          <div className="a4-ch-head" data-title={t.title}>
            <small>CHAPTER {String(i + 1).padStart(2, "0")}</small>
            <h2 className="a4-serif">{t.title}</h2>
          </div>
          <div className="rd">
            <ChapterBody id={t.id} title={t.title} md={p.sections[t.id] ?? ""} />
          </div>
        </section>
      ))}

      <section className="a4-gloss">
        <h2 className="a4-serif">용어 풀이</h2>
        <div className="a4-sinsal">
          <h3 className="a4-serif">자주 듣는 신살</h3>
          {spotlight.map(({ entry, has }) => (
            <div key={entry.term}>
              <p className="name">
                {entry.term} <small>{entry.hanja}</small>
                {has ? <em>네 사주에 있어</em> : null}
              </p>
              <p className="more">{entry.more ?? entry.desc}</p>
            </div>
          ))}
        </div>
        {terms.length ? (
          <>
            <p className="lead">본문에 나온 사주 용어를 쉬운 말로 모았어.</p>
            <dl>
              {terms.map((e) => (
                <div key={e.term}>
                  <dt>
                    {e.term} <small>{e.hanja}</small>
                  </dt>
                  <dd>{e.desc}</dd>
                </div>
              ))}
            </dl>
          </>
        ) : null}
      </section>

      <section className="a4-end">
        <b className="a4-serif">기억해. 운은 아는 사람한테 먼저 온다.</b>
        이 리포트는 {p.name}님만을 위해 만들어졌어요.
        <br />
        혜안아씨는 가상 캐릭터이며, 본 풀이는 참고용 콘텐츠입니다.
        <br />이 리포트는 {BUSINESS.name}이 사주 계산 결과를 바탕으로 생성형 AI를 이용해 작성했습니다. 건강·법률·재정에 관한 결정은 전문가와 상의하세요.
        <br />
        {BUSINESS.name} · 사업자등록번호 {BUSINESS.bizNo} · 고객센터 {BUSINESS.email}
      </section>
    </div>
  );
}

const WEB_FONTS =
  '<link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>' +
  '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Noto+Sans+KR:wght@400;500;700&family=Noto+Serif+KR:wght@500;700&display=block">';

/** webFonts: 한글 글꼴이 없는 서버(Vercel)에서 PDF를 만들 때 Noto를 웹에서 받아 쓴다 */
export function renderReportA4Html(args: A4Args, opts: { webFonts?: boolean } = {}): string {
  const body = renderStatic(<A4Document {...args} />);
  return [
    "<!doctype html>",
    '<html lang="ko">',
    "<head>",
    '<meta charset="utf-8">',
    `<title>${escapeHtml(args.docTitle)} — ${escapeHtml(args.name)}</title>`,
    opts.webFonts ? WEB_FONTS : "",
    `<style>${A4_DOC_CSS}</style>`,
    "</head>",
    `<body>${body}</body>`,
    "</html>",
  ].join("\n");
}
