import assert from "node:assert/strict";
import fs from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { callName, CONCERN_ACK, CONCERN_BUTTONS, intakeLine, QUESTION_EXAMPLES } from "../src/config/intake-lines.ts";
import { CONCERNS, DEFAULT_BIRTH_VALUES, DEFAULT_EXTRAS, toPreviewPayload, withExtras } from "../src/lib/birth.ts";
import { INTAKE_STEPS } from "../src/lib/analytics-events.ts";
import { canPassName, INTAKE_ORDER, IntakeSteps } from "../src/components/IntakeSteps.tsx";
import { Landing } from "../src/components/Landing.tsx";
import { PRODUCTS } from "../src/config/products.ts";
import { getCharacter } from "../src/config/characters.ts";

const read = (p: string) => fs.readFileSync(p, "utf8");

describe("한 화면 한 액션 입력(2026-12-20)", () => {
  it("첫 화면: 아씨 정지 이미지 + 첫 질문 + 고민 버튼 6개(모든 고민 값)", () => {
    const html = renderToStaticMarkup(createElement(Landing, { product: PRODUCTS.lifetime, character: getCharacter("hyean")!, productTitle: "t", mainYear: 2027, onPickConcern: () => {} }));
    assert.ok(html.includes("요즘 가장 마음에 걸리는 게 뭐야?"));
    assert.equal((html.match(/data-testid="concern-button"/g) ?? []).length, 6);
    assert.deepEqual(CONCERN_BUTTONS.map((b) => b.value).sort(), [...CONCERNS].sort());
  });

  it("순서: 생년월일 → 시간 → 성별 → 호칭 → 질문, 측정 이벤트도 같은 순서", () => {
    assert.deepEqual([...INTAKE_ORDER], ["birth", "time", "gender", "name", "question"]);
    assert.deepEqual([...INTAKE_STEPS], ["step_concern", "step_birth", "step_time", "step_gender", "step_name", "step_question"]);
  });

  it("말풍선: 고민을 받아 생년월일을 묻고, 질문 화면은 이름을 부른다", () => {
    for (const c of CONCERNS) {
      assert.ok(intakeLine("birth", { concern: c }).startsWith(CONCERN_ACK[c]));
      assert.match(intakeLine("birth", { concern: c }), /언제 태어났어\?$/);
      assert.equal(QUESTION_EXAMPLES[c].length, 3);
    }
    assert.equal(intakeLine("question", { concern: "돈", name: "희수" }), "희수야, 하나만 물어봐도 돼. 리포트에서 따로 답해 줄게.");
    assert.equal(callName("민준"), "민준아,");
    assert.equal(callName("Kim"), "Kim,");
  });

  it("호칭 단계는 이름 + 필수 동의 둘이 있어야 넘어간다", () => {
    assert.equal(canPassName({ name: "희수", agreeAge: true, agreePrivacy: true }), true);
    assert.equal(canPassName({ name: " ", agreeAge: true, agreePrivacy: true }), false);
    assert.equal(canPassName({ name: "희수", agreeAge: true, agreePrivacy: false }), false);
  });

  it("단계마다 그 화면만 그린다(첫 단계는 생년월일, 동의는 호칭 단계에만)", () => {
    const render = (startStep: (typeof INTAKE_ORDER)[number]) =>
      renderToStaticMarkup(createElement(IntakeSteps, { product: PRODUCTS.lifetime, character: getCharacter("hyean")!, productTitle: "t", mainYear: 2027, initial: { ...DEFAULT_BIRTH_VALUES, concern: "사랑", name: "희수" }, startStep, onSubmit: () => {}, onBack: () => {} }));
    const birth = render("birth");
    assert.ok(birth.includes('data-step="birth"') && birth.includes('aria-label="출생 연도"'));
    assert.ok(birth.includes("hanbok-still.webp") && birth.includes('data-testid="intake-bubble"'), "첫 화면과 같은 아씨 이미지 + 말풍선");
    assert.ok(birth.indexOf("intake-bubble") < birth.indexOf("출생 연도"));
    assert.ok(!birth.includes("만 14세 이상"));
    const name = render("name");
    assert.ok(name.includes("만 14세 이상입니다 (필수)"));
    assert.ok(!name.includes("AI로 보내지 않아요"), "호칭 화면의 AI 전송 안내 문구는 지웠다");
    const q = render("question");
    assert.ok(q.includes('data-testid="free-chat"'), "질문 단계는 메신저 모양 무료 대화");
    assert.ok(!q.includes('data-testid="intake-bubble"'));
    assert.ok(q.includes("건너뛰고 내 사주 보기"));
  });

  it("결혼 여부·자녀·연애·직업은 결제 전 화면에서 골라 주문에 합친다(연애 상태는 미혼·이혼·사별만)", () => {
    const base = toPreviewPayload({ ...DEFAULT_BIRTH_VALUES, name: "희수" }, new Date("2026-12-20T00:00:00Z"));
    assert.equal(base.maritalStatus, "unknown");
    const married = withExtras(base, { ...DEFAULT_EXTRAS, maritalStatus: "married", loveStatus: "dating", jobStatus: "employed" });
    assert.equal(married.maritalStatus, "married");
    assert.equal("loveStatus" in married, false);
    assert.equal(married.jobStatus, "employed");
    assert.equal(withExtras(base, { ...DEFAULT_EXTRAS, maritalStatus: "single", loveStatus: "some" }).loveStatus, "some");
    const prepay = read("src/components/PrePayScreen.tsx");
    assert.ok(prepay.includes('data-testid="report-extras"'));
    // 결제 직전 화면: '리포트를 더 정확하게' 바로 위에 첫 화면과 같은 흐르는 후기
    assert.ok(prepay.indexOf('<LandingReviews accent={accent} className="mt-8" title={null} />') >= 0);
    assert.ok(prepay.indexOf("<LandingReviews") < prepay.indexOf('data-testid="report-extras"'));
    assert.match(fs.readFileSync("src/components/LandingReviews.tsx", "utf8"), /line-clamp-3/, "후기 글은 3줄까지(나머지 …)");
    // 결제 버튼 → 이메일이 없으면 이메일 칸으로(커서, 칸 바로 아래 이유), 이메일 칸 아래 '결제 계속하기'(2026-12-24)
    assert.match(prepay, /target\?\.focus\(\{ preventScroll: true \}\)/);
    assert.ok(prepay.includes('setNotice("리포트 받을 이메일을 적어줘")'));
    assert.ok(prepay.indexOf('data-testid="email-input"') < prepay.indexOf('data-testid="pay-continue"'));
    assert.match(prepay, /\$\{won\(price\.amount\)\}원 결제 계속하기/);
    assert.ok(prepay.indexOf('data-testid="first-words"') < prepay.indexOf('data-testid="pillars"'), "첫마디가 명식표보다 먼저");
    const flow = read("src/components/ProductFlow.tsx");
    assert.equal((flow.match(/withExtras\(/g) ?? []).length, 3, "결제·초대·개발 시작 모두 선택 항목을 합친다");
  });
});
