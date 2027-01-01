/**
 * 혜안아씨의 제자 셋(2026-12-31). 화면에 보이는 소개만 둔다 — 말투·지시문은 lib/disciple/prompt.ts.
 * 홍련은 첫 화면에서 욕을 쓰지 않고 '욕 주의'라고만 적는다(광고를 보고 들어오는 화면이고 미성년자도 본다).
 * 그림(2027-01-01, 사용자가 준 전신 그림을 잘라 씀): 첫 화면과 말풍선에는 얼굴만, 대화창 맨 위에는 상반신까지만 보인다(전신은 쓰지 않는다).
 */
export const DISCIPLE_IDS = ["hong", "daon", "baek"] as const;
export type DiscipleId = (typeof DISCIPLE_IDS)[number];

export type Disciple = {
  id: DiscipleId;
  name: string;
  /** 얼굴(정사각형) */
  face: string;
  /** 상반신(16:9) */
  bust: string;
  /** 말투를 알려 주는 작은 딱지 */
  chip: string;
  /** 첫 화면 한마디 */
  quote: string;
  /** 잘 보는 것 */
  good: string;
  /** 대화창 첫 말. first: 생일을 아직 모를 때 · ask: 생일을 알고 처음 이야기할 때 · again: 전에 이야기한 적이 있을 때 */
  hello: { first: string; ask: string; again: string };
  /** 질문 예시 셋 */
  examples: readonly [string, string, string];
};

export const DISCIPLES: Record<DiscipleId, Disciple> = {
  hong: {
    id: "hong",
    name: "홍련",
    face: "/characters/hong/face.webp",
    bust: "/characters/hong/bust.webp",
    chip: "매운맛 반말 · 욕 주의",
    quote: "상황 탓 그만해. 니 태도부터 고쳐.",
    good: "내가 스스로 망치는 버릇",
    hello: { first: "왔냐. 빙빙 돌리지 말고 생일부터 대 봐.", ask: "그래, 뭐가 궁금한데. 돌려 말하지 말고 그냥 물어.", again: "또 왔냐. 이번엔 뭔데, 그냥 말해." },
    examples: ["나 올해 이직해도 돼?", "걔한테 연락 올까?", "돈은 왜 맨날 새?"],
  },
  daon: {
    id: "daon",
    name: "다온",
    face: "/characters/daon/face.webp",
    bust: "/characters/daon/bust.webp",
    chip: "다정한 존댓말",
    quote: "많이 지치셨죠. 천천히 들을게요.",
    good: "내 마음과 말 꺼내는 법",
    hello: { first: "어서 오세요. 먼저 태어난 날을 알려 주시면 제가 찬찬히 볼게요.", ask: "어떤 일이 궁금하세요? 편하게 적어 주세요.", again: "다시 오셨네요. 오늘은 어떤 이야기를 해 볼까요?" },
    examples: ["헤어진 사람한테 연락 올까요?", "요즘 왜 이렇게 지칠까요?", "올해 이직해도 괜찮을까요?"],
  },
  baek: {
    id: "baek",
    name: "백운동자",
    face: "/characters/baek/face.webp",
    bust: "/characters/baek/bust.webp",
    chip: "산신령 말투",
    quote: "허허, 다 때가 있는 법이니라.",
    good: "움직일 때와 기다릴 때",
    hello: { first: "허허, 먼 길 왔구나. 그대가 태어난 날부터 일러 보거라.", ask: "좋구나. 무엇이 궁금한지 일러 보거라.", again: "그대로구나. 이번에는 무엇이 궁금하더냐?" },
    examples: ["언제 이직하면 좋을까요?", "금전운이 좋은 때는 언제인가요?", "새 인연은 언제 오나요?"],
  },
};

export const isDiscipleId = (v: unknown): v is DiscipleId => typeof v === "string" && (DISCIPLE_IDS as readonly string[]).includes(v);

/**
 * 제자 상담소 스위치(환경변수 DISCIPLE_CHAT).
 *  - hidden(비움): 첫 화면은 그대로이고 주소를 아는 사람만 열린다(실제 폰·실제 결제로 시험하는 동안)
 *  - open("1"): 첫 화면에 연다
 *  - off("0"): 새 질문·가입·충전을 받지 않는다
 */
export type DiscipleMode = "hidden" | "open" | "off";
export function discipleMode(env: Record<string, string | undefined> = process.env): DiscipleMode {
  const v = env.DISCIPLE_CHAT?.trim();
  return v === "1" ? "open" : v === "0" ? "off" : "hidden";
}
