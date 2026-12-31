/**
 * 명식 데이터 표: 코드가 계산한 값만 담는다(AI는 이 값을 새로 계산하지 않는다).
 * 사주팔자·지장간(십신)·천간/지지 십신·십이운성·납음·12신살·월령·오행·강약·용신·지지 관계·신살·공망·대운·세운·복기 해와 신년 월운 각 12개와
 * 결제일·오늘 날짜·성별·지금 나이·혼인 상태·자녀·고민 분야·질문.
 */
import { CHILDREN_LABEL, JOB_LABEL, LOVE_LABEL, MARITAL_LABEL } from "../saju/marital";
import { ageTurningInYear } from "../saju/age";
import { analysisOf, ganjiKo, type ChartAnalysis, type LuckEffect, type Rel } from "../saju/analysis";
import { gongmangOf, naeumOf, twelveSinsalOf, twelveStageOf } from "../saju/analysis/extras";
import type { ChartFacts } from "../saju/compute";
import { yearWord } from "../years";
import { hookFactLines } from "../saju/hook-cards";

const PALACE_KO: Record<string, string> = { year: "연주", month: "월주", day: "일주", hour: "시주", daeun: "대운", seun: "세운", wolun: "월운" };
const EL_KO: Record<string, string> = { 목: "목(木)", 화: "화(火)", 토: "토(土)", 금: "금(金)", 수: "수(水)" };

const SLOT_KO: Record<string, string> = { year: "연", month: "월", day: "일", hour: "시", daeun: "대운", seun: "세운", wolun: "월운" };

/** 관계는 글자쌍으로 적고 일간·일지가 걸리면 표시한다. 예: "卯午 파(일지) [시지 卯·일지 午]" */
function relLine(r: Rel): string {
  const mark = [r.items.some((i) => i.slot === "dayStem") ? "일간" : "", r.items.some((i) => i.slot === "dayBranch") ? "일지" : ""].filter(Boolean).join("·");
  const where = r.items.map((i) => `${SLOT_KO[i.src] ?? i.src}${i.type === "stem" ? "간" : "지"} ${i.char}`).join("·");
  return `${r.chars.join("")} ${r.kind}${r.element ? `(${r.element} 기운)` : ""}${mark ? `(${mark})` : ""} [${where}]`;
}

/** 운의 십신은 글자마다: "천간 丙=편인, 지지 午=정인" */
function luckGods(e: LuckEffect): string {
  return `천간 ${e.stem}=${e.stemGod}, 지지 ${e.branch}=${e.branchGod}`;
}

function luckRels(e: LuckEffect): string {
  const rels = e.relations.map(relLine);
  const ss = e.sinsal.map((s) => `${s.name}(${s.basis} 기준)`);
  return [...rels, ...(ss.length ? [`신살 글자: ${ss.join(", ")}`] : [])].join(" / ") || "원국과 새로 맺는 합충 없음";
}

function ymd(iso: string): string {
  const [y, m, d] = iso.slice(0, 10).split("-").map(Number);
  return `${y}년 ${m}월 ${d}일`;
}

/**
 * 결혼·인연 시기를 볼 나이 구간(엔진 규칙, AI는 이 구간 안에서만 결혼·배우자 시기를 고른다).
 * 기혼은 없음. 이혼·사별은 지금~지금+15세. 그 밖(미혼·모름)은 만 max(지금, 25)세부터 max(시작+10, 40)세까지
 * — 미성년자가 대운표 끝(60대 이후)의 배우자 별을 결혼 시기로 받지 않게 한다(2026-12-09).
 */
export function marriageAgeWindow(chart: Pick<ChartFacts, "age" | "maritalStatus">): { from: number; to: number } | null {
  const st = chart.maritalStatus ?? "unknown";
  if (st === "married") return null;
  if (st === "divorced" || st === "widowed") return { from: chart.age, to: chart.age + 15 };
  const from = Math.max(chart.age, 25);
  return { from, to: Math.max(from + 10, 40) };
}

/**
 * '올해·작년·내년'이 어느 해인지 코드가 정해 준다(2026-12-31: 12월 결제 리포트가 '올해'를 2026년과 2027년에 섞어 썼다).
 * 신년이 내년이면(7~12월 결제) 해가 바뀐 뒤에도 읽는 글이라 숫자로 쓰게 한다.
 */
export function yearWordLine(chart: Pick<ChartFacts, "asOf" | "yearRoles">): string {
  const { review, main } = chart.yearRoles;
  const at = new Date(chart.asOf);
  const [r, m] = [yearWord(review, at), yearWord(main, at)];
  return m === "올해"
    ? `- 해를 부르는 말: ${m}=${main}년, ${r}=${review}년 (서로 바꿔 부르지 않는다)`
    : `- 해를 부르는 말: ${r}=${review}년, ${m}=${main}년. 해가 바뀐 뒤에도 읽는 글이라 '${r}·${m}' 대신 ${review}년·${main}년으로 쓴다`;
}

export function buildDataTable(chart: ChartFacts, today: Date = new Date()): string {
  const a: ChartAnalysis = analysisOf(chart);
  const p = chart.pillars;
  const cols = [
    { name: "시주", pil: p.hour },
    { name: "일주", pil: p.day },
    { name: "월주", pil: p.month },
    { name: "연주", pil: p.year },
  ];
  const dayStem = p.day.stem;
  const pos = (slot: string) => a.positions.find((x) => x.slot === slot);
  const palaceOf: Record<string, string> = { 시주: "hour", 일주: "day", 월주: "month", 연주: "year" };
  const row = (label: string, f: (c: (typeof cols)[number]) => string) => `| ${label} | ${cols.map((c) => (c.pil ? f(c) : "모름")).join(" | ")} |`;
  const todayKst = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit" }).format(today);
  const st = a.strength;
  const y = st.yongshin;
  const tierName: Record<number, string> = { 2: "용신", 1: "희신", 0: "한신", [-1]: "구신", [-2]: "기신" };
  const gm = gongmangOf(p.day.stem, p.day.branch);
  const gmYear = gongmangOf(p.year.stem, p.year.branch);
  const branchesIn = cols.filter((c) => c.pil && gm.includes(c.pil.branch)).map((c) => c.name);
  const cur = chart.currentDaewoonIndex;
  const married = chart.maritalStatus;

  const lines: string[] = [];
  lines.push("[기본 정보]");
  lines.push(`- 결제일: ${ymd(chart.asOf)} (이 날짜가 '지금'이다. 복기 해에서 결제일 이전 달은 이미 지나간 달. 신년 열두 달은 결제일과 무관하게 현재시제)`);
  lines.push(`- 오늘 날짜(작성일): ${ymd(todayKst)}`);
  lines.push(`- 성별: ${chart.gender === "M" ? "남성" : "여성"}`);
  lines.push(`- 육친(성별 기준): ${chart.gender === "M" ? "배우자=재성, 자녀=관성" : "배우자=관성, 자녀=식상"}`);
  lines.push(`- 지금 나이: 만 ${chart.age}세 (출생 연도 ${chart.birthYear}년, 연도별 나이는 '그 해 − 출생 연도'로 아래 표에 적었다)`);
  const win = marriageAgeWindow(chart);
  if (win) lines.push(`- 결혼·인연 시기를 볼 나이: 만 ${win.from}~${win.to}세 (대운표에 '결혼·인연 시기 구간'으로 표시. 이 구간 밖의 해·대운은 결혼·배우자 시기로 쓰지 않는다)`);
  lines.push(`- 태어난 시간: ${chart.birthTimeKnown ? "앎" : "모름(시주 없음, 여섯 글자로 본다)"}`);
  lines.push(`- 혼인 상태: ${MARITAL_LABEL[married]}`);
  lines.push(`- 자녀: ${CHILDREN_LABEL[chart.children ?? "unknown"]}`);
  if (chart.loveStatus) lines.push(`- 연애 상태: ${LOVE_LABEL[chart.loveStatus]}`);
  lines.push(`- 직업 상태: ${JOB_LABEL[chart.jobStatus ?? "unknown"]}`);
  lines.push(`- 고민 분야: ${chart.concern}`);
  lines.push(`- 질문: ${chart.question?.trim() ? `「${chart.question.trim()}」` : "없음"}`);
  lines.push(`- 복기 해: ${chart.yearRoles.review}년 / 신년: ${chart.yearRoles.main}년`);
  lines.push(yearWordLine(chart));

  lines.push("", "[사주팔자] (시주·일주·월주·연주 순)");
  lines.push(`| 항목 | ${cols.map((c) => c.name).join(" | ")} |`, `|---|${cols.map(() => "---").join("|")}|`);
  lines.push(row("천간", (c) => `${c.pil!.stem}(${c.pil!.stemKo})`));
  lines.push(row("지지", (c) => `${c.pil!.branch}(${c.pil!.branchKo})`));
  lines.push(row("오행", (c) => `${c.pil!.element[0]}·${c.pil!.element[1]}`));
  lines.push(row("천간 십신", (c) => (c.name === "일주" ? "일간(나)" : (pos(`${palaceOf[c.name]}Stem`)?.tenGod ?? ""))));
  lines.push(row("지지 십신", (c) => pos(`${palaceOf[c.name]}Branch`)?.tenGod ?? ""));
  lines.push(row("지장간(십신)", (c) => (pos(`${palaceOf[c.name]}Branch`)?.hidden ?? []).map((h) => `${h.stem}${h.role}(${h.tenGod})`).join(" ")));
  lines.push(row("십이운성", (c) => twelveStageOf(dayStem, c.pil!.branch)));
  lines.push(row("납음", (c) => { const n = naeumOf(c.pil!.stem, c.pil!.branch); return `${n.hanja}(${n.ko})`; }));
  lines.push(row("12신살(연지 기준)", (c) => twelveSinsalOf(p.year.branch, c.pil!.branch)));
  lines.push(row("12신살(일지 기준)", (c) => twelveSinsalOf(p.day.branch, c.pil!.branch)));

  lines.push("", "[월령]");
  lines.push(`- 월지 ${p.month.branch}(${p.month.branchKo}), 격: ${a.gyeok.name}(월지 지장간 ${a.gyeok.basis.stem} ${a.gyeok.basis.role}, ${a.gyeok.basis.tenGod}${a.gyeok.basis.revealed ? ", 천간에 투출" : ""}), 득령 ${st.deukryeong ? "함" : "못 함"}`);

  const ec = chart.elementCount;
  lines.push("", "[오행 분포] (천간·지지 글자 수)");
  lines.push(`- 목 ${ec.wood} · 화 ${ec.fire} · 토 ${ec.earth} · 금 ${ec.metal} · 수 ${ec.water}${chart.missingElements.length ? ` / 없는 오행: ${chart.missingElements.join("·")}` : ""}`);

  lines.push("", "[강약과 용신]");
  lines.push(`- 강약: ${st.verdict} (득령 ${st.deukryeong ? "○" : "×"} · 득지 ${st.deukji ? "○" : "×"} · 득세 ${st.deukse ? "○" : "×"}, ${st.points}/4${st.borderline ? ", 경계에 가까움" : ""}${st.special ? `, ${st.special}` : ""})`);
  lines.push(`- 용신: ${EL_KO[y.element]} (${y.stage} 용신${y.group ? `, ${y.group}` : ""}) / 희신: ${y.hee.map((e) => EL_KO[e]).join("·") || "없음"} / 기신: ${y.gi.map((e) => EL_KO[e]).join("·") || "없음"}`);
  lines.push(`- 오행별 등급: ${(["목", "화", "토", "금", "수"] as const).map((e) => `${e} ${tierName[y.tier[e]]}`).join(", ")}`);
  lines.push(`- 판정 근거: ${y.note}`);

  lines.push("", "[원국 안의 관계] (글자쌍 관계(일간·일지가 걸리면 표시) [자리])");
  lines.push(...(a.relations.length ? a.relations.map((r) => `- ${relLine(r)}`) : ["- 없음"]));

  lines.push("", "[신살] (계산된 것만)");
  lines.push(...(a.sinsal.length ? a.sinsal.map((s) => `- ${s.name}: ${s.basis} 기준 ${s.target}, 자리 ${s.where.map((w) => PALACE_KO[w]).join("·")}`) : ["- 없음"]));

  lines.push("", "[공망]");
  lines.push(`- 일주 기준: ${gm.join("")}${branchesIn.length ? ` (원국 ${branchesIn.join("·")} 지지가 공망)` : " (원국 지지에는 없음)"} / 연주 기준: ${gmYear.join("")}`);

  lines.push("", "[대운] (번호 · 간지 · 글자별 십신 · 시작 날짜 · 나이 구간 · 원국과의 관계)");
  for (const d of a.daeun) {
    const src = chart.daewoon[d.index];
    const now = d.index === cur ? " ◀ 지금" : d.index < cur ? " (지난 대운)" : "";
    const inWin = win && src.startAge <= win.to && src.startAge + 9 >= win.from ? " · 결혼·인연 시기 구간" : "";
    lines.push(`- ${d.index + 1}번 ${d.stem}${d.branch}(${ganjiKo(d.stem, d.branch)}) · ${luckGods(d)} · ${src.startDate ? ymd(src.startDate) : `${src.startYear}년`} 시작 · 만 ${src.startAge}~${src.startAge + 9}세${now}${inWin} · ${luckRels(d)}`);
  }
  lines.push(`- 다음 대운이 바뀌는 날: ${ymd(chart.nextDaewoonDate)}`);

  lines.push("", "[세운] (해 · 간지 · 글자별 십신 · 그 해 나이 · 원국·그 해 대운과의 관계)");
  for (const s of a.seun) {
    const role = s.year === chart.yearRoles.review ? " (복기 해)" : s.year === chart.yearRoles.main ? " (신년)" : "";
    lines.push(`- ${s.year}년${role} ${s.stem}${s.branch}(${ganjiKo(s.stem, s.branch)}) · ${luckGods(s)} · ${ageTurningInYear(chart, s.year)}세가 되는 해 · ${luckRels(s)}`);
  }

  // 복기 해와 신년의 월운 각 12개(복기 장이 그해 달을 짚을 때 이 표의 간지를 쓴다)
  // 시제: 복기 해는 결제일 기준(지난 달은 돌아보는 말), 신년 열두 달은 결제일과 무관하게 모두 현재시제
  const tenseKo = { past: "지난 달(돌아보는 말로만)", current: "결제일이 든 달", future: "앞으로" } as const;
  for (const [label, year] of [["복기", chart.yearRoles.review], ["신년", chart.yearRoles.main]] as const) {
    lines.push("", `[${label} ${year}년 월운 12개] (달 · 절입일 · 간지 · 글자별 십신 · 시제 · 관계)`);
    for (const w of a.wolun.filter((x) => x.ym.startsWith(`${year}-`))) {
      const m = chart.monthly.find((x) => x.ym === w.ym)!;
      lines.push(`- ${w.ym.slice(0, 4)}년 ${Number(w.ym.slice(5))}월 · ${ymd(m.jieqiDate)} 절입 · ${w.stem}${w.branch}(${ganjiKo(w.stem, w.branch)}) · ${luckGods(w)} · ${label === "신년" ? "현재시제" : tenseKo[m.tense]} · ${luckRels(w)}`);
    }
  }

  const g = chart.gaewoon;
  lines.push("", "[개운] (용신 기준)");
  lines.push(`- 색: ${g.colors.join("·")} / 방향: ${g.directions.join("·")} / 숫자: ${g.numbers.join("·")} / 계절: ${g.season}`);

  lines.push("", "[결제 전 화면에 보인 사실] (고객이 결제 전에 본 카드의 실제 값)");
  lines.push(...hookFactLines(chart));
  return lines.join("\n");
}
