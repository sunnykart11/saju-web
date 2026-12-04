/**
 * 아씨 둥근 프로필 이미지(입력 화면 말풍선 등). 이미지를 바꾸려면 이 파일의 경로 하나만 고친다.
 * 후보: a(기본) · b · c — 모두 greet 영상에서 뽑은 얼굴 크롭(256×256). 다른 이미지는 public/ 아래에 넣고 경로만 적는다.
 */
export const PROFILE_CANDIDATES = {
  a: "/characters/hyean/profile-a.jpg",
  b: "/characters/hyean/profile-b.jpg",
  c: "/characters/hyean/profile-c.jpg",
} as const;

export const PROFILE_IMAGE: string = PROFILE_CANDIDATES.a;
