import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { safeErrorCode, trackCtaClick } from "../src/lib/analytics-events.ts";

describe("safeErrorCode", () => {
  it("토스 오류 코드 형태는 그대로", () => {
    assert.equal(safeErrorCode("PAY_PROCESS_CANCELED"), "PAY_PROCESS_CANCELED");
    assert.equal(safeErrorCode("USER_CANCEL"), "USER_CANCEL");
    assert.equal(safeErrorCode("toss"), "toss");
  });
  it("코드 형태가 아니면 UNKNOWN(문장·이메일·빈 값 등이 속성으로 새지 않게)", () => {
    assert.equal(safeErrorCode("a@b.com"), "UNKNOWN");
    assert.equal(safeErrorCode("카드 거절"), "UNKNOWN");
    assert.equal(safeErrorCode(""), "UNKNOWN");
    assert.equal(safeErrorCode(undefined), "UNKNOWN");
    assert.equal(safeErrorCode("X".repeat(65)), "UNKNOWN");
  });
});

describe("cta_click", () => {
  it("세션당 한 번만, 속성 없이 보낸다", () => {
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { va: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackCtaClick();
      trackCtaClick();
      assert.deepEqual(sent, [["event", { name: "cta_click", options: undefined }]]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
  });
});

describe("입력 완료·무료 대화 단계(2026-12-22)", () => {
  it("form_submit은 세션당 한 번(뒤로 와서 [응, 알려줘]를 다시 눌러도), 대화 단계도 세션당 한 번", async () => {
    const { trackFormSubmit, trackChatStep, CHAT_STEPS } = await import("../src/lib/analytics-events.ts");
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { va: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackFormSubmit();
      trackFormSubmit();
      trackChatStep("chat_turn1");
      trackChatStep("chat_turn1");
      trackChatStep("chat_turn2");
      assert.deepEqual(
        sent.map((a) => (a[1] as { name: string }).name),
        ["form_submit", "chat_turn1", "chat_turn2"],
      );
      assert.deepEqual([...CHAT_STEPS], ["chat_turn1", "chat_turn2", "chat_skip", "chat_cta"]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
  });

  it("대화 화면(1턴, 2026-12-25): 답을 받으면 turn1, 두 번째 질문을 적으면 turn2, 떠날 때 cta, 첫 답 전에 건너뛰면 skip", async () => {
    const fs = await import("node:fs");
    const chat = fs.readFileSync("src/components/FreeChat.tsx", "utf8");
    assert.match(chat, /trackChatStep\("chat_turn1"\)/);
    assert.match(chat, /trackChatStep\("chat_turn2"\)/, "두 번째 질문 입력(답변은 결제 후)");
    assert.match(chat, /if \(first\) return onFinish\(first\.question\);\s*\n\s*trackChatStep\("chat_skip"\);/);
    assert.match(chat, /const leaveToPrepay = \(question: string\) => \{\s*\n\s*trackChatStep\("chat_cta"\)/, "'내 풀이 먼저 보기'·[응, 알려줘] 공용 chat_cta");
  });
});

describe("결제 뒤 이메일 저장(email_entered)", () => {
  it("세션당 한 번, 속성(이메일 값) 없이", async () => {
    const { trackEmailEntered } = await import("../src/lib/analytics-events.ts");
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { va: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackEmailEntered();
      trackEmailEntered();
      assert.deepEqual(sent, [["event", { name: "email_entered", options: undefined }]]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
    const fs = await import("node:fs");
    // 2026-12-24: 이메일은 결제 뒤 리포트 화면의 이메일 칸에서 저장에 성공했을 때 센다
    assert.match(fs.readFileSync("src/components/report/MailBox.tsx", "utf8"), /trackEmailEntered\(\);\s*setSaved/);
    assert.ok(!fs.readFileSync("src/components/PrePayScreen.tsx", "utf8").includes("trackEmailEntered"));
  });
});

/** 보낸 Vercel 이벤트를 모은다(세션 저장소 포함) */
async function eventsOf(run: () => void | Promise<void>): Promise<unknown[][]> {
  const sent: unknown[][] = [];
  const store = new Map<string, string>();
  const g = globalThis as Record<string, unknown>;
  g.window = { va: (...args: unknown[]) => void sent.push(args), fbq: (...args: unknown[]) => void sent.push(["meta", ...args]) };
  g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
  try {
    await run();
    return sent;
  } finally {
    delete g.window;
    delete g.sessionStorage;
  }
}

describe("결제 직전 화면에서 제자에게 가는 길(prepay_ask_click)", () => {
  it("세션당 한 번, 값 없이 Vercel에만 보낸다", async () => {
    const { trackPrepayAsk } = await import("../src/lib/analytics-events.ts");
    assert.deepEqual(await eventsOf(() => (trackPrepayAsk(), trackPrepayAsk())), [["event", { name: "prepay_ask_click", options: undefined }]]);
  });
});

describe("새 첫 화면과 생일(home_view·home_disciple·home_full·ask_birth)", () => {
  const event = (name: string) => ["event", { name, options: undefined }];

  it("세션당 한 번씩, 값 없이 Vercel에만 보낸다", async () => {
    const { trackAskStep, trackHomeStep, trackHomeView } = await import("../src/lib/analytics-events.ts");
    const sent = await eventsOf(async () => {
      trackHomeView();
      trackHomeView();
      for (const step of ["home_disciple", "home_disciple", "home_full"] as const) trackHomeStep(step);
      trackAskStep("ask_birth");
      trackAskStep("ask_birth");
    });
    assert.deepEqual(sent, ["home_view", "home_disciple", "home_full", "ask_birth"].map(event));
  });


  it("보내는 자리: 첫 화면을 그릴 때, 제자 카드와 전체 사주 카드를 누를 때, 생일을 처음 알려 줬을 때", async () => {
    const fs = await import("node:fs");
    const src = (f: string) => fs.readFileSync(`src/components/disciple/${f}.tsx`, "utf8").replaceAll("\r\n", "\n");
    assert.match(src("HomeTop"), /useEffect\(\(\) => void trackHomeView\(\), \[\]\);/);
    // 같은 때에 '인기' 딱지를 정할 우리 서버의 수(countHomeClick)도 센다
    assert.match(src("HomeTop"), /function DiscipleLink\([\s\S]*?const click = \(\) => \{\s*trackHomeStep\("home_disciple"\);\s*countHomeClick\(who\);\s*\};\s*return <Link \{\.\.\.props\} href=\{`\/ask\/\$\{who\}`\} onClick=\{click\} \/>;/);
    assert.match(src("HomeScreen"), /<DiscipleLink\s+who=\{id\}/);
    // 사주 목록이 뜨든 바로 입력 화면으로 가든 누른 때 센다(화면이 대신 눌러 준 것은 빼고)
    assert.match(src("PeopleSheet"), /if \(pass\.current\) return void \(pass\.current = false\);\s*trackHomeStep\("home_full"\);/);
    // 고친 생일은 세지 않고, 회원이면 서버가 받은 다음에
    const ask = src("AskScreen");
    const save = ask.slice(ask.indexOf("async function saveBirth("), ask.indexOf("async function showAll("));
    assert.match(save, /if \(!birth\) trackAskStep\("ask_birth"\);/);
    assert.ok(save.indexOf("if (!r.ok) return") < save.indexOf('trackAskStep("ask_birth")'));
  });
});

describe("화면이 열리자마자 보내는 이벤트: 계측 도구(window.va)가 화면보다 늦게 붙는다(2027-01-01)", () => {
  const event = (name: string, data?: { code: string }) => ["event", { name, ...(data ? { data } : {}), options: undefined }];
  type Page = { window: Record<string, unknown>; sent: unknown[][]; install: () => void; pass: (ms: number) => void };
  /** window.va가 아직 없는 화면. install()이 붙는 때이고, 시계는 손으로 넘긴다 */
  async function beforeVa(run: (page: Page) => void | Promise<void>): Promise<void> {
    const { mock } = await import("node:test");
    mock.timers.enable({ apis: ["setInterval", "Date"] });
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    const window: Record<string, unknown> = {};
    g.window = window;
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      await run({
        window,
        sent,
        install: () => void (window.va = (...args: unknown[]) => void sent.push(args)),
        pass: (ms) => {
          for (let t = 0; t < ms; t += 100) mock.timers.tick(100);
        },
      });
    } finally {
      delete g.window;
      delete g.sessionStorage;
      mock.timers.reset();
    }
  }

  it("member_join·payment_fail·home_view는 붙을 때까지 기다렸다 보낸 차례대로 한 번씩 나간다. 붙은 뒤에는 바로 보낸다", async () => {
    const { trackAskStep, trackHomeView, trackMemberJoin, trackPaymentFail } = await import("../src/lib/analytics-events.ts");
    await beforeVa(({ sent, install, pass }) => {
      trackMemberJoin();
      trackPaymentFail("USER_CANCEL");
      trackHomeView();
      trackHomeView();
      pass(3000);
      assert.deepEqual(sent, [], "아직 붙지 않았다");
      install();
      // 붙은 직후, 모아 둔 것이 나가기 전에 보낸 것은 뒤에 선다
      trackAskStep("pouch_view");
      pass(100);
      assert.deepEqual(sent, [event("member_join"), event("payment_fail", { code: "USER_CANCEL" }), event("home_view"), event("pouch_view")]);
      trackMemberJoin();
      assert.equal(sent.length, 5);
    });
  });

  it("카카오에서 새로 가입하고 돌아온 화면(?login=new): 계측 도구가 붙기 전에 읽어도 member_join이 나간다", async () => {
    const { takeLoginResult } = await import("../src/components/disciple/login-result.ts");
    await beforeVa(({ window, sent, install, pass }) => {
      Object.assign(window, { location: { search: "?login=new", pathname: "/ask/hong" }, history: { replaceState() {} }, fbq: () => {} });
      assert.equal(takeLoginResult(), "new");
      install();
      pass(100);
      assert.deepEqual(sent, [event("member_join")]);
    });
  });

  it("끝내 붙지 않으면 10초 뒤 버린다. 그 뒤에 붙으면 새로 보내는 것만 나간다", async () => {
    const { trackMemberJoin, trackPouchBuy } = await import("../src/lib/analytics-events.ts");
    await beforeVa(({ sent, install, pass }) => {
      trackMemberJoin();
      pass(10_200);
      install();
      pass(200);
      assert.deepEqual(sent, []);
      trackPouchBuy();
      assert.deepEqual(sent, [event("pouch_buy")]);
    });
  });
});

describe("24시간 할인과 기다리는 동안의 가입 권유(deal_view·deal_click·wait_join_view)", () => {
  it("세션당 한 번씩, 값 없이 Vercel에만. 창이 실제로 뜬 때와 창에서 사러 갈 때 보낸다", async () => {
    const { trackAskStep, trackDeal } = await import("../src/lib/analytics-events.ts");
    const sent = await eventsOf(() => {
      for (const step of ["deal_view", "deal_view", "deal_click", "deal_click"] as const) trackDeal(step);
      trackAskStep("wait_join_view");
      trackAskStep("wait_join_view");
    });
    assert.deepEqual(sent, ["deal_view", "deal_click", "wait_join_view"].map((name) => ["event", { name, options: undefined }]));
    const fs = await import("node:fs");
    const src = (f: string) => fs.readFileSync(`src/components/disciple/${f}.tsx`, "utf8");
    assert.match(src("DealOffer"), /setOpen\(true\);\s*trackDeal\("deal_view"\);/);
    assert.match(src("DealOffer"), /<Link href="\/pouch" onClick=\{\(\) => trackDeal\("deal_click"\)\}/);
    assert.match(src("JoinWhileWaiting"), /setMe\(info\);\s*trackAskStep\("wait_join_view"\);/);
  });
});

describe("결제 버튼 누름(pay_click)", () => {
  it("세션당 한 번, 값 없이, 이메일·동의 확인보다 먼저", async () => {
    const { trackPayClick } = await import("../src/lib/analytics-events.ts");
    const sent: unknown[][] = [];
    const store = new Map<string, string>();
    const g = globalThis as Record<string, unknown>;
    g.window = { va: (...args: unknown[]) => void sent.push(args) };
    g.sessionStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
    try {
      trackPayClick();
      trackPayClick();
      assert.deepEqual(sent, [["event", { name: "pay_click", options: undefined }]]);
    } finally {
      delete g.window;
      delete g.sessionStorage;
    }
    const fs = await import("node:fs");
    const src = fs.readFileSync("src/components/PrePayScreen.tsx", "utf8");
    const pay = src.slice(src.indexOf("function handlePay()"), src.indexOf("function goPay()"));
    assert.ok(pay.indexOf("trackPayClick()") < pay.indexOf("agreedAll"));
  });
});

describe("결제 버튼과 토스 [결제하기] 사이(agree_prompt·paysheet_open·paysheet_error)", () => {
  it("동의 창은 세션당 한 번, 결제 시트는 뜰 때마다. 값은 없고 Meta에는 보내지 않는다", async () => {
    const { trackAgreePrompt, trackPaysheetOpen } = await import("../src/lib/analytics-events.ts");
    const event = (name: string) => ["event", { name, options: undefined }];
    assert.deepEqual(await eventsOf(() => (trackAgreePrompt(), trackAgreePrompt())), [event("agree_prompt")]);
    assert.deepEqual(await eventsOf(() => (trackPaysheetOpen(), trackPaysheetOpen())), [event("paysheet_open"), event("paysheet_open")]);
  });

  it("못 뜨면 오류 코드만 보낸다. 코드가 없으면 오류의 종류 이름, 그것도 아니면 UNKNOWN(문장은 보내지 않는다)", async () => {
    const { trackPaysheetError } = await import("../src/lib/analytics-events.ts");

    const noScript = Object.assign(new Error("[TossPayments SDK] 스크립트를 받지 못했습니다"), { name: "ScriptLoadFailedError" });
    for (const [e, code] of [[{ code: "INVALID_CLIENT_KEY", message: "a@b.com" }, "INVALID_CLIENT_KEY"], [noScript, "ScriptLoadFailedError"], [{ code: "결제 정보가 틀렸습니다" }, "UNKNOWN"], [undefined, "UNKNOWN"]] as const) {
      assert.deepEqual(await eventsOf(() => trackPaysheetError(e)), [["event", { name: "paysheet_error", data: { code }, options: undefined }]]);
    }
  });

  it("리포트 결제만 센다(복주머니 결제는 checkout_open처럼 뺀다)", async () => {
    const fs = await import("node:fs");
    const sheet = fs.readFileSync("src/components/PaySheet.tsx", "utf8");
    for (const call of ["trackPaysheetOpen()", "trackPaysheetError(e)", "trackCheckoutOpen()"]) {
      assert.ok(sheet.includes(`if (!retryUrl) ${call};`), call);
      assert.equal(sheet.split(call).length, 2, `${call}는 한 곳에서만`);
    }
    // 시트가 떴다 = 결제수단이 그려져 누를 수 있게 된 때
    assert.match(sheet, /setReady\(true\);\s*if \(!retryUrl\) trackPaysheetOpen\(\);/);
  });
});
