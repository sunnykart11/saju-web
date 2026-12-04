/**
 * 십신 구조 판정(1-4)과 장별 보조 근거(궁위·십성 묶음·배우자 별·친족·오행).
 * 조건은 모두 코드로 명시한다(docs/PLAN-rewrite.md 표와 같은 값).
 */
import type { Evidence, Position, Rel, StrengthResult } from "./types";
import {
  EL_EASY,
  EL_ORDER,
  GROUP_EASY,
  GROUP_SHORT,
  GROUPS,
  PALACES,
  PALACE_PLAIN,
  PALACE_SHORT,
  TEN_GOD_EASY,
  type ChapterId,
  type El,
  type Group,
  type Palace,
  type TenGod,
} from "./tables";
import { elementCounts, elementWeights } from "./core";
import { withJosa } from "./josa";
import { yongshinReasonPlain } from "../gaewoon";
import type { AnalysisInput } from "./types";

/* ---------------------------------------------------------------- 도우미 */

/** 겉(천간·지지 본기)에 있는 자리들 */
function visiblePalaces(positions: Position[], g: Group): Palace[] {
  const set = new Set<Palace>();
  for (const p of positions) if (!p.isDayMaster && p.group === g) set.add(p.palace);
  return PALACES.filter((x) => set.has(x));
}

/** 지장간에만 있는 자리들 */
function hiddenOnlyPalaces(positions: Position[], g: Group): Palace[] {
  const vis = new Set(visiblePalaces(positions, g));
  const set = new Set<Palace>();
  for (const p of positions) {
    if (p.type !== "branch") continue;
    if (p.hidden.some((h) => h.group === g)) set.add(p.palace);
  }
  return PALACES.filter((x) => set.has(x) && !vis.has(x));
}

const placesText = (ps: Palace[]): string => ps.map((p) => PALACE_SHORT[p]).join("·");

/**
 * 같은 구조면 같은 문장이 나오던 것(2026-12-04, "이 분량에 새로 알게 되는 게 적다")을 사람마다 다르게: 풀이 문장 후보를 여럿 두고
 * 이 사람의 자리(어느 기둥에 있는지)로 고른다. 같은 사람은 항상 같은 문장이다. 자리 이름은 앞 문장에 이미 들어 있다.
 */
const pickVariant = (seed: string, options: string[]): string => options[[...seed].reduce((n, c) => (n * 31 + c.charCodeAt(0)) >>> 0, 11) % options.length];

const nGod = (positions: Position[], god: TenGod): number => positions.filter((p) => !p.isDayMaster && p.tenGod === god).length;

function godPalaces(positions: Position[], god: TenGod): Palace[] {
  const set = new Set(positions.filter((p) => !p.isDayMaster && p.tenGod === god).map((p) => p.palace));
  return PALACES.filter((x) => set.has(x));
}

function level(w: number): "없음" | "약함" | "보통" | "많음" {
  if (w === 0) return "없음";
  if (w < 1.5) return "약함";
  if (w < 3) return "보통";
  return "많음";
}

/* ---------------------------------------------------------------- 십신 구조 */

type StructDef = {
  name: string;
  owner: ChapterId;
  strength: 1 | 2 | 3;
  where: Palace[];
  plain: string;
  keywords: string[];
};

export function detectStructures(positions: Position[], st: StrengthResult): Evidence[] {
  const { counts: c, weights: w, verdict } = st;
  const P = (g: Group) => visiblePalaces(positions, g);
  const defs: StructDef[] = [];
  const add = (d: StructDef) => defs.push(d);

  const jaeP = P("재성");
  const sikP = P("식상");
  const gwanP = P("관성");
  const inP = P("인성");
  const biP = P("비겁");

  // 재다신약: 신약이고 돈 기운 가중이 2 이상이며 도움(비겁+인성)보다 크다
  if (verdict === "신약" && w.재성 >= 2 && w.재성 > w.비겁 + w.인성) {
    add({
      name: "재다신약",
      owner: "money",
      strength: 3,
      where: jaeP,
      plain: `돈 기운이 ${placesText(jaeP)}에 넓게 깔려 있는데 내 힘은 그걸 다 들 만큼 세지 않아. ${pickVariant(placesText(jaeP), ["기회는 많이 보이는데 다 잡으려 하면 몸과 마음이 먼저 지쳐.", "보이는 돈의 길은 많은데 한꺼번에 쥐면 내 쪽이 먼저 무너져.", "벌 수 있는 일은 넘치는데 다 받으면 체력과 마음이 따라 주지 않아."])}`,
      keywords: ["돈 기운", "지쳐"],
    });
  }
  // 식상생재: 재주 기운과 돈 기운이 둘 다 가중 1 이상
  if (w.식상 >= 1 && w.재성 >= 1 && sikP.length && jaeP.length) {
    add({
      name: "식상생재",
      owner: "money",
      strength: w.식상 >= 2 && w.재성 >= 2 ? 3 : 2,
      where: [...new Set([...sikP, ...jaeP])],
      plain: `재주 기운(${placesText(sikP)})이 돈 기운(${placesText(jaeP)})으로 이어져. ${pickVariant(placesText(sikP) + placesText(jaeP), ["가진 재주를 밖으로 내놓을 때 돈이 따라붙는 구조야.", "내 손으로 만든 결과물이 사람 앞에 나갈수록 수입이 붙는 구조야.", "머릿속에만 두면 아깝고, 말·글·솜씨로 꺼낼 때 돈의 길이 열리는 구조야.", "잘하는 걸 눈에 보이게 내놓는 만큼 벌이가 따라오는 구조야."])}`,
      keywords: ["재주", "돈이 따라"],
    });
  }
  // 관인상생: 책임 기운과 도움 기운이 둘 다 가중 1 이상, 정관 이상 위주, 돈 기운이 도움을 깨지 않음
  if (w.관성 >= 1 && w.인성 >= 1 && nGod(positions, "정관") >= nGod(positions, "편관") && nGod(positions, "정관") > 0 && w.재성 < w.인성) {
    add({
      name: "관인상생",
      owner: "career",
      strength: 3,
      where: [...new Set([...gwanP, ...inP])],
      plain: `책임 기운(${placesText(gwanP)})이 도움 기운(${placesText(inP)})으로 이어져. ${pickVariant(placesText(gwanP) + placesText(inP), ["무거운 자리에 설수록 도와주는 사람이나 배움이 따라붙는 구조야.", "책임을 맡을 때마다 뒤에서 받쳐 주는 사람과 배울 거리가 같이 생기는 구조야.", "부담스러운 자리에서도 윗사람의 눈과 배움이 너를 키워 주는 구조야.", "자리가 무거워질수록 오히려 도움의 손길이 가까워지는 구조야."])}`,
      keywords: ["책임", "이어져"],
    });
  }
  // 살인상생: 거센 책임(편관)이 정관 이상이고 도움 기운이 가중 1 이상
  if (nGod(positions, "편관") > 0 && nGod(positions, "편관") >= nGod(positions, "정관") && w.인성 >= 1) {
    add({
      name: "살인상생",
      owner: "career",
      strength: 3,
      where: [...new Set([...godPalaces(positions, "편관"), ...inP])],
      plain: `거세게 몰아붙이는 책임 기운(${placesText(godPalaces(positions, "편관"))})의 압박을 도움 기운(${placesText(inP)})이 받아 풀어 줘. ${pickVariant(placesText(inP) + placesText(godPalaces(positions, "편관")), ["압박이 클수록 배움과 도움으로 버텨 내는 구조야.", "몰아치는 일 앞에서 배운 것과 곁의 도움으로 중심을 잡는 구조야.", "힘든 일을 겪을 때마다 쌓인 공부와 인맥이 방패가 되는 구조야.", "버거운 요구를 받아도 준비해 둔 실력으로 넘기는 구조야."])}`,
      keywords: ["몰아붙", "버텨"],
    });
  }
  // 상관견관: 상관과 정관이 둘 다 겉에 있다
  if (nGod(positions, "상관") > 0 && nGod(positions, "정관") > 0) {
    const resolved = w.인성 >= 1;
    add({
      name: "상관견관",
      owner: "career",
      strength: 3,
      where: [...new Set([...godPalaces(positions, "상관"), ...godPalaces(positions, "정관")])],
      plain: `날카로운 재주 기운(${placesText(godPalaces(positions, "상관"))})이 반듯한 책임 기운(${placesText(godPalaces(positions, "정관"))})과 맞부딪히는 구조야. 규칙이나 윗사람 앞에서 하고 싶은 말을 삼키다 한 번에 터뜨려.${resolved ? " 다만 도움 기운이 있어서 말을 다듬어 내놓는 길도 열려 있어." : ""}`,
      keywords: ["날카로운", "윗사람", "터뜨"],
    });
  }
  // 비겁쟁재: 신강, 내 편 기운 가중 2 이상, 돈 기운이 겉에 있다
  if (verdict === "신강" && w.비겁 >= 2 && jaeP.length) {
    add({
      name: "비겁쟁재",
      owner: "money",
      strength: 3,
      where: [...new Set([...biP, ...jaeP])],
      plain: `내 편 기운(${placesText(biP)})이 돈 기운(${placesText(jaeP)})을 두고 같이 달려들어. ${pickVariant(placesText(biP) + placesText(jaeP), ["같이 번 돈이 새거나 몫을 나눠야 하는 일이 잦은 구조야.", "벌이가 생기면 곁의 사람과 나눠 쓰게 되는 일이 많은 구조야.", "돈이 들어오는 자리에 늘 다른 사람의 몫이 같이 걸리는 구조야.", "내 돈이 내 것만으로 남기 어렵고 함께 쓰이는 일이 잦은 구조야."])}`,
      keywords: ["몫", "나눠", "새"],
    });
  }
  // 관살혼잡: 정관과 편관이 둘 다 겉에 있다
  if (nGod(positions, "편관") > 0 && nGod(positions, "정관") > 0) {
    add({
      name: "관살혼잡",
      owner: "career",
      strength: 3,
      where: [...new Set([...godPalaces(positions, "편관"), ...godPalaces(positions, "정관")])],
      plain: "책임 기운이 반듯한 것과 거센 것, 두 갈래로 섞여 있어. 요구하는 사람이 여럿이라 마음이 늘 눈치를 봐.",
      keywords: ["두 갈래", "눈치"],
    });
  }
  // 식신제살: 식신과 편관이 둘 다 겉에 있다
  if (nGod(positions, "식신") > 0 && nGod(positions, "편관") > 0) {
    add({
      name: "식신제살",
      owner: "career",
      strength: 3,
      where: [...new Set([...godPalaces(positions, "식신"), ...godPalaces(positions, "편관")])],
      plain: "여유로운 재주 기운이 거센 압박을 눌러 줘. 일이 몰아쳐도 내 방식대로 풀어내는 힘이 있어.",
      keywords: ["여유", "압박", "풀어내"],
    });
  }
  // 과다: 겉에 3개 이상(또는 인성은 가중 3.5 이상)
  const overDefs: [Group, ChapterId, string, string[]][] = [
    ["인성", "career", "생각과 준비는 깊은데 시작이 느리고, 받는 데 익숙해져.", ["도움 기운", "시작이 느"]],
    ["비겁", "people", "내 몫을 지키는 힘이 세서 사람 사이에서 양보가 어려운 편이야.", ["내 몫", "양보"]],
    ["식상", "career", "하고 싶은 말과 만들고 싶은 게 많아서 한곳에 오래 머물기 어려워.", ["재주 기운", "한곳에"]],
    ["재성", "money", "현실 감각은 빠른데, 챙길 게 많아 늘 바빠.", ["현실 감각", "바빠"]],
    ["관성", "career", "해야 할 일이 늘 어깨에 얹혀 있어.", ["책임 기운", "어깨"]],
  ];
  for (const [g, owner, text, kw] of overDefs) {
    if (c[g] >= 3 || (g === "인성" && w.인성 >= 3.5)) {
      const where = visiblePalaces(positions, g);
      add({ name: `${g} 과다`, owner, strength: 2, where, plain: `${GROUP_SHORT[g]}이 ${placesText(where)}에 몰려 있어. ${text}`, keywords: kw });
    }
  }
  // 없음 / 속에만 있음
  const absentOwner: Record<Group, ChapterId> = { 비겁: "people", 식상: "career", 재성: "money", 관성: "career", 인성: "career" };
  const absentText: Record<Group, [string, string]> = {
    비겁: ["내 편 기운이 전혀 없어. 내 힘으로 버텨야 하는 순간이 많고, 같은 처지에서 나눌 사람이 적게 느껴져.", "내 편 기운이 겉에는 없고 속에만 숨어 있어. 도움이 필요해도 먼저 손을 내밀지 않는 편이야."],
    식상: ["재주를 밖으로 내놓는 기운이 전혀 없어. 속에 있는 생각을 말과 결과물로 꺼내는 데 시간이 걸려.", "재주 기운이 겉에는 없고 속에만 숨어 있어. 가까워져야 비로소 재주와 입담이 드러나는 편이야."],
    재성: ["돈을 다루는 기운이 전혀 없어. 돈을 모으는 손은 스스로 만들어 가야 하는 구조야.", "돈 기운이 겉에는 없고 속에만 숨어 있어. 돈 얘기를 먼저 꺼내지 않고, 필요한 순간에야 현실 감각이 살아나."],
    관성: ["책임·규칙 기운이 전혀 없어. 누가 시키는 대로 하기보다 스스로 정한 틀 안에서 움직여.", "책임 기운이 겉에는 없고 속에만 숨어 있어. 평소엔 자유롭다가 큰일이 닥치면 갑자기 책임을 떠안아."],
    인성: ["도움·배움 기운이 전혀 없어. 기댈 곳을 스스로 찾고, 몸으로 부딪혀 배우는 쪽이야.", "도움 기운이 겉에는 없고 속에만 숨어 있어. 도움을 받고도 티 내지 않거나, 받는 데 서툰 편이야."],
  };
  for (const g of GROUPS) {
    if (c[g] > 0) continue;
    const hidden = hiddenOnlyPalaces(positions, g);
    const idx = hidden.length ? 1 : 0;
    add({
      name: `${g} ${idx ? "숨음" : "없음"}`,
      owner: absentOwner[g],
      strength: idx ? 1 : 2,
      where: hidden,
      plain: absentText[g][idx],
      keywords: [GROUP_SHORT[g]],
    });
  }

  // 강한 구조 2개만 명식 장에도 올린다
  const ranked = [...defs].sort((a, b) => b.strength - a.strength);
  const topTwo = new Set(ranked.slice(0, 2).map((d) => d.name));
  return defs.map((d) => ({
    key: `structure:${d.name}`,
    kind: "structure" as const,
    where: d.where,
    plain: d.plain,
    chapters: topTwo.has(d.name) ? (["myeongsik", d.owner] as ChapterId[]) : [d.owner],
    strength: d.strength,
    keywords: d.keywords,
  }));
}

/* ---------------------------------------------------------------- 장별 보조 근거 */

const STEM_IMAGE: Record<string, string> = {
  甲: "곧게 뻗는 큰 나무",
  乙: "휘어 감으며 자라는 풀과 덩굴",
  丙: "세상을 비추는 태양",
  丁: "어둠을 밝히는 촛불",
  戊: "묵직한 큰 산",
  己: "곡식을 길러 내는 논밭",
  庚: "단단한 바위와 쇠",
  辛: "다듬어진 보석",
  壬: "크게 흐르는 강과 바다",
  癸: "스며드는 비와 이슬",
};
const SEASON: Record<string, string> = {
  寅: "이른 봄", 卯: "봄 한가운데", 辰: "늦봄",
  巳: "초여름", 午: "한여름", 未: "늦여름",
  申: "초가을", 酉: "가을 한가운데", 戌: "늦가을",
  亥: "초겨울", 子: "한겨울", 丑: "늦겨울",
};
const GROUP_PEOPLE: Record<Group, string> = {
  비겁: "비슷한 결의 사람과 어울리고, 경쟁도 함께 오는 편이야",
  식상: "말과 재주로 사람을 끌어모으는 편이야",
  재성: "현실적인 이득이 걸린 관계가 많아",
  관성: "윗사람·규칙이 있는 관계 속에서 사람을 만나",
  인성: "나를 챙겨 주는 어른·선배 인연이 따라붙어",
};
const ATTRACT: Record<Group, string> = {
  비겁: "나와 결이 비슷한 친구 같은 사람",
  식상: "말과 재주가 빛나는 사람",
  재성: "현실적이고 생활을 챙겨 주는 사람",
  관성: "책임감 있고 든든한 사람",
  인성: "나를 감싸 주고 이해해 주는 사람",
};
/** 기혼: 배우자에게 바라는 모습·애정 표현 */
const ATTRACT_MARRIED: Record<Group, string> = {
  비겁: "친구처럼 편하게 대해 주는 모습",
  식상: "말과 재주로 즐겁게 해 주는 모습",
  재성: "현실적으로 생활을 챙겨 주는 모습",
  관성: "책임감 있고 든든한 모습",
  인성: "나를 감싸 주고 이해해 주는 모습",
};
const MEET: Record<Palace, string> = {
  year: "어릴 때부터 알던 환경이나 집안 쪽으로 인연이 닿아",
  month: "일터·사회 활동이나 소개로 닿는 인연이 먼저야",
  day: "내 속마음 바로 곁에 두고 가까이에서 자리 잡는 편이야",
  hour: "늦게 정해지거나 나이가 들수록 안정되는 편이야",
};
const ELEMENT_BODY: Record<El, string> = {
  목: "눈·목·어깨가 뻣뻣해지는 쪽",
  화: "머리가 달아오르고 잠이 얕아지는 쪽",
  토: "속이 더부룩하고 식사 리듬이 흐트러지는 쪽",
  금: "호흡이 얕아지고 목·피부가 건조해지는 쪽",
  수: "몸이 차가워지고 붓거나 피로가 쌓이는 쪽",
};

/** 가장 약한 오행의 몸 쪽 설명. 태어난 달의 온도(여름 더움·겨울 참)와 반대로 말하지 않는다(수가 약한 여름생은 "차가움"이 아니라 "열이 쌓임") */
export function elementBody(e: El, monthBranch: string): string {
  const hot = "巳午未".includes(monthBranch);
  const cold = "亥子丑".includes(monthBranch);
  if (e === "수" && hot) return "몸에 열이 쌓이고 입이 마르며 피로가 쌓이는 쪽";
  if (e === "화" && cold) return "몸이 차고 손발이 시려 움츠러드는 쪽";
  return ELEMENT_BODY[e];
}

function ev(
  key: string,
  kind: Evidence["kind"],
  where: Palace[],
  plain: string,
  chapters: ChapterId[],
  strength: 1 | 2 | 3,
  keywords: string[],
  chars?: string[],
): Evidence {
  return { key, kind, where, plain, chapters, strength, keywords, ...(chars ? { chars } : {}) };
}

export function buildFacets(
  input: AnalysisInput,
  positions: Position[],
  st: StrengthResult,
  rels: Rel[],
): Evidence[] {
  const out: Evidence[] = [];
  const dayStem = input.pillars.day.stem;
  const gender = input.gender;
  const monthBr = input.pillars.month.branch;

  // 일간 + 강약
  out.push(
    ev(
      "daymaster",
      "strength",
      ["day"],
      `중심이 되는 글자는 ${STEM_IMAGE[dayStem]}에 가까워. ${SEASON[monthBr]}에 태어났어.`,
      ["myeongsik"],
      3,
      [STEM_IMAGE[dayStem].split(" ")[0], SEASON[monthBr]],
      [dayStem, monthBr],
    ),
  );
  const parts = [`태어난 달의 힘을 ${st.deukryeong ? "받았고" : "못 받았고"}`, `앉은 자리의 힘도 ${st.deukji ? "받았고" : "못 받았고"}`, `주변 세력은 ${st.deukse ? "나와 같은 기운과 받쳐 주는 기운(나를 돕는 도움·배움 기운)이 많아" : "나와 같은 기운과 받쳐 주는 기운(나를 돕는 도움·배움 기운)이 소모하는 기운보다 적어"}`];
  // 공통 사실표(핵심 성향)의 힘 문장과 같은 이유를 붙인다: 받쳐 주는 기운이 있는데 약하다면 힘을 빼는 기운이 더 커서라고 말한다
  const supW = (st.weights.비겁 ?? 0) + (st.weights.인성 ?? 0);
  const heavySupport = (st.weights.인성 ?? 0) >= 3 || supW >= 3;
  const weakReason = st.points === 2 || heavySupport ? `받쳐 주는 기운은 ${heavySupport ? "많지만" : "있지만"} 힘을 빼는 기운(재주·돈·책임)이 더 커서야. ` : "";
  const strongReason = st.points === 2 ? "힘을 빼는 기운도 있지만 받쳐 주는 기운이 더 커서야. " : "";
  out.push(
    ev(
      "strength",
      "strength",
      ["month", "day"],
      st.verdict === "신강"
        ? `내 힘이 센 편이야. ${strongReason}${parts.join(", ")}. 쓰지 않으면 힘이 안에서 맴돌아 답답해져.`
        : `내 힘이 주변 기운보다 약한 편이야. ${weakReason}${parts.join(", ")}. 그래서 혼자 다 떠안기보다 기댈 곳을 만들어야 오래 가.`,
      ["myeongsik"],
      3,
      [st.verdict === "신강" ? "힘이 센" : "힘이 약한"],
    ),
  );

  // 같은 기둥이 이웃해 두 번 나오면 궁위·사회 문장을 하나로 합치고 독립 근거를 만든다
  const same = (a: Palace, b: Palace) => {
    const pa = input.pillars[a];
    const pb = input.pillars[b];
    return !!pa && !!pb && pa.stem === pb.stem && pa.branch === pb.branch;
  };
  const mergedPairs: [Palace, Palace][] = ([["year", "month"], ["month", "day"], ["day", "hour"]] as [Palace, Palace][]).filter(([a, b]) => same(a, b));
  const mergedAway = new Set<Palace>(mergedPairs.map(([, b]) => b));
  const SAME_TEXT: Record<string, string> = {
    "year+month": "어린 시절 자리와 일터 자리에 똑같은 기둥이 두 번 앉아 있어서, 어릴 때 몸에 밴 성향이 사회생활까지 그대로 이어져. 환경이 바뀌어도 일하는 방식과 사람을 대하는 태도가 크게 달라지지 않아.",
    "month+day": "일터 자리와 속마음 자리에 똑같은 기둥이 앉아 있어서, 밖에서 보이는 모습과 속마음이 거의 같아. 일할 때와 혼자 있을 때의 차이가 적어.",
    "day+hour": "속마음 자리와 말년 자리에 똑같은 기둥이 앉아 있어서, 지금의 속마음이 말년까지 그대로 이어져.",
  };
  for (const [a, b] of mergedPairs) {
    const pa = input.pillars[a]!;
    out.push(
      ev(`samepillar:${a}+${b}`, "palace", [a, b], SAME_TEXT[`${a}+${b}`], ["myeongsik", "people"], 3, ["같은 기둥", "그대로 이어"], [pa.stem, pa.branch]),
    );
  }

  // 궁위 네 자리(같은 기둥이면 합쳐서 하나)
  for (const pal of PALACES) {
    if (mergedAway.has(pal)) continue;
    const stem = positions.find((p) => p.slot === `${pal}Stem`);
    const br = positions.find((p) => p.slot === `${pal}Branch`);
    if (!stem || !br) continue;
    const mate = mergedPairs.find(([a]) => a === pal)?.[1];
    const stemTxt = stem.isDayMaster ? "나 자신" : TEN_GOD_EASY[stem.tenGod as TenGod];
    const hid = br.hidden.map((h) => TEN_GOD_EASY[h.tenGod]);
    const label = mate ? `${withJosa(PALACE_PLAIN[pal], "과")} ${PALACE_PLAIN[mate]}` : PALACE_PLAIN[pal];
    out.push(
      ev(
        mate ? `palace:${pal}+${mate}` : `palace:${pal}`,
        "palace",
        mate ? [pal, mate] : [pal],
        `${label}에는 ${!stem.isDayMaster && stem.tenGod === br.tenGod ? `겉과 속 모두 ${withJosa(TEN_GOD_EASY[br.tenGod as TenGod], "을")}` : `겉으로 ${stemTxt}, 속으로 ${withJosa(TEN_GOD_EASY[br.tenGod as TenGod], "을")}`} 중심에 두고 ${[...new Set(hid.slice(0, -1))].length ? `${[...new Set(hid.slice(0, -1))].join("·")}도 품고 ` : ""}있어.`,
        ["myeongsik"],
        pal === "day" || pal === "month" || mate ? 2 : 1,
        [PALACE_SHORT[pal]],
        [stem.char, br.char],
      ),
    );
  }

  // 십성 묶음 요약
  const groupOwner: Partial<Record<Group, ChapterId>> = { 재성: "money", 관성: "career", 인성: "career", 식상: "career", 비겁: "people" };
  for (const g of GROUPS) {
    const owner = groupOwner[g]!;
    const vis = visiblePalaces(positions, g);
    const lvl = level(st.weights[g]);
    const where = vis.length ? placesText(vis) : "";
    const body =
      lvl === "없음"
        ? `${withJosa(GROUP_EASY[g], "이")} 사주 어디에도 없어.`
        : `${withJosa(GROUP_EASY[g], "은")} ${where ? `${where}에 있고` : "지장간 속에만 숨어 있고"}, 전체 중 ${lvl === "많음" ? "많은" : lvl === "보통" ? "보통" : "약한"} 편이야.`;
    out.push(ev(`group:${g}`, "position", vis, body, [owner], lvl === "많음" ? 3 : lvl === "보통" ? 2 : 1, [GROUP_SHORT[g]]));
  }

  // 재물: 감당력·흐름·경쟁
  out.push(
    ev(
      "money:capacity",
      "strength",
      ["day"],
      st.verdict === "신강"
        ? "돈 기운을 감당할 힘이 있어서, 기회가 와도 끝까지 끌고 가는 쪽이야."
        : "돈 기운을 감당하는 내 힘이 넉넉하지 않아서, 크게 벌려 놓기보다 감당 가능한 선에서 쌓는 쪽이 맞아.",
      ["money"],
      2,
      ["감당"],
    ),
  );
  out.push(
    ev(
      "money:flow",
      "position",
      [...new Set([...visiblePalaces(positions, "식상"), ...visiblePalaces(positions, "재성")])],
      st.weights.식상 >= 1 && st.weights.재성 >= 1
        ? "재주에서 돈으로 이어지는 길이 열려 있어. 가진 걸 내놓는 만큼 돈이 따라와."
        : st.weights.식상 < 1
          ? "재주를 밖으로 내놓는 힘이 약해서, 재주를 드러내는 만큼 돈의 길도 같이 열려."
          : "돈 기운이 약해서, 재주가 곧바로 돈으로 이어지기보다 시간이 걸려.",
      ["money"],
      2,
      ["재주", "돈"],
    ),
  );
  out.push(
    ev(
      "money:rivals",
      "position",
      visiblePalaces(positions, "비겁"),
      st.weights.비겁 >= 2
        ? "내 몫을 나눠 가지려는 힘(내 편 기운)이 센 편이라, 돈이 들어와도 사람 사이로 나가는 일이 잦아."
        : "돈을 두고 다투는 힘(내 편 기운)은 크지 않아서, 돈은 내 손에서 정하는 편이야.",
      ["money"],
      1,
      ["몫", "사람 사이"],
    ),
  );

  // 인간관계: 년주·월주 사회(년주=월주 같은 기둥이면 하나로)
  const socialPals: Palace[][] = same("year", "month") ? [["year", "month"]] : [["year"], ["month"]];
  for (const pals of socialPals) {
    const gs = [...new Set(positions.filter((p) => pals.includes(p.palace) && !p.isDayMaster && p.group).map((p) => p.group as Group))];
    if (!gs.length) continue;
    const label = pals.length > 1 ? `${withJosa(PALACE_SHORT.year, "과")} ${PALACE_SHORT.month}` : PALACE_SHORT[pals[0]];
    out.push(
      ev(
        `social:${pals.join("+")}`,
        "palace",
        pals,
        `${label}에 ${gs.map((g) => GROUP_SHORT[g]).join("과 ")}이 있어서 ${GROUP_PEOPLE[gs[0]]}.${gs[1] ? ` 또한 ${GROUP_PEOPLE[gs[1]]}.` : ""}`,
        ["people"],
        2,
        gs.map((g) => GROUP_SHORT[g]),
      ),
    );
  }

  // 연애: 일지 십신·끌리는 사람
  const dayBr = positions.find((p) => p.slot === "dayBranch")!;
  const attractGroups = [...new Set([...dayBr.hidden].reverse().map((h) => h.group))];
  out.push(
    ev(
      "love:day-branch",
      "position",
      ["day"],
      `속마음 자리에는 ${withJosa(TEN_GOD_EASY[dayBr.tenGod as TenGod], "이")} 중심에 앉아 있어. 가까운 사람 앞에서 드러나는 내 모습이 여기서 나와.`,
      ["love"],
      2,
      [TEN_GOD_EASY[dayBr.tenGod as TenGod]],
      [dayBr.char],
    ),
  );
  const marriedNow = input.married === true;
  out.push(
    ev(
      "love:attract",
      "position",
      ["day"],
      marriedNow
        ? `배우자에게 가장 바라는 모습은 ${ATTRACT_MARRIED[attractGroups[0]]}이고${attractGroups.length > 1 ? `, 그다음으로 ${attractGroups.slice(1).map((g) => ATTRACT_MARRIED[g]).join("·")}도 바라` : ""}. 사랑은 가까운 사람 앞에서 이런 모습으로 표현하는 편이야.`
        : `가장 끌리는 사람은 ${ATTRACT[attractGroups[0]]}이고${attractGroups.length > 1 ? `, 그다음으로 ${attractGroups.slice(1).map((g) => ATTRACT[g]).join("·")}에게도 마음이 가` : ""}.`,
      ["love"],
      2,
      marriedNow ? attractGroups.map((g) => ATTRACT_MARRIED[g].split(" ")[0]) : attractGroups.map((g) => ATTRACT[g].split(" ")[0]),
      dayBr.hidden.map((h) => h.stem),
    ),
  );
  const dayHap = rels.find((r) => (r.kind === "육합" || r.kind === "삼합" || r.kind === "반합") && r.items.some((i) => i.slot === "dayBranch"));
  if (dayHap) {
    const mate = dayHap.items.find((i) => i.slot !== "dayBranch")!;
    const g = positions.find((p) => p.slot === mate.slot)?.group ?? null;
    const where = mate.src === "year" || mate.src === "month" || mate.src === "day" || mate.src === "hour" ? PALACE_SHORT[mate.src] : "다른 자리";
    out.push(
      ev(
        "love:hap-partner",
        "relation",
        ["day", ...(mate.src === "year" || mate.src === "month" || mate.src === "hour" ? [mate.src as Palace] : [])],
        `속마음 자리가 ${where}의 '${g ? TEN_GOD_EASY[(positions.find((p) => p.slot === mate.slot)!.tenGod) as TenGod] : "나 자신"}'과 서로 끌려 묶여 있어서, ${marriedNow ? `${g ? ATTRACT_MARRIED[g] : "나와 닮은 모습"}에 마음이 쉽게 열려` : `${g ? ATTRACT[g] : "나와 닮은 사람"} 쪽에 마음이 쉽게 열려`}.`,
        ["love"],
        2,
        ["끌려", "마음이 쉽게"],
        dayHap.chars,
      ),
    );
  } else {
    out.push(ev("love:no-hap", "relation", ["day"], marriedNow ? "속마음 자리와 끌어당기는 글자가 원국 안에 없어서, 부부 사이의 설렘은 함께 새로운 일을 하는 시기(운)에 살아나." : "속마음 자리와 끌어당기는 글자가 원국 안에 없어서, 인연은 밖에서 들어오는 시기(운)에 움직여.", ["love"], 1, marriedNow ? ["설렘", "시기"] : ["밖에서", "시기"]));
  }

  // 결혼: 배우자 별, 일지 충형, 부모, 자녀
  const spouseGroup: Group = gender === "F" ? "관성" : "재성";
  const spouseName = gender === "F" ? "책임 기운" : "돈 기운";
  const sv = visiblePalaces(positions, spouseGroup);
  const sh = hiddenOnlyPalaces(positions, spouseGroup);
  const sGod = gender === "F" ? (["편관", "정관"] as TenGod[]) : (["편재", "정재"] as TenGod[]);
  const TRAIT = gender === "F" ? "책임감 있고 반듯한 성향" : "현실적이고 생활을 잘 챙기는 성향";
  const MEET_MARRIED: Record<Palace, (t: string) => string> = {
    year: (t) => `배우자는 ${t}이고 집안 어른 같은 안정감이 있어`,
    month: (t) => `배우자는 ${t}이고 일하는 곳에서의 모습이 두드러져`,
    day: (t) => `배우자는 ${t}이고 가까이에서 마음을 나누는 편이야`,
    hour: (t) => `배우자는 ${t}이고 나이가 들수록 더 안정되는 편이야`,
  };
  const mixed = sGod.every((g) => nGod(positions, g) > 0);
  let spouseText: string;
  if (sv.length) {
    // 일터(월지)에 있으면 일터·사회·소개로 닿는 인연을 먼저, 년지에만 있으면 어릴 때부터 알던 환경을 말한다
    const lead = (["month", "day", "hour", "year"] as Palace[]).find((x) => sv.includes(x)) ?? sv[0];
    spouseText = marriedNow
      ? `배우자의 성향을 보여 주는 ${spouseName}이 ${placesText(sv)}에 있어. ${MEET_MARRIED[lead](TRAIT)}.${mixed ? " 반듯한 면과 거센 면이 섞여 있어서 한 가지로 단정하기 어려워." : ""}`
      : `인연을 보여 주는 ${spouseName}이 ${placesText(sv)}에 있어. ${MEET[lead]}.${mixed ? " 반듯한 쪽과 거센 쪽이 섞여 있어서 마음이 한쪽으로 쉽게 정해지지 않아." : ""}`;
  } else if (sh.length) {
    spouseText = marriedNow
      ? `배우자의 성향을 보여 주는 ${spouseName}이 겉에는 없고 ${placesText(sh)} 속에만 숨어 있어. 처음엔 눈에 안 띄다가 오래 지낼수록 선명해지는 성향이야.`
      : `인연을 보여 주는 ${spouseName}이 겉에는 없고 ${placesText(sh)} 속에만 숨어 있어. 처음엔 눈에 안 띄다가 가까워진 뒤에야 마음이 정해지는 편이야.`;
  } else {
    spouseText = marriedNow
      ? `배우자의 성향을 보여 주는 ${spouseName}이 사주에 없어서, 배우자의 모습은 함께 지내며 맞춰 가는 쪽에 가까워.`
      : `인연을 보여 주는 ${spouseName}이 사주에 없어서, 인연이 들어오는 해(운)에 맞춰 움직이는 편이야.`;
  }
  out.push(ev("spouse:star", "spouse", sv.length ? sv : sh, spouseText, ["marriage"], 3, [spouseName]));
  const dayClash = rels.filter((r) => r.items.some((i) => i.slot === "dayBranch") && ["육충", "형(일부)", "삼형", "상형", "자형"].includes(r.kind));
  out.push(
    ev(
      "spouse:day-state",
      "spouse",
      ["day"],
      dayClash.length
        ? "배우자 자리(속마음 자리)가 다른 자리와 부딪히거나 엉켜 있어서, 가까운 사이일수록 거리 조절이 숙제가 돼."
        : "배우자 자리(속마음 자리)가 다른 글자와 부딪히지 않아서, 가까운 사이의 바탕은 흔들림이 적은 편이야.",
      ["marriage"],
      dayClash.length ? 3 : 2,
      ["배우자 자리"],
      [dayBr.char],
    ),
  );
  const parentGroups = [...new Set(positions.filter((p) => (p.palace === "year" || p.palace === "month") && !p.isDayMaster && p.group).map((p) => p.group as Group))];
  const PARENT: Record<Group, [string, string]> = {
    비겁: ["형제·친구처럼 가깝고", "형제·친구처럼 가까운"],
    식상: ["말과 표현이 자유롭고", "말과 표현이 자유로운"],
    재성: ["현실과 돈 이야기가 일찍부터 오가고", "현실과 돈 이야기가 일찍부터 오가는"],
    관성: ["규칙과 책임을 일찍 배우고", "규칙과 책임을 일찍 배우는"],
    인성: ["챙겨 주고 배움을 중시하고", "챙겨 주고 배움을 중시하는"],
  };
  const parentText = parentGroups.map((g, i) => (i === parentGroups.length - 1 ? PARENT[g][1] : PARENT[g][0])).join(" ");
  out.push(
    ev(
      "kin:parents",
      "kin",
      ["year", "month"],
      `어린 시절·일터 자리에 ${parentGroups.map((g) => GROUP_SHORT[g]).join("·")}이 있어서, ${parentText} 집안 분위기에서 자란 흔적이 있어.`,
      ["marriage"],
      2,
      parentGroups.map((g) => GROUP_SHORT[g]),
    ),
  );
  const hourStem = positions.find((p) => p.slot === "hourStem");
  const hourBr = positions.find((p) => p.slot === "hourBranch");
  if (hourStem && hourBr) {
    const childGroup: Group = gender === "F" ? "식상" : "관성";
    const has = hourStem.group === childGroup || hourBr.group === childGroup;
    out.push(
      ev(
        "kin:children",
        "kin",
        ["hour"],
        `자녀·말년 자리에 ${hourStem.tenGod === hourBr.tenGod ? `${withJosa(TEN_GOD_EASY[hourStem.tenGod as TenGod], "이")} 겉과 속에 모두` : `${withJosa(TEN_GOD_EASY[hourStem.tenGod as TenGod], "과")} ${withJosa(TEN_GOD_EASY[hourBr.tenGod as TenGod], "이")}`} 앉아 있어. ${has ? `${marriedNow ? "자녀와의 관계" : "자녀 인연"}을 보여 주는 ${gender === "F" ? "재주" : "책임"} 기운이 바로 이 자리에 있어서 자녀와 말년에 마음을 많이 쓰는 편이야.` : `자녀를 보여 주는 기운은 이 자리 밖에 있어서, ${marriedNow ? "자녀와의 관계는" : "자녀 인연은"} 운이 들어올 때 선명해져.`}`,
        ["marriage"],
        1,
        ["말년"],
        [hourStem.char, hourBr.char],
      ),
    );
  }

  // 건강: 오행 — 겉 글자 개수(동률 처리)와 지장간 가중 기준 가장 약한 기운
  const ec = elementCounts(input);
  const ew = elementWeights(positions);
  const excess = EL_ORDER.filter((e) => ec[e] >= 3);
  const lack = EL_ORDER.filter((e) => ec[e] === 0);
  const maxCount = Math.max(...EL_ORDER.map((e) => ec[e]));
  const tops = EL_ORDER.filter((e) => ec[e] === maxCount);
  const minW = Math.min(...EL_ORDER.map((e) => ew[e]));
  const weakest = EL_ORDER.filter((e) => ew[e] - minW < 0.05);
  out.push(
    ev(
      "element:overview",
      "element",
      [],
      `사주 글자 전체(하늘·땅 글자를 모두 센 값)로 보면 ${tops.map((e) => EL_EASY[e]).join("·")} 기운이 ${tops.length > 1 ? `${maxCount}글자씩으로` : `${maxCount}글자로`} 가장 많아. ${lack.length ? `${lack.map((e) => EL_EASY[e]).join("·")} 기운은 사주 전체에 하나도 없어.` : "사주 전체에 빠진 기운은 없어."}`,
      ["health"],
      2,
      tops.map((e) => EL_EASY[e]),
    ),
  );
  for (const e of weakest) {
    out.push(
      ev(
        `element:weakest:${e}`,
        "element",
        [],
        `속(지장간)까지 힘을 따져 보면 ${EL_EASY[e]} 기운이 가장 약해. ${elementBody(e, monthBr)}에서 컨디션이 가장 먼저 흔들려.`,
        ["health"],
        3,
        [EL_EASY[e]],
      ),
    );
  }
  for (const e of excess) {
    out.push(ev(`element:excess:${e}`, "element", [], `${EL_EASY[e]} 기운이 넘쳐서, ${elementBody(e, monthBr)}이 컨디션 습관으로 나타나.`, ["health"], 2, [EL_EASY[e]]));
  }
  for (const e of lack.filter((x) => !weakest.includes(x))) {
    out.push(ev(`element:lack:${e}`, "element", [], `${EL_EASY[e]} 기운이 겉에는 없어서, ${elementBody(e, monthBr)}에서 쉽게 균형이 깨져.`, ["health"], 2, [EL_EASY[e]]));
  }
  // 원국에서 서로 부딪히거나 엉킨 자리: 있을 때만, 어느 자리가 걸렸는지 구체적으로
  const bodyClash = rels.filter((r) => ["육충", "형(일부)", "삼형", "상형", "자형"].includes(r.kind) && r.bodyUse);
  const seen = new Set<string>();
  for (const r of bodyClash) {
    const ps = [...new Set(r.items.map((i) => i.src as Palace))];
    const key = `${r.kind}:${ps.join("+")}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const names = ps.map((x) => PALACE_SHORT[x]);
    const verb = r.kind === "육충" ? "서로 부딪혀" : "서로 맞물려 삐걱거려";
    const subject = names.length === 1 ? `${names[0]} 안에서` : `${withJosa(names[0], "과")} ${names[1]}${names.length > 2 ? "까지" : ""}`;
    out.push(
      ev(
        `health:clash:${key}`,
        "relation",
        ps,
        `${subject} ${verb} 있어서, 이 자리가 걸린 일이 쌓이면 몸이 먼저 신호를 보내.`,
        ["health"],
        r.far ? 1 : 2,
        ["신호"],
      ),
    );
  }
  out.push(
    ev(
      "health:stress",
      "strength",
      ["day"],
      st.verdict === "신약" ? "힘이 약한 쪽이라, 무리한 뒤 한꺼번에 방전돼. 쉬는 간격을 먼저 정해 두는 쪽이 맞아." : "힘이 센 쪽이라, 쓰지 않은 에너지가 안에 쌓여. 몸을 움직여 풀어 주는 습관이 맞아.",
      ["health"],
      1,
      ["방전", "쌓이"],
    ),
  );

  // 개운: 용신·희신·기신
  const y = st.yongshin;
  out.push(ev("yongshin", "strength", [], yongshinReasonPlain({ stage: y.stage, element: y.element, strength: st.verdict, group: y.group }), ["gaewoon"], 3, [EL_EASY[y.element]]));
  // 희신 중 용신 오행을 실제로 낳는 오행(상생: 목→화→토→금→수→목)만 "낳아 거들어 줘"라고 쓴다
  const GEN_ORDER: El[] = ["목", "화", "토", "금", "수"];
  const genOfYong = GEN_ORDER[(GEN_ORDER.indexOf(y.element) + 4) % 5];
  const heeGen = y.hee.filter((e) => e === genOfYong);
  out.push(ev("heesin", "strength", [], heeGen.length ? `${heeGen.map((e) => EL_EASY[e]).join("·")} 기운은 필요한 ${EL_EASY[y.element]} 기운을 낳아 거들어 줘(나 자신을 직접 돕는다는 말이 아니야).` : "필요한 기운을 직접 거드는 기운은 뚜렷하지 않아.", ["gaewoon"], 2, heeGen.map((e) => EL_EASY[e])));
  out.push(ev("gisin", "strength", [], y.gi.length ? `${y.gi.map((e) => EL_EASY[e]).join("·")} 기운은 부담이 돼서 많이 접하면 지쳐.` : "균형을 깨는 기운은 뚜렷하지 않아.", ["gaewoon"], 2, y.gi.map((e) => EL_EASY[e])));
  return out;
}
