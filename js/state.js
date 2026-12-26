/* 내가 넣은 숫자 — 저장값 바로잡기, 내 바구니(금액·비율) 셈, 나이로 넣은 때를 '몇 년 뒤'로 바꾸기.
 * 화면 없이 숫자만 다룬다(시험 tools/test.cjs 에서도 그대로 씀). */
(function (root) {
  'use strict';
  const TABS = ['plan', 'my', 'cmp', 'fut', 'past', 'asset', 'tax', 'info'];
  const START_YEARS = [2001, 2005, 2008, 2010, 2015, 2020, 2022, 2024];
  const MAX_MINE = 5;
  // 숫자 칸마다 [가장 작은 값, 가장 큰 값, 비었을 때]. null = 빈 칸 그대로
  const LIM = {
    total: [0.0001, 1000, 10], wd: [0, 100000, 0], add: [0, 100000, 0], pen: [0, 10000, 0], goal: [0, 10000, null],
    age: [15, 100, null], addTo: [15, 110, null], wdFrom: [15, 110, null], penFrom: [15, 110, null],
    horizon: [1, 40, 20], drag: [0, 5, 0.5], fin: [0, 1e7, 3000], other: [0, 1e7, 0], other2: [0, 1e7, 0],
  };
  const Y_LIM = [0, 30], T_LIM = [-20, 40], W_MAX = 1e7; // 이자·배당 %, 앞으로 수익률 %, 바구니 한 칸(만 원 또는 %)

  function num(v, lo, hi, empty) {
    if (v === '' || v === null || v === undefined || typeof v === 'boolean' || typeof v === 'object') return empty;
    const n = Number(v);
    return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : empty;
  }
  const lim = (k, v) => num(v, LIM[k][0], LIM[k][1], LIM[k][2]);
  const isObj = (o) => !!o && typeof o === 'object' && !Array.isArray(o);

  function cleanW(w, D) {
    const o = {};
    if (isObj(w)) D.ASSETS.forEach((a) => { const n = num(w[a.k], 0, W_MAX, 0); if (n > 0) o[a.k] = n; });
    return o;
  }

  // 저장된 값·붙여 넣은 값이 옛것이거나 깨졌어도 쓸 수 있는 값으로 바꾼다
  function clean(raw, D) {
    raw = isObj(raw) ? raw : {};
    const s = {};
    for (const k in LIM) s[k] = lim(k, raw[k]);
    s.horizon = Math.round(s.horizon);
    ['age', 'addTo', 'wdFrom', 'penFrom'].forEach((k) => { if (s[k] !== null) s[k] = Math.round(s[k]); });
    s.split = raw.split === true; s.oneHome = raw.oneHome === true;
    s.tab = TABS.includes(raw.tab) ? raw.tab : 'plan';
    s.startY = START_YEARS.includes(+raw.startY) ? +raw.startY : 2001;
    // 이자·배당률, 앞으로 수익률 — 내가 바꾼 것만 들어 있음
    s.y = {}; s.t = {};
    if (isObj(raw.y)) D.ASSETS.forEach((a) => { if (a.it === 'none') return; const n = num(raw.y[a.k], Y_LIM[0], Y_LIM[1], null); if (n !== null) s.y[a.k] = n; });
    if (isObj(raw.t)) Object.keys(D.VIEWS.base.t).forEach((c) => { const n = num(raw.t[c], T_LIM[0], T_LIM[1], null); if (n !== null) s.t[c] = n; });
    s.view = raw.view === 'my' ? (Object.keys(s.t).length ? 'my' : 'base') : (Object.prototype.hasOwnProperty.call(D.VIEWS, raw.view) ? raw.view : 'base');
    // 내 바구니 — 0.1.x 의 '내 마음대로'(custom)는 첫 번째 내 바구니가 된다
    const seen = {}; D.PLANS.forEach((p) => { seen[p.k] = 1; });
    s.mine = (Array.isArray(raw.mine) ? raw.mine : []).filter(isObj).slice(0, MAX_MINE).map((b, i) => {
      let k = /^(custom|m\d{1,6})$/.test(b.k) && !seen[b.k] ? b.k : null;
      for (let n = i + 1; !k; n++) if (!seen['m' + n]) k = 'm' + n;
      seen[k] = 1;
      return { k, n: cleanName(b.n, i), u: b.u === 'won' ? 'won' : 'pct', w: cleanW(b.w, D) };
    });
    if (!s.mine.length) s.mine = [{ k: 'custom', n: '내 바구니 1', u: 'won', w: isObj(raw.custom) ? cleanW(raw.custom, D) : Object.assign({}, D.PLANS.find((p) => p.k === 'balance').w) }];
    const ok = (k) => typeof k === 'string' && (D.PLANS.some((p) => p.k === k) || s.mine.some((b) => b.k === k));
    s.plan = ok(raw.plan) ? raw.plan : 'balance';
    s.cur = s.mine.some((b) => b.k === raw.cur) ? raw.cur : s.mine[0].k;
    s.vs = D.PLANS.some((p) => p.k === raw.vs) ? raw.vs : 'balance';
    return s;
  }
  function cleanName(n, i) { const t = (typeof n === 'string' ? n : '').replace(/\s+/g, ' ').trim().slice(0, 14); return t || '내 바구니 ' + (i + 1); }
  function newKey(mine) { let n = 2; while (mine.some((b) => b.k === 'm' + n)) n++; return 'm' + n; }

  // ---------- 바구니 셈 ----------
  const sum = (w) => Object.keys(w).reduce((t, k) => t + (+w[k] || 0), 0);
  // units 만큼을 비중대로 정수로 나눈다(남는 끝자리는 소수점이 큰 쪽부터) — 합이 늘 딱 맞는다
  function share(w, units) {
    const t = sum(w), o = {}; if (t <= 0 || units <= 0) return o;
    const rows = Object.keys(w).filter((k) => w[k] > 0).map((k) => { const x = w[k] / t * units; return { k, f: Math.floor(x + 1e-9), r: x - Math.floor(x + 1e-9) }; });
    let left = Math.round(units - rows.reduce((s, r) => s + r.f, 0));
    rows.slice().sort((a, b) => Math.round((b.r - a.r) * 1e6) || (a.k < b.k ? -1 : 1)) // 셈 찌꺼기로 순서가 바뀌지 않게, 같으면 늘 같은 순서
      .forEach((r) => { if (left > 0) { r.f++; left--; } });
    rows.forEach((r) => { if (r.f > 0) o[r.k] = r.f; });
    return o;
  }
  const manOf = (total) => Math.round(total * 1e4);           // 억 원 → 만 원
  const amounts = (w, total) => share(w, manOf(total));        // 자산마다 몇 만 원
  // 비중(합 100). 반올림하지 않고 그대로 둬야 금액으로 되돌렸을 때 적은 돈이 사라지지 않는다 — 보여 줄 때만 showPct 로 줄임
  function percents(w) { const t = sum(w), o = {}; if (t > 0) for (const k in w) if (w[k] > 0) o[k] = w[k] / t * 100; return o; }
  const showPct = (v) => (v >= 0.005 ? +v.toFixed(2) : +(+v).toPrecision(1));
  const toUnit = (w, u, total) => (u === 'won' ? amounts(w, total) : percents(w));

  // ---------- 나이 → 몇 년 뒤 ----------
  function yearsTo(age, at) { return age === null || at === null ? null : Math.max(0, at - age); }
  // 계산에 넣을 돈의 흐름(원, 해)
  function flow(s) {
    const wdStart = yearsTo(s.age, s.wdFrom) || 0;
    const until = yearsTo(s.age, s.addTo);
    const pen = yearsTo(s.age, s.penFrom);
    return {
      add: s.add * 1e4, addYears: until !== null ? until : (s.age !== null && s.wd > 0 ? wdStart : s.horizon),
      withdrawMonthly: s.wd * 1e4, wdStart,
      pension: s.pen * 1e4, penStart: pen !== null ? pen : (s.age !== null ? Math.max(0, 65 - s.age) : 0),
      goal: s.goal ? s.goal * 1e8 : 0,
    };
  }
  // 앞으로 수익률: 내가 바꾼 것만 바꾸고 나머지는 '조심스럽게' 값
  function myTargets(s, D) { const o = Object.assign({}, D.VIEWS.base.t); for (const c in s.t) o[c] = s.t[c] / 100; return o; }

  root.State = { V: '0.2.1', TABS, START_YEARS, MAX_MINE, LIM, Y_LIM, T_LIM, W_MAX, num, lim, clean, cleanName, newKey, sum, share, amounts, percents, showPct, toUnit, manOf, yearsTo, flow, myTargets };
  if (typeof module !== 'undefined') module.exports = root.State;
})(typeof window !== 'undefined' ? window : globalThis);
