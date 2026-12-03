/* ============================================================
   커뮤니티 · 놀이터 페이지 만들기 (tools/build.mjs 가 부릅니다)
   - /play 밍글 놀이터  - /rank 밍글 랭킹  - /levels 등급·점수·뱃지 안내
   - /profile 회원 프로필  - /board/write 글쓰기  - /account/welcome 소셜 첫 가입
   - /_tpl/board.html 글 화면 틀  - /js/game-data.js 화면용 놀이 규칙
   ============================================================ */
import { GRADES, GRADE_PERKS, RULES, BADGES, CARDS, RARITY, DRAW_POINTS, FOCUS_POINTS, publicGame, mergeGame } from "../lib/game.js";

export function communityPages(h) {
  const { shell, headCommon, crumbsHtml, ld, breadcrumb, esc, ORIGIN, faqLd, faqHtml } = h;
  const out = [];
  const GAME_JS = ["/js/game-data.js", "/js/play.js"];

  /* ---------- 화면용 놀이 규칙 ---------- */
  out.push(["js/game-data.js", `/* 자동 생성 — 원본은 lib/game.js 입니다. 여기서 고치지 마세요. */\nwindow.MINGLE_GAME = ${JSON.stringify(publicGame(mergeGame()))};\n`]);

  /* ---------- 글 화면 틀 (functions/board 가 채웁니다) ---------- */
  const tplHead = `<!doctype html>
<html lang="ko">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <!--HEAD-->
  <meta name="theme-color" content="#FFFFFF">
  <link rel="icon" type="image/png" sizes="32x32" href="/img/favicon-32.png">
  <link rel="apple-touch-icon" href="/img/apple-touch-icon.png">
  <link rel="manifest" href="/site.webmanifest">
  <link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/orioncactus/pretendard@v1.3.9/dist/web/variable/pretendardvariable-dynamic-subset.min.css">
  <link rel="stylesheet" href="/css/main.css?v=${h.VER}">
</head>`;
  out.push(["_tpl/board.html", shell({ head: tplHead, active: "community", tab: "community", main: "<!--MAIN-->", scripts: ["/js/game-data.js", "/js/community.js"] })]);

  /* ---------- 글쓰기 ---------- */
  out.push(["board/write.html", shell({
    head: headCommon({ title: "글쓰기 | 밍글보드", description: "밍글보드에 동네 이야기, 질문, 공부 인증, 디저트 수다를 남겨 보세요.", canonical: "/board/write", robots: "noindex, follow" }),
    active: "community", tab: "community", scripts: ["/js/game-data.js", "/js/community.js"],
    main: `
<section class="section" style="padding-top:28px">
  <div class="wrap bw-wrap" data-bwrite>
    ${crumbsHtml([["홈", "/"], ["커뮤니티", "/community"], ["글쓰기", "/board/write"]])}
    <h1 data-bw-title style="font-size:1.6rem">밍글보드 글쓰기</h1>
    <div class="card" data-bw-guest hidden>
      <h2 style="font-size:1.15rem">글은 회원만 쓸 수 있어요</h2>
      <p>가입은 1분이면 끝나요. 카카오나 구글 계정으로도 바로 시작할 수 있어요.</p>
      <div class="chip-row"><a class="btn btn--primary" data-bw-login href="/account/login">로그인</a><a class="btn btn--ghost" href="/account/signup">회원가입</a></div>
    </div>
    <p data-bw-msg hidden></p>
    <form class="form card bw-form" novalidate>
      <label for="bw-board">게시판</label>
      <select id="bw-board" required></select>
      <p class="field-hint" data-bw-board-hint></p>

      <label for="bw-title" style="display:block;margin-top:16px">제목</label>
      <input id="bw-title" type="text" maxlength="60" required placeholder="한눈에 알 수 있게 적어 주세요">

      <label for="bw-body" style="display:block;margin-top:16px">내용</label>
      <textarea id="bw-body" rows="10" maxlength="3000" required placeholder="예: 이번 주 토요일 오전, 밍글 창가 자리에서 토익 스터디 같이 하실 분 계신가요? 두 시간 정도 생각하고 있어요."></textarea>
      <p class="field-hint"><span data-bw-count>0 / 3000</span> · 20자 이상이면 글쓰기 점수 10점(하루 3번까지)</p>

      <div class="bw-media" data-bw-media hidden>
        <p class="bw-label">사진 <span class="small">한 글에 4장까지 · 자동으로 줄여서 올려요</span></p>
        <div class="bw-imgs" data-bw-images>
          <label class="bw-add" for="bw-file"><span aria-hidden="true">＋</span> 사진 고르기</label>
          <input id="bw-file" type="file" accept="image/jpeg,image/png,image/webp" multiple hidden>
        </div>
        <div data-bw-poll-wrap>
          <label class="check"><input type="checkbox" id="bw-poll-on"> 투표 붙이기 (항목 2~5개)</label>
          <div class="bw-poll" data-bw-poll hidden>
            <div class="bw-poll__list" data-bw-poll-list></div>
            <button class="btn btn--ghost btn--sm" type="button" data-bw-poll-add>항목 추가</button>
          </div>
        </div>
      </div>
      <p class="notice notice--gray" data-bw-media-locked hidden>사진 첨부와 투표 만들기는 <b>쿠키 등급(Lv.2, 50점)</b>부터 할 수 있어요. 출석 체크와 디저트 뽑기로 금방 올라가요. <a href="/levels">등급 안내</a></p>

      <div class="notice" style="margin-top:16px">
        <b>올리기 전에</b> · 전화번호·카톡 아이디·SNS 계정은 올릴 수 없어요. 광고는 제목 앞에 [광고]를 붙여 주세요. 영업·투자·데이트 목적의 글은 내려가요. <a href="/legal/community">커뮤니티 가이드</a>
      </div>
      <button class="btn btn--primary" type="submit" style="margin-top:18px;width:100%">올리기</button>
    </form>
  </div>
</section>`,
  })]);

  /* ---------- 놀이터 ---------- */
  out.push(["play.html", shell({
    head: headCommon({
      title: "밍글 놀이터 | 출석 체크 · 디저트 뽑기 · 오늘의 퀴즈",
      description: "밍글 회원이라면 매일 들러 보세요. 출석 체크, 하루 한 장 디저트 카드 뽑기와 도감, 오늘의 퀴즈, 25분 집중 타이머로 밍글 점수를 모으고 등급을 올릴 수 있어요.",
      canonical: "/play", image: "showcase",
      extra: "  " + ld(breadcrumb([["홈", "/"], ["밍글 놀이터", "/play"]])) + "\n",
    }),
    active: "play", tab: null, scripts: GAME_JS,
    main: `
<section class="page-head page-head--play">
  <div class="wrap">
    ${crumbsHtml([["홈", "/"], ["밍글 놀이터", "/play"]])}
    <h1><span class="h1-kicker">출석 체크 · 디저트 뽑기 · 오늘의 퀴즈</span>밍글 놀이터</h1>
    <p class="lead">하루에 몇 분이면 충분해요. 출석하고, 카드 한 장 뽑고, 퀴즈 하나 풀면 점수가 쌓이고 등급이 올라가요.</p>
  </div>
</section>
<section class="section" style="padding-top:12px" data-play>
  <div class="wrap play-grid">
    <div class="pbox pbox--me" data-play-me aria-live="polite"><p class="small">불러오는 중…</p></div>
    <div class="pbox" id="attend"><h2>출석 체크</h2><div data-play-attend></div></div>
    <div class="pbox pbox--draw" id="draw"><h2>오늘의 디저트 뽑기</h2><div data-play-draw class="draw"></div></div>
    <div class="pbox" id="quiz"><h2>오늘의 퀴즈</h2><div data-play-quiz><p class="small">불러오는 중…</p></div></div>
    <div class="pbox" id="focus"><h2>집중 타이머</h2><div data-play-focus></div></div>
    <div class="pbox" id="polls"><h2>진행 중인 투표</h2><div data-play-polls><p class="small">불러오는 중…</p></div></div>
    <div class="pbox pbox--wide" id="book"><h2>디저트 도감</h2><div data-play-book></div><p class="small" style="margin-top:10px">카드는 놀이용이에요. 카드 속 디저트가 매장 메뉴와 같지 않을 수 있어요.</p></div>
  </div>
</section>
<section class="section section--beige">
  <div class="wrap two-col">
    <div>
      <span class="eyebrow">등급 · 뱃지</span>
      <h2>점수가 쌓이면 열리는 것들</h2>
      <p>쿠키 등급부터 글에 사진과 투표를 붙일 수 있고, 휘낭시에 등급부터는 여는 모임이 바로 공개돼요. 뱃지는 ${BADGES.length}개가 있어요.</p>
      <div class="chip-row"><a class="btn btn--primary" href="/levels">등급·점수 안내</a><a class="btn btn--ghost" href="/rank">랭킹 보기</a></div>
    </div>
    <div>
      <span class="eyebrow">밍글보드</span>
      <h2>이웃과 이야기하면 점수가 더 빨리 쌓여요</h2>
      <p>글 하나에 10점, 댓글 하나에 2점, 내 글이 공감을 받으면 2점씩. 공부 인증 게시판에 오늘 한 공부를 남겨 보세요.</p>
      <a class="btn btn--ghost" href="/community#board">밍글보드 가기</a>
    </div>
  </div>
</section>`,
  })]);

  /* ---------- 랭킹 ---------- */
  out.push(["rank.html", shell({
    head: headCommon({
      title: "밍글 랭킹 | 이번 주·이번 달 점수, 매장 방문, 글, 공감 순위",
      description: "밍글 회원들의 이번 주·이번 달·전체 점수 랭킹과 매장 방문, 글쓰기, 받은 공감 순위예요. 밍글 파티시에 등급에 오른 이웃은 명예의 전당에 이름이 올라가요.",
      canonical: "/rank", image: "interior-wide",
      extra: "  " + ld(breadcrumb([["홈", "/"], ["커뮤니티", "/community"], ["밍글 랭킹", "/rank"]])) + "\n",
    }),
    active: "play", tab: null, scripts: GAME_JS,
    main: `
<section class="page-head">
  <div class="wrap">
    ${crumbsHtml([["홈", "/"], ["커뮤니티", "/community"], ["밍글 랭킹", "/rank"]])}
    <h1><span class="h1-kicker">이번 주 · 이번 달 · 명예의 전당</span>밍글 랭킹</h1>
    <p class="lead">매주 월요일, 매달 1일에 새로 시작해요. 랭킹에 이름을 싣고 싶지 않다면 마이 밍글 설정에서 숨길 수 있어요.</p>
  </div>
</section>
<section class="section" style="padding-top:8px" data-rank>
  <div class="wrap" style="max-width:880px">
    <div class="tabs" role="tablist">
      <button role="tab" data-rk-period="week">이번 주</button>
      <button role="tab" data-rk-period="month">이번 달</button>
      <button role="tab" data-rk-period="all">전체</button>
    </div>
    <div class="chip-row" style="margin:14px 0 6px" role="group" aria-label="부문">
      <button class="chip" data-rk-kind="points">밍글 점수</button>
      <button class="chip" data-rk-kind="checkin">매장 방문</button>
      <button class="chip" data-rk-kind="post">글 쓰기</button>
      <button class="chip" data-rk-kind="liked">받은 공감</button>
    </div>
    <p class="small" data-rk-range></p>
    <p class="rank-me" data-rk-me></p>
    <div data-rk-list aria-live="polite"></div>
    <div class="pbox" style="margin-top:28px">
      <h2>명예의 전당</h2>
      <p class="small">밍글 파티시에(Lv.7) 등급에 오른 이웃이에요.</p>
      <div data-rk-hall></div>
    </div>
    <p class="small" style="margin-top:18px">여러 계정이나 공감 품앗이처럼 정상적이지 않은 방법으로 모은 점수는 랭킹에서 빠지고 회수될 수 있어요. 매달 점수 상위 이웃 중 운영팀이 ‘이달의 이웃’을 뽑아 뱃지를 드려요.</p>
  </div>
</section>`,
  })]);

  /* ---------- 회원 프로필 ---------- */
  out.push(["profile.html", shell({
    head: headCommon({ title: "회원 프로필 | 밍글", description: "밍글 회원의 등급, 뱃지, 최근 쓴 글을 볼 수 있어요.", canonical: "/profile", robots: "noindex, follow" }),
    active: "community", tab: "community", scripts: GAME_JS,
    main: `
<section class="section" style="padding-top:28px">
  <div class="wrap" style="max-width:880px" data-profile><p class="small">불러오는 중…</p></div>
</section>`,
  })]);

  /* ---------- 소셜 첫 가입 ---------- */
  out.push(["account/welcome.html", shell({
    head: headCommon({ title: "가입 마무리 | 밍글", description: "카카오·구글로 밍글을 시작할 때 닉네임과 약관을 확인하는 화면이에요.", canonical: "/account/welcome", robots: "noindex, nofollow" }),
    active: null, tab: "pass", scripts: ["/js/game-data.js", "/js/account.js"],
    main: `
<section class="section">
  <div class="wrap auth-wrap">
    <div style="text-align:center;margin-bottom:24px">
      <span class="eyebrow" style="justify-content:center">거의 다 됐어요</span>
      <h1 style="font-size:1.6rem"><span data-welcome-provider>소셜</span> 계정으로 밍글 시작하기</h1>
      <p class="small">밍글에서 쓸 닉네임만 정해 주세요. 이름, 생년월일, 전화번호는 받지 않아요.</p>
    </div>
    <div class="card">
      <div data-auth-msg style="margin-bottom:14px" hidden></div>
      <p class="small" data-welcome-retry hidden><a href="/account/login">로그인 화면으로 가기</a></p>
      <form class="form" data-welcome-form>
        <label for="wc-nick">닉네임</label>
        <input id="wc-nick" name="nickname" type="text" maxlength="12" autocomplete="nickname" required>
        <p class="field-hint" data-nick-hint>게시판과 모임에 이 이름으로 나와요. 2~12자.</p>
        <p class="field-hint" data-welcome-email hidden></p>
        <p class="bw-label" style="margin-top:16px">관심사 <span class="small">(선택 · 비슷한 이웃과 모임을 찾을 때 써요)</span></p>
        <div class="chip-row" data-interests></div>
        <label for="wc-lang" style="display:block;margin-top:14px">주로 쓰는 언어</label>
        <select id="wc-lang" name="lang"><option value="ko">한국어</option><option value="en">English</option></select>
        <label class="check" style="margin-top:20px"><input type="checkbox" name="adult" required> <span>만 19세 이상이에요. (필수)</span></label>
        <label class="check"><input type="checkbox" name="agree" required> <span><a href="/legal/terms" target="_blank">이용약관</a>과 <a href="/legal/privacy" target="_blank">개인정보처리방침</a>에 동의합니다. (필수)</span></label>
        <label class="check"><input type="checkbox" name="marketing"> <span>새 모임과 신메뉴 소식을 받을게요. (선택)</span></label>
        <button class="btn btn--primary" type="submit" style="margin-top:22px;width:100%">가입 마치기</button>
      </form>
    </div>
  </div>
</section>`,
  })]);

  /* ---------- 등급 · 점수 · 뱃지 안내 ---------- */
  const groups = {};
  for (const [key, r] of Object.entries(RULES)) {
    if (r.hidden) continue;
    (groups[r.group] = groups[r.group] || []).push([key, r]);
  }
  const amountText = (key, r) => key === "draw" ? `${DRAW_POINTS.common}~${DRAW_POINTS.legend}` : key === "focus" ? `${FOCUS_POINTS[25]}·${FOCUS_POINTS[50]}` : String(r.amount);
  const capText = (r) => r.cap ? `하루 ${r.cap}번` : r.once ? "한 번" : "";
  const faqItems = [
    { q: "밍글 점수로 음료나 상품을 받을 수 있나요?", a: "밍글 점수는 등급과 랭킹을 위한 활동 점수예요. 현금이나 상품으로 바꾸거나 다른 회원에게 넘길 수 없어요. 매장에서 음료를 받는 건 매장 방문 도장(밍글패스) 10개를 모았을 때예요." },
    { q: "등급은 어떻게 올라가나요?", a: "모은 점수가 등급 기준을 넘으면 바로 올라가요. 출석 체크, 디저트 뽑기, 오늘의 퀴즈, 매장 방문 도장, 글·댓글, 모임 참석으로 점수를 모을 수 있어요." },
    { q: "글을 지우면 점수는 어떻게 되나요?", a: "그 글이나 댓글로 받은 점수는 함께 돌려받아요. 운영 정책에 따라 가려지거나 지워진 글도 마찬가지예요." },
    { q: "점수를 부정하게 모으면 어떻게 되나요?", a: "같은 내용 반복, 여러 계정, 서로 공감 눌러 주기처럼 정상적이지 않은 방법으로 모은 점수는 회수하고, 반복되면 커뮤니티 활동을 제한할 수 있어요." },
    { q: "랭킹에 이름이 나오지 않게 할 수 있나요?", a: "마이 밍글 → 설정에서 ‘랭킹에 이름 숨기기’를 켜면 랭킹과 명예의 전당에 나오지 않아요. 점수와 등급은 그대로 쌓여요." },
    { q: "점수 규칙은 바뀔 수 있나요?", a: "운영하면서 점수와 등급 기준을 조정할 수 있어요. 이 페이지에는 늘 지금 적용 중인 값이 보이고, 크게 바뀔 때는 밍글보드 공지로 먼저 알려 드려요." },
  ];
  out.push(["levels.html", shell({
    head: headCommon({
      title: "밍글 등급·점수·뱃지 안내 | 슈가부터 밍글 파티시에까지",
      description: `밍글 회원 등급 7단계와 등급마다 열리는 기능, 점수 받는 방법, 뱃지 ${BADGES.length}개, 디저트 카드 ${CARDS.length}종을 정리했어요. 출석·뽑기·퀴즈·매장 방문·글쓰기로 점수를 모아 보세요.`,
      canonical: "/levels", image: "brand-set",
      extra: "  " + ld(faqLd(faqItems, { "@id": ORIGIN + "/levels#faq", inLanguage: "ko-KR" })) + "\n  " + ld(breadcrumb([["홈", "/"], ["커뮤니티", "/community"], ["등급·점수·뱃지 안내", "/levels"]])) + "\n",
    }),
    active: "play", tab: null, scripts: GAME_JS,
    main: `
<section class="page-head">
  <div class="wrap">
    ${crumbsHtml([["홈", "/"], ["커뮤니티", "/community"], ["등급·점수·뱃지 안내", "/levels"]])}
    <h1><span class="h1-kicker">밍글 회원 등급 7단계</span>등급 · 점수 · 뱃지 안내</h1>
    <p class="lead">밍글에서 출석하고, 글을 쓰고, 매장에 들를 때마다 점수가 쌓여요. 점수가 모이면 등급이 오르고, 등급마다 할 수 있는 일이 조금씩 늘어나요.</p>
    <p class="ok-msg" data-levels-me hidden></p>
  </div>
</section>
<section class="section" style="padding-top:10px" data-levels>
  <div class="wrap">
    <h2>등급 7단계</h2>
    <div class="grades">
${GRADES.map((g) => `      <article class="grade" style="--gc:${g.color}">
        <span class="grade__g" aria-hidden="true">${g.glyph}</span>
        <p class="grade__lv">Lv.${g.lv}</p>
        <h3>${esc(g.name)}</h3>
        <p class="grade__min" data-grade-min="${g.lv}">${g.min.toLocaleString("ko-KR")}점</p>
        <p class="small">${esc(g.desc)}</p>
        <ul>${(GRADE_PERKS[g.lv] || []).map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
        <p class="grade__perk" data-grade-perk="${g.lv}" hidden></p>
      </article>`).join("\n")}
    </div>

    <h2 style="margin-top:44px" id="points">점수 받는 법</h2>
    <div class="rules">
${Object.entries(groups).map(([gname, list]) => `      <div class="rules__g">
        <h3>${esc(gname)}</h3>
        <table class="rule-t"><tbody>
${list.map(([key, r]) => `          <tr><th scope="row">${esc(r.label)}</th><td><b data-rule-amount="${key}">${amountText(key, r)}</b>점</td><td class="small" data-rule-cap="${key}">${capText(r)}</td></tr>`).join("\n")}
        </tbody></table>
      </div>`).join("\n")}
    </div>
    <p class="small">하루 기준은 한국 시간 자정이에요. 같은 글·같은 날에는 한 번만 점수가 들어가요.</p>

    <h2 style="margin-top:44px" id="badges">뱃지 ${BADGES.length}개</h2>
    <div class="badges">
${BADGES.map((b) => `      <div class="badge-it badge-it--t${b.tier}"><span class="badge-it__g" aria-hidden="true">${b.glyph}</span><b>${esc(b.name)}</b><span class="badge-it__d">${esc(b.desc)}${b.special ? " (운영팀이 직접 드려요)" : ""}</span></div>`).join("\n")}
    </div>
    <p class="small">뱃지를 하나 받을 때마다 보너스 ${RULES.badge.amount}점이 함께 들어가요 (가입할 때 받는 뱃지는 빼고요). 받은 뱃지 중 하나(조각 케이크 등급부터 세 개)를 프로필 대표 뱃지로 걸 수 있어요.</p>

    <h2 style="margin-top:44px" id="cards">디저트 카드 ${CARDS.length}종</h2>
    <p>놀이터에서 하루 한 장씩 뽑아요. ${Object.entries(RARITY).map(([k, v]) => `${v.name} ${v.weight}%`).join(" · ")} 확률이고, 일반 ${DRAW_POINTS.common}점 · 레어 ${DRAW_POINTS.rare}점 · 전설 ${DRAW_POINTS.legend}점을 받아요. 열 종을 모으면 ‘디저트 수집가’, 전부 모으면 ‘디저트 도감 완성’ 뱃지를 드려요.</p>
    <a class="btn btn--primary" href="/play#draw">오늘의 카드 뽑으러 가기</a>

    <section class="faq-block" id="faq" style="margin-top:44px">
      <h2>자주 묻는 질문</h2>
      ${faqHtml(faqItems)}
    </section>
  </div>
</section>`,
  })]);

  return out;
}
