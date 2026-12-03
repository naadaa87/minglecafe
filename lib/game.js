/* ============================================================
   밍글 놀이 규칙 — 등급 · 점수 · 뱃지 · 디저트 카드 · 게시판 · 퀴즈
   서버(functions), 빌드(tools/build.mjs), 화면(site/js/game-data.js 로 복사) 이 함께 씁니다.
   점수 금액·하루 한도·등급 기준 점수·등급 혜택 문구는 관리자 화면에서 바꿀 수 있고,
   바꾼 값은 KV 'cms:game' 에 저장돼 여기 기본값 위에 덮어씁니다.
   ============================================================ */

/* ---------- 등급 ---------- */
export const GRADES = [
  { lv: 1, key: "sugar", name: "슈가", min: 0, color: "#B9A48E", glyph: "🍬", desc: "막 들어온 이웃이에요." },
  { lv: 2, key: "cookie", name: "쿠키", min: 50, color: "#B97A3E", glyph: "🍪", desc: "밍글이 조금 익숙해졌어요." },
  { lv: 3, key: "madeleine", name: "마들렌", min: 200, color: "#D99A2B", glyph: "🐚", desc: "자주 보이는 얼굴이에요." },
  { lv: 4, key: "financier", name: "휘낭시에", min: 500, color: "#E07B22", glyph: "🧈", desc: "동네에서 믿고 보는 이웃이에요." },
  { lv: 5, key: "cake", name: "조각 케이크", min: 1000, color: "#F46A1F", glyph: "🍰", desc: "밍글보드를 함께 꾸려 가는 이웃이에요." },
  { lv: 6, key: "wholecake", name: "홀 케이크", min: 2000, color: "#C2410C", glyph: "🎂", desc: "없으면 허전한 이웃이에요." },
  { lv: 7, key: "patissier", name: "밍글 파티시에", min: 4000, color: "#17263F", glyph: "👑", desc: "명예의 전당에 이름이 올라가요." },
];

/* 등급마다 홈페이지에서 실제로 열리는 기능 (코드에 들어 있는 것만 적습니다) */
export const GRADE_PERKS = {
  1: ["글·댓글·공감", "모임 신청", "출석 체크 · 디저트 뽑기 · 오늘의 퀴즈"],
  2: ["글에 사진 첨부 (한 글에 4장까지)", "투표 글 만들기"],
  3: ["프로필 배경 색 고르기", "동물 아바타 추가"],
  4: ["모임을 열면 검수 없이 바로 공개"],
  5: ["프로필에 대표 뱃지 3개까지 걸기"],
  6: ["닉네임 옆 반짝이는 등급 표시"],
  7: ["랭킹 페이지 명예의 전당에 이름 올리기"],
};

/* ---------- 점수 규칙 ----------
   amount: 한 번에 주는 점수  cap: 하루 최대 횟수(0 = 제한 없음)
   once: 한 사람에게 한 번만   hidden: 규칙 안내에 안 보임 */
export const RULES = {
  signup: { label: "가입 환영", amount: 30, once: true, group: "시작" },
  profile: { label: "프로필 완성 (아바타·한 줄 소개·관심사)", amount: 20, once: true, group: "시작" },
  attend: { label: "출석 체크", amount: 5, cap: 1, group: "매일" },
  streak7: { label: "7일 연속 출석 보너스 (7일마다)", amount: 30, cap: 1, group: "매일" },
  checkin: { label: "매장 방문 도장", amount: 20, cap: 1, group: "매일" },
  draw: { label: "디저트 뽑기 (일반 3 · 레어 8 · 전설 20)", amount: 3, cap: 1, group: "매일" },
  quiz: { label: "오늘의 퀴즈 정답 (틀려도 참여 점수 1)", amount: 5, cap: 1, group: "매일" },
  focus: { label: "집중 타이머 완주 (25분 3 · 50분 6)", amount: 3, cap: 4, group: "매일" },
  post: { label: "글 쓰기 (본문 20자 이상)", amount: 10, cap: 3, group: "커뮤니티" },
  comment: { label: "댓글 쓰기 (5자 이상)", amount: 2, cap: 10, group: "커뮤니티" },
  liked: { label: "내 글·댓글이 공감 받음", amount: 2, cap: 20, group: "커뮤니티" },
  like_give: { label: "공감 누르기", amount: 1, cap: 5, group: "커뮤니티" },
  best_post: { label: "인기글 (공감 10개 달성)", amount: 30, cap: 0, group: "커뮤니티" },
  vote: { label: "투표 참여", amount: 2, cap: 3, group: "커뮤니티" },
  meetup_host: { label: "모임 열기 (공개됐을 때)", amount: 30, cap: 1, group: "모임" },
  meetup_attend: { label: "모임 참석 (호스트가 확인)", amount: 20, cap: 0, group: "모임" },
  badge: { label: "새 뱃지를 받을 때마다 (가입 뱃지 제외)", amount: 10, cap: 0, group: "보너스" },
  admin: { label: "운영팀 지급·차감", amount: 0, cap: 0, hidden: true },
  revoke: { label: "지운 글·댓글 점수 회수", amount: 0, cap: 0, hidden: true },
};

export const DRAW_POINTS = { common: 3, rare: 8, legend: 20 };
export const FOCUS_POINTS = { 25: 3, 50: 6 };
export const QUIZ_WRONG_POINTS = 1;

/* ---------- 뱃지 ----------
   stat: 어떤 기록을 세는지 / n: 몇 번이면 받는지 / special: 운영팀이 직접 주는 뱃지 */
export const BADGES = [
  { id: "welcome", name: "어서 와요", glyph: "🎉", desc: "밍글 회원이 됐어요.", stat: "joined", n: 1, tier: 1, noBonus: true },
  { id: "profile", name: "자기소개 완료", glyph: "🪪", desc: "아바타·한 줄 소개·관심사를 채웠어요.", stat: "profile", n: 1, tier: 1 },
  { id: "early_member", name: "초창기 멤버", glyph: "🌱", desc: "2026년에 밍글 회원이 됐어요.", stat: "joined2026", n: 1, tier: 2, noBonus: true },

  { id: "first_post", name: "첫 글", glyph: "✏️", desc: "밍글보드에 처음 글을 썼어요.", stat: "posts", n: 1, tier: 1 },
  { id: "writer_10", name: "이야기꾼", glyph: "📝", desc: "글 10개를 썼어요.", stat: "posts", n: 10, tier: 2 },
  { id: "writer_50", name: "밍글보드 터줏대감", glyph: "📚", desc: "글 50개를 썼어요.", stat: "posts", n: 50, tier: 3 },
  { id: "first_comment", name: "첫 댓글", glyph: "💬", desc: "처음으로 댓글을 남겼어요.", stat: "comments", n: 1, tier: 1 },
  { id: "commenter_50", name: "다정한 이웃", glyph: "🤝", desc: "댓글 50개를 남겼어요.", stat: "comments", n: 50, tier: 2 },
  { id: "liked_50", name: "공감 부자", glyph: "💛", desc: "글과 댓글로 공감 50개를 받았어요.", stat: "liked", n: 50, tier: 2 },
  { id: "hot_post", name: "인기글 작가", glyph: "🔥", desc: "한 글에 공감 10개를 받았어요.", stat: "bestPost", n: 10, tier: 2 },
  { id: "voter_10", name: "참여왕", glyph: "🗳️", desc: "투표에 10번 참여했어요.", stat: "votes", n: 10, tier: 1 },

  { id: "first_checkin", name: "첫 도장", glyph: "📍", desc: "매장에서 처음 도장을 찍었어요.", stat: "checkins", n: 1, tier: 1 },
  { id: "regular_10", name: "단골", glyph: "☕", desc: "매장 도장 10개를 모았어요.", stat: "checkins", n: 10, tier: 2 },
  { id: "regular_30", name: "찐단골", glyph: "🏠", desc: "매장 도장 30개를 모았어요.", stat: "checkins", n: 30, tier: 3 },
  { id: "regular_100", name: "밍글 상주민", glyph: "🏰", desc: "매장 도장 100개를 모았어요.", stat: "checkins", n: 100, tier: 4 },
  { id: "night_owl", name: "새벽 올빼미", glyph: "🦉", desc: "자정부터 새벽 5시 사이에 도장을 5번 찍었어요.", stat: "night", n: 5, tier: 2 },
  { id: "early_bird", name: "첫차 손님", glyph: "🌅", desc: "새벽 5시부터 8시 사이에 도장을 3번 찍었어요.", stat: "dawn", n: 3, tier: 2 },
  { id: "weekend", name: "주말 단골", glyph: "🧺", desc: "토·일요일에 도장을 8번 찍었어요.", stat: "weekend", n: 8, tier: 2 },

  { id: "streak_7", name: "일주일 개근", glyph: "📅", desc: "7일 연속으로 출석했어요.", stat: "streak", n: 7, tier: 2 },
  { id: "streak_30", name: "한 달 개근", glyph: "🗓️", desc: "30일 연속으로 출석했어요.", stat: "streak", n: 30, tier: 4 },

  { id: "meetup_first", name: "첫 모임", glyph: "🙋", desc: "모임에 처음 참석했어요.", stat: "attended", n: 1, tier: 1 },
  { id: "meetup_10", name: "모임 개근", glyph: "🎖️", desc: "모임에 10번 참석했어요.", stat: "attended", n: 10, tier: 3 },
  { id: "host_first", name: "모임장", glyph: "🎤", desc: "연 모임이 처음 공개됐어요.", stat: "hosted", n: 1, tier: 2 },

  { id: "cards_10", name: "디저트 수집가", glyph: "🃏", desc: "디저트 카드 10종을 모았어요.", stat: "cards", n: 10, tier: 2 },
  { id: "cards_all", name: "디저트 도감 완성", glyph: "🏆", desc: "디저트 카드를 전부 모았어요.", stat: "cards", n: 24, tier: 4 },
  { id: "legend_card", name: "전설을 뽑다", glyph: "🌟", desc: "전설 카드를 처음 뽑았어요.", stat: "legend", n: 1, tier: 3 },
  { id: "quiz_10", name: "밍글 박사", glyph: "🧠", desc: "오늘의 퀴즈를 10번 맞혔어요.", stat: "quiz", n: 10, tier: 2 },
  { id: "focus_20", name: "집중의 달인", glyph: "⏳", desc: "집중 타이머를 20번 끝까지 마쳤어요.", stat: "focus", n: 20, tier: 3 },

  { id: "neighbor_month", name: "이달의 이웃", glyph: "🏅", desc: "한 달 점수 랭킹 상위에 올랐어요.", special: true, tier: 4 },
  { id: "helper", name: "도움왕", glyph: "🛟", desc: "이웃의 질문에 친절하게 답해 줬어요.", special: true, tier: 3 },
  { id: "supporter", name: "밍글 서포터", glyph: "💐", desc: "밍글을 함께 만들어 준 이웃이에요.", special: true, tier: 3 },
  { id: "staff", name: "밍글 운영팀", glyph: "🧁", desc: "밍글을 운영하는 사람이에요.", special: true, tier: 4 },
];
export const BADGE_MAP = Object.fromEntries(BADGES.map((b) => [b.id, b]));

/* 점수 기록에 보이는 짧은 이름 (규칙 설명 대신) */
const LOG_LABELS = {
  signup: "가입 환영", profile: "프로필 완성", attend: "출석 체크", streak7: "7일 연속 출석 보너스",
  checkin: "매장 방문 도장", draw: "디저트 뽑기", quiz: "오늘의 퀴즈", focus: "집중 타이머 완주",
  post: "글 쓰기", comment: "댓글 쓰기", liked: "공감 받음", like_give: "공감 누르기", best_post: "인기글 보너스",
  vote: "투표 참여", meetup_host: "모임 열기", meetup_attend: "모임 참석", badge: "뱃지 보너스",
  admin: "운영팀 조정", revoke: "점수 회수 (글·댓글 삭제)",
};
export function logLabel(kind, ref) {
  const base = LOG_LABELS[kind] || kind;
  if (kind === "badge" && ref && BADGE_MAP[ref]) return `${base} · ${BADGE_MAP[ref].name}`;
  return base;
}

/* ---------- 디저트 카드 (뽑기·도감) ----------
   게임 속 카드예요. 매장에서 파는 메뉴와 같지 않을 수 있습니다. */
export const CARDS = [
  { id: "americano", name: "아메리카노", glyph: "☕", rarity: "common", line: "밤샘의 기본값." },
  { id: "latte", name: "카페라떼", glyph: "🥛", rarity: "common", line: "우유 거품만큼 부드러운 하루." },
  { id: "vanilla", name: "바닐라라떼", glyph: "🍦", rarity: "common", line: "달달함이 필요한 오후 담당." },
  { id: "matcha", name: "말차라떼", glyph: "🍵", rarity: "common", line: "쌉싸름하고 차분하게." },
  { id: "milktea", name: "밀크티", glyph: "🧋", rarity: "common", line: "한 모금이면 기분이 풀려요." },
  { id: "lemonade", name: "레몬에이드", glyph: "🍋", rarity: "common", line: "졸릴 땐 새콤하게." },
  { id: "hotchoco", name: "핫초코", glyph: "🍫", rarity: "common", line: "추운 날 손난로." },
  { id: "cookie", name: "초코칩 쿠키", glyph: "🍪", rarity: "common", line: "하나만 먹으려 했는데." },
  { id: "madeleine", name: "레몬 마들렌", glyph: "🐚", rarity: "common", line: "조개 모양 행운." },
  { id: "financier", name: "버터 휘낭시에", glyph: "🧈", rarity: "common", line: "작은 금괴, 고소한 맛." },
  { id: "croissant", name: "크루아상", glyph: "🥐", rarity: "common", line: "부스러기는 사랑입니다." },
  { id: "pudding", name: "커스터드 푸딩", glyph: "🍮", rarity: "common", line: "흔들려도 무너지지 않아요." },
  { id: "donut", name: "글레이즈 도넛", glyph: "🍩", rarity: "common", line: "가운데가 비어도 괜찮아." },
  { id: "waffle", name: "버터 와플", glyph: "🧇", rarity: "common", line: "칸칸이 채우는 하루." },
  { id: "strawberry", name: "딸기 조각 케이크", glyph: "🍰", rarity: "rare", line: "생크림 위의 빨간 점 하나." },
  { id: "basque", name: "바스크 치즈케이크", glyph: "🧀", rarity: "rare", line: "겉은 탄 듯, 속은 촉촉." },
  { id: "tiramisu", name: "티라미수", glyph: "🪄", rarity: "rare", line: "나를 끌어올려 줘." },
  { id: "montblanc", name: "몽블랑", glyph: "🌰", rarity: "rare", line: "밤 크림으로 쌓은 산." },
  { id: "tart", name: "레몬 타르트", glyph: "🥧", rarity: "rare", line: "바삭함과 새콤함의 균형." },
  { id: "einspanner", name: "아인슈페너", glyph: "☁️", rarity: "rare", line: "크림 구름 아래 커피." },
  { id: "macaron", name: "마카롱 세트", glyph: "🍡", rarity: "rare", line: "골라 먹는 재미." },
  { id: "dawn_financier", name: "새벽 3시의 휘낭시에", glyph: "🌙", rarity: "legend", line: "모두 잠든 시간, 가장 고소한 한 입." },
  { id: "first_train", name: "첫차 라떼", glyph: "🚇", rarity: "legend", line: "건대입구역 첫차를 기다리며 마시는 한 잔." },
  { id: "mingle_cake", name: "밍글 스페셜 홀케이크", glyph: "✨", rarity: "legend", line: "같이 먹으면 두 배로 맛있는 케이크." },
];
export const CARD_MAP = Object.fromEntries(CARDS.map((c) => [c.id, c]));
export const RARITY = {
  common: { name: "일반", weight: 70 },
  rare: { name: "레어", weight: 25 },
  legend: { name: "전설", weight: 5 },
};

/* 디저트 뽑기와 함께 나오는 오늘의 한마디 */
export const FORTUNES = [
  "생각보다 일이 빨리 끝나는 날이에요. 남는 시간엔 단 거 하나 드세요.",
  "오늘은 먼저 질문하는 쪽이 많이 얻어 가요.",
  "미뤄 둔 연락 하나를 보내기 좋은 날이에요.",
  "계획표의 첫 줄만 해내도 오늘은 성공입니다.",
  "창가 자리에 운이 따르는 날이에요.",
  "작은 친절이 생각보다 크게 돌아와요.",
  "평소 안 고르던 메뉴가 의외로 마음에 들 거예요.",
  "지금 하는 고민, 내일 아침이면 반쯤 줄어 있을 거예요.",
  "누군가 당신 덕분에 웃게 되는 날이에요.",
  "가장 어려운 일을 처음 25분 안에 끝내 보세요.",
  "오늘 정리한 책상이 내일의 나를 살립니다.",
  "물 한 잔 먼저, 커피는 그다음에요.",
  "오늘은 말하는 것보다 듣는 쪽이 이득이에요.",
  "한 정거장 먼저 내려서 걸어 보세요. 좋은 생각이 따라와요.",
  "끝내지 못한 일보다 시작한 일을 세어 보는 날이에요.",
  "오래 연락 못 한 사람에게서 소식이 올지도 몰라요.",
  "실수 하나쯤은 웃고 넘어가도 되는 하루예요.",
  "오늘은 평소보다 30분만 일찍 자 보세요. 내일이 가벼워져요.",
  "칭찬을 아끼지 않으면 그만큼 돌아와요.",
  "생각보다 많은 사람이 당신 편이에요.",
  "달콤한 건 나누면 두 배가 돼요.",
  "새벽에 떠오른 아이디어는 꼭 적어 두세요. 아침엔 사라져요.",
  "오늘은 '괜찮아요'보다 '좋아요'를 더 많이 말해 보세요.",
  "급할수록 천천히 마시면 됩니다. 커피도, 하루도요.",
  "생각만 하던 걸 오늘 딱 10분만 해 보세요.",
  "오늘 만나는 사람에게 이름을 한 번 더 불러 주세요.",
  "가방은 가볍게, 마음은 더 가볍게.",
  "오늘의 행운은 두 번째로 고른 선택지에 있어요.",
];

/* ---------- 게시판 ---------- */
export const BOARDS = [
  { key: "notice", name: "공지", desc: "밍글 운영팀이 올리는 소식이에요.", adminOnly: true },
  { key: "free", name: "동네 이야기", desc: "화양동·건대 근처에서 사는 이야기를 나눠요." },
  { key: "ask", name: "질문·도움", desc: "동네 정보든 매장 이용이든 편하게 물어보세요." },
  { key: "review", name: "추천·후기", desc: "맛집, 공부 자리, 다녀온 곳을 추천해 주세요." },
  { key: "study", name: "공부 인증", desc: "오늘 한 공부·작업을 짧게 남겨요. 꾸준함이 쌓여요." },
  { key: "dessert", name: "디저트 수다", desc: "먹어 본 디저트, 밍글에 들어왔으면 하는 메뉴." },
  { key: "together", name: "같이 해요", desc: "스터디·운동·밥 친구를 찾아요. 정식 모임은 모임 탭에서 여세요." },
  { key: "share", name: "나눔·교환", desc: "안 쓰는 물건을 나누거나 바꿔요. 돈이 오가는 거래는 안 돼요." },
  { key: "lost", name: "분실·습득", desc: "잃어버렸거나 주운 물건을 알려 주세요. 전달은 운영팀이 도와드려요." },
  { key: "global", name: "Global", desc: "English welcome · 외국인 이웃과 언어교환 이야기." },
];
export const BOARD_MAP = Object.fromEntries(BOARDS.map((b) => [b.key, b]));

/* ---------- 아바타 ---------- */
export const AVATARS = ["🍰", "🧁", "🍩", "🍪", "🍮", "🥐", "🧇", "🍦", "🍫", "🍵", "🧋", "☕", "🍋", "🍓", "🌙", "⭐"];
export const AVATARS_PLUS = ["🦉", "🐱", "🐶", "🐻", "🐰", "🦊", "🐼", "🐧"]; // 마들렌(Lv.3)부터
export const COLORS = ["#FFF1E6", "#FDE7D9", "#FCEFC7", "#E8F3E8", "#E4EEF9", "#EEE8F8", "#F9E6EF", "#EDEFF3"]; // 마들렌(Lv.3)부터

/* ---------- 오늘의 퀴즈 기본 문제 ----------
   a: 정답 번호(0부터)  link: 답이 적힌 페이지 */
export const QUIZ = [
  { q: "밍글 건대화양점은 하루에 몇 시간 열려 있을까요?", o: ["12시간", "18시간", "24시간", "주말에만 24시간"], a: 2, e: "밍글 건대화양점은 24시간, 연중무휴로 열려 있어요.", link: "/store" },
  { q: "밍글 키오스크에서 쓸 수 없는 결제 수단은?", o: ["신용카드", "체크카드", "간편결제", "현금"], a: 3, e: "카드와 간편결제만 받고 현금은 받지 않아요.", link: "/guide/how-to-use-unmanned-cafe" },
  { q: "밍글패스 도장을 몇 개 모으면 음료 한 잔을 드릴까요?", o: ["5개", "8개", "10개", "12개"], a: 2, e: "도장 10개를 모으면 음료 한 잔을 드려요.", link: "/pass" },
  { q: "밍글패스 도장은 하루에 몇 번 찍을 수 있을까요?", o: ["한 번", "두 번", "세 번", "제한 없음"], a: 0, e: "도장은 하루에 한 번만 적립돼요.", link: "/pass" },
  { q: "밍글보드 글에 올릴 수 없는 것은?", o: ["동네 소식", "분실물 정보", "전화번호·카톡 아이디", "스터디 모집"], a: 2, e: "안전을 위해 개인 연락처는 글과 댓글에 올릴 수 없어요.", link: "/legal/community" },
  { q: "'모각작'은 무슨 뜻일까요?", o: ["모여서 각자 작업", "모두 각자 작곡", "모임 각본 작성", "모닝 각성 작전"], a: 0, e: "모여서 각자 작업한다는 뜻이에요. 공부면 모각공이라고도 해요.", link: "/glossary#mogakjak" },
  { q: "'카공'은 무슨 뜻일까요?", o: ["카페에서 공부", "카드 공유", "카페 공사", "카톡 공지"], a: 0, e: "카페에서 공부한다는 말이에요.", link: "/glossary#kagong" },
  { q: "밍글 건대화양점의 도로명 주소는?", o: ["능동로13길 39", "아차산로 200", "광나루로 10", "동일로 5"], a: 0, e: "서울 광진구 능동로13길 39 (화양동 10-1)이에요.", link: "/store" },
  { q: "밍글 건대화양점은 어느 역 근처에 있을까요?", o: ["건대입구역", "강남역", "홍대입구역", "잠실역"], a: 0, e: "지하철 2·7호선 건대입구역 근처, 화양동에 있어요.", link: "/store" },
  { q: "밍글 등급에서 '쿠키' 바로 다음 등급은?", o: ["슈가", "마들렌", "휘낭시에", "홀 케이크"], a: 1, e: "슈가 → 쿠키 → 마들렌 → 휘낭시에 → 조각 케이크 → 홀 케이크 → 밍글 파티시에 순서예요.", link: "/levels" },
  { q: "무인카페와 스터디카페의 차이로 맞는 것은?", o: ["무인카페는 시간권을 산다", "스터디카페는 음료값만 낸다", "무인카페는 음료·디저트 값을 내고 빈자리에 앉는다", "둘은 같은 말이다"], a: 2, e: "무인카페는 음료와 디저트 값을, 스터디카페는 시간권을 결제하는 곳이에요.", link: "/guide/unmanned-cafe-vs-study-cafe" },
  { q: "밍글 건대화양점의 크기는 대략 얼마일까요?", o: ["약 10평", "약 30평", "약 60평", "약 100평"], a: 1, e: "약 30평 공간에 창가 콘센트 자리, 테이블, 소파석이 있어요.", link: "/about" },
  { q: "밍글에 문의할 때 가장 빠른 방법은?", o: ["전화", "카카오톡 채널", "팩스", "우편"], a: 1, e: "무인 매장이라 전화 대신 카카오톡 채널로 문의를 받아요.", link: "/faq" },
  { q: "밍글 회원가입은 만 몇 세부터 할 수 있을까요?", o: ["만 14세", "만 17세", "만 19세", "나이 제한 없음"], a: 2, e: "커뮤니티 안전을 위해 만 19세 이상만 가입할 수 있어요.", link: "/account/signup" },
  { q: "밍글패스 도장은 어떻게 적립할까요?", o: ["매장 QR을 찍어서", "영수증 사진을 올려서", "친구를 추천해서", "아무 데서나 버튼을 눌러서"], a: 0, e: "매장 안의 QR을 찍었을 때만 적립돼요.", link: "/pass" },
  { q: "'샵인샵'은 어떤 방식일까요?", o: ["기존 매장 안에 다른 매장을 더하는 방식", "온라인 쇼핑몰", "두 가게를 합치는 것", "하루짜리 팝업 행사"], a: 0, e: "운영 중인 매장의 남는 구역에 다른 매장을 더하는 방식이에요.", link: "/glossary#shop-in-shop" },
  { q: "디저트 뽑기는 하루에 몇 번 할 수 있을까요?", o: ["한 번", "세 번", "다섯 번", "제한 없음"], a: 0, e: "하루에 한 번, 자정(한국 시간)이 지나면 다시 뽑을 수 있어요.", link: "/play" },
  { q: "밍글에서 이용 시간 제한은 어떻게 될까요?", o: ["제한 없음", "2시간", "3시간", "4시간"], a: 0, e: "이용 시간 제한이 없어요. 나갈 때 자리만 정리해 주세요.", link: "/about" },
  { q: "밍글 창업 모델 중 15~20평 픽업형은?", o: ["STANDARD", "COMPACT", "AMENITY", "SHOP-IN-SHOP"], a: 1, e: "COMPACT는 역세권·원룸 밀집 지역에 맞는 15~20평 픽업형이에요.", link: "/startup" },
  { q: "밍글보드에서 매장에 두고 간 물건을 찾을 때 쓰는 게시판은?", o: ["동네 이야기", "분실·습득", "디저트 수다", "공부 인증"], a: 1, e: "분실·습득 게시판에 남기면 운영팀이 전달을 도와드려요.", link: "/community#board" },
  { q: "'휘낭시에'는 어떤 디저트일까요?", o: ["조개 모양 스펀지 과자", "버터와 아몬드 가루로 굽는 작은 구움과자", "얼린 크림 디저트", "튀긴 도넛"], a: 1, e: "휘낭시에는 버터와 아몬드 가루로 굽는 작은 구움과자예요. 조개 모양은 마들렌이에요.", link: "/glossary#financier" },
  { q: "처음 여는 모임은 어떻게 공개될까요? (휘낭시에 등급 아래)", o: ["바로 공개", "운영자가 확인한 뒤 공개", "유료 결제 후 공개", "매장에서만 공개"], a: 1, e: "처음 여는 모임은 운영자가 한 번 확인한 뒤 공개돼요. 휘낭시에 등급부터는 바로 공개돼요.", link: "/community#meetups" },
];

/* ---------- 기본값 + 관리자 설정 합치기 ---------- */
export function mergeGame(over = {}) {
  const o = over || {};
  const rules = {};
  for (const [k, r] of Object.entries(RULES)) {
    const x = (o.rules && o.rules[k]) || {};
    rules[k] = {
      ...r,
      amount: Number.isFinite(Number(x.amount)) && x.amount !== "" ? clampInt(x.amount, 0, 1000) : r.amount,
      cap: Number.isFinite(Number(x.cap)) && x.cap !== "" ? clampInt(x.cap, 0, 100) : r.cap || 0,
      off: !!x.off,
    };
  }
  const grades = GRADES.map((g, i) => {
    const x = (o.grades && o.grades[g.lv]) || {};
    const min = i === 0 ? 0 : Number.isFinite(Number(x.min)) && x.min !== "" ? clampInt(x.min, 1, 1e7) : g.min;
    return { ...g, min, perkText: String(x.perkText || "").slice(0, 120) };
  });
  // 기준 점수가 앞 등급보다 작아지지 않게
  for (let i = 1; i < grades.length; i++) if (grades[i].min <= grades[i - 1].min) grades[i].min = grades[i - 1].min + 1;
  const draw = { ...DRAW_POINTS, ...((o.draw && typeof o.draw === "object") ? pickNums(o.draw, ["common", "rare", "legend"]) : {}) };
  return {
    rules,
    grades,
    draw,
    banned: Array.isArray(o.banned) ? o.banned.map((w) => String(w).trim()).filter(Boolean).slice(0, 200) : [],
    updatedAt: o.updatedAt || null,
  };
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v));
  return Math.max(lo, Math.min(hi, n));
}
function pickNums(obj, keys) {
  const out = {};
  for (const k of keys) if (Number.isFinite(Number(obj[k])) && obj[k] !== "") out[k] = clampInt(obj[k], 0, 1000);
  return out;
}

/** 점수로 등급 찾기 */
export function gradeOf(points, grades = GRADES) {
  let g = grades[0];
  for (const x of grades) if ((points || 0) >= x.min) g = x;
  return g;
}

/** 다음 등급까지 */
export function progressOf(points, grades = GRADES) {
  const g = gradeOf(points, grades);
  const next = grades.find((x) => x.lv === g.lv + 1) || null;
  if (!next) return { grade: g, next: null, need: 0, pct: 100 };
  const span = next.min - g.min;
  const done = Math.max(0, (points || 0) - g.min);
  return { grade: g, next, need: Math.max(0, next.min - (points || 0)), pct: Math.min(100, Math.round((done / span) * 100)) };
}

/** 화면에 보낼 놀이 규칙 (빌드·API 공용) */
export function publicGame(cfg = mergeGame()) {
  return {
    grades: cfg.grades.map(({ lv, key, name, min, color, glyph, desc, perkText }) => ({ lv, key, name, min, color, glyph, desc, perks: GRADE_PERKS[lv] || [], perkText: perkText || "" })),
    rules: Object.entries(cfg.rules).filter(([, r]) => !r.hidden && !r.off).map(([key, r]) => ({ key, label: r.label, amount: r.amount, cap: r.cap || 0, once: !!r.once, group: r.group })),
    draw: cfg.draw,
    badges: BADGES.map(({ id, name, glyph, desc, tier, special, n, stat }) => ({ id, name, glyph, desc, tier, special: !!special, n: n || 0, stat: stat || "" })),
    cards: CARDS,
    rarity: Object.fromEntries(Object.entries(RARITY).map(([k, v]) => [k, v.name])),
    boards: BOARDS,
    avatars: AVATARS,
    avatarsPlus: AVATARS_PLUS,
    colors: COLORS,
  };
}
