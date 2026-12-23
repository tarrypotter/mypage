/* 퀘스트: 저장함 화면 위쪽에 붙는 독립 모듈.
   진행도는 포트폴리오가 이미 IndexedDB에 남기는 방문·즐겨찾기·메모에서 계산하고,
   XP·출석·수령 기록만 localStorage에 저장한다. 서버로 보내는 데이터는 없다. */
(() => {
  "use strict";
  const KEY = "tw_mypage_quest_v1";
  const HUB_KEY = "twhub.v1"; // 예전 TW HUB 기록 (같은 도메인이라 읽을 수 있다)
  const DB_NAME = "TaewoongPortfolioDB";
  const LEVELS = [0, 100, 250, 450, 700, 1000, 1400, 1900, 2500, 3200, 4000, 4900, 5900, 7000, 8200, 9500, 11000, 12600, 14300, 16100, 18000];
  const ATTEND_XP = [10, 12, 15, 18, 22, 26, 35];
  const DAY_MS = 86400000;
  const KST = 9 * 3600000;

  const view = document.getElementById("view-saved");
  if (!view) return;
  const projects = JSON.parse(document.getElementById("initialData").textContent).projects;

  const dayNo = (t = Date.now()) => Math.floor((t + KST) / DAY_MS);
  const weekNo = (d = dayNo()) => Math.floor((d + 3) / 7); // 월요일 시작
  const int = (v) => (Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

  const fresh = () => ({ v: 1, xp: 0, streak: 0, last: 0, day: 0, dayDone: [], week: 0, weekDone: [], weekDays: [] });
  function clean(raw) {
    const s = fresh();
    if (!raw || typeof raw !== "object") return s;
    ["xp", "streak", "last", "day", "week"].forEach((k) => { s[k] = int(raw[k]); });
    ["dayDone", "weekDone"].forEach((k) => { if (Array.isArray(raw[k])) s[k] = raw[k].filter((x) => typeof x === "string"); });
    if (Array.isArray(raw.weekDays)) s.weekDays = raw.weekDays.filter(Number.isInteger);
    return s;
  }
  function load() {
    try {
      const saved = localStorage.getItem(KEY);
      if (saved) return clean(JSON.parse(saved));
      const hub = JSON.parse(localStorage.getItem(HUB_KEY) || "null");
      const s = fresh();
      if (hub) {
        s.xp = int(hub.xp);
        const login = (hub.q && hub.q.login) || {};
        const t = Date.parse(`${login.last}T00:00:00+09:00`);
        if (Number.isFinite(t)) { s.last = dayNo(t); s.streak = int(login.streak); }
      }
      return s;
    } catch { return fresh(); }
  }
  let S = load();
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch {} };
  function roll() {
    const d = dayNo(), w = weekNo(d);
    if (S.day !== d) { S.day = d; S.dayDone = []; }
    if (S.week !== w) { S.week = w; S.weekDone = []; S.weekDays = []; }
  }

  /* 포트폴리오 DB는 읽기만 한다. 아직 없으면 만들지 않고 빈 값으로 본다. */
  function readActivity() {
    const empty = { visits: [], bookmarks: [], notes: [] };
    return new Promise((resolve) => {
      let req;
      try { req = indexedDB.open(DB_NAME); } catch { resolve(empty); return; }
      req.onupgradeneeded = () => req.transaction.abort();
      req.onerror = (e) => { e.preventDefault(); resolve(empty); };
      req.onsuccess = () => {
        const db = req.result;
        try {
          const tx = db.transaction(Object.keys(empty), "readonly");
          const got = {};
          Object.keys(empty).forEach((n) => { tx.objectStore(n).getAll().onsuccess = (e) => { got[n] = e.target.result; }; });
          tx.oncomplete = () => { db.close(); resolve(got); };
          tx.onerror = () => { db.close(); resolve(empty); };
        } catch { db.close(); resolve(empty); }
      };
    });
  }

  const pick = () => projects[dayNo() % projects.length];
  function quests(a) {
    const d = dayNo(), w = weekNo(d);
    const today = a.visits.filter((v) => dayNo(v.lastVisitedAt) === d);
    const p = pick();
    const day = [
      { id: "apps3", name: "서로 다른 프로젝트 3개 열기", goal: 3, xp: 30, now: today.length },
      { id: "fresh1", name: "처음 여는 프로젝트 1개", goal: 1, xp: 20, now: today.filter((v) => v.count === 1).length },
      { id: "fav1", name: "즐겨찾기 1개 추가", goal: 1, xp: 15, now: a.bookmarks.filter((b) => dayNo(b.addedAt) === d).length },
      { id: "memo1", name: "프로젝트 메모 남기기", goal: 1, xp: 15, now: a.notes.filter((n) => n.text && n.text.trim() && dayNo(n.updatedAt) === d).length },
      { id: "pick1", name: `오늘의 추천: ${p.title}`, goal: 1, xp: 25, now: today.some((v) => v.id === p.id) ? 1 : 0, open: p.id },
    ];
    day.push({ id: "bonus", name: "오늘 퀘스트 모두 완료", goal: 5, xp: 50, now: day.filter((q) => S.dayDone.includes(q.id)).length });
    return {
      day,
      week: [
        { id: "wapps10", name: "서로 다른 프로젝트 10개 열기", goal: 10, xp: 120, now: a.visits.filter((v) => weekNo(dayNo(v.lastVisitedAt)) === w).length },
        { id: "wdays5", name: "이번 주 5일 출석", goal: 5, xp: 60, now: S.weekDays.length },
      ],
    };
  }
  function level() {
    let i = 0;
    while (i + 1 < LEVELS.length && S.xp >= LEVELS[i + 1]) i++;
    const base = LEVELS[i], next = LEVELS[i + 1];
    return { lv: i + 1, left: next ? next - S.xp : 0, pct: next ? ((S.xp - base) / (next - base)) * 100 : 100 };
  }

  const style = document.createElement("style");
  style.textContent = `
    .quest { background: var(--bg-surface); border-radius: var(--r-md); padding: var(--sp-6); margin-bottom: var(--sp-6); }
    .quest-top { display: flex; align-items: center; gap: var(--sp-4); }
    .quest-lv { flex: none; display: grid; place-items: center; width: 52px; height: 52px; border-radius: var(--r-sm); background: var(--accent-soft); color: var(--accent); font-weight: 700; font-size: var(--fs-body); }
    .quest-info { flex: 1; min-width: 0; }
    .quest-title { margin: 0; font-size: var(--fs-title); font-weight: 700; color: var(--ink-primary); }
    .quest-meta { margin: 2px 0 0; font-size: var(--fs-small); color: var(--ink-muted); font-variant-numeric: tabular-nums; }
    .quest-bar { height: 6px; margin-top: var(--sp-4); border-radius: var(--r-pill); background: var(--bg-sunken); overflow: hidden; }
    .quest-bar i { display: block; height: 100%; border-radius: inherit; background: var(--accent); transition: width var(--dur-slow) var(--ease-out); }
    .quest-more { margin-top: var(--sp-4); }
    .quest-more summary { min-height: 44px; display: flex; align-items: center; justify-content: space-between; cursor: pointer; list-style: none; font-size: var(--fs-body); font-weight: 600; color: var(--ink-secondary); border-radius: var(--r-xs); }
    .quest-more summary::-webkit-details-marker { display: none; }
    .quest-more summary .icon { transition: transform var(--dur-base) var(--ease-out); transform: rotate(90deg); }
    .quest-more[open] summary .icon { transform: rotate(-90deg); }
    .quest-cols { display: grid; gap: var(--sp-2) var(--sp-8); }
    @media (min-width: 992px) { .quest-cols { grid-template-columns: 3fr 2fr; } }
    .quest-group { margin: var(--sp-3) 0 var(--sp-1); font-size: var(--fs-small); font-weight: 600; color: var(--ink-muted); }
    .quest-list { list-style: none; margin: 0; padding: 0; }
    .quest-row { display: flex; align-items: center; gap: var(--sp-3); min-height: 60px; }
    .quest-name { flex: 1; min-width: 0; font-size: var(--fs-body); font-weight: 500; color: var(--ink-primary); overflow-wrap: anywhere; }
    .quest-name small { display: block; font-size: var(--fs-small); font-weight: 400; color: var(--ink-muted); font-variant-numeric: tabular-nums; }
    .quest-row.done .quest-name { color: var(--ink-muted); }
    .quest .btn-sm-flat { flex: none; }
    .quest-state { flex: none; font-size: var(--fs-small); font-weight: 600; color: var(--ink-muted); }
    .quest-row.done .quest-state { color: var(--success); }
    @media (max-width: 480px) { .quest { padding: var(--sp-5); } }
    @media (prefers-reduced-motion: reduce) { .quest-bar i, .quest-more summary .icon { transition: none; } }`;
  document.head.append(style);

  const box = document.createElement("section");
  box.className = "quest";
  box.setAttribute("aria-labelledby", "questHeading");
  view.querySelector(".sub-tabs").before(box);
  const live = document.createElement("p");
  live.className = "visually-hidden";
  live.setAttribute("role", "status");
  box.after(live);

  let open = false;
  let last = { visits: [], bookmarks: [], notes: [] };
  function row(scope, q) {
    const done = (scope === "day" ? S.dayDone : S.weekDone).includes(q.id);
    const ready = !done && q.now >= q.goal;
    const side = done ? '<span class="quest-state">받음</span>'
      : ready ? `<button type="button" class="btn-primary-solid btn-sm-flat" data-quest="${scope}:${q.id}" aria-label="${esc(q.name)} 보상 ${q.xp} XP 받기">받기</button>`
      : q.open ? `<button type="button" class="btn-secondary-flat btn-sm-flat" data-open-detail="${esc(q.open)}">보기</button>`
      : `<span class="quest-state">${Math.min(q.now, q.goal)}/${q.goal}</span>`;
    return `<li class="quest-row${done ? " done" : ""}"><span class="quest-name">${esc(q.name)}<small>+${q.xp} XP</small></span>${side}</li>`;
  }
  function render() {
    roll();
    const q = quests(last), l = level(), attended = S.last === dayNo();
    const streak = S.last >= dayNo() - 1 ? S.streak : 0;
    const ready = ["day", "week"].reduce((n, k) => n + q[k].filter((x) => x.now >= x.goal && !S[`${k}Done`].includes(x.id)).length, 0);
    const focus = document.activeElement && box.contains(document.activeElement);
    box.innerHTML = `
      <div class="quest-top">
        <div class="quest-lv">Lv ${l.lv}</div>
        <div class="quest-info">
          <h2 class="quest-title" id="questHeading">퀘스트</h2>
          <p class="quest-meta">${S.xp.toLocaleString("ko-KR")} XP${l.left ? ` · 다음 레벨까지 ${l.left.toLocaleString("ko-KR")}` : ""}${streak ? ` · ${streak}일 연속` : ""}</p>
        </div>
        <button type="button" class="${attended ? "btn-secondary-flat" : "btn-primary-solid"} btn-sm-flat" data-quest-attend ${attended ? "disabled" : ""}>${attended ? "출석 완료" : "출석하기"}</button>
      </div>
      <div class="quest-bar" role="progressbar" aria-label="다음 레벨 진행도" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${Math.round(l.pct)}"><i style="width:${l.pct}%"></i></div>
      <details class="quest-more" ${open ? "open" : ""}>
        <summary><span>오늘 ${S.dayDone.filter((x) => x !== "bonus").length}/5 완료${ready ? ` · 받을 보상 ${ready}개` : ""}</span><svg class="icon icon-sm" aria-hidden="true"><use href="#i-arrow-right"/></svg></summary>
        <div class="quest-cols">
          <div><h3 class="quest-group">오늘</h3><ul class="quest-list">${q.day.map((x) => row("day", x)).join("")}</ul></div>
          <div><h3 class="quest-group">이번 주</h3><ul class="quest-list">${q.week.map((x) => row("week", x)).join("")}</ul></div>
        </div>
      </details>`;
    box.querySelector("details").addEventListener("toggle", (e) => { open = e.target.open; });
    if (focus) box.querySelector("summary").focus({ preventScroll: true });
  }
  async function refresh() {
    if (!view.classList.contains("active")) return;
    last = await readActivity();
    render();
  }

  box.addEventListener("click", (e) => {
    if (e.target.closest("[data-quest-attend]")) {
      roll();
      const d = dayNo();
      if (S.last === d) return;
      S.streak = S.last === d - 1 ? S.streak + 1 : 1;
      S.last = d;
      if (!S.weekDays.includes(d)) S.weekDays.push(d);
      const xp = ATTEND_XP[Math.min(S.streak, 7) - 1];
      S.xp += xp;
      save(); render();
      live.textContent = `출석 ${S.streak}일차, ${xp} XP를 받았습니다`;
      return;
    }
    const btn = e.target.closest("[data-quest]");
    if (!btn) return;
    roll();
    const [scope, id] = btn.dataset.quest.split(":");
    const item = quests(last)[scope].find((x) => x.id === id);
    const done = S[`${scope}Done`];
    if (!item || item.now < item.goal || done.includes(id)) return;
    done.push(id);
    S.xp += item.xp;
    save(); render();
    live.textContent = `${item.name}, ${item.xp} XP를 받았습니다`;
  });
  /* 포트폴리오가 기록을 저장한 뒤에 읽도록 잠깐 기다린다. */
  document.addEventListener("click", (e) => { if (!box.contains(e.target)) setTimeout(refresh, 350); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });

  /* 설정 화면의 JSON 백업·복원·초기화에서 함께 다룬다. */
  window.MyQuest = {
    get: () => S,
    set: (raw) => { S = clean(raw); save(); render(); },
    reset: () => { S = fresh(); save(); render(); },
  };
  save();
  render();
  setTimeout(refresh, 800);
})();
