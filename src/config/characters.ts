export type CharacterImages = {
  default: string;
  focus: string;
  hand: string;
};

export type Character = {
  id: string;
  name: string;
  oneLine: string;
  tone: string;
  signatures: {
    loading: string;
    lock: string;
    ending: string;
  };
  images: CharacterImages;
};

export const CHARACTERS = {
  hyean: {
    id: "hyean",
    name: "혜안아씨",
    oneLine: "네 입으로 말 안 해도 돼. 네 팔자가 다 말해주니까.",
    tone: "반말, 다정하지만 단호. 어미는 ~구나, ~잖아, ~거든, ~해라.",
    signatures: {
      loading: "자, 눈 떠봐. 이제 보인다.",
      lock: "여기부터는 너만 봐야 하는 얘기야.",
      ending: "기억해. 운은 아는 사람한테 먼저 온다.",
    },
    images: {
      default: "/characters/hyean/default.png",
      focus: "/characters/hyean/focus.png",
      hand: "/characters/hyean/hand.png",
    },
  },
  wolha: {
    id: "wolha",
    name: "월하도령",
    oneLine: "붉은 실이 보이면, 그쪽으로 가.",
    tone: "능청스럽고 달달한 반말.",
    signatures: {
      loading: "실을 따라가 볼까.",
      lock: "여기부터는 둘만의 얘기야.",
      ending: "인연은 아는 사람한테 먼저 온다.",
    },
    images: {
      default: "/characters/wolha/default.png",
      focus: "/characters/wolha/focus.png",
      hand: "/characters/wolha/hand.png",
    },
  },
} as const satisfies Record<string, Character>;

export type CharacterId = keyof typeof CHARACTERS;

export function getCharacter(id: string): Character | undefined {
  return CHARACTERS[id as CharacterId];
}
