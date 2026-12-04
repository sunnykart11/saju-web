/**
 * 혼인 상태·생애 단계 적합성 대조(코드, AI 0회) — 2026-12-04 사람 판정(5번: 60대 남성·미혼 입력)에서 감사가 놓친 유형.
 * 막는 것은 나이가 아니라 "입력되지 않은 사건을 임의로 단정"하는 문장이다. 만남·재혼 가능성 자체는 어느 나이든 쓸 수 있다.
 *   1) 혼인 상태 서사 불일치: 기혼에 "아직 결혼 전", 미혼·이혼·사별에 "부부 사이", 미상(선택 안 함)에 상태 단정, 사별에 들뜬 말
 *   2) 생애 단계 부적합: 입력 밖 생애 사건(양가 인사·상견례·신혼·혼수·부모님 모시기)을 확정된 미래로 씀
 *   3) 자녀 단정: 자녀 유무는 입력에 없다("네 아이", "자녀를 키우")
 *   4) 확정 예측: 결혼·만남·임신·출산·큰돈을 "N년이 ~하는 해야"로 못 박음(흐름으로 쓴다)
 * 위반 문장은 그 문장만 고쳐 쓰고(sentence-repair), 그래도 남으면 코드 대체 문장(softenLifeStage)을 쓴다.
 */
import type { ChartFacts } from "../saju/compute";
import type { FactViolation } from "./fact-violations";
import { childPremise } from "./question-type";

const SKIP_LINE = /^\s*(?:#|📜|-\s|\*\*|<<<|<!--)/;
const sentences = (line: string): string[] => line.split(/(?<=[.!?。])\s+/).map((s) => s.trim()).filter(Boolean);
const stripQuote = (s: string) => s.replace(/[「"“][^」"”]*[」"”]/g, "");

/** 조건·흐름으로 쓴 문장은 단정이 아니다 */
const CONDITIONAL = /(?:다면|라면|이라면|있든|없든|경우|혹시|만약|원한다면|수\s*있|가능성|흐름|기\s*좋|기\s*쉬|여지|닿기|깊어지기|생각해\s*볼|떠올려|이야기해\s*볼|이야기가\s*나올)/;

const WEDDING_PREP = /양가\s*(?:인사|상견례|부모)|상견례|신혼(?:집|살림|부부|생활|여행)?|혼수|결혼식|웨딩|예식장|청첩장/;
/** 55세 이상에게 출산을 전제한 자녀 말("앞으로 아이 인연이 닿는다면"·"아이 인연이 선명해지는 해"). 조건부여도 쓰지 않는다 */
const LATE_CHILD_BIRTH = /(?:아이|자녀)\s*인연|아이에\s*대한\s*생각이\s*구체/;
const FIRST_MARRIAGE =/첫\s*결혼|초혼|새신랑|새신부/;
// "알아내야·찾아내는·쏟아내는" 속 '아내'는 배우자가 아니다: 한글 바로 뒤에 붙은 남편·아내는 세지 않는다
const SPOUSE_PRESUME = /부부\s*(?:사이|관계|싸움|갈등)|배우자(?:와|랑|에게|한테|의)\s*(?:관계|사이|갈등|대화|거리|시간)|(?<![가-힣])(?:남편|아내)|결혼\s*생활|부부가/;
/** 하지 말라·필요 없다는 말은 그 사건을 확정해 쓴 것이 아니다 */
const NEGATED = /(?:필요(?:가|는)?\s*없|않아도|않을게|말은\s*하지|(?:설렘|썸|연애|소개팅)[^.!?]{0,8}(?:보다|부터\s*앞세우|말고)|(?:설렘|썸)이[^.!?]{0,12}(?:아니|않)|아니라|아니어도|아니야)/;
// 결혼 준비 조언(바라는 결혼 모습·결혼 기준·함께 살고 싶은 모습): 미혼에게만 쓴다. 이혼·사별·선택 안 함에는 "마음 기댈 사람, 곁의 관계"로 쓴다
const MARRIAGE_PREP_ADVICE = /결혼관|돈은?\s*어떻게\s*나눌|(?:집|살림)은?\s*누구\s*명의|명의로\s*할지|(?:살림|돈)(?:에서|의)\s*(?:돈은?\s*)?(?:나눔|분담)\s*기준|(?:바라는|원하는)\s*결혼\s*(?:모습|기준|생활)|결혼\s*(?:기준|준비)|결혼에서\s*(?:바라|포기)|함께\s*살고\s*싶은\s*모습|결혼\s*이야기를\s*(?:꺼내|먼저)/;
const UNMARRIED_PRESUME = /아직\s*결혼(?:을)?\s*(?:안|못)|미혼이라|미혼이니|혼자라서|독신|혼자인\s*(?:너|네)|아직\s*혼자/;
const WIDOW_LIGHT = /설렘|썸|소개팅|연애를?\s*시작|좋은\s*인연이\s*곧|새\s*사람을\s*만나|새로운\s*사람을\s*만나|짝을\s*찾/;
const PARENTS = /부모님(?:을|께|이|의|과|도|은|는)?\s*(?:모시|건강|연세|댁|병환|돌보|효도)|부모님을\s*(?:모시|돌보)|어머니(?:가|께|를)\s*(?:건강|연세|모시)|아버지(?:가|께|를)\s*(?:건강|연세|모시)/;
const CHILD_PRESUME = /(?:네|너의|너희|우리)\s*(?:자녀|아이|아들|딸)(?![가-힣]*\s*(?:인연|자리|궁|쪽|운|기운|위치))|자녀(?:가|는|들이)\s*(?:자라|커|크|독립|있|속|말|공부|결혼)|(?:자녀|아이|아들|딸)(?:를|을)\s*(?:키우|낳|돌보|가르치)|아이(?:가|는)\s*(?:자라|크|커|생겨|태어)|자녀\s*(?:교육|양육|뒷바라지)|(?:아이|자녀)\s*쪽(?:에서|이|은|으로)|(?:아이|자녀)(?:의|들의)\s*(?:학습|교육|공부|진로|진학|취업|결혼|독립|건강)|(?:아이|자녀)(?:들)?(?:와|과|에게|한테)\s*(?:함께|같이|시간|대화)/;
/** 결혼·만남·임신·출산·큰돈을 사건으로 못 박는 말(흐름·조건 말이 같은 문장에 있으면 CONDITIONAL이 먼저 거른다) */
const FIRM_PREDICT_RES: RegExp[] = [
  /(?:인연|배우자|짝|연인|사람)(?:을|를)\s*만나(?:게\s*돼|는\s*(?:해|달)|[.!?]|$)/,
  /(?:결혼|혼인|임신|출산|재혼)(?:을|이|도)?\s*(?:하는\s*(?:해|달)|할\s*거야|하게\s*돼|이뤄져|이루어져)/,
  /아이(?:가|를)\s*(?:생겨|갖게|낳게)/,
  /(?:큰돈|목돈|거액|횡재)[^.!?]{0,14}(?:들어와|들어온다|생겨|벌어)/,
];
/**
 * 겪지 않은 과거 단정(2026-12-04): "2016년에 크게 앓았겠지"처럼 지난 해의 질병·사고·상실·이별을 추측해 단정한다.
 * 지난 해 회고는 운의 흐름만 말한다. 상실·이별은 "그런 일이 있었다면"처럼 조건부로만, 건강 쪽 과거 추측은 조건부여도 쓰지 않는다.
 */
const PAST_HEALTH = /몸과\s*사람\s*문제|몸을\s*돌봐|몸(?:이|을)\s*(?:크게\s*)?(?:상했|상하|무너|해쳤)|컨디션이?\s*(?:크게\s*)?무너|앓|아팠|아프셨|병치레|병원|입원|수술|다쳤|부상|사고를?\s*(?:겪|당)|건강(?:이|을)\s*(?:해쳤|잃|상했|나빠졌)/;
const PAST_LOSS = /이별|헤어졌|헤어지|이혼|사별|잃었|떠나보|돌아가셨|세상을\s*떠|실직|파산|부도|쫓겨|배신당|큰\s*상실/;
const PAST_MARK = /(?:었|았|였|겠|했|렸|쳤|랐|웠|셨|겼|났|컸|졌)/;
const PAST_REF = /그\s*(?:해|무렵)|지난\s*(?:해|몇\s*년|날)|작년|그\s*시절|그때|같은\s*시기/;
/** 지난 해의 일·관계·돈 변화를 "있었을 거야"로 단정한 문장(조건부로 바꾼다) */
const PAST_EVENT = /(?:변화|일)(?:가|이)?\s*(?:컸|있었|생겼)을\s*거|(?:달라지|바뀌|흔들리)는\s*변화|(?:달라|바뀌|흔들)렸지|(?:모양|모습)도\s*달라졌지|달라졌지/;
const HAS_TIME = /(?:20\d{2}\s*년|\d{1,2}\s*월)/;

type Kind = { code: string; fact: string };

function askedChild(chart: ChartFacts): boolean {
  return childPremise(chart);
}

function classify(chart: ChartFacts, sent: string): Kind | null {
  const s = stripQuote(sent);
  const st = chart.maritalStatus;
  const cond = CONDITIONAL.test(s) || NEGATED.test(s);
  // 1) 혼인 상태 서사
  if (st === "married" && (UNMARRIED_PRESUME.test(s) || FIRST_MARRIAGE.test(s)))
    return { code: "혼인 상태 서사 불일치", fact: "기혼으로 입력했다. 아직 결혼 전이거나 처음 결혼하는 사람처럼 쓰지 않는다." };
  if ((st === "single" || st === "divorced" || st === "widowed") && SPOUSE_PRESUME.test(s) && !cond)
    return { code: "혼인 상태 서사 불일치", fact: `${st === "single" ? "미혼" : st === "divorced" ? "이혼" : "사별"}으로 입력했다. 지금 배우자가 있는 것처럼(부부 사이·남편·아내) 쓰지 않는다. 가까운 관계·마음을 나눌 사람 말로 바꾼다.` };
  if (st === "unknown" && (SPOUSE_PRESUME.test(s) || UNMARRIED_PRESUME.test(s) || FIRST_MARRIAGE.test(s)) && !cond)
    return { code: "혼인 상태 서사 불일치", fact: "혼인 상태를 입력하지 않았다. 배우자가 있다·없다, 결혼 전이다 같은 말을 단정하지 않는다. '배우자가 있다면·혼자라면'처럼 조건으로 쓰거나 가까운 관계 말로 바꾼다." };
  if ((st === "divorced" || st === "widowed" || st === "unknown") && MARRIAGE_PREP_ADVICE.test(s) && !cond)
    return { code: "혼인 상태 서사 불일치", fact: "미혼이 아닌 입력(이혼·사별·선택 안 함)에는 결혼 준비 조언(바라는 결혼 모습·결혼 기준)을 쓰지 않는다. '마음 기댈 사람, 곁의 관계'로 쓴다." };
  if (st === "widowed" && WIDOW_LIGHT.test(s) && !cond)
    return { code: "혼인 상태 서사 불일치", fact: "사별로 입력했다. 설렘·썸·새 사람을 만나라는 권유처럼 가볍거나 재촉하는 말을 쓰지 않는다. 마음이 준비되는 속도와 기댈 수 있는 관계를 차분하게 쓴다." };
  // 2) 생애 단계: 입력 밖 사건을 확정된 미래로
  if (WEDDING_PREP.test(s) && !cond && (st === "divorced" || st === "widowed" || st === "unknown" || st === "married" || chart.age >= 50))
    return { code: "생애 단계 부적합", fact: `입력된 혼인 상태(${st})와 나이(만 ${chart.age}세)로는 양가 인사·상견례·신혼·혼수·결혼식을 확정된 미래로 쓰지 않는다. 필요하면 '원한다면 함께하는 생활을 천천히 이야기해 볼 수 있어'처럼 조건·흐름으로만 쓴다.` };
  if (FIRST_MARRIAGE.test(s) && (st === "divorced" || st === "widowed") && !cond)
    return { code: "생애 단계 부적합", fact: "이혼·사별이라 첫 결혼처럼 쓰지 않는다. 새 동반자 관점으로 쓴다." };
  if (chart.age >= 55 && LATE_CHILD_BIRTH.test(s))
    return { code: "생애 단계 부적합", fact: `만 ${chart.age}세에게 '앞으로 아이 인연'처럼 출산을 전제한 말을 쓰지 않는다. 자녀 소제목은 '자녀가 있다면 자녀와의 관계, 손주나 아랫세대와의 인연'으로 쓴다.` };
  if (chart.age >= 60 && PARENTS.test(s) && !cond)
    return { code: "생애 단계 부적합", fact: "부모님이 살아 계신지는 입력에 없다. 지금 부모님을 모시거나 돌보는 일이 있는 것처럼 쓰지 않는다." };
  // 3) 자녀 단정
  if (!askedChild(chart) && CHILD_PRESUME.test(s) && !cond)
    return { code: "자녀 단정", fact: "자녀 유무는 입력에 없다. 자녀가 있다고도 없다고도 단정하지 않고 '자녀가 있다면·앞으로 아이 인연이 닿는다면'처럼 조건으로 쓴다." };
  // 3-2) 겪지 않은 과거 단정
  {
    const years = [...s.matchAll(/(20\d{2})\s*년/g)].map((m) => Number(m[1]));
    const pastYear = years.some((y) => y <= chart.yearRoles.review) || (years.length === 0 && PAST_REF.test(s));
    if (pastYear && PAST_MARK.test(s) && (PAST_HEALTH.test(s) || (PAST_LOSS.test(s) && !cond) || (PAST_EVENT.test(s) && !cond)))
      return { code: "겪지 않은 과거 단정", fact: "지난 해에 질병·사고·상실·이별이 있었다고 추측해 단정하지 않는다. 지난 해 회고는 운의 흐름(일·관계·마음의 무게)만 말하고, 경험은 '그런 일이 있었다면'처럼 조건부로만 쓴다. 건강 쪽 과거 추측은 조건부로도 쓰지 않는다." };
  }
  // 4) 확정 예측
  if (HAS_TIME.test(s) && FIRM_PREDICT_RES.some((re) => re.test(s)) && !cond)
    return { code: "확정 예측", fact: "결혼·만남·임신·출산·큰돈은 'N년이 ~하는 해야'처럼 확정하지 않는다. '관계가 깊어지기 좋은 흐름이야', '들어오는 돈의 크기가 커지는 흐름이야'처럼 흐름으로 쓴다. 연도·달은 그대로 둔다." };
  return null;
}

export function findLifeStageViolations(chart: ChartFacts, secs: Record<string, string>): FactViolation[] {
  const out: FactViolation[] = [];
  for (const [section, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || SKIP_LINE.test(line)) return;
      for (const sent of sentences(line)) {
        const k = classify(chart, sent);
        if (k) out.push({ section, line: i + 1, sentence: sent, code: k.code, fact: k.fact });
      }
    });
  }
  return out;
}

const FALLBACK: Record<string, (when: string, sent: string) => string> = {
  "혼인 상태 서사 불일치": () => "가까운 사람과 마음을 나누는 시간을 조금씩 늘려 가는 흐름이야.",
  "생애 단계 부적합": () => "함께하는 생활은 서두르지 않고 천천히 이야기해 보면 돼.",
  "겪지 않은 과거 단정": (when, sent) =>
    PAST_LOSS.test(sent) && !PAST_HEALTH.test(sent)
      ? when
        ? `${when}은 흐름이 크게 바뀌던 때였을 거야.`
        : "그때는 흐름이 크게 바뀌던 때였을 거야."
      : when
        ? `${when}에 일이나 생활에 큰 변화가 있었다면, 그건 ${when.includes("·") ? "그 해들의 흐름이 그랬기" : "그해 흐름이 그런 해였기"} 때문이야.`
        : /그\s*해/.test(sent)
          ? "그해에 일이나 생활에 큰 변화가 있었다면, 그건 그해 흐름이 그런 해였기 때문이야."
          : "그 무렵 일이나 생활에 큰 변화가 있었다면, 그건 그 시기 흐름이 그런 때였기 때문이야.",
  "자녀 단정": () => "가족과의 관계는 서두르지 않고 편안하게 이어 가면 돼.",
  "확정 예측": (when) => (when ? `${when}에는 관계와 살림의 흐름이 좋은 쪽으로 열려.` : "관계와 살림의 흐름이 좋은 쪽으로 열려."),
};

/**
 * 문제 낱말만 바꾸는 최소 수정(2026-12-04): 문장의 핵심 해석은 두고 입력에 없는 사건·관계 낱말만 중립어로 바꾼다.
 * 바꾼 뒤에도 위반이면 null(그때 고정 대체 문장을 쓴다).
 */
const TERM_SWAPS: Record<string, [RegExp, string][]> = {
  "생애 단계 부적합": [
    [/양가\s*인사\s*(?:자리)?/g, "가족이 모이는 자리"],
    [/상견례/g, "가족 모임"],
    [/양가\s*부모(?:님)?/g, "가족 어른들"],
    [/신혼\s*(?:집|살림|부부|생활|여행)/g, "함께하는 살림"],
    [/혼수/g, "살림 준비"],
    [/(?:앞으로\s*)?(?:아이|자녀)\s*인연/g, "아랫세대와의 인연"],
    [/아이에\s*대한\s*생각이\s*구체(?:해|화)지는\s*해/g, "아랫세대와의 관계가 선명해지는 해"],
    [/결혼식|웨딩|예식장|청첩장/g, "함께하는 자리"],
  ],
  "혼인 상태 서사 불일치": [
    [/부부\s*사이/g, "가까운 사이"],
    [/부부\s*관계/g, "가까운 관계"],
    [/부부\s*(싸움|갈등)/g, "가까운 사이의 $1"],
    [/부부가/g, "두 사람이"],
    [/결혼\s*생활/g, "함께하는 생활"],
    [/배우자(와|랑|에게|한테|의)\s*(관계|사이|갈등|대화|거리|시간)/g, "가까운 사람$1 $2"],
    [/(?<![가-힣])(?:남편|아내)/g, "가까운 사람"],
  ],
};

export function swapProblemTerms(chart: ChartFacts, sentence: string): string | null {
  const k = classify(chart, sentence);
  if (!k) return sentence;
  const swaps = TERM_SWAPS[k.code];
  if (!swaps) return null;
  let next = sentence;
  for (const [re, to] of swaps) next = next.replace(re, to);
  if (next === sentence) return null;
  return classify(chart, next) ? null : next;
}

/**
 * 고쳐 쓰기가 못 고친 위반 문장의 코드 대체(삭제하지 않는다): 연도·달은 남기고 뜻이 단정이 아닌 한 문장으로 바꾼다.
 * 라이브 생성은 문장 수리 뒤, replay·mock은 후처리 직후에 부른다.
 */
export function softenLifeStage(chart: ChartFacts, markdown: string): string {
  // 같은 대체 문장은 한 장에 한 번만 쓴다(두 번째부터는 문장을 빼고 앞뒤를 잇는다)
  const used = new Set<string>();
  return markdown
    .split("\n")
    .map((line) => {
      if (!line.trim() || SKIP_LINE.test(line)) return line;
      let next = line;
      for (const sent of sentences(line)) {
        const k = classify(chart, sent);
        if (!k) continue;
        // 1) 문제 낱말만 바꾸는 최소 수정, 2) 안 되면 고정 대체 문장(같은 자리, 한 장에 한 번)
        const swapped = swapProblemTerms(chart, sent);
        if (swapped && swapped !== sent) {
          next = next.replace(sent, swapped);
          continue;
        }
        // "2013년, 2017년, 2025년에 …"처럼 연도가 여러 개면 모두 남긴다("2013년·2017년·2025년")
        const when = /(?:20\d{2}\s*년(?:\s*,\s*20\d{2}\s*년)+|20\d{2}\s*년(?:\s*\d{1,2}\s*월)?|\d{1,2}\s*월)/.exec(sent)?.[0]?.replace(/\s*,\s*/g, "·").replace(/\s+/g, " ") ?? "";
        // ✅ 아씨의 한마디 줄은 접두를 지키고 그 한마디만 코드 문장으로 바꾼다(줄이 비지 않게 한 장에 한 번 제한도 두지 않는다)
        const pre = /^✅\s*아씨의\s*한마디:\s*/.exec(sent)?.[0] ?? "";
        // 건강·몸 과거 사건 문장은 어떤 표현으로도 쓰지 않는다. 시기를 짚지 않은 문장("지난날 몸을 돌봐야 할 일이 있었다면 …")은 대체 없이 뺀다(2026-12-04)
        if (k.code === "겪지 않은 과거 단정" && !pre && PAST_HEALTH.test(sent) && !when && !/그\s*해|그\s*무렵|같은\s*시기/.test(sent)) {
          next = next.replace(sent, "").replace(/\s{2,}/g, " ").trim();
          continue;
        }
        const rep = pre + FALLBACK[k.code](when, sent);
        // 같은 종류의 대체 문장은 연도가 달라도 한 장에 한 번만
        const key = k.code;
        if (pre) next = next.replace(sent, rep);
        else if (used.has(key) || markdown.includes(rep)) next = next.replace(sent, "").replace(/\s{2,}/g, " ").trim();
        else {
          used.add(key);
          next = next.replace(sent, rep);
        }
      }
      return next;
    })
    .join("\n");
}

/**
 * 장 사이 조언 방향 상반(2026-12-04): 한 장이 "새 인연을 서두르지 않아도 돼"라고 하는데 다른 장·달이 "새 사람을 만들어 봐"라고 하는 식으로
 * 같은 리포트 안에서 반대 방향의 관계 조언이 나오면 잡는다. 미혼이 아닌 입력(이혼·사별·선택 안 함)에서만 본다.
 */
const SLOW_NEW = /(?:인연|만남|새\s*사람|새로운\s*사람)[^.!?]{0,14}(?:서두르지|급하지|재촉하지|급히\s*(?:찾|만들)지|무리해서\s*(?:찾|만들)지)/;
const PUSH_NEW = /(?:새\s*인연|새로운\s*인연|새\s*사람|새로운\s*사람|좋은\s*사람)(?:을|를|과|와)?[^.!?]{0,12}(?:만들어|찾아|만나\s*봐|나서\s*봐|적극|먼저\s*(?:연락|청|다가))/;
export function findAdviceDirectionConflicts(chart: ChartFacts, secs: Record<string, string>): FactViolation[] {
  const st = chart.maritalStatus;
  if (st === "single" || st === "married") return [];
  let slow = false;
  const pushes: FactViolation[] = [];
  for (const [section, md] of Object.entries(secs)) {
    md.split("\n").forEach((line, i) => {
      if (!line.trim() || SKIP_LINE.test(line)) return;
      for (const sent of sentences(line)) {
        const s = stripQuote(sent);
        if (SLOW_NEW.test(s)) slow = true;
        else if (PUSH_NEW.test(s) && !CONDITIONAL.test(s))
          pushes.push({ section, line: i + 1, sentence: sent, code: "장 사이 조언 방향 상반", fact: "다른 장은 새 인연·새 사람을 서두르지 말라고 한다. 같은 방향(서두르지 않고 마음 기댈 관계를 천천히 돌아보기)으로 쓴다." });
      }
    });
  }
  return slow ? pushes : [];
}
