/**
 * 고객이 보는 리포트 문서(결과 화면·메일 첨부 공용). 서버·클라이언트 어디서든 같은 모양으로 그린다.
 * 상호작용(목차 이동·모두 펼치기·인쇄)은 report-doc-behavior.ts가 붙인다. 개발용 표시는 여기에 없다.
 */
import type { ReactNode } from "react";
import { parseSection, splitBold, type Block, type MonthItem } from "@/lib/delivery/parse-section";
import { splitTerms } from "@/lib/glossary-match";
import { REPORT_DOC_CSS } from "./report-doc-css";

type Pillar = { stem: string; branch: string } | null;

export type DocChart = {
  ilju: string;
  pillars: { year: Pillar; month: Pillar; day: Pillar; hour: Pillar };
  /** 이름 + 입력한 생년월일시·성별(팔자 바로 위에 보인다) */
  profile?: { name: string; line: string };
};

type DocProps = {
  /** 맨 위 큰 제목(상품 제목) */
  title: string;
  /** 제목 아래 한 줄(받는 사람 등) */
  subtitle?: string;
  chart: DocChart | null;
  core: { oneLine: string; months: { ym: string; score: number }[] } | null;
  mainYear: number;
  toc: { id: string; title: string; ready: boolean }[];
  sections: Record<string, string>;
  /** 처음부터 펼쳐 둘 장(기본: 첫 장) */
  openIds?: string[];
  /** 맨 아래(인쇄 버튼 등) */
  footer?: ReactNode;
  /** 맨 위 진행 표시(결과 화면에서만) */
  top?: ReactNode;
  /** 편지 장(미래의 편지) 카드 바로 위(결과 화면의 영상 등). 메일 첨부에는 넣지 않는다 */
  letterTop?: ReactNode;
};

const LETTER_IDS = new Set(["intro", "futureLetters"]);

/** 사전 용어에 점선 밑줄 — 누르면 report-doc-behavior.ts가 풀이 창을 띄운다(풀이는 data 속성에 담아 스크립트가 사전을 몰라도 된다) */
function Terms({ text }: { text: string }) {
  return (
    <>
      {splitTerms(text).map((p, i) =>
        p.entry ? (
          <span key={i} className="rd-term" role="button" tabIndex={0} data-rd-term={p.entry.term} data-hanja={p.entry.hanja} data-desc={p.entry.desc}>
            {p.text}
          </span>
        ) : (
          <span key={i}>{p.text}</span>
        ),
      )}
    </>
  );
}

function Inline({ text, terms = true }: { text: string; terms?: boolean }) {
  return (
    <>
      {splitBold(text).map((s, i) =>
        s.bold ? <strong key={i}>{terms ? <Terms text={s.text} /> : s.text}</strong> : terms ? <Terms key={i} text={s.text} /> : <span key={i}>{s.text}</span>,
      )}
    </>
  );
}

function Months({ items }: { items: MonthItem[] }) {
  return (
    <div className="rd-months">
      {items.map((m) => (
        <div key={m.title} className={`rd-month rd-${m.tone}`}>
          <div className="rd-month-top">
            <b>{m.title}</b>
            <span className="rd-chip">{m.tag}</span>
            <span className="rd-st" aria-label={`별 ${m.stars}개`}>
              {"★".repeat(m.stars)}
              {"☆".repeat(Math.max(0, 5 - m.stars))}
            </span>
          </div>
          {m.body ? (
            <p>
              <Terms text={m.body} />
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

function BlockView({ b }: { b: Block }) {
  switch (b.type) {
    case "h3":
      return <h3 className="rd-h3">{b.text}</h3>;
    case "p":
      return (
        <p>
          <Inline text={b.text} />
        </p>
      );
    case "label":
      return (
        <p className="rd-label">
          {b.text}
          {b.note ? <small>{b.note}</small> : null}
        </p>
      );
    case "quote":
      return <p className="rd-quote rd-serif">「{b.text}」</p>;
    case "evidence":
      return (
        <p className="rd-evidence">
          <b>📜 근거</b>
          <Terms text={b.text} />
        </p>
      );
    case "oneliner":
      return (
        <p className="rd-one">
          <b>✅ 아씨의 한마디</b>
          <Terms text={b.text} />
        </p>
      );
    case "daewoon":
      return (
        <>
          <ul className="rd-dw">
            {b.rows.map((r) => (
              <li key={r.age + r.date} className={r.now ? "rd-now" : undefined}>
                <span className="rd-age">{r.age}</span>
                <div className="rd-dwbox">
                  <div className="rd-gj">
                    {r.ganji}
                    {r.now ? <span className="rd-now-chip">지금</span> : null}
                  </div>
                  <div className="rd-meta">
                    {r.date}부터 · {r.element}
                  </div>
                  <div className="rd-lab">{r.label}</div>
                </div>
              </li>
            ))}
          </ul>
          {b.footnote ? <p className="rd-foot">{b.footnote}</p> : null}
        </>
      );
    case "yearRows":
      return (
        <ul className="rd-years">
          {b.rows.map((r) => (
            <li key={r.year}>
              <b>{r.year}</b>
              <em style={{ fontStyle: "normal", flex: 1 }}>{r.parts.join(" · ")}</em>
              <span>{r.stars}</span>
            </li>
          ))}
        </ul>
      );
    case "bullets":
      return (
        <ul className="rd-bullets">
          {b.items.map((t, i) => (
            <li key={i}>
              <Inline text={t} />
            </li>
          ))}
        </ul>
      );
    case "months":
      return <Months items={b.items} />;
    case "answerPick":
      return (
        <div className="rd-pick">
          <div className="rd-pick-top">
            <b>{b.when}</b>
            <span>{b.note}</span>
          </div>
          <dl>
            <dt>일어나는 일</dt>
            <dd>
              <Terms text={b.what} />
            </dd>
            <dt>할 일·피할 일</dt>
            <dd>
              <Terms text={b.todo} />
            </dd>
          </dl>
        </div>
      );
  }
}

/** 편지 장: 종이 카드. 첫 문단이 "…편지를 써" 같은 안내 한 줄이면 위에 작게 뺀다. */
function LetterCards({ id, md }: { id: string; md: string }) {
  const parsed = parseSection(md);
  return (
    <>
      {parsed.parts.map((part, pi) => {
        const paras = part.blocks.filter((b): b is Extract<Block, { type: "p" }> => b.type === "p");
        const others = part.blocks.filter((b) => b.type !== "p");
        const first = paras[0];
        const cap = id === "futureLetters" && first && /편지를 써/.test(first.text) ? first.text : null;
        const rest = cap ? paras.slice(1) : paras;
        return (
          <div className="rd-letter rd-serif" key={pi}>
            <p className="rd-letter-to">{id === "intro" ? "혜안아씨가 네게" : "미래의 내가 보낸 편지"}</p>
            {part.heading ? <h4>{part.heading}</h4> : null}
            {cap ? <p className="rd-meta-cap">{cap}</p> : null}
            {rest.map((p, i) => (
              <p key={i}>
                <Inline text={p.text} terms={false} />
              </p>
            ))}
            {others.map((b, i) => (
              <BlockView key={i} b={b} />
            ))}
            <p className="rd-sign">{id === "intro" ? "— 혜안아씨" : "— 그해 마지막 날의 나"}</p>
          </div>
        );
      })}
    </>
  );
}

export function ChapterBody({ id, title, md, letterTop }: { id: string; title: string; md: string; letterTop?: ReactNode }) {
  if (id === "futureLetters" && letterTop) {
    // 영상이 끝나면 화면 쪽이 접힘 표시를 풀어 카드가 펼쳐진다. 표시가 없으면(메일 첨부·인쇄) 처음부터 펼쳐진 채다
    return (
      <>
        {letterTop}
        <div className="rd-fold" data-rd-fold>
          <div className="rd-fold-in">
            <LetterCards id={id} md={md} />
          </div>
        </div>
      </>
    );
  }
  if (LETTER_IDS.has(id)) return <LetterCards id={id} md={md} />;
  const parsed = parseSection(md);
  return (
    <>
      {parsed.parts.map((part, pi) => (
        <div key={pi}>
          {part.heading && part.heading !== title ? <p className="rd-kicker">{part.heading}</p> : null}
          {part.blocks.map((b, i) => (
            <BlockView key={i} b={b} />
          ))}
        </div>
      ))}
    </>
  );
}

/** 복기·신년 장의 "신년 열두 달" 블록에서 달별 풀이를 꺼낸다(월별 흐름 칸을 누르면 같은 내용을 보여 준다) */
function monthDetails(md: string | undefined, mainYear: number): Map<number, MonthItem> {
  const out = new Map<number, MonthItem>();
  if (!md) return out;
  for (const part of parseSection(md).parts)
    for (const b of part.blocks)
      if (b.type === "months")
        for (const m of b.items) {
          const hit = /^(\d{4})년 (\d{1,2})월$/.exec(m.title);
          if (hit && Number(hit[1]) === mainYear) out.set(Number(hit[2]), m);
        }
  return out;
}

function Stars12({ months, mainYear, details }: { months: { ym: string; score: number }[]; mainYear: number; details: Map<number, MonthItem> }) {
  const list = months.filter((m) => m.ym.startsWith(`${mainYear}-`)).slice(0, 12);
  if (list.length !== 12) return null;
  return (
    <>
      <p className="rd-year-label">{mainYear}년 월별 흐름</p>
      {details.size ? <p className="rd-year-hint">각 달을 누르면 그달 흐름을 볼 수 있어요</p> : null}
      <div className="rd-stars12">
        {list.map((m) => {
          const n = Number(m.ym.slice(5));
          const d = details.get(n);
          const inner = (
            <>
              <small>{n}월</small>
              <span>{"★".repeat(m.score)}</span>
            </>
          );
          // 용어 풀이와 같은 상자(report-doc-behavior.ts의 풀이 창)로 그달 풀이를 띄운다
          return d ? (
            <div
              key={m.ym}
              className="rd-m-cell"
              role="button"
              tabIndex={0}
              data-rd-term={d.title}
              data-hanja={`${d.tag} · ${"★".repeat(d.stars)}${"☆".repeat(Math.max(0, 5 - d.stars))}`}
              data-desc={d.body}
            >
              {inner}
            </div>
          ) : (
            <div key={m.ym}>{inner}</div>
          );
        })}
      </div>
    </>
  );
}

/**
 * 운세 달력(.ics) 내려받기 버튼. 리포트 화면은 서버 주소(href, /api/report/{주문}/calendar)로 받고,
 * 인터넷 없이 여는 메일 첨부 HTML만 데이터 주소를 쓴다(일부 안드로이드 브라우저가 데이터 주소를 풀지 않고 저장해 "구문 분석 오류"가 났다).
 */
export function CalendarAdd({ fileName, ics, href }: { fileName: string; ics: string; href?: string }) {
  return (
    <div className="rd-cal">
      <a className="rd-btn" data-rd-cal href={href ?? `data:text/calendar;charset=utf-8,${encodeURIComponent(ics)}`} download={fileName}>
        캘린더에 추가
      </a>
      <p className="rd-cal-note">
        안드로이드: 구글 캘린더 앱은 파일을 바로 못 열어요. 삼성 캘린더로 열거나, PC의 구글 캘린더에서 가져오기를 해 주세요.
      </p>
    </div>
  );
}

/** 밑줄 용어가 없는 장(첫마디·편지)에는 용어 안내를 붙이지 않는다 */
const NO_GLOSS_HINT_IDS = new Set(["intro", "futureLetters"]);

export function ReportDocument(p: DocProps) {
  const open = new Set(p.openIds ?? p.toc.filter((t) => t.ready).slice(0, 1).map((t) => t.id));
  const p4 = p.chart?.pillars;
  return (
    <div className="rd" data-rd-root>
      <style dangerouslySetInnerHTML={{ __html: REPORT_DOC_CSS }} />
      {p.top}
      <header className="rd-hero">
        <p className="rd-eyebrow">혜안아씨 리포트</p>
        <h1 className="rd-title rd-serif">{p.title}</h1>
        {p.subtitle ? <p className="rd-sub">{p.subtitle}</p> : null}
        {p.chart && p4 ? (
          <>
            {p.chart.profile ? (
              <p className="rd-profile">
                <b>{p.chart.profile.name}</b>
                <span>{p.chart.profile.line}</span>
              </p>
            ) : null}
            <p className="rd-sub" style={{ marginTop: p.chart.profile ? 6 : 14 }}>
              사주팔자 · {p.chart.ilju}일주
            </p>
            <div className="rd-pillars">
              {(
                [
                  ["시", p4.hour],
                  ["일", p4.day],
                  ["월", p4.month],
                  ["년", p4.year],
                ] as const
              ).map(([label, pl]) => (
                <div className="rd-pillar" key={label}>
                  <small>{label}</small>
                  <b className="rd-serif">{pl ? `${pl.stem}${pl.branch}` : "모름"}</b>
                </div>
              ))}
            </div>
          </>
        ) : null}
      </header>

      {p.core ? (
        <section className="rd-core">
          <p className="rd-core-label">핵심 한 줄</p>
          <p className="rd-core-line rd-serif">{p.core.oneLine}</p>
          <Stars12 months={p.core.months} mainYear={p.mainYear} details={monthDetails(p.sections.threeYears, p.mainYear)} />
        </section>
      ) : null}

      <nav className="rd-toc" aria-label="목차">
        <div className="rd-toc-head">
          <p>목차</p>
          <div className="rd-toc-btns">
            <button type="button" data-rd-all="open">
              모두 펼치기
            </button>
            <button type="button" data-rd-all="close">
              모두 접기
            </button>
          </div>
        </div>
        <ol>
          {p.toc.map((t, i) => (
            <li key={t.id} className={t.ready ? undefined : "rd-wait"}>
              <a href={`#rd-${t.id}`} className="rd-toc-title">
                <em>{i + 1}</em>
                <span>{t.title}</span>
                {!t.ready ? <i>쓰는 중…</i> : null}
              </a>
              {t.ready ? (
                <a href={`#rd-${t.id}`} className="rd-toc-go" aria-label={`${t.title} 바로가기`}>
                  바로가기
                </a>
              ) : null}
            </li>
          ))}
        </ol>
      </nav>

      <main className="rd-chapters">
        {p.toc.map((t, i) => {
          const md = p.sections[t.id];
          return (
            <details key={t.id} id={`rd-${t.id}`} className="rd-ch" open={open.has(t.id) && Boolean(md)}>
              <summary>
                <span className="rd-no">{i + 1}</span>
                <span className="rd-name rd-serif">{t.title}</span>
              </summary>
              <div className="rd-body">
                {md && !NO_GLOSS_HINT_IDS.has(t.id) ? <p className="rd-gloss-hint">사주 용어의 뜻을 알고싶으면 밑줄 단어를 눌러보세요</p> : null}
                {md ? (
                  <ChapterBody id={t.id} title={t.title} md={md} letterTop={p.letterTop} />
                ) : (
                  <div className="rd-wait-body" aria-hidden>
                    <div className="rd-sk" />
                    <div className="rd-sk" style={{ width: "80%" }} />
                    <div className="rd-sk" style={{ width: "60%" }} />
                  </div>
                )}
              </div>
            </details>
          );
        })}
      </main>

      {p.footer ? <div className="rd-foot-area">{p.footer}</div> : null}
    </div>
  );
}
