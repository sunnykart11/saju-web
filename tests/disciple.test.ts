import assert from "node:assert/strict";
import fs from "node:fs";
import { afterEach, beforeEach, describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { POST as askPOST } from "../src/app/api/ask/route.ts";
import { GET as talkGET, type TalkInfo } from "../src/app/api/ask/talk/route.ts";
import { POST as birthPOST } from "../src/app/api/member/birth/route.ts";
import { POST as deletePOST } from "../src/app/api/member/delete/route.ts";
import { BirthForm } from "../src/components/disciple/BirthForm.tsx";
import { DISCIPLE_IDS, DISCIPLES, type DiscipleId } from "../src/config/disciples.ts";
import type { Concern } from "../src/lib/birth.ts";
import type { ChatStreamArgs } from "../src/lib/chat/client.ts";
import { askDeps } from "../src/lib/disciple/ask.ts";
import { ageKo, readingFacts } from "../src/lib/disciple/facts.ts";
import { carry, dropKept, keep, keptFor, readKept } from "../src/lib/disciple/keep.ts";
import { ASK_BLANK, ASK_CRISIS, ASK_ERROR_MARK, ASK_FREE_MARK, ASK_MORE_MARK, ASK_THANKS, bubblesOf, readAnswer } from "../src/lib/disciple/lines.ts";
import { SYSTEM, askPrompt } from "../src/lib/disciple/prompt.ts";
import { askedYear, askKind, isBlank, isNice, threadTopics, topicsOf } from "../src/lib/disciple/question.ts";
import { TALK_KEEP, recentTalk, saveTalk, talkKey } from "../src/lib/disciple/talk.ts";
import { takeLock } from "../src/lib/lock.ts";
import { birthText, draftOf, readDraft } from "../src/lib/member/birth-form.ts";
import { birthOf, getMember, type MemberBirth } from "../src/lib/member/members.ts";
import { addPouch, memberLock, pouchBalance, pouchLog, takePouch } from "../src/lib/member/pouch.ts";
import { seoulDate } from "../src/lib/years.ts";
import { setRedisForTest } from "../src/lib/store.ts";
import { Browser } from "./helpers/browser.ts";
import { MemoryRedis } from "./helpers/memory-redis.ts";

const BIRTH: MemberBirth = { gender: "F", calendar: "solar", year: 1993, month: 5, day: 12, isLeapMonth: false, hour: 14, minute: 20 };
const at = (s: string) => new Date(`${s}+09:00`);
const factsAt = (now: string, question: string, birth = BIRTH) => readingFacts({ birth, question, topics: topicsOf(question), now: at(now) }).text;
const lineOf = (text: string, label: string) => text.split("\n").find((l) => l.startsWith(`- ${label}`)) ?? "";

describe("제자 상담: 질문 읽기", () => {
  it("질문에서 고민 분야를 많아야 둘 읽는다", () => {
    const cases: [string, string[]][] = [
      ["2027년 나의 금전운과 이직운을 알려줘", ["돈", "일"]],
      ["헤어진 사람이 다시 연락 올까?", ["사랑"]],
      ["지나온 연도들 중에서 금전운이 좋았던 해는?", ["돈"]],
      ["오빠가 나 좋아할까?", ["사랑"]],
      ["엄마랑 자꾸 싸워", ["가족"]],
      ["요즘 왜 이렇게 지칠까?", ["건강"]],
      ["회사 다니기 너무 힘들어", ["일"]],
      ["내 사주에 남자 있어?", ["사랑"]],
      ["올해 안에 집 살 수 있을까?", ["돈"]],
      ["둘째 낳아도 될까?", ["가족"]],
      ["2027년은 어떤 해야?", []],
      ["좋아하는 애가 있는데 잘될까?", ["사랑"]],
      ["지난달에 만난 사람이랑 잘될까?", ["사랑"]],
      ["월드컵 때 만난 친구랑 사업해도 돼?", ["일"]],
      // 분야 낱말이 들어 있지만 다른 뜻이다
      ["해외로 이직해도 돼?", ["일"]],
      ["의외로 부자 될까?", ["돈"]],
      ["빌려준 돈 받아내도 돼?", ["돈"]],
      ["회사가 망하는 바람에 이직했는데 괜찮을까?", ["일"]],
      ["내년엔 나 좋아질까?", []],
    ];
    for (const [q, want] of cases) assert.deepEqual(topicsOf(q), want, q);
    for (const id of DISCIPLE_IDS) for (const q of DISCIPLES[id].examples) assert.equal(topicsOf(q).length, 1, q);
  });

  it("이어 묻는 말은 하던 이야기로 본다. 손님이 다른 고민을 제 입으로 꺼냈을 때만 옮겨 간다", () => {
    const after = (topics: Concern[], q: string, next: string[] = []) => threadTopics(q, [{ question: "앞 질문", next, topics }]);
    const check = (was: Concern[], cases: [string, Concern[]][]) => {
      for (const [q, want] of cases) assert.deepEqual(after(was, q), want, `${was.join("·")} → ${q}`);
    };
    check(["일"], [
      // 이직을 묻다가 나올 수 있는 말
      ...["사람 보는 눈 얘기 들려 줘", "5월에 연락 오면 어떻게 해?", "만나 보고 결정해도 돼?", "응", "그럼 언제 옮겨?", "요즘 너무 지쳐", "앞으로 어떻게 해?", "의외로 잘될까?", "이사님한테 말해도 돼?"].map((q): [string, Concern[]] => [q, ["일"]]),
      // 다른 분야의 낱말이 섞이면 하던 이야기도 같이 넘긴다
      ["엄마가 반대하면?", ["가족", "일"]],
      ["그 사람 만나 봐도 돼?", ["일", "사랑"]],
      ["걔한테 연락 올까?", ["일", "사랑"]],
      ["이직하면 남친이랑 멀어질까?", ["일", "사랑"]],
      ["그럼 결혼은 언제 해?", ["사랑", "일"]],
      // 분야를 대고 그 운을 물으면 완전히 옮겨 간다
      ["연애운은 어때?", ["사랑"]],
      ["재물운 봐 줘", ["돈"]],
      ["올해 운세 어때?", []],
    ]);
    check(["사랑"], [["회사 사람이 먼저 연락할까?", ["사랑", "일"]], ["내 매력이 뭐야?", ["사랑"]], ["이직해도 돼?", ["일", "사랑"]]]);
    check(["사랑", "일"], [["이직은 그럼 언제 해?", ["일"]], ["언제 만나?", ["사랑", "일"]]]);
    check([], [["이직은?", ["일"]], ["그럼 언제 좋아져?", []]]);
    // 우리가 권한 말을 누르면 거기에 어떤 낱말이 있든 하던 이야기다
    assert.deepEqual(after(["일"], "소개받은 사람 만나 봐도 돼?", ["소개받은 사람 만나 봐도 돼?"]), ["일"]);
    assert.deepEqual(after(["일"], "돈 때문에 남아도 돼?", ["돈 때문에 남아도 돼?"]), ["일"]);
    // 분야를 적어 두지 않은 옛 대화는 첫 질문부터 되짚는다
    const old = [
      { question: "나 이직해도 돼?", next: ["사람 보는 눈 얘기 들려 줘"] },
      { question: "사람 보는 눈 얘기 들려 줘", next: ["먼저 연락해도 돼?"] },
    ];
    assert.deepEqual(threadTopics("먼저 연락해도 돼?", old), ["일"]);
    assert.deepEqual(threadTopics("나 이직해도 돼?", []), ["일"]);
  });

  it("'올해·내년'은 물어본 때의 한국 달력으로 센다", () => {
    const [dec, jan] = [seoulDate(at("2026-12-31T23:59")), seoulDate(at("2027-01-01T00:00"))];
    assert.deepEqual([dec, jan], [{ year: 2026, month: 12, day: 31 }, { year: 2027, month: 1, day: 1 }]);
    const both = (q: string) => [askedYear(q, dec), askedYear(q, jan)];
    assert.deepEqual(both("올해 이직해도 돼?"), [2026, 2027]);
    assert.deepEqual(both("내년 연애운 어때?"), [2027, 2028]);
    assert.deepEqual(both("작년엔 왜 그렇게 힘들었어?"), [2025, 2026]);
    assert.deepEqual(both("재작년엔 어땠어?"), [2024, 2025]);
    assert.deepEqual(both("새해 운세"), [2027, 2027]);
    assert.deepEqual(both("2029년에 결혼할까?"), [2029, 2029]);
    assert.deepEqual(both("나 1999년생인데 언제 결혼해?"), [null, null]);
  });

  it("해가 둘 나오면 묻는 해를 본다. 지난 일로 말해 둔 해와 견주는 해는 고르지 않는다", () => {
    const check = (now: string, cases: [number | null, string[]][]) => {
      for (const [want, list] of cases) for (const q of list) assert.equal(askedYear(q, seoulDate(at(now))), want, `${now} ${q}`);
    };
    check("2026-12-31T23:59", [
      [2027, ["올해 힘들었는데 내년엔 좋아질까?", "올해 너무 힘들었어 내년은 어때?", "올해는 망했는데 내년에 이직해도 돼?", "올해 헤어진 남친 내년에 다시 만날 수 있을까?", "올해보다 내년에 돈 더 벌까?", "올해 말고 내년 연애운 알려줘", "내년엔 올해보다 나을까?", "2026년은 최악이었는데 2027년은 좋을까?", "내년 운 좋아? 올해 너무 힘들었어", "새해에는 돈 벌 수 있을까?", "2027 연애운", "다음 해에 이사 가도 돼?"]],
      [2026, ["내년 말고 올해는?", "내년에 결혼하려고 하는데 올해 돈 모을 수 있을까?", "올해 왜 이렇게 힘들었어?", "이번년도 안에 연락 올까?"]],
      [2028, ["내후년에 결혼해도 돼?"]],
      [null, ["올해 힘들었는데 언제 풀려?", "올해 만난 사람이랑 결혼할 수 있을까?", "2025년에 만난 사람이랑 다시 될까?"]],
    ]);
    check("2027-01-01T00:00", [
      [2027, ["작년에 힘들었는데 올해는 좋을까?", "작년에 헤어졌는데 올해 새 인연 생길까?", "작년에 빌려준 돈 올해 받을 수 있을까?", "2026년보다 2027년이 나아?", "새해에는 작년보다 나을까?", "올 한 해 돈 벌까?"]],
      [2026, ["작년은 어땠어?", "작년 운세는 어땠는지 알려줘", "작년 금전운 봐줘"]],
      [2028, ["내년에 이직해도 돼?", "올해 대운이라던데 내년은?"]],
      [null, ["작년에 이직했는데 또 옮겨도 돼?", "작년에 헤어진 남친 다시 만나도 돼?", "작년에 시작한 가게 계속 해도 돼?", "지난해에 산 주식 지금 팔아도 돼?", "2024년에 창업했는데 접어야 할까?", "2002년 월드컵 때 만난 친구랑 사업해도 돼?"]],
    ]);
  });

  it("돈의 액수와 태어난 해는 해로 읽지 않는다", () => {
    for (const q of ["2000만원 대출 받아도 돼?", "1억 2000만원짜리 집 사도 돼?", "연봉 2000에서 이직하는 게 맞아?", "보증금 2000/80 계약해도 될까?", "주식 1900원에 샀는데 팔아도 돼?", "2027만원 모을 수 있을까?", "1995년 3월 2일생 남자친구랑 결혼해도 돼?", "1995년에 태어난 남친이랑 결혼해도 돼?", "1998.05.02 남친 궁합 봐줘", "1988년 용띠 남자 어때?", "2년 전부터 만난 사람인데 결혼해도 돼?"]) {
      assert.equal(askedYear(q, { year: 2027, month: 1 }), null, q);
    }
  });

  it("질문 꼴: 지난 일 · 그럴 수 있는지 · 해도 되는지", () => {
    const cases: [string, string][] = [
      ["지나온 연도들 중에서 금전운이 좋았던 해는?", "past"],
      ["걔한테 연락 올까?", "will"],
      ["새 인연은 언제 오나요?", "will"],
      ["나 올해 이직해도 돼?", "plan"],
      ["둘째 낳아도 될까?", "plan"],
      ["2027년 나의 금전운과 이직운을 알려줘", "plan"],
      ["작년에 왜 그렇게 힘들었어?", "past"],
      ["지난 10년 중에 언제가 좋았어?", "past"],
      // 지난 일을 먼저 말해도 앞일을 물으면 앞일이다
      ["지난 3년 힘들었는데 언제 풀려?", "will"],
      ["좋았던 사이였는데 다시 만날 수 있을까?", "will"],
      ["힘들었던 일이 언제 끝나?", "will"],
      ["지난 몇 년 힘들었는데 이직해도 돼?", "plan"],
    ];
    for (const [q, want] of cases) assert.equal(askKind(q), want, q);
  });

  it("무엇이 궁금한지 알 수 없는 글은 가려낸다. 이어 묻기의 '응'은 받는다", () => {
    for (const q of ["안녕", "ㅋㅋㅋ", "?", "테스트", "안녕하세요"]) assert.ok(isBlank(q, false), q);
    for (const q of ["돈", "이직", "나 언제 결혼해"]) assert.ok(!isBlank(q, false), q);
    assert.ok(!isBlank("응", true) && !isBlank("ㅇㅇ", true));
    assert.ok(isBlank("...", true));
  });

  it("고맙다는 말과 맞장구에는 복주머니를 쓰지 않는다. 뒤에 질문이 붙으면 받는다", () => {
    for (const q of ["감사합니다", "고마워 언니!", "네 알겠습니다", "헐 대박", "안녕하세요", "잘 볼게요", "아 진짜 대박 ㅋㅋ"]) assert.ok(isNice(q) && isBlank(q, true), q);
    for (const q of ["ㅋㅋㅋㅋ", "ㅠㅠ"]) assert.ok(isBlank(q, true), q);
    for (const q of ["응", "네", "그래", "왜?", "진짜?", "언제?", "고마워 근데 언제야?", "알겠어 그럼 이직은?", "대박 날까?"]) assert.ok(!isBlank(q, true), q);
  });
});

describe("제자 상담: 풀이 재료", () => {
  it("해가 바뀌는 순간 '볼 해'와 달이 바뀐다. 해는 숫자로만 적는다", () => {
    const dec = factsAt("2026-12-31T23:59", "나 이직해도 돼?");
    const jan = factsAt("2027-01-01T00:00", "나 이직해도 돼?");
    assert.match(lineOf(dec, "지금"), /2026년 12월 31일 목요일, 이 달은 0일 남음\. 손님이 말하는 올해는 2026년, 내년은 2027년, 작년은 2025년/);
    assert.match(lineOf(jan, "지금"), /2027년 1월 1일 금요일\. 손님이 말하는 올해는 2027년, 내년은 2028년, 작년은 2026년/);
    // 석 달도 안 남은 해보다 다음 해를 본다
    assert.match(lineOf(dec, "볼 해"), /^- 볼 해: 2027년 정미년/);
    assert.match(lineOf(jan, "볼 해"), /^- 볼 해: 2027년 정미년/);
    // 올해·내년이라고 콕 집으면 그해를 본다
    assert.match(lineOf(factsAt("2026-12-31T23:59", "내년에 이직해도 돼?"), "볼 해"), /2027년/);
    assert.match(lineOf(factsAt("2027-01-01T00:00", "내년에 이직해도 돼?"), "볼 해"), /2028년/);
    for (const t of [dec, jan]) for (const l of t.split("\n").slice(2)) assert.doesNotMatch(l, /올해|내년|작년/, l);
  });

  it("언제 물어도 지난 달은 말하지 않고, 지난 해와 앞으로 올 해가 겹치지 않는다", () => {
    for (const now of ["2026-12-31T23:59", "2027-01-01T00:00", "2027-06-30T12:00", "2027-07-01T12:00", "2027-11-28T12:00", "2028-02-29T12:00"]) {
      const today = seoulDate(at(now));
      const text = factsAt(now, "나 언제 이직하면 좋아?");
      for (const label of ["앞으로 잘 풀리는 달", "앞으로 조심할 달", "앞으로 물은 일이 생기기 쉬운 달"]) {
        const line = lineOf(text, label);
        let year = 0;
        for (const m of line.matchAll(/(?:(\d{4})년 )?(\d{1,2})월\(/g)) {
          if (m[1]) year = Number(m[1]);
          assert.ok(year * 12 + Number(m[2]) >= today.year * 12 + today.month, `${now} ${line}`);
          assert.ok(year * 12 + Number(m[2]) <= today.year * 12 + today.month + 12, `${now} ${line}`);
        }
        assert.ok(/월\(/.test(line) || line.includes("뚜렷한 달 없음"), `${now} ${line}`);
      }
      const years = (label: string) => [...lineOf(text, label).matchAll(/(\d{4})년 [가-힣]{2}년/g)].map((m) => Number(m[1]));
      assert.ok(years("지나온 해").every((y) => y < today.year), now);
      assert.ok(years("지금 해부터").every((y) => y >= today.year), now);
      assert.equal(years("지나온 해").length, 10, now);
    }
  });

  it("먼 앞날과 태어나기 전을 물어도 멈추지 않는다", () => {
    assert.match(lineOf(factsAt("2027-01-01T00:00", "2040년에 부자 될까?"), "볼 해"), /2040년 경신년\(마흔일곱 살\)/);
    assert.equal(lineOf(factsAt("2027-01-01T00:00", "1980년은 어땠어?"), "볼 해"), "");
    assert.match(lineOf(factsAt("2027-01-01T00:00", "작년에 왜 그렇게 힘들었어?"), "볼 해"), /2026년 병오년\(서른세 살\) 정재·편재, 힘들었던 해/);
    assert.match(lineOf(factsAt("2027-01-01T00:00", "2025년에 만난 사람이랑 다시 될까?"), "볼 해"), /2027년/);
    assert.deepEqual([14, 20, 21, 39, 40, 103].map(ageKo), ["열네 살", "스무 살", "스물한 살", "서른아홉 살", "마흔 살", "103살"]);
  });

  it("올해·내년·내후년을 콕 집어 물으면 그해의 달만 말한다", () => {
    for (const [q, year] of [["올해 이직해도 돼?", 2027], ["내년에 이직해도 돼?", 2028], ["내후년에 이직해도 돼?", 2029]] as const) {
      const text = factsAt("2027-01-01T00:00", q);
      assert.match(lineOf(text, "볼 해"), new RegExp(`${year}년`), q);
      for (const label of ["앞으로 잘 풀리는 달", "앞으로 조심할 달"]) assert.deepEqual([...new Set(lineOf(text, label).match(/\d{4}년/g))], [`${year}년`], `${q} ${label}`);
    }
  });

  it("해를 대지 않고 이어 물으면 방금까지 이야기하던 해를 본다", () => {
    const now = at("2027-03-10T12:00");
    const year = (question: string, before: [string, string][], topics: Concern[] = ["일"], when = now) =>
      lineOf(readingFacts({ birth: BIRTH, question, topics, now: when, before: before.map(([q, paid]) => ({ question: q, paid: at(paid).toISOString(), topics: ["일"] })) }).text, "볼 해").slice(7, 12);
    assert.equal(year("그럼 뭐부터 해?", []), "2027년");
    assert.equal(year("그럼 뭐부터 해?", [["내년에 이직해도 돼?", "2027-03-10T11:50"]]), "2028년");
    assert.equal(year("그럼 뭐부터 해?", [["내년에 이직해도 돼?", "2027-03-10T11:50"], ["면접은 자신 있는데", "2027-03-10T11:55"]]), "2028년");
    // 지금을 묻거나, 다른 해를 대거나, 하루가 지났거나, 지난 해를 이야기했으면 잇지 않는다
    assert.equal(year("지금은 뭐부터 해?", [["내년에 이직해도 돼?", "2027-03-10T11:50"]]), "2027년");
    assert.equal(year("2029년은 어때?", [["내년에 이직해도 돼?", "2027-03-10T11:50"]]), "2029년");
    assert.equal(year("그럼 뭐부터 해?", [["내년에 이직해도 돼?", "2027-03-08T11:50"]]), "2027년");
    assert.equal(year("그럼 뭐부터 해?", [["작년에 왜 그렇게 힘들었어?", "2027-03-10T11:50"]]), "2027년");
    // 다른 고민으로 옮겨 가면 앞에서 댄 해는 따라가지 않는다
    assert.equal(year("연애운은 어때?", [["내년에 이직해도 돼?", "2027-03-10T11:50"]], ["사랑"]), "2027년");
    // 연말에 '올해'를 물었어도 이어 묻는 말은 다음 해를 본다
    assert.equal(year("그럼 뭐부터 해?", [["올해 이직해도 돼?", "2026-12-31T20:50"]], ["일"], at("2026-12-31T21:00")), "2027년");
    // '내년'은 물어본 때로 센다: 새해가 되어도 이야기하던 해는 그대로다
    assert.match(lineOf(readingFacts({ birth: BIRTH, question: "그럼 뭐부터 해?", topics: ["일"], now: at("2027-01-01T00:10"), before: [{ question: "내년에 이직해도 돼?", paid: at("2026-12-31T23:50").toISOString() }] }).text, "볼 해"), /2027년/);
  });

  it("고민이 둘이면 일이 생기기 쉬운 달을 따로 적는다", () => {
    const line = (topics: Concern[]) => lineOf(readingFacts({ birth: BIRTH, question: "걔한테 연락 올까?", topics, now: at("2027-01-01T00:00") }).text, "앞으로 물은 일이 생기기 쉬운 달");
    assert.match(line(["일", "사랑"]), /달: 일 2027년 .* \| 연애 2027년 /);
    assert.match(line(["사랑"]), /달: 2027년 /);
  });

  it("성별에 따라 사랑의 뜻풀이가 다르고, 이름이나 연락처는 들어가지 않는다", () => {
    const woman = factsAt("2027-01-01T00:00", "새 인연은 언제 와?");
    const man = factsAt("2027-01-01T00:00", "새 인연은 언제 와?", { ...BIRTH, gender: "M" });
    assert.match(woman, /정관 = 정식으로 만나는 남자/);
    assert.match(man, /정재 = 오래 갈 여자/);
    assert.doesNotMatch(woman + man, /undefined|NaN|\[object/);
  });
});

describe("제자 상담: 지시문", () => {
  const base = { age: 33, question: "나 이직해도 돼?", topics: topicsOf("나 이직해도 돼?"), history: [] };
  it("제자마다 자기 말투와 본보기만 받는다", () => {
    for (const id of DISCIPLE_IDS) {
      const p = askPrompt({ who: id, ...base });
      assert.match(p, new RegExp(`\\[맡은 사람\\] ${DISCIPLES[id].name}`));
      for (const other of DISCIPLE_IDS) if (other !== id) assert.ok(!p.includes(DISCIPLES[other].name), `${id}에 ${other}`);
      assert.ok(!SYSTEM.includes(DISCIPLES[id].name));
    }
  });

  it("만 19세 미만에게는 규칙과 본보기 어디에도 욕이 없다", () => {
    const swears = /존나|개뿔|개소리|개판|지랄|뻘짓|꼴값|처먹|처보|쪽팔|빡쳐|미친|염병|호구|욕쟁이|욕부터/;
    for (const question of ["나 이직해도 돼?", "걔한테 연락 올까?", "공부가 잘됐던 해는?"]) {
      for (const n of [0, 1]) {
        const history = Array.from({ length: n }, () => ({ question: "q", answer: "a" }));
        const p = (age: number) => askPrompt({ who: "hong", age, question, topics: [], history });
        assert.doesNotMatch(p(18), swears);
        assert.match(p(19), swears);
      }
    }
  });

  it("질문 꼴에 맞는 본보기를 주고, 이어 물으면 다른 본보기로 바꾼다", () => {
    const sample = (question: string, turns = 0) => /\[본보기\] (\d{4})년/.exec(askPrompt({ who: "daon", age: 30, question, topics: [], history: Array.from({ length: turns }, () => ({ question: "q", answer: "a" })) }))?.[1];
    assert.equal(sample("나 이직해도 돼?"), "2019");
    assert.equal(sample("걔한테 연락 올까?"), "2021");
    assert.equal(sample("금전운이 좋았던 해는?"), "2022");
    assert.equal(sample("그 이야기 들려 줘", 1), "2021");
    assert.equal(sample("금전운이 좋았던 해는?", 1), "2022");
  });

  it("이어 물으면 하던 고민을 알려 주고, 다른 고민이 섞였을 때만 어느 쪽인지 가리게 한다", () => {
    const field = (question: string, topics: Concern[], was?: Concern[]) => /\[고민 분야\] (.*)/.exec(askPrompt({ who: "hong", age: 33, question, topics, history: was ? [{ question: "q", answer: "a", topics: was }] : [] }))?.[1];
    assert.equal(field("나 이직해도 돼?", ["일"]), "일");
    assert.equal(field("그 버릇 들려 줘", ["일"], ["일"]), "일");
    assert.equal(field("연애운은?", ["사랑"], ["일"]), "연애");
    assert.equal(field("올해 운세 어때?", [], ["일"]), "따로 정하지 않음");
    for (const topics of [["가족", "일"], ["일", "가족"]] as Concern[][]) assert.match(field("엄마가 반대하면?", topics, ["일"])!, /^일\. 이번 말에는 다른 고민\(가족\)이 섞였을 수 있다/);
    assert.match(askPrompt({ who: "hong", ...base, history: [{ question: "q", answer: "a" }] }), /손님이 다른 고민을 제 입으로 새로 꺼냈을 때만 그 고민으로 옮겨 간다/);
    assert.doesNotMatch(askPrompt({ who: "hong", ...base }), /하던 이야기/);
  });

  it("앞 대화는 열 번까지 주고, 마지막 셋 앞은 결론 한 줄만 준다", () => {
    const history = Array.from({ length: 12 }, (_, i) => ({ question: `물음${i}.`, answer: `결론${i}.\n풀이${i}.\n권함${i}.` }));
    const p = askPrompt({ who: "daon", ...base, history });
    assert.ok(!p.includes("물음1.") && p.includes("물음2."));
    assert.ok(p.includes("나: 결론8.\n") && !p.includes("풀이8."));
    assert.ok(p.includes("나: 결론9.\n풀이9.\n권함9.\n손님: 물음10."));
  });

  it("지시문 어디에도 ' / '로 이은 말이 없다(AI가 그 모양을 따라 한 말풍선에 몰아 쓰지 않게). ' / '로 저장된 답도 줄로 나눠 준다", () => {
    const history = Array.from({ length: 5 }, (_, i) => ({ question: `물음${i}.`, answer: `결론${i}. / 풀이${i}. / 권함${i}.` }));
    const births: MemberBirth[] = [BIRTH, { ...BIRTH, year: 1988, month: 11, day: 3, hour: null, minute: null }, { ...BIRTH, gender: "M", year: 2001, month: 2, day: 20 }];
    for (const who of DISCIPLE_IDS) for (const birth of births) for (const question of ["2027년 나의 금전운과 이직운을 알려줘", "공부가 잘됐던 해는?"]) {
      const whole = [SYSTEM, readingFacts({ birth, question, topics: topicsOf(question), now: at("2026-12-31T22:00") }).text, askPrompt({ who, age: 33, question, topics: topicsOf(question), history })].join("\n");
      assert.doesNotMatch(whole, /\s\/\s/);
    }
    const p = askPrompt({ who: "hong", ...base, history });
    assert.ok(p.includes("나: 결론1.\n손님: 물음2.\n나: 결론2.\n풀이2.\n권함2.\n손님: 물음3."));
  });

  it("마지막 줄의 본보기는 손님이 물은 일(집·공부)을 벗어나지 않는다", () => {
    for (const id of DISCIPLE_IDS) for (const [question, word] of [["나 이직해도 돼?", /방|집|나가|계약|살림|월/], ["걔한테 연락 올까?", /집|찾아온 사람/], ["공부가 잘됐던 해는?", /공부|책|펼쳐/]] as const) {
      const lines = askPrompt({ who: id, age: 33, question, topics: [], history: [] }).split("\n");
      const last = lines[lines.findIndex((l) => l.startsWith("[본보기]")) + 10];
      assert.match(last, /줄까\?|드릴까요\?|주랴\?/, `${id} ${last}`);
      assert.match(last, word, `${id} ${last}`);
    }
  });

  it("v19(2027-01-01): 마지막 줄은 다음에 막힐 현실 문제를 봐 주겠다고 권하고, 이어서 물을 질문 3개는 손님이 실제로 물을 질문이다. 적어 보라는 조언은 본보기에도 없다", () => {
    for (const id of DISCIPLE_IDS) for (const question of ["나 이직해도 돼?", "걔한테 연락 올까?", "공부가 잘됐던 해는?"]) {
      const p = askPrompt({ who: id, age: 33, question, topics: [], history: [] });
      const lines = p.split("\n");
      const start = lines.findIndex((l) => l.startsWith("[본보기]"));
      const sample = lines.slice(start + 1, start + 15);
      assert.equal(sample[10], "---", "본보기도 답 → 구분선 → 질문 3개 모양이다");
      for (const q of sample.slice(11)) assert.match(q, /^.{5,25}\?$/, q);
      assert.equal(lines[start + 15], "");
      assert.doesNotMatch(sample.join("\n"), /들려|적어|적거라|정리해|메모|버릇/, id);
      assert.doesNotMatch(p, /마지막 줄이 고를 것|못 하신 말|말하지 못한 마음/);
    }
    assert.match(SYSTEM, /바로 다음에 막힐 것 하나를 짚고, 그것도 봐 주겠다고 권하는 한 문장이다/);
    assert.match(SYSTEM, /종이나 메모장에 적어 보라, 정리해 보라, 목록을 만들어 보라는 말은 어느 줄에서도 하지 않는다/);
    const format = askPrompt({ who: "daon", ...base }).split("\n").at(-1)!;
    assert.match(format, /^손님이 너에게 이어서 물을 질문 3개/);
    assert.match(format, /첫 번째는 마지막 줄에서 네가 봐 주겠다고 한 것을 손님이 제 말로 묻는 질문이고/);
    assert.match(format, /'~들려 줘', '~알려 줘', '~말해 줘'처럼 이야기를 청하는 말과 네 말을 그대로 옮긴 말은 쓰지 않는다/);
    // 이어 물을 때: 앞에서 권한 것과 같은 종류의 할 일과 질문을 되풀이하지 않게 한다
    assert.match(askPrompt({ who: "daon", ...base, history: [{ question: "q", answer: "a" }] }), /앞에서 권한 것과 같은 종류의 할 일\(값을 알아보라, 세 군데 가 보라처럼\)도 다시 권하지 않고/);
  });
});

describe("제자 대화창: 받은 글과 입력칸", () => {
  it("한 줄이 말풍선 하나다. 끝 표시와 구분선은 조각만 와도 보이지 않는다", () => {
    const whole = `첫 말\n\n 둘째 말 \n셋째 말\n---\n1. 그 얘기 들려 줘\n- 8월엔 뭐 해?\n2027년엔 어때?`;
    assert.deepEqual(readAnswer(whole), { bubbles: ["첫 말", "둘째 말", "셋째 말"], next: ["그 얘기 들려 줘", "8월엔 뭐 해?", "2027년엔 어때?"], failed: false, free: false, more: false, ended: true });
    // 어디서 끊겨 들어와도 화면에 나온 말풍선은 다 받은 답의 앞부분이다
    for (const text of [whole, `첫 말\n둘째 말${ASK_ERROR_MARK}`, `첫 말\n둘째 말${ASK_FREE_MARK}`, `첫 말\n둘째 말${ASK_MORE_MARK}`]) {
      const all = readAnswer(text).bubbles;
      for (let i = 1; i <= text.length; i++) {
        const { bubbles } = readAnswer(text.slice(0, i));
        assert.ok(bubbles.every((b, n) => (n < bubbles.length - 1 ? b === all[n] : all[n].startsWith(b))), JSON.stringify(text.slice(0, i)));
      }
    }
  });

  it("줄 대신 ' / '로 이어 온 답도 말풍선으로 나눈다. 받는 동안에도 빗금은 보이지 않는다", () => {
    const joined = "결론부터 말하면 4월이다 / 정미년에는 자리가 들어온다 / 너는 힘이 약한 편이잖아\n오늘은 표 하나만 적어 / 4월이 좋거든";
    const want = ["결론부터 말하면 4월이다", "정미년에는 자리가 들어온다", "너는 힘이 약한 편이잖아", "오늘은 표 하나만 적어", "4월이 좋거든"];
    assert.deepEqual(bubblesOf(joined), want);
    for (let i = 1; i <= joined.length; i++) {
      const { bubbles } = readAnswer(joined.slice(0, i));
      assert.ok(bubbles.every((b, n) => !b.includes("/") && (n < bubbles.length - 1 ? b === want[n] : want[n].startsWith(b))), JSON.stringify(joined.slice(0, i)));
    }
    // 낱말 안의 빗금은 그대로 둔다
    assert.deepEqual(bubblesOf("주 5일/주말 근무"), ["주 5일/주말 근무"]);
  });

  it("끝까지 받았는지, 복주머니를 돌려줬는지 가려낸다", () => {
    const flags = (raw: string) => {
      const { failed, free, ended } = readAnswer(raw);
      return [failed, free, ended];
    };
    assert.deepEqual(flags("첫 말\n둘째"), [false, false, false]);
    assert.deepEqual(flags(`첫 말${ASK_ERROR_MARK}`), [true, false, true]);
    assert.deepEqual(flags(ASK_ERROR_MARK), [true, false, true]);
    assert.deepEqual(flags(`첫 말${ASK_FREE_MARK}`), [false, true, true]);
    assert.deepEqual(readAnswer(ASK_ERROR_MARK).bubbles, []);
  });

  it("고정 문장: 제자마다 첫 말 셋과 되묻는 말이 있고, 홍련도 욕은 쓰지 않는다", () => {
    for (const id of DISCIPLE_IDS) {
      const { hello, quote } = DISCIPLES[id];
      for (const line of [hello.first, hello.ask, hello.again, quote, ASK_BLANK[id], ASK_THANKS[id]]) assert.doesNotMatch(line, /존나|개뿔|지랄|미친|병신|씨발|새끼/, line);
      assert.match(ASK_THANKS[id], /복주머니/);
      assert.equal(new Set(Object.values(hello)).size, 3);
    }
  });

  it("가입 전에 적은 생일과 질문은 창 저장소에만 두고, 하나씩 고치거나 지운다", () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    assert.deepEqual(readKept(store), { birth: null, question: null });
    keep({ birth: BIRTH }, store);
    keep({ question: { who: "daon", text: "돈은 언제 모여?" } }, store);
    assert.deepEqual(readKept(store), { birth: BIRTH, question: { who: "daon", text: "돈은 언제 모여?" } });
    keep({ birth: null }, store);
    assert.deepEqual(readKept(store), { birth: null, question: { who: "daon", text: "돈은 언제 모여?" } });
    // 보낸 질문은 서버가 받은 시각까지 적어 둔다(돌아왔을 때 답이 나왔는지 가린다)
    keep({ question: { who: "hong", text: "나 이직해도 돼?", sent: true, at: "2027-01-01T00:00:00.000Z" } }, store);
    assert.deepEqual(readKept(store).question, { who: "hong", text: "나 이직해도 돼?", sent: true, at: "2027-01-01T00:00:00.000Z" });
    dropKept(store);
    assert.equal(box.size, 0);
    box.set("saju-web:ask", "{깨진 글");
    assert.deepEqual(readKept(store), { birth: null, question: null });
    // 저장소를 못 쓰는 브라우저에서도 멈추지 않는다
    const broken = { getItem: () => { throw new Error("denied"); }, setItem: () => { throw new Error("denied"); }, removeItem: () => { throw new Error("denied"); } };
    keep({ birth: BIRTH }, broken);
    dropKept(broken);
    assert.deepEqual(readKept(broken), { birth: null, question: null });
  });

  it("결제 직전 화면에서 들고 온 질문은 어느 제자를 골라도 입력칸에 들어가고, 그 제자에게 적거나 보내면 그 제자의 것이 된다", () => {
    const box = new Map<string, string>();
    const store = { getItem: (k: string) => box.get(k) ?? null, setItem: (k: string, v: string) => void box.set(k, v), removeItem: (k: string) => void box.delete(k) };
    const inputOf = () => DISCIPLE_IDS.map((id) => keptFor(readKept(store), id)?.text ?? "");
    keep({ question: { who: "daon", text: "전에 적다 만 질문" } }, store);
    carry(BIRTH, "그 사람한테 먼저 연락해도 될까?", store);
    assert.deepEqual(readKept(store).birth, BIRTH);
    assert.deepEqual(inputOf(), Array(3).fill("그 사람한테 먼저 연락해도 될까?"));
    assert.ok(!keptFor(readKept(store), "hong")!.sent, "저절로 보내지 않는다");
    keep({ question: { who: "hong", text: "그 사람한테 먼저 연락해도 될까?", sent: true } }, store);
    assert.deepEqual(inputOf(), ["그 사람한테 먼저 연락해도 될까?", "", ""]);
    // 아씨에게 물은 것이 없으면 입력칸을 비워 둔다
    carry(BIRTH, "", store);
    assert.deepEqual(inputOf(), ["", "", ""]);
    assert.deepEqual(readKept(store), { birth: BIRTH, question: null });
  });

  it("대화창: 100자를 넘는 질문은 자르지 않고 보내기를 막는다", () => {
    const ask = fs.readFileSync("src/components/disciple/AskScreen.tsx", "utf8");
    assert.doesNotMatch(ask, /slice\(0, MAX\)/);
    assert.match(ask, /question\.length > MAX \|\| !canAsk\) return;/);
    assert.match(ask, /disabled=\{!input\.trim\(\) \|\| input\.length > MAX\}/);
  });

  it("대화창·내 정보·충전 화면은 떠났다 돌아오면 처음부터 다시 읽는다", () => {
    for (const [page, screen] of [["ask/[id]", "AskScreen"], ["me", "MeScreen"], ["pouch", "PouchScreen"]]) {
      assert.match(fs.readFileSync(`src/app/${page}/page.tsx`, "utf8"), new RegExp(`<Fresh>\\s*<${screen}[^>]*/>\\s*</Fresh>`), page);
    }
  });

  it("생일 입력칸 아래에는 저장 버튼 하나만 있고, 고른 칸과 다른 색이다", () => {
    for (const initial of [null, BIRTH]) {
      const html = renderToStaticMarkup(createElement(BirthForm, { initial, accent: "#C9A35B", onSubmit: async () => null }));
      const buttons = [...html.matchAll(/<button[^>]*?(?:style="([^"]*)")?[^>]*>([^<]*)<\/button>/g)].map((m) => m[2]);
      assert.deepEqual(buttons, ["양력", "음력", "여자", "남자", "저장"]);
      const save = /<button[^>]*data-testid="birth-submit"[^>]*>/.exec(html)![0];
      assert.match(save, /background:#6FD1B0/);
    }
  });

  it("생일 입력칸: 빠진 칸과 양력에 없는 날을 알려 주고, 고칠 때는 지금 값에서 시작한다", () => {
    const full = draftOf(BIRTH);
    const problem = (p: Partial<typeof full>) => {
      const r = readDraft({ ...full, ...p });
      return "problem" in r ? r.problem : r.birth;
    };
    assert.deepEqual(problem({}), BIRTH);
    assert.match(String(problem({ year: null })), /모두 골라/);
    assert.match(String(problem({ month: 2, day: 30 })), /2월에는 30일이 없어/);
    assert.match(String(problem({ hour: null })), /시간/);
    assert.match(String(problem({ gender: null })), /여자인지 남자인지/);
    assert.deepEqual(problem({ timeUnknown: true }), { ...BIRTH, hour: null, minute: null });
    // 음력 2월 30일은 있을 수 있다. 양력으로 바꾸면 윤달은 뜻이 없다
    assert.deepEqual(problem({ calendar: "lunar", month: 2, day: 30, isLeapMonth: true }), { ...BIRTH, calendar: "lunar", month: 2, day: 30, isLeapMonth: true });
    assert.deepEqual(problem({ isLeapMonth: true }), BIRTH);
    assert.equal(draftOf({ ...BIRTH, hour: null, minute: null }).timeUnknown, true);
    assert.match(String((readDraft(draftOf(null)) as { problem: string }).problem), /모두 골라/);
    assert.equal(birthText(BIRTH), "1993년 5월 12일(양력) 14:20 · 여자");
    assert.equal(birthText({ ...BIRTH, gender: "M", calendar: "lunar", isLeapMonth: true, hour: null, minute: null }), "1993년 5월 12일(음력 윤달) 시간 모름 · 남자");
  });
});

/** 말풍선 열 개짜리 답 */
const GOOD = `${Array.from({ length: 10 }, (_, i) => `${i + 1}번째 말풍선이고 답 하나가 충분히 길어 보이게 서른 자쯤 적어 둔 줄`).join("\n")}\n---\n그 얘기 들려 줘\n8월엔 뭐 해?\n돈은 언제 모여?`;

describe("제자에게 묻기", () => {
  let mem: MemoryRedis;
  const ENV = ["PAYLOAD_ENCRYPTION_KEY", "DISCIPLE_CHAT", "MOCK_AI", "VERCEL_ENV", "ANTHROPIC_API_KEY"] as const;
  const saved: Record<string, string | undefined> = {};
  const realStream = askDeps.stream;
  const [log, error] = [console.log, console.error];
  let logs: string[] = [];
  let calls: ChatStreamArgs[] = [];
  /** AI 흉내: 글을 조각으로 흘린다 */
  const says = (text: string, stopReason = "end_turn"): typeof askDeps.stream => async (a) => {
    calls.push(a);
    for (const c of text.match(/[\s\S]{1,40}/g) ?? []) a.onText(c);
    return { text, usd: 0.02, ms: 10, stopReason };
  };

  beforeEach(() => {
    mem = new MemoryRedis();
    setRedisForTest(mem as never);
    for (const k of ENV) {
      saved[k] = process.env[k];
      delete process.env[k];
    }
    process.env.PAYLOAD_ENCRYPTION_KEY = "0".repeat(64);
    calls = [];
    logs = [];
    console.log = (...a: unknown[]) => void logs.push(a.join(" "));
    console.error = (...a: unknown[]) => void logs.push(a.join(" "));
    askDeps.stream = says(GOOD);
  });
  afterEach(() => {
    setRedisForTest(null);
    askDeps.stream = realStream;
    console.log = log;
    console.error = error;
    for (const k of ENV) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  });

  /** 로그인하고 복주머니 n개를 가진 손님 */
  async function guest(n: number, number = "1"): Promise<{ b: Browser; id: string }> {
    const b = new Browser();
    const { userId } = await b.login(number);
    if (n) await addPouch(userId, { at: new Date().toISOString(), kind: "gift", n });
    return { b, id: userId };
  }
  const ask = (b: Browser, body: Record<string, unknown>) => askPOST(b.request("/api/ask", { body: { who: "hong", question: "나 이직해도 돼?", birth: BIRTH, ...body } }));
  const reasonOf = async (res: Response) => [res.status, ((await res.json()) as { reason?: string }).reason];
  const talkOf = async (b: Browser, who: DiscipleId = "hong", query = "") => (await (await talkGET(b.request(`/api/ask/talk?who=${who}${query}`))).json()) as TalkInfo;

  it("복주머니 하나를 쓰고 답을 흘려보낸 뒤 그 제자의 대화에만 암호화해 남긴다", async () => {
    const { b, id } = await guest(2);
    const res = await ask(b, {});
    assert.equal(res.status, 200);
    assert.match(res.headers.get("content-type")!, /text\/plain/);
    assert.equal(res.headers.get("x-pouch-left"), "1");
    assert.equal(await res.text(), GOOD);
    assert.equal(await pouchBalance(id), 1);
    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
    const talk = await talkOf(b);
    assert.equal(talk.state, "none");
    assert.deepEqual(talk.talks.map((t) => [t.question, t.answer.split("\n").length, t.next]), [["나 이직해도 돼?", 10, ["그 얘기 들려 줘", "8월엔 뭐 해?", "돈은 언제 모여?"]]]);
    // 답을 기다리던 화면이 이 질문의 답인지 알아보게 물은 시각을 준다. 생일 표시는 내보내지 않는다
    assert.equal(talk.talks[0].paid, res.headers.get("x-ask-at"));
    assert.ok(!("birth" in talk.talks[0]));
    assert.deepEqual((await talkOf(b, "daon")).talks, []);
    // 저장소와 로그에 질문·답·생일이 그대로 남지 않는다
    const raw = JSON.stringify(await mem.lrange(talkKey(id, "hong"), 0, -1));
    assert.ok(!raw.includes("이직") && !raw.includes("말풍선"));
    assert.ok(!logs.join("\n").match(/이직|말풍선|1993/), logs.join("\n"));
    assert.equal(await mem.get(memberLock(id)), null, "잠금이 풀린다");
  });

  it("정해 둔 모델과 설정으로 부르고, 캐시는 공통 지시문에만 둔다", async () => {
    const { b } = await guest(1);
    await (await ask(b, {})).text();
    const [a] = calls;
    assert.deepEqual([a.model, a.maxTokens, a.effort, a.cache], ["claude-opus-5-6", 6000, "low", "system"]);
    assert.equal(a.system, SYSTEM);
    assert.ok(a.signal);
    assert.equal(calls.length, 1, "잘 나왔으면 한 번만 부른다");
  });

  it("Opus 5.6으로 먼저 부르고(2027-01-01 사용자 결정), 한 글자도 보내기 전에 실패하거나 거절하면 전에 쓰던 Sonnet 5.5로 한 번 더 부른다", async () => {
    const { b, id } = await guest(3);
    const models: string[] = [];
    // 혼잡·한도·요청 오류
    askDeps.stream = async (a) => {
      models.push(a.model ?? "");
      if (a.model === "claude-opus-5-6") throw new Error("anthropic 529");
      return says(GOOD)(a);
    };
    assert.equal(await (await ask(b, {})).text(), GOOD);
    // 거절(글 없이 끝남)
    askDeps.stream = async (a) => {
      models.push(a.model ?? "");
      return a.model === "claude-opus-5-6" ? { text: "", usd: 0, ms: 5, stopReason: "refusal" } : says(GOOD)(a);
    };
    assert.equal(await (await ask(b, { question: "돈은 언제 모여?" })).text(), GOOD);
    assert.deepEqual(models, ["claude-opus-5-6", "claude-sonnet-5-5", "claude-opus-5-6", "claude-sonnet-5-5"]);
    assert.equal(await pouchBalance(id), 1);
    // 글이 나간 뒤에 거절당했으면 다시 부르지 않는다(같은 말이 두 번 나가지 않게). 복주머니는 돌려준다
    models.length = 0;
    askDeps.stream = async (a) => {
      models.push(a.model ?? "");
      a.onText("결론부터");
      return { text: "결론부터", usd: 0, ms: 5, stopReason: "refusal" };
    };
    assert.ok((await (await ask(b, { question: "그럼 언제 옮겨?" })).text()).endsWith(ASK_ERROR_MARK));
    assert.deepEqual(models, ["claude-opus-5-6"]);
    assert.equal(await pouchBalance(id), 1);
  });

  it("제자는 자기와 나눈 말만 안다. 이어 물으면 그 제자의 앞 대화만 넣는다", async () => {
    const { b } = await guest(3);
    askDeps.stream = says(GOOD.replaceAll("말풍선", "홍련만 아는 말"));
    await (await ask(b, {})).text();
    askDeps.stream = says(GOOD);
    await (await ask(b, { who: "daon", question: "걔한테 연락 올까?" })).text();
    await (await ask(b, { question: "그 얘기 들려 줘" })).text();
    assert.ok(!calls[1].user.includes("홍련만 아는 말") && !calls[1].user.includes("앞서 나눈 말"));
    assert.ok(calls[2].user.includes("홍련만 아는 말") && calls[2].user.includes("손님: 나 이직해도 돼?") && !calls[2].user.includes("걔한테 연락"));
  });

  it("이직을 묻고 권한 말을 이어 누르면 끝까지 이직 이야기로 답한다", async () => {
    const { b, id } = await guest(4);
    const fields = () => calls.map((c) => /\[고민 분야\] (.*)/.exec(c.user)![1]);
    await (await ask(b, {})).text();
    await (await ask(b, { question: "그 얘기 들려 줘" })).text();
    await (await ask(b, { question: "돈은 언제 모여?" })).text();
    assert.deepEqual(fields(), ["일", "일", "일"]);
    assert.deepEqual((await recentTalk(id, "hong")).map((t) => t.topics), [["일"], ["일"], ["일"]]);
    await (await ask(b, { question: "연애운은 어때?" })).text();
    assert.equal(fields().at(-1), "연애");
    // 화면에는 분야를 내보내지 않는다
    assert.ok(!("topics" in (await talkOf(b)).talks[0]));
  });

  it("생일을 고치면 저장하고, 그전 대화는 이어 묻기에 넣지 않는다", async () => {
    const { b, id } = await guest(3);
    await (await ask(b, {})).text();
    const other = { ...BIRTH, year: 1990 };
    assert.deepEqual(await (await birthPOST(b.request("/api/member/birth", { body: { birth: other } }))).json(), { ok: true });
    await (await ask(b, { birth: undefined, question: "돈은 언제 모여?" })).text();
    assert.equal(birthOf((await getMember(id))!)?.year, 1990);
    assert.match(calls[1].context, /서른여섯 살|서른일곱 살/);
    assert.ok(!calls[1].user.includes("앞서 나눈 말"));
    const { talks } = await talkOf(b);
    assert.deepEqual(talks.map((t) => t.next.length), [0, 3], "지난 대화는 그대로 보이고, 이어 묻기 버튼은 지금 생일로 나눈 말에만 준다");
  });

  it("고맙다는 말과, 생일을 고친 뒤의 '응'에는 복주머니를 쓰지 않는다", async () => {
    const { b, id } = await guest(3);
    await (await ask(b, {})).text();
    assert.deepEqual(await reasonOf(await ask(b, { question: "감사합니다!" })), [400, "blank"]);
    await (await ask(b, { question: "응" })).text();
    assert.equal(calls.length, 2);
    await birthPOST(b.request("/api/member/birth", { body: { birth: { ...BIRTH, year: 1990 } } }));
    assert.deepEqual(await reasonOf(await ask(b, { birth: undefined, question: "응" })), [400, "blank"]);
    assert.equal(calls.length, 2);
    assert.equal(await pouchBalance(id), 1);
    assert.equal(await mem.get(memberLock(id)), null);
  });

  it("생일은 가입한 뒤에만 받고, 없는 날짜와 만 14세 미만은 받지 않는다", async () => {
    const { b, id } = await guest(0);
    const check = async (who: Browser, birth: unknown) => reasonOf(await birthPOST(who.request("/api/member/birth", { body: { birth } })));
    assert.deepEqual(await check(new Browser(), BIRTH), [401, "login"]);
    assert.deepEqual(await check(b, { ...BIRTH, month: 2, day: 30 }), [400, "invalid"]);
    assert.deepEqual(await check(b, { ...BIRTH, calendar: "lunar", month: 1, day: 31 }), [400, "invalid"]);
    assert.deepEqual(await check(b, { ...BIRTH, year: new Date().getFullYear() - 10 }), [400, "age"]);
    assert.equal(birthOf((await getMember(id))!), null);
    assert.deepEqual(await check(b, BIRTH), [200, undefined]);
    assert.deepEqual(birthOf((await getMember(id))!), BIRTH);
  });

  it("로그인·생일·복주머니가 없으면 AI를 부르지 않고 까닭을 알려 준다", async () => {
    assert.deepEqual(await reasonOf(await ask(new Browser(), {})), [401, "login"]);
    const { b, id } = await guest(0);
    assert.deepEqual(await reasonOf(await ask(b, { birth: undefined })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await ask(b, { birth: { ...BIRTH, day: 40 } })), [400, "birth"]);
    assert.deepEqual(await reasonOf(await ask(b, {})), [402, "pouch"]);
    assert.deepEqual(await reasonOf(await ask(b, { question: "안녕" })), [400, "blank"]);
    assert.deepEqual(await reasonOf(await ask(b, { who: "evil" })), [400, "invalid"]);
    assert.equal(calls.length, 0);
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).length, 0);
    assert.equal(await mem.get(memberLock(id)), null);
  });

  it("스스로를 해치려는 말에는 가입하지 않았어도 상담 전화를 알리고 복주머니를 쓰지 않는다", async () => {
    const { b, id } = await guest(1);
    for (const who of [b, new Browser()]) {
      const res = await ask(who, { question: "그냥 죽고 싶어" });
      assert.deepEqual(await res.json(), { ok: true, kind: "crisis", text: ASK_CRISIS });
    }
    assert.match(ASK_CRISIS, /109/);
    assert.equal(calls.length, 0);
    assert.equal(await pouchBalance(id), 1);
  });

  it("AI가 뜻을 알아채고 상담 전화를 안내하면 복주머니를 돌려준다", async () => {
    const { b, id } = await guest(1);
    askDeps.stream = says("많이 지치셨군요. 지금 바로 자살예방상담전화 109에 전화해 주세요.");
    assert.ok((await (await ask(b, { question: "이제 다 끝내고 싶어" })).text()).endsWith(ASK_FREE_MARK));
    askDeps.stream = says("많이 지치셨군요. 지금 자살 예방 상담전화 109에 전화해 주세요.");
    assert.ok((await (await ask(b, { question: "이제 다 끝내고 싶어" })).text()).endsWith(ASK_FREE_MARK), "띄어 써도 알아본다");
    assert.equal(await pouchBalance(id), 1);
    assert.equal((await talkOf(b)).talks.length, 0);
    assert.equal((await pouchLog(id)).at(-1)?.free, true);
  });

  it("하루에 열 번 돌려줬으면 그날은 그만 받는다. 상담 전화를 안내한 것은 세지 않는다", async () => {
    const { b, id } = await guest(1);
    askDeps.stream = says("응", "end_turn");
    for (let i = 0; i < 10; i++) {
      assert.ok((await (await ask(b, { question: "한 글자로만 답해" })).text()).endsWith(ASK_ERROR_MARK));
      await mem.del(...(await mem.keys("rl:ask:*")));
    }
    assert.equal(calls.length, 10);
    assert.deepEqual(await reasonOf(await ask(b, { question: "한 글자로만 답해" })), [429, "tired"]);
    assert.equal(calls.length, 10);
    assert.equal(await pouchBalance(id), 1);
    assert.equal(await mem.get(memberLock(id)), null);
    // 힘든 사람은 이때도 상담 전화를 안내받는다
    assert.equal(((await (await ask(b, { question: "그냥 죽고 싶어" })).json()) as { kind: string }).kind, "crisis");
    // 어제 돌려준 것과 상담 전화를 안내한 것은 세지 않는다
    const other = await guest(1, "2");
    for (let i = 0; i < 12; i++) await addPouch(other.id, { at: new Date(i < 6 ? Date.now() - 86_400_000 : Date.now()).toISOString(), kind: "back", n: 1, who: "hong", ...(i < 6 ? {} : { free: true }) });
    askDeps.stream = says(GOOD);
    assert.equal(await (await ask(other.b, {})).text(), GOOD);
  });

  it("답을 못 만들면 복주머니를 바로 돌려준다. 아무 글도 안 나갔을 때만 한 번 더 부른다", async () => {
    const { b, id } = await guest(1);
    let n = 0;
    askDeps.stream = async () => {
      n++;
      throw new Error("anthropic 529");
    };
    assert.equal(await (await ask(b, {})).text(), ASK_ERROR_MARK);
    assert.equal(n, 2);
    // 글이 나가기 시작한 뒤 끊기면 다시 부르지 않는다
    askDeps.stream = async (a) => {
      n++;
      a.onText("결론부터 말하면");
      throw new Error("anthropic stream error");
    };
    assert.equal(await (await ask(b, {})).text(), `결론부터 말하면${ASK_ERROR_MARK}`);
    assert.equal(n, 3);
    // 첫 번째가 실패해도 두 번째가 되면 그대로 답한다
    let first = true;
    askDeps.stream = async (a) => {
      if (first) {
        first = false;
        throw new Error("anthropic 500");
      }
      return says(GOOD)(a);
    };
    assert.equal(await (await ask(b, {})).text(), GOOD);
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).map((l) => l.kind), ["gift", "use", "back", "use", "back", "use"]);
  });

  it("거절·잘린 답·너무 짧은 답도 실패로 보고 돌려준다", async () => {
    const { b, id } = await guest(1);
    for (const [text, stop] of [["", "refusal"], [GOOD, "max_tokens"], ["그건 답할 수 없어", "end_turn"]] as const) {
      askDeps.stream = says(text, stop);
      assert.ok((await (await ask(b, {})).text()).endsWith(ASK_ERROR_MARK), stop);
      assert.equal(await pouchBalance(id), 1, stop);
    }
    assert.equal((await talkOf(b)).talks.length, 0);
  });

  it("손님이 중간에 나가도 끝까지 받아 저장한다", async () => {
    const { b, id } = await guest(1);
    let finish = () => {};
    const wait = new Promise<void>((ok) => (finish = ok));
    askDeps.stream = async (a) => {
      a.onText("결론부터");
      await wait;
      return says(GOOD)(a);
    };
    const res = await ask(b, {});
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    assert.equal((await talkOf(b)).state, "pending");
    finish();
    for (let i = 0; i < 50 && (await talkOf(b)).talks.length === 0; i++) await new Promise((ok) => setTimeout(ok, 5));
    const done = await talkOf(b);
    assert.deepEqual([done.state, done.talks.length], ["none", 1]);
    assert.equal(await pouchBalance(id), 0);
  });

  it("한 번에 한 질문만 받는다. 답하는 동안에는 탈퇴도 생일 고치기도 기다린다", async () => {
    const { b, id } = await guest(2);
    const release = (await takeLock(memberLock(id), 60))!;
    assert.deepEqual(await reasonOf(await ask(b, {})), [409, "busy"]);
    assert.deepEqual(await reasonOf(await deletePOST(b.request("/api/member/delete", { body: {} }))), [409, "busy"]);
    assert.deepEqual(await reasonOf(await birthPOST(b.request("/api/member/birth", { body: { birth: BIRTH } }))), [409, "wait"]);
    await release();
    assert.equal(await pouchBalance(id), 2);
  });

  it("서버가 끊겨 답도 못 주고 못 돌려준 복주머니는 다음에 들어올 때 돌려준다", async () => {
    const { b, id } = await guest(1);
    await takePouch(id, "hong");
    assert.equal(await pouchBalance(id), 0);
    assert.equal((await talkOf(b)).state, "returned");
    assert.equal(await pouchBalance(id), 1);
    assert.equal((await talkOf(b)).state, "none");
    // 바로 다시 물어도 먼저 돌려준 뒤 새로 쓴다
    await takePouch(id, "daon");
    await (await ask(b, {})).text();
    assert.equal(await pouchBalance(id), 0);
    assert.deepEqual((await pouchLog(id)).map((l) => [l.kind, l.who]).slice(-3), [["use", "daon"], ["back", "daon"], ["use", "hong"]]);
  });

  it("제자마다 최근 100개만 남기고, 처음에는 열 개만 보여 준다", async () => {
    const { b, id } = await guest(0);
    for (let i = 0; i < TALK_KEEP + 3; i++) await saveTalk(id, "baek", { at: new Date().toISOString(), question: `q${i}`, answer: "a", next: [], paid: String(i), birth: "x" });
    assert.equal((await recentTalk(id, "baek")).length, TALK_KEEP);
    const first = await talkOf(b, "baek");
    assert.deepEqual([first.talks.length, first.more, first.talks.at(-1)?.question], [10, true, "q102"]);
    const all = await talkOf(b, "baek", "&all=1");
    assert.deepEqual([all.talks.length, all.more, all.talks[0].question], [100, false, "q3"]);
    assert.equal((await talkGET(new Browser().request("/api/ask/talk?who=baek"))).status, 401);
  });

  it("꺼 두면 새 질문은 받지 않고 지난 대화는 보여 준다", async () => {
    const { b, id } = await guest(1);
    await (await ask(b, {})).text();
    process.env.DISCIPLE_CHAT = "0";
    assert.deepEqual(await reasonOf(await ask(b, {})), [503, "off"]);
    assert.equal((await talkOf(b)).talks.length, 1);
    assert.equal(await pouchBalance(id), 0);
  });

  it("MOCK_AI=1이면 AI를 부르지 않고 같은 모양의 가짜 답을 준다", async () => {
    process.env.MOCK_AI = "1";
    const { b } = await guest(1);
    const text = await (await ask(b, {})).text();
    assert.match(text, /^\[MOCK\]/);
    assert.equal(calls.length, 0);
    const [t] = (await talkOf(b)).talks;
    assert.deepEqual([t.answer.split("\n").length, t.next.length], [10, 3]);
  });
});
