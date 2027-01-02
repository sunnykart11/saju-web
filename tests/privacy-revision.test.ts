import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { PRIVACY_REVISION, privacyRevisionInEffect } from "../src/config/privacy-revision.ts";
import { BUSINESS } from "../src/config/business.ts";

const seoul = (isoLocal: string) => new Date(`${isoLocal}+09:00`);

describe("privacyRevisionInEffect", () => {
  it("시행 전날 밤(한국 시간 23:59:59)까지는 이전 처리방침", () => {
    assert.equal(privacyRevisionInEffect(seoul("2026-12-21T23:59:59")), false);
  });
  it("시행일 0시(한국 시간)부터 새 처리방침", () => {
    assert.equal(privacyRevisionInEffect(seoul("2026-12-22T00:00:00")), true);
  });
  it("공지 기간이 7일 이상(이전 시행일 → 개정 시행일)", () => {
    const prev = BUSINESS.effectiveDate.match(/(\d+)년 (\d+)월 (\d+)일/);
    assert.ok(prev);
    const prevAt = seoul(`${prev[1]}-${prev[2].padStart(2, "0")}-${prev[3].padStart(2, "0")}T00:00:00`);
    const days = (new Date(PRIVACY_REVISION.effectiveAt).getTime() - prevAt.getTime()) / 86_400_000;
    assert.ok(days >= 7, `공지 기간 ${days}일`);
  });
});

describe("2차 개정(무료 상담 국외 이전·변경 공지 방식, 공지 즉시 시행)", () => {
  it("2차는 12-20 0시부터, 1차(12-22)와 따로 켜진다", async () => {
    const { privacyRevision2InEffect } = await import("../src/config/privacy-revision.ts");
    assert.equal(privacyRevision2InEffect(seoul("2026-12-19T23:59:59")), false);
    assert.equal(privacyRevision2InEffect(seoul("2026-12-20T00:00:00")), true);
    assert.equal(privacyRevisionInEffect(seoul("2026-12-21T12:00:00")), false, "1차는 아직");
  });
  it("처리방침에서 '7일 전' 공지 약속을 없앤다(2차 시행 뒤 13조)", () => {
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8");
    const art13 = page.slice(page.indexOf("const art13New"), page.indexOf("export default function PrivacyPage"));
    assert.ok(!art13.includes("7일"));
    assert.ok(art13.includes("바뀌기 전과 후를 비교해 볼 수 있게"));
  });
  it("무료 상담 화면에는 동의 칸이 없고, 국외 이전 동의는 그 앞 이름 화면에서 받는다", () => {
    assert.ok(!/type="checkbox"/.test(fs.readFileSync("src/components/FreeChat.tsx", "utf8")));
    assert.match(fs.readFileSync("src/components/IntakeSteps.tsx", "utf8"), /개인정보 수집·이용 및 국외 이전에 동의합니다 \(필수\)/);
  });
});

describe("6차 개정(제자 상담소의 가입 전 미리 듣기)", () => {
  it("5차와 같은 날 두 번째로 바뀌었다고 적는다. 처리방침에 항목·보유 기간·국외 이전·브라우저 저장·이력이 있다", async () => {
    const { PRIVACY_REVISION_5, PRIVACY_REVISION_6 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_5.effectiveDate, PRIVACY_REVISION_6.effectiveDate, PRIVACY_REVISION_6.previousEndDate], Array(3).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\["가입 전 제자 상담 정보\(선택\)", "성별, 생년월일과 양력·음력 구분, 출생 시각\(모르면 미입력\), 제자에게 보낸 질문과 그 답, 질문 하나를 결제한 경우 주문번호"/);
    assert.match(page, /\["가입 전 제자 상담 정보", "마지막으로 질문하거나 결제한 때부터 최대 24시간/);
    assert.match(page, /가입하기 전에 제자에게 질문을 보낼 때도 성별, 생년월일·출생 시각과 질문을 같은 방식으로 전송합니다/);
    assert.match(page, /\{ART9_R5_LINE\}\{ART9_R6_LINE\}/);
    assert.match(page, /\{R7\.effectiveDate\} 3차 개정.*\{R6\.effectiveDate\} 2차 개정.*\{R5\.effectiveDate\} 1차 개정/);
    const { GUEST_TTL } = await import("../src/lib/disciple/guest.ts");
    assert.equal(GUEST_TTL, 86400, "처리방침의 24시간과 같다");
  });
});

describe("7차 개정(후기·접속자 수·결제한 리포트만 기억하기)", () => {
  it("같은 날 세 번째로 바뀌었다고 적는다. 후기의 항목·보유 기간·저장 위탁과 많이 고른 제자를 세는 방법이 있다(접속자 수를 세던 문장은 11차 개정에서 뺐다)", async () => {
    const { PRIVACY_REVISION_7 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_7.effectiveDate, PRIVACY_REVISION_7.previousEndDate], Array(2).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\["리포트 후기\(선택\)", "별점, 이용자가 적은 보여 줄 이름, 후기 글/);
    assert.match(page, /\["제자 상담 후기\(선택\)", "별점, 한 줄 후기, 상담한 제자, 쓴 일시/);
    assert.match(page, /\.\.\.ART1_REVIEW_ROWS/);
    assert.match(page, /\["후기", "리포트 후기는 이용자가 삭제를 요구할 때까지, 제자 상담 후기는 탈퇴하거나/);
    assert.match(page, /복주머니 기록 저장, 후기 저장"/);
    assert.match(page, /복주머니 기록, 후기", "주문·리포트·회원 정보·후기 저장과 작업 처리"/);
    assert.match(page, /많이 고른 제자를 표시하기 위해 첫 화면에서 고른 제자의 수를 익명으로 셉니다/);
    assert.match(page, /\{ART9_R6_LINE\}\{ART9_R7_LINE\}/);
    // 리포트 주소는 이제 서버에 묻는다: 보내지 않는다는 말이 본문에 남아 있으면 안 된다
    const r3 = page.slice(page.indexOf("const ART9_R3_LINE"), page.indexOf("const ART9_R4_LINE"));
    assert.match(r3, /결제한 리포트 가운데 마지막으로 연 것의 화면 주소/);
    assert.doesNotMatch(r3, /회사 서버로 보내지 않습니다/);
  });
});

describe("14차 개정(동의한 후기를 바로 보임)", () => {
  it("같은 날 세 번째로 바뀌었다고 적는다. 회사가 먼저 확인한다는 말이 남아 있지 않다", async () => {
    const { PRIVACY_REVISION_14 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_14.effectiveDate, PRIVACY_REVISION_14.previousEndDate], Array(2).fill("2027년 1월 2일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /이 처리방침은 \{R14\.effectiveDate\}부터 적용됩니다/);
    assert.match(page, /\{R14\.effectiveDate\} 3차 개정.*\{R13\.effectiveDate\} 2차 개정/);
    assert.match(page, /이용자가 동의한 후기는 바로 사이트에 보이기\(회사가 나중에 숨길 수 있음\)/);
    assert.match(page, /회원이 동의한 후기는 이름 없이 바로 사이트에 보이기\(회사가 나중에 숨길 수 있음\)/);
    assert.doesNotMatch(page, /회사가 확인한 뒤/);
  });
});

describe("13차 개정(가입 선물을 없앰)", () => {
  it("같은 날 두 번째로 바뀌었다고 적는다. 가입 선물이라는 말이 표에 없고, 기기 번호와 확인값을 무엇에 쓰는지 적는다", async () => {
    const { PRIVACY_REVISION_13 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_13.effectiveDate, PRIVACY_REVISION_13.previousEndDate], Array(2).fill("2027년 1월 2일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R13\.effectiveDate\} 2차 개정.*\{R12\.effectiveDate\} 1차 개정/);
    assert.match(page, /\["이용 확인 정보\(자동 수집\)", "[^"]*", "첫 무료 답과 24시간 할인을 한 번씩만 제공"\]/);
    assert.doesNotMatch(page, /가입 선물/);
  });
});

describe("12차 개정(가입하지 않은 이용자의 무료 첫 답과 질문 하나 결제)", () => {
  it("새 날짜로 바뀌었다고 적는다. 무엇을 얼마 동안 두는지와 첫 답을 기기마다 한 번만 주는 방법이 있다", async () => {
    const { PRIVACY_REVISION_12 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_12.effectiveDate, PRIVACY_REVISION_12.previousEndDate], ["2027년 1월 2일", "2027년 1월 1일"]);
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R12\.effectiveDate\} 1차 개정.*\{R11\.effectiveDate\} 7차 개정/);
    assert.match(page, /\["가입 전 제자 상담 정보\(선택\)", "[^"]*질문 하나를 결제한 경우 주문번호", "가입하지 않은 이용자에게 답과 결제한 답 제공/);
    assert.match(page, /마지막 질문이나 결제 뒤 최대 24시간 맡아 둡니다/);
    assert.match(page, /오늘 다녀간 사람 수는 2일 뒤 지웁니다/);
  });
});

describe("11차 개정(첫 화면의 숫자를 쌓이는 수로)", () => {
  it("같은 날 일곱 번째로 바뀌었다고 적는다. 접속 중인 사람을 센다는 말이 없고, 다녀간 사람은 지금까지를 어림한 값만 둔다고 적는다", async () => {
    const { PRIVACY_REVISION_11 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_11.effectiveDate, PRIVACY_REVISION_11.previousEndDate], Array(2).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R11\.effectiveDate\} 7차 개정.*\{R10\.effectiveDate\} 6차 개정/);
    assert.match(page, /첫 화면에 오늘 다녀간 사람 수와 제자마다 지금까지 대화창에 들어온 사람 수를 보여 주기 위해/);
    assert.match(page, /어느 제자의 대화창에 있는지와 함께 회사 서버로 보냅니다/);
    assert.match(page, /회사는 이 번호를 저장하지 않고, 몇 명인지 어림하는 값만 둡니다/);
    assert.match(page, /제자마다 보여 주는 수에는 세기 전에 그 대화창에 다녀간 사람의 수\(방문 통계와 회원의 대화 기록 개수로 센 것\)가 들어 있습니다/);
    assert.doesNotMatch(page, /접속 중인 사람 수를 보여 주기 위해|창마다 무작위로 만든 번호/);
  });
});

describe("10차 개정(제자 카드를 다시 접속 중으로, 같은 날 11차 개정으로 바뀜)", () => {
  it("같은 날 여섯 번째로 바뀌었다고 이력에 남는다", async () => {
    const { PRIVACY_REVISION_10 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_10.effectiveDate, PRIVACY_REVISION_10.previousEndDate], Array(2).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R10\.effectiveDate\} 6차 개정.*\{R9\.effectiveDate\} 5차 개정/);
  });
});

describe("9차 개정(제자별 오늘 찾아온 수, 같은 날 10차 개정으로 되돌림)", () => {
  it("같은 날 다섯 번째로 바뀌었다고 이력에 남는다", async () => {
    const { PRIVACY_REVISION_9 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_9.effectiveDate, PRIVACY_REVISION_9.previousEndDate], Array(2).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R9\.effectiveDate\} 5차 개정.*\{R8\.effectiveDate\} 4차 개정/);
  });
});

describe("8차 개정(오늘 다녀간 사람 수)", () => {
  it("같은 날 네 번째로 바뀌었다고 적는다. 브라우저에 두는 번호, 서버에 남기는 것, 보관 기간이 있다", async () => {
    const { PRIVACY_REVISION_8 } = await import("../src/config/privacy-revision.ts");
    assert.deepEqual([PRIVACY_REVISION_8.effectiveDate, PRIVACY_REVISION_8.previousEndDate], Array(2).fill("2027년 1월 1일"));
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8").replace(/\s+/g, " ");
    assert.match(page, /\{R8\.effectiveDate\} 4차 개정.*\{R7\.effectiveDate\} 3차 개정/);
    assert.match(page, /회사는 이 번호를 저장하지 않고, 몇 명인지 어림하는 값만 둡니다/);
    assert.match(page, /\{ART9_R7_LINE\}\{ART9_R8_LINE\}/);
  });
});

describe("4차 개정(Meta 장바구니 담기·무료 상담 대화 저장, 공지 즉시 시행)", () => {
  it("제1·5·9조 Meta 항목에 '전체 풀이 선택(장바구니 담기)', 제9조에 대화 내용 브라우저 저장(7일)", async () => {
    const { PRIVACY_REVISION_4 } = await import("../src/config/privacy-revision.ts");
    assert.equal(PRIVACY_REVISION_4.effectiveAt, "2026-12-25T00:00:00+09:00");
    const fs = await import("node:fs");
    const page = fs.readFileSync("src/app/privacy/page.tsx", "utf8");
    assert.match(page, /전체 풀이 선택\(장바구니 담기\)/);
    assert.ok(page.includes("ART9_R4_LINE"), "제9조에 대화 저장 줄");
    assert.match(page, /대화 내용\(질문과 답\)[\s\S]{0,200}7일 동안 보관/);
    assert.match(page, /CHANGE_LIST_4/);
  });
});
