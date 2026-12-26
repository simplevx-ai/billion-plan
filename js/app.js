/* 화면 — 계산은 Sim, 숫자·설명은 DATA, 내가 넣은 숫자는 State */
(function () {
  'use strict';
  const APP_VERSION = '0.2.1';
  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
  // 새 판으로 바뀌는 순간 인터넷이 끊기면 옛 파일과 새 파일이 섞일 수 있다. 섞인 채로 셈하지 않고 다시 연다
  if ([window.DATA, window.Sim, window.State].some((x) => !x || x.V !== APP_VERSION) || document.documentElement.dataset.v !== APP_VERSION) {
    let again = false; try { const first = !sessionStorage.getItem('bp-mix'); sessionStorage.setItem('bp-mix', '1'); again = first; } catch (e) { /* 표시를 못 남기면 끝없이 다시 열 수 있으니 안내만 */ }
    if (again) { location.reload(); return; }
    document.querySelector('main').innerHTML = '<div class="card"><b>새 버전을 받다가 멈췄습니다.</b><p class="small">인터넷이 되는 곳에서 다시 열어 주세요. 넣어 둔 숫자는 그대로 있습니다.</p><button class="btn block" type="button" onclick="location.reload()">다시 열기</button></div>';
    return;
  }
  try { sessionStorage.removeItem('bp-mix'); } catch (e) { /* 무시 */ }
  const D = window.DATA, S = window.Sim, G = window.State;
  const A = {}; D.ASSETS.forEach((a) => { A[a.k] = a; });
  const GCOL = { keep: '#3d5a80', income: '#2ec4b6', grow: '#8e5bd6', real: '#d99a00' };
  const KEY = 'billion-plan-v1';

  // ---------- 저장 ----------
  const st = G.clean(load(), D);
  function load() { try { return JSON.parse(localStorage.getItem(KEY)); } catch (e) { return null; } }
  // undo: 방금 누른 가져오기·비우기·지우기 앞의 모습. 그 뒤에 다른 것을 고치면(save) 지운다. 탭만 옮길 때(save(true))는 둔다
  let undo = null, fresh = false, whole = false; // whole: 불러오기·모두 처음으로(견줄 바구니·시작한 해까지 되돌림)
  const keep = (all) => { undo = JSON.stringify(st); fresh = true; whole = all === true; };
  function save(same) {
    if (!same) { if (fresh) fresh = false; else undo = null; }
    let ok = true; try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { ok = false; }
    document.getElementById('saveBad').hidden = ok; // 저장이 막혀도 계산은 되지만, 닫으면 사라진다고 알린다
  }

  // ---------- 모양 ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (x, d) => (x === null || x === undefined || isNaN(x)) ? '-' : (x * 100).toFixed(d === undefined ? 1 : d) + '%';
  const spct = (x, d) => (x === null || x === undefined || isNaN(x)) ? '-' : (x > 0 ? '+' : '') + pct(x, d);
  const ud = (x) => (x > 0.0005 ? 'up' : x < -0.0005 ? 'down' : '');
  function won(v) { // 원 → '12.3억' / '3,055만'
    const a = Math.abs(v);
    if (a >= 1e12) return Math.round(v / 1e8).toLocaleString('ko-KR') + '억';
    if (a >= 1e8 - 5e3) return String(+(v / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2)) + '억';
    if (a >= 1e4) return Math.round(v / 1e4).toLocaleString('ko-KR') + '만';
    return Math.round(v).toLocaleString('ko-KR') + '원';
  }
  const wonw = (v) => { const t = won(v); return t.endsWith('원') ? t : t + ' 원'; };
  const totalWon = () => Math.round(st.total * 1e8);
  const planList = () => D.PLANS.concat(st.mine.map((b) => ({ k: b.k, n: '🎚️ ' + b.n, s: '내 바구니', d: '내가 직접 나눈 바구니. ‘내 숫자’ 탭에서 고칩니다.', w: b.w, mine: true })));
  const planOf = (k) => planList().find((p) => p.k === k) || D.PLANS[2];
  const yOf = (a) => (st.y[a.k] !== undefined ? st.y[a.k] : a.y);
  const targets = () => (st.view === 'my' ? G.myTargets(st, D) : D.VIEWS[st.view].t);
  const viewOf = (k) => (k === 'my' ? { n: '✏️ 내 예상', d: '‘내 숫자’ 탭에 넣은 해마다 수익률로 봅니다. 안 넣은 줄은 ‘조심스럽게’ 값입니다.' } : D.VIEWS[k]);
  const viewSay = () => ({ base: '조심스럽게', bad: '나쁘게', hist: '과거 그대로', my: '내 예상으로' })[st.view] + ' 본 값';
  const viewName = () => viewOf(st.view).n.replace(' (기본)', '');

  let H = null;
  let cacheBT = {}, cacheMC = {};
  function bt(p) { const key = JSON.stringify(p.w); if (Object.keys(cacheBT).length > 60) cacheBT = {}; return cacheBT[key] || (cacheBT[key] = S.backtest(H, p.w, D.ASSETS, {})); }
  // 앞으로 계산은 모든 탭이 같은 내 숫자(기간·보는 눈·넣고 꺼내는 돈)를 쓴다
  function mc(p) {
    const o = Object.assign({ years: st.horizon, sims: 2000, view: st.view, targets: targets(), drag: st.drag, start: totalWon() }, G.flow(st));
    const key = JSON.stringify([p.w, o]);
    if (Object.keys(cacheMC).length > 60) cacheMC = {};
    return cacheMC[key] || (cacheMC[key] = S.monteCarlo(H, p.w, D.ASSETS, o));
  }
  // 첫해 들어오는 돈과 세금(내 다른 소득·부부 나누기·1주택 반영)
  function firstYear(p) {
    const inc = S.income(p.w, D.ASSETS, totalWon(), st.y), of = (k) => { const r = inc.rows.find((x) => x.k === k); return r ? r.inc : 0; };
    const fin = Math.round(inc.interest + inc.dividend);
    const tx = S.yearTax({ fin, apt: of('apt'), shop: of('shop'), other: st.other * 1e4, other2: st.other2 * 1e4, split: st.split, oneHome: st.oneHome });
    return { inc, fin, tx, net: inc.total - tx.total };
  }
  const ageAt = (t) => (st.age !== null ? (st.age + t) + '살' : '');
  const inYears = (t) => t + '년 뒤' + (st.age !== null ? '(' + ageAt(t) + ')' : '');
  const taxWho = () => (st.other || (st.split && st.other2) ? '내 다른 소득 반영' : '다른 소득 없다고 봄') + (st.split ? '·부부 반씩' : '');
  // 넣고 꺼내는 돈을 말로 풀어 쓰기
  function flowWords() {
    const f = G.flow(st), Y = st.horizon, w = [], man = (v) => '<b>' + wonw(v * 1e4) + '</b>';
    w.push((st.age !== null ? '지금 ' + st.age + '살, ' : '지금 ') + '<b>' + wonw(totalWon()) + '</b>으로 시작');
    if (st.add > 0) w.push(f.addYears <= 0 ? '더 넣는 돈은 0(바로 꺼내 쓰기 시작하거나 넣는 나이가 지남 — ‘몇 살까지 넣나’를 고치면 들어감)' : (f.addYears >= Y ? Y + '년 내내' : inYears(f.addYears) + '까지') + ' 달마다 ' + man(st.add) + '씩 더 넣고');
    if (st.wd > 0) {
      w.push((f.wdStart > 0 ? inYears(f.wdStart) + '부터' : '지금부터') + ' 달마다 ' + man(st.wd) + '씩 꺼내 쓰고' + (f.wdStart >= Y ? '(보는 ' + Y + '년 뒤라 아래 계산에는 안 들어감)' : ''));
      const from = Math.max(f.penStart, f.wdStart);
      if (st.pen > 0 && f.wdStart < Y) w.push((from > 0 ? inYears(from) + '부터' : '지금부터') + ' 연금 ' + man(st.pen) + '이 들어와 그만큼 덜 꺼냄' + (from >= Y ? '(보는 ' + Y + '년 뒤라 아래 계산에는 안 들어감)' : ''));
    } else if (st.pen > 0) w.push('연금은 꺼내 쓸 돈을 넣어야 계산에 들어감');
    return w.join(' → ') + '. <span class="muted">' + Y + '년을 봅니다. 넣고 꺼내는 돈은 물가만큼 늘려 셉니다.</span>';
  }
  const wdOn = () => st.wd > 0 && G.flow(st).wdStart < st.horizon;
  const hasFlow = () => st.add > 0 || st.wd > 0;
  function kpiHtml(list) { return list.map((x) => '<div class="kpi"><span>' + esc(x[0]) + '</span><b class="' + x[3] + '">' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>').join(''); }
  // 앞으로 숫자 가운데 내 형편에 맞는 것(목표·버틴 비율)
  function goalKpis(m) {
    const k = [], Y = st.horizon;
    if (st.goal) k.push(['목표 ' + won(st.goal * 1e8) + ' 닿을 확률', pct(m.goalP, 0), inYears(Y) + ' · 오늘 돈 가치', m.goalP >= 0.7 ? 'okc' : m.goalP >= 0.4 ? '' : 'down']);
    if (wdOn()) k.push(['돈이 버틴 비율', pct(m.success, 0), m.brokeFirst ? '10번 중 1번은 ' + inYears(m.brokeFirst) + ' 안에 바닥' : m.success >= 1 ? Y + '년 동안 바닥 안 남' : '바닥난 경우가 10번 중 1번보다 적음', m.success >= 0.9 ? 'okc' : m.success >= 0.7 ? '' : 'down']);
    return k;
  }

  // ---------- 숫자 칸(여러 탭에 있는 같은 칸은 함께 바뀜) ----------
  const nums = () => document.querySelectorAll('[data-n]');
  function syncNums() {
    nums().forEach((el) => { const v = st.age === null && el.classList.contains('needage') ? null : st[el.dataset.n]; if (document.activeElement !== el) el.value = v === null ? '' : v; });
    document.querySelectorAll('[data-c]').forEach((el) => { el.checked = !!st[el.dataset.c]; });
    document.querySelectorAll('.needage').forEach((el) => { el.disabled = st.age === null; el.placeholder = st.age === null ? '지금 나이 먼저' : el.dataset.ph; });
    document.querySelectorAll('.spouse').forEach((el) => { el.hidden = !st.split; });
  }
  let later = 0;
  const soon = () => { clearTimeout(later); later = setTimeout(render, 180); };
  const WHOLE = ['age', 'addTo', 'wdFrom', 'penFrom', 'horizon'];
  nums().forEach((el) => {
    const k = el.dataset.n;
    el.addEventListener('input', () => { const v = G.lim(k, el.value); st[k] = v !== null && WHOLE.includes(k) ? Math.round(v) : v; save(); syncNums(); if (k === 'total' && st.tab === 'my' && H) fillRows(); soon(); });
    el.addEventListener('change', () => { el.value = st[k] === null ? '' : st[k]; });
  });
  document.querySelectorAll('[data-c]').forEach((el) => el.addEventListener('change', () => { st[el.dataset.c] = el.checked; save(); syncNums(); render(); }));

  function pickPlan(k) { st.plan = k; if (st.mine.some((b) => b.k === k)) st.cur = k; save(); render(); }

  // ---------- 탭 ----------
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  function showTab(t) {
    st.tab = t; save(true); syncNums();
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== 'tab-' + t; });
    render();
  }

  function goTab(t, id) { showTab(t); const el = id && $(id); if (el) el.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0); }

  function chips(el, items, cur, onPick) {
    el.innerHTML = items.map((it) => '<button type="button" class="chip' + (it.k === cur ? ' on' : '') + '" aria-pressed="' + (it.k === cur) + '" data-k="' + esc(it.k) + '">' + esc(it.n) + '</button>').join('');
    el.onclick = (e) => { const b = e.target.closest('.chip'); if (b) onPick(b.dataset.k); };
  }

  // ---------- 그림(SVG) ----------
  function lineChart(series, opt) {
    const W = 640, Ht = opt.h || 240, L = 54, R = 12, T = 12, B = 26;
    let ymin = Infinity, ymax = -Infinity, n = 0;
    series.forEach((s) => { s.pts.forEach((v) => { ymin = Math.min(ymin, v); ymax = Math.max(ymax, v); }); n = Math.max(n, s.pts.length); });
    (opt.bands || []).forEach((b) => { b.lo.forEach((v) => { ymin = Math.min(ymin, v); }); b.hi.forEach((v) => { ymax = Math.max(ymax, v); }); });
    if (opt.zero) ymin = Math.min(ymin, 0);
    if (ymin === ymax) { ymax += 1; ymin -= 1; }
    // 눈금은 1·2·2.5·5 단위로 반듯하게
    const raw = (ymax - ymin) / 4, mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((x) => x >= raw);
    ymin = Math.floor(ymin / step) * step; ymax = Math.ceil(ymax / step) * step;
    const nT = Math.round((ymax - ymin) / step);
    const x = (i) => L + (W - L - R) * (n <= 1 ? 0 : i / (n - 1));
    const y = (v) => T + (Ht - T - B) * (1 - (v - ymin) / (ymax - ymin));
    let g = '';
    for (let k = 0; k <= nT; k++) {
      const v = ymin + step * k;
      g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(v).toFixed(1) + '" y2="' + y(v).toFixed(1) + '" class="grid"/>';
      g += '<text x="' + (L - 6) + '" y="' + (y(v) + 4).toFixed(1) + '" class="ax" text-anchor="end">' + esc(opt.fmt(v)) + '</text>';
    }
    (opt.xticks || []).forEach((t) => { g += '<text x="' + x(t.i).toFixed(1) + '" y="' + (Ht - 7) + '" class="ax" text-anchor="middle">' + esc(t.l) + '</text>'; });
    (opt.bands || []).forEach((b) => {
      const up = b.hi.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ');
      const dn = b.lo.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).reverse().join(' ');
      g += '<polygon points="' + up + ' ' + dn + '" class="' + b.cls + '"/>';
    });
    if (opt.baseline !== undefined) g += '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + y(opt.baseline).toFixed(1) + '" y2="' + y(opt.baseline).toFixed(1) + '" class="base"/>';
    series.forEach((s) => {
      g += '<polyline fill="none" class="' + s.cls + '" points="' + s.pts.map((v, i) => x(i).toFixed(1) + ',' + y(v).toFixed(1)).join(' ') + '"/>';
    });
    return '<svg viewBox="0 0 ' + W + ' ' + Ht + '" role="img" aria-label="' + esc(opt.label || '그림') + '">' + g + '</svg>';
  }

  // ---------- 🧭 플랜 ----------
  function renderPlan() {
    $('nowgrid').innerHTML = D.NOW.map((n) => '<div><span>' + esc(n.t) + '</span><b>' + esc(n.v) + '</b><small>' + esc(n.d) + '</small></div>').join('');
    $('nowfoot').textContent = '2026년 12월 숫자 (기준일 ' + D.ASOF + '). 금리·지수는 날마다 바뀝니다. 다르면 ‘내 숫자’ 탭에서 고쳐 쓰세요.';
    chips($('planChips'), planList(), st.plan, pickPlan);
    const p = planOf(st.plan);
    $('planDesc').innerHTML = '<b>' + esc(p.s) + '</b> · ' + esc(p.d);
    const W = S.norm(p.w), T = totalWon();
    $('flowLine').innerHTML = hasFlow() || st.age !== null ? '🗓️ ' + flowWords() : '';
    $('editPlan').textContent = p.mine ? '✏️ 이 바구니 금액·비율 고치기' : '✏️ 이 바구니를 가져와 내 금액으로 고치기';

    // 막대
    const order = D.ASSETS.filter((a) => W[a.k]);
    $('stack').innerHTML = order.map((a) => '<i style="width:' + (W[a.k] * 100).toFixed(2) + '%;background:' + GCOL[a.grp] + ';opacity:' + (0.55 + 0.45 * ((a.risk % 3) / 2)).toFixed(2) + '" title="' + esc(a.n) + ' ' + pct(W[a.k], 0) + '"></i>').join('');
    $('mixRows').innerHTML = order.length ? '<table class="mix"><thead><tr><th>자산</th><th>비중</th><th>금액</th><th>지금 이자·배당</th></tr></thead><tbody>' +
      order.map((a) => '<tr><td><span class="dot" style="background:' + GCOL[a.grp] + '"></span>' + a.e + ' ' + esc(a.n) + '</td><td>' + pct(W[a.k], Math.abs(W[a.k] * 100 - Math.round(W[a.k] * 100)) > 0.05 ? 1 : 0) + '</td><td>' + won(T * W[a.k]) + '</td><td>' + (yOf(a) ? yOf(a).toFixed(1) + '%' + (st.y[a.k] !== undefined ? ' ✏️' : '') : '없음') + '</td></tr>').join('') +
      '</tbody></table><p class="small muted">' + Object.keys(D.GROUPS).map((g) => '<span class="dot" style="background:' + GCOL[g] + '"></span>' + D.GROUPS[g]).join(' &nbsp; ') + '</p>' : '';
    renderPlanNums();
  }

  function renderPlanNums() {
    const p = planOf(st.plan), W = S.norm(p.w), T = totalWon();
    if (!Object.keys(W).length) { $('kpis').innerHTML = '<p class="muted">이 바구니는 비어 있습니다. 위 단추를 눌러 금액을 넣어 주세요.</p>'; ['incomeBox', 'warns', 'steps'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const b = bt(p), m = mc(p), Y = st.horizon;
    const { inc, fin, tx, net } = firstYear(p);
    const k = [
      ['과거 연평균', spct(b.cagr), '2001~2026 · 물가 빼면 ' + spct(b.realCagr), ud(b.cagr)],
      ['가장 크게 빠진 폭', pct(b.mdd), b.mddAt ? b.mddAt.from + ' → ' + b.mddAt.to : '없음', 'down'],
      ['손실 난 해', b.lossYears + '번 / ' + b.nYears + '년', '가장 나쁜 해 ' + b.worst.y + ' ' + spct(b.worst.ret), ''],
      [Y + '년 뒤 (가운데)', won(m.real.p50[Y]), '오늘 돈 가치 · ' + viewSay(), ''],
      [Y + '년 뒤 (나쁠 때)', won(m.real.p10[Y]), '10번 중 1번은 이보다 적음', ''],
      ['첫해 세후 현금', won(net / 12) + '/달', '한 해 ' + won(net) + ' (세전 ' + won(inc.total) + ') · ' + taxWho(), ''],
    ].concat(goalKpis(m));
    $('kpis').innerHTML = kpiHtml(k);

    // 경고
    const w = [];
    if (tx.comp) w.push(['🧾', '이자+배당이 한 해 <b>' + wonw(fin) + '</b>' + (st.split ? '(한 사람 ' + wonw(fin / 2) + ')' : '') + '으로 <b>2,000만 원을 넘어 금융소득종합과세</b> 대상입니다(' + (tx.extra >= 1e5 ? '먼저 떼는 15.4%보다 더 낼 세금 약 ' + wonw(tx.extra) + '' : '다른 소득이 없으면 더 낼 세금은 거의 없지만, 사업·근로소득이 있으면 그 세율로 늘어남') + ' · ' + taxWho() + '). 건강보험료에도 잡힙니다. 부부 나누기·ISA·연금·해외주식 직접·국내 주식형 ETF 같은 길을 세금 탭에서 보세요.']);
    else if (fin / (st.split ? 2 : 1) > 1e7) w.push(['🏥', '이자+배당이 한 해 ' + wonw(fin) + '' + (st.split ? '(한 사람 ' + wonw(fin / 2) + ')' : '') + '으로 1,000만 원을 넘어 <b>건강보험료</b>(지역가입자·피부양자)에 금융소득 전액이 잡힙니다.']);
    if (!st.other && !(st.split && st.other2) && fin + inc.rent > 5e6) w.push(['✏️', '세금은 <b>다른 소득이 없다고</b> 보고 계산했습니다. 사업·근로소득이 있으면 ‘내 숫자’ 탭의 세금 칸에 넣어 주세요. 세후 금액이 달라집니다.']);
    const dep = T * ((W.deposit || 0) + (W.cash || 0));
    if (dep > 1e8) w.push(['🏦', '예금·파킹이 ' + won(dep) + '입니다. 예금자보호는 금융회사마다 <b>원금+이자 합쳐 1억 원</b>이라 <b>' + Math.ceil(dep * 1.04 / 1e8) + '곳쯤</b>에 나눠야(한 곳에 9,500만 원 안팎) 이자까지 보호됩니다. 증권사 CMA는 보호가 안 되는 상품이 많습니다.']);
    if ((W.btc || 0) + (W.ndx || 0) + (W.kospi || 0) >= 0.4) w.push(['🎢', '주식·코인 비중이 커서 <b>1년 안에 ' + pct(Math.min(-0.25, b.mdd), 0) + ' 넘게 빠지는 때</b>가 올 수 있습니다. 그때 팔지 않고 버틸 수 있는지가 이 바구니의 핵심입니다.']);
    if (W.apt || W.shop) w.push(['🏠', '집은 취득세(1주택 1~3%, 다주택 8~12%)·보유세·중개비가 크고 팔기까지 오래 걸립니다. 서울 전역·경기 12곳은 <b>토지거래허가(2년 실거주)</b>, 대출 한도 6억/4억/2억. 과거 기록은 <b>전국</b> 주택 지수라 서울 아파트와 다릅니다.']);
    if (W.btc && b.holes) w.push(['🪙', '비트코인은 2015년 전 기록이 없어 그 전 기간은 예금으로 계산했습니다.']);
    if (b.mddAt && b.mddAt.to >= '2026-01') w.push(['📉', '이 바구니가 가장 크게 빠진 때는 <b>바로 올해 하반기</b>(' + b.mddAt.from + ' → ' + b.mddAt.to + ')입니다. 코스피는 6월 고점에서 11월까지 -48%, 금은 1월 고점에서 -31%(달러)인 데다 원화가 강해져(1,556→1,341원) 해외 자산까지 함께 내렸습니다.']);
    $('warns').innerHTML = w.map((x) => '<div class="warnrow"><span>' + x[0] + '</span><p>' + x[1] + '</p></div>').join('');

    // 들어오는 돈
    const tl = { interest: '이자', dividend: '배당', rent: '월세', none: '-' };
    $('incomeBox').innerHTML = '<table class="mix"><thead><tr><th>자산</th><th>금액</th><th>비율</th><th>한 해</th><th>종류</th></tr></thead><tbody>' +
      inc.rows.filter((r) => r.inc > 0).map((r) => '<tr><td>' + A[r.k].e + ' ' + esc(A[r.k].n) + '</td><td>' + won(r.amt) + '</td><td>' + pct(r.y) + '</td><td>' + won(r.inc) + '</td><td>' + tl[r.type] + '</td></tr>').join('') +
      '</tbody></table>' +
      '<div class="sumrow"><div><span>세전 한 해</span><b>' + won(inc.total) + '</b></div><div><span>이자·배당 세금(어림)</span><b class="down">-' + won(tx.finTax) + '</b></div>' + (inc.rent ? '<div><span>월세 세금(어림)</span><b class="down">-' + won(tx.rentTax) + '</b></div>' : '') + '<div><span>세후 한 달</span><b>' + won(net / 12) + '</b></div></div>' +
      '<p class="small muted">주식·금·코인의 값 오름은 여기 넣지 않았습니다(팔아야 생기는 돈). 금리·배당률은 해마다 바뀝니다. 세금: ' + taxWho() + '.' + (inc.rent ? ' 월세 세금은 집(한 해 2천만 원까지 따로 14%)과 상가·오피스텔(다른 소득과 합침)을 나눠 계산했고, 건강보험료·재산세·공실은 뺐습니다.' : ' 건강보험료는 뺐습니다.') + '</p>';

    // 순서
    const steps = [
      '<b>비상금</b>: 생활비 6~12달치를 파킹통장·CMA에 (바로 꺼낼 돈).',
      '<b>예금은 금융회사마다 1억 원 이하</b>로 나눠 넣기 (예금자보호 1인 1억).',
      '<b>세금 혜택 통장부터 채우기</b>: ISA 한 해 2,000만 원, 연금저축·IRP 한 해 1,800만 원(900만 원까지 세금 돌려받음). 해마다 다시 채움.',
      '<b>주식·코인은 몇 달에 나눠 넣는 사람이 많음</b>(6~12달). 목돈을 한 번에 넣는 쪽이 평균 성적은 더 좋았다는 연구(뱅가드 등)도 있지만, 넣자마자 빠지면 후회가 큼 — 둘 다 알고 고르기.',
      '<b>금융소득 2,000만 원</b> 넘는지 계산: 넘으면 부부 나누기(배우자 증여 10년 6억 공제), 해외주식 직접·국내 주식형 ETF·금현물처럼 금융소득에 안 잡히는 길도 있음.',
      '<b>1년에 한 번 처음 비중으로 다시 맞추기</b>: 많이 오른 것 조금 팔고, 내린 것 조금 사기.',
      '<b>“반 토막 나도 안 팔 수 있나?”</b>를 먼저 정하기: 위 ‘가장 크게 빠진 폭’ 숫자가 견딜 수 있는 만큼인 바구니를 고름.',
    ];
    if (W.apt || W.shop) steps.push('<b>집</b>: 취득세·보유세·대출 한도·토지거래허가(실거주 2년)·전월세 시세를 먼저 확인하고, 나머지 금융 자산은 위 순서대로.');
    $('steps').innerHTML = steps.map((s) => '<li>' + s + '</li>').join('');
  }

  $('editPlan').addEventListener('click', () => {
    const p = planOf(st.plan);
    if (p.mine) { st.cur = p.k; save(true); } else if (!addBasket(p)) { goTab('my', 'bCard'); say('bMsg', '내 바구니는 ' + G.MAX_MINE + '개까지입니다. 하나를 지우거나, 아래 ‘가져오기’로 지금 바구니에 덮어 주세요.'); return; }
    goTab('my', 'bCard');
  });

  // ---------- ⚖️ 비교 ----------
  const CRISES = [
    { n: 'IT 거품 꺼짐', f: '2000-12', t: '2002-09' },
    { n: '금융위기', f: '2007-10', t: '2009-02' },
    { n: '코로나', f: '2020-01', t: '2020-03' },
    { n: '금리 급등', f: '2021-12', t: '2022-10' },
    { n: '2026 하반기', f: '2026-05', t: '2026-11' },
  ];
  function renderCmp() {
    const plans = planList().filter((p) => Object.keys(S.norm(p.w)).length), Y = st.horizon;
    $('cmpHead').textContent = '바구니 ' + plans.length + '개 나란히';
    $('cmpNote').innerHTML = '앞으로 = ' + Y + '년, 2,000번 섞어 본 값(오늘 돈 가치 · ' + viewSay() + '). ' + (hasFlow() ? '내 숫자 반영: ' + flowWords() : '더 넣거나 꺼내 쓰는 돈은 없다고 봤습니다(‘내 숫자’ 탭에서 넣을 수 있음).');
    let h = '<thead><tr><th>바구니</th><th>과거 연평균</th><th>물가 빼면</th><th>최대 하락</th><th>나쁜 해</th><th>손실 해</th><th>첫해 현금(세후/달)</th><th>' + Y + '년 뒤 가운데</th><th>' + Y + '년 뒤 나쁠 때</th>' + (wdOn() ? '<th>돈이 버틴 비율</th>' : '') + (st.goal ? '<th>목표 닿을 확률</th>' : '') + '</tr></thead><tbody>';
    plans.forEach((p) => {
      const b = bt(p), m = mc(p), net = firstYear(p).net;
      h += '<tr' + (p.k === st.plan ? ' class="me"' : '') + '><td>' + esc(p.n) + '</td><td class="' + ud(b.cagr) + '">' + spct(b.cagr) + '</td><td class="' + ud(b.realCagr) + '">' + spct(b.realCagr) + '</td><td class="down">' + pct(b.mdd) + '</td><td>' + b.worst.y + ' <span class="down">' + spct(b.worst.ret) + '</span></td><td>' + b.lossYears + '</td><td>' + won(net / 12) + '</td><td>' + won(m.real.p50[Y]) + '</td><td>' + won(m.real.p10[Y]) + '</td>' + (wdOn() ? '<td>' + pct(m.success, 0) + '</td>' : '') + (st.goal ? '<td>' + pct(m.goalP, 0) + '</td>' : '') + '</tr>';
    });
    $('cmpTable').innerHTML = h + '</tbody>';

    // 해마다 + 위기
    const yrs = H.yearList;
    let y = '<thead><tr><th>해</th>' + plans.map((p) => '<th>' + esc(p.n.split(' ').slice(1).join(' ') || p.n) + '</th>').join('') + '<th>물가</th></tr></thead><tbody>';
    const per = plans.map((p) => { const o = {}; bt(p).years.forEach((r) => { o[r.y] = r.ret; }); return o; });
    yrs.slice().reverse().forEach((yy) => {
      y += '<tr><td>' + yy + (yy === 2026 ? '*' : '') + '</td>' + per.map((o) => '<td class="' + ud(o[yy]) + '">' + spct(o[yy]) + '</td>').join('') + '<td>' + pct(H.ann[yy].cpi) + '</td></tr>';
    });
    y += '<tr class="sep"><td colspan="' + (plans.length + 2) + '">크게 흔들린 때 (모두 같은 두 달로 견줌)</td></tr>';
    CRISES.forEach((c) => {
      y += '<tr><td>' + esc(c.n) + '<br><small class="muted">' + c.f + '→' + c.t + '</small></td>' + plans.map((p) => { const r = S.periodReturn(bt(p), c.f, c.t); return '<td class="' + ud(r) + '">' + spct(r) + '</td>'; }).join('') + '<td></td></tr>';
    });
    $('yrTable').innerHTML = y + '</tbody>';

    const notes = [
      '<b>얼마나 벌까</b>와 <b>얼마나 빠질까</b>는 늘 같이 움직입니다. 연평균이 높은 바구니는 최대 하락도 큽니다.',
      '원화로 보면 2008년 금융위기 때 미국 주식·금이 환율 덕에 덜 빠졌습니다. 반대로 <b>2026년 하반기</b>는 원화가 강해져(1,556→1,341원) 해외 자산도 같이 내려, 섞은 바구니도 크게 빠졌습니다.',
      '‘예금만’은 빠지지 않지만 물가를 빼면 해마다 0~1%만 남습니다. 20년이면 다른 바구니와 차이가 크게 벌어집니다.',
      '현금흐름이 큰 바구니(매달 받기)는 금융소득종합과세·건보료를 같이 계산해야 실제로 남는 돈이 보입니다.',
      '과거 26년은 한국·미국 주식과 금이 유난히 좋았던 시기입니다. ‘앞으로’ 탭은 그래서 기본으로 평균을 낮춰 봅니다.',
    ];
    $('cmpNotes').innerHTML = notes.map((n) => '<li>' + n + '</li>').join('');
  }

  // ---------- 📈 앞으로 ----------
  function renderFut() {
    chips($('futPlans'), planList(), st.plan, pickPlan);
    chips($('views'), Object.keys(D.VIEWS).concat('my').map((k) => ({ k, n: viewOf(k).n })), st.view, (k) => {
      if (k === 'my' && !Object.keys(st.t).length) { $('rateBox').open = true; goTab('my', 'rateBox'); return; }
      st.view = k; save(); renderFut();
    });
    $('viewDesc').textContent = viewOf(st.view).d;
    chips($('horizons'), [10, 20, 30, 40].map((n) => ({ k: String(n), n: n + '년' })), String(st.horizon), (k) => { st.horizon = +k; save(); syncNums(); renderFut(); });
    $('futFlow').innerHTML = hasFlow() || st.age !== null ? '🗓️ ' + flowWords() : '';
    const p = planOf(st.plan), Y = st.horizon;
    $('futTitle').textContent = p.n + ' · ' + Y + '년 · ' + viewName();
    if (!Object.keys(S.norm(p.w)).length) { $('futKpis').innerHTML = '<p class="muted">이 바구니는 비어 있습니다. ‘내 숫자’ 탭에서 넣어 주세요.</p>'; ['futWarn', 'fan', 'futTable'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const m = mc(p);
    const T = totalWon();
    const k = goalKpis(m).concat([
      ['해마다 (가운데)', spct(m.ann.p50), '물가 빼기 전 · 10번 중 8번: ' + spct(m.ann.p10) + ' ~ ' + spct(m.ann.p90), ud(m.ann.p50)],
      [Y + '년 뒤 가운데', won(m.real.p50[Y]), '오늘 돈 가치 (그때 돈으로는 ' + won(m.nom.p50[Y]) + ')', ''],
      [Y + '년 뒤 나쁠 때', won(m.real.p10[Y]), '10번 중 1번은 이보다 적음', ''],
      [Y + '년 뒤 좋을 때', won(m.real.p90[Y]), '10번 중 1번은 이보다 많음', ''],
      ['시작보다 줄어 있을 확률', pct(m.belowStart, 0), '오늘 돈 가치로 ' + won(T) + '보다 적음', m.belowStart > 0.3 ? 'down' : ''],
    ]);
    $('futKpis').innerHTML = kpiHtml(k);
    const fw = [], Wf = S.norm(p.w);
    if (Wf.btc && st.view === 'hist') fw.push('🪙 <b>과거 그대로</b>에서는 비트코인의 2017년(+1,300%) 같은 해가 여러 번 뽑혀 숫자가 터무니없이 커집니다. 비트코인이 든 바구니는 ‘조심스럽게’나 ‘나쁘게’로 보세요.');
    else if (Wf.btc) fw.push('🪙 비트코인은 이 보는 눈에서 연 ' + pct(targets().btc, 0) + ' 평균에 흔들림을 과거의 절반으로 줄여 계산했습니다. 그래도 크게 흔들려, 비중이 크면 결과 폭이 아주 넓습니다.');
    if (st.view === 'hist') fw.push('📌 과거 26년은 한국·미국 주식과 금이 유난히 좋았던 때라, 이 결과는 가장 좋게 본 쪽에 가깝습니다.');
    $('futWarn').innerHTML = fw.map((x) => '<div class="warnrow"><p>' + x + '</p></div>').join('');
    const xt = []; for (let i = 0; i <= Y; i += Y > 30 ? 10 : Y > 20 ? 5 : Y > 10 ? 4 : Y > 4 ? 2 : 1) xt.push({ i, l: i === 0 ? '지금' : st.age !== null ? ageAt(i) : i + '년' });
    $('fan').innerHTML = lineChart([{ pts: m.real.p50, cls: 'l-main' }], { bands: [{ lo: m.real.p10, hi: m.real.p90, cls: 'band1' }, { lo: m.real.p25, hi: m.real.p75, cls: 'band2' }], fmt: won, xticks: xt, baseline: T, zero: true, label: '앞으로 그림' });
    const rows = [1, 3, 5, 10, 15, 20, 25, 30, 35, 40].filter((t) => t < Y).concat(Y);
    $('futTable').innerHTML = '<thead><tr><th>몇 년 뒤</th><th>나쁠 때(10%)</th><th>조금 나쁨(25%)</th><th>가운데</th><th>조금 좋음(75%)</th><th>좋을 때(90%)</th>' + (wdOn() ? '<th>돈이 남은 비율</th>' : '') + '</tr></thead><tbody>' +
      rows.map((t) => '<tr><td>' + t + '년' + (st.age !== null ? ' <small class="muted">' + ageAt(t) + '</small>' : '') + '</td><td>' + won(m.real.p10[t]) + '</td><td>' + won(m.real.p25[t]) + '</td><td><b>' + won(m.real.p50[t]) + '</b></td><td>' + won(m.real.p75[t]) + '</td><td>' + won(m.real.p90[t]) + '</td>' + (wdOn() ? '<td>' + pct(m.alive[t], 0) + '</td>' : '') + '</tr>').join('') + '</tbody>';
  }
  // ---------- 🕰️ 과거 ----------
  function renderPast() {
    chips($('pastPlans'), planList(), st.plan, pickPlan);
    const ys = G.START_YEARS;
    chips($('startYears'), ys.map((y) => ({ k: String(y), n: y + '년' })), String(st.startY), (k) => { st.startY = +k; save(true); renderPast(); });
    const p = planOf(st.plan), T = totalWon();
    if (!Object.keys(S.norm(p.w)).length) { $('pastTitle').textContent = '과거'; $('pastKpis').innerHTML = '<p class="muted">이 바구니는 비어 있습니다. ‘내 숫자’ 탭에서 넣어 주세요.</p>'; ['pastChart', 'crisisTable'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const b = S.backtest(H, p.w, D.ASSETS, { fromY: st.startY }), d = S.backtest(H, { deposit: 1 }, D.ASSETS, { fromY: st.startY });
    $('pastTitle').textContent = st.startY + '년 1월에 ' + won(T) + '을 ' + p.n + '에 넣었다면';
    const k = [
      ['지금(2026-12) 얼마', won(T * b.end), '물가를 빼고 ' + st.startY + '년 돈으로 치면 ' + won(T * b.endReal), ud(b.end - 1)],
      ['해마다 평균', spct(b.cagr), '물가 빼면 ' + spct(b.realCagr), ud(b.cagr)],
      ['가장 크게 빠진 폭', pct(b.mdd), b.mddAt ? b.mddAt.from + ' → ' + b.mddAt.to + (b.recovered ? ' · ' + b.recovered + '에 되찾음' : ' · 아직 못 되찾음') : '없음', 'down'],
      ['예금만 넣었다면', won(T * d.end), '차이 ' + (b.end >= d.end ? '+' : '') + won(T * (b.end - d.end)), ''],
    ];
    $('pastKpis').innerHTML = k.map((x) => '<div class="kpi"><span>' + esc(x[0]) + '</span><b class="' + x[3] + '">' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>').join('');
    const pts = [1].concat(b.path.map((q) => q.v)).map((v) => v * T), dp = [1].concat(d.path.map((q) => q.v)).map((v) => v * T);
    const xt = []; const n = b.path.length; const step = n > 200 ? 60 : n > 100 ? 36 : n > 48 ? 24 : 12;
    for (let i = 0; i <= n; i += step) xt.push({ i, l: String(st.startY + i / 12) });
    $('pastChart').innerHTML = lineChart([{ pts: dp, cls: 'l-dep' }, { pts, cls: 'l-main' }], { fmt: won, xticks: xt, baseline: T, label: '과거 그림' });
    const plans = [p, planOf('depo'), planOf('growth'), planOf('safe')].filter((x, i, arr) => arr.findIndex((z) => z.k === x.k) === i);
    $('crisisTable').innerHTML = '<thead><tr><th>때</th>' + plans.map((x) => '<th>' + esc(x.n) + '</th>').join('') + '</tr></thead><tbody>' +
      CRISES.map((c) => '<tr><td>' + esc(c.n) + ' <small class="muted">' + c.f + '→' + c.t + '</small></td>' + plans.map((x) => { const r = S.periodReturn(bt(x), c.f, c.t); return '<td class="' + ud(r) + '">' + spct(r) + '<br><small class="muted">' + (r > 0 ? '+' : '') + won(T * r) + '</small></td>'; }).join('') + '</tr>').join('') + '</tbody>';
  }

  // ---------- 🧱 자산 ----------
  function assetStats(a) {
    const b = S.backtest(H, { [a.k]: 1 }, D.ASSETS, { fromY: a.k === 'btc' ? 2015 : 2001 });
    let vol = 0; const r = b.years.map((y) => y.ret); const mean = r.reduce((s, x) => s + x, 0) / r.length; vol = Math.sqrt(r.reduce((s, x) => s + (x - mean) ** 2, 0) / (r.length - 1));
    return Object.assign(b, { vol });
  }
  function renderAsset() {
    const ck = { ok: '<span class="ck ok">✔ 확인</span>', diff: '<span class="ck diff">≈ 조금 다름</span>', need: '<span class="ck need">? 확인 필요</span>' };
    $('assetCards').innerHTML = Object.keys(D.GROUPS).map((g) => '<h3 class="gh"><span class="dot" style="background:' + GCOL[g] + '"></span>' + D.GROUPS[g] + '</h3>' +
      D.ASSETS.filter((a) => a.grp === g).map((a) => {
        const s = assetStats(a);
        const spark = lineChart([{ pts: [1].concat(s.path.map((q) => q.v)), cls: 'l-main' }], { h: 120, fmt: (v) => v.toFixed(v >= 10 ? 0 : 1) + '배', label: a.n + ' 지난 흐름' });
        return '<div class="card asset" style="border-left-color:' + GCOL[a.grp] + '"><div class="ah"><b>' + a.e + ' ' + esc(a.n) + '</b>' + ck[a.chk] + '</div>' +
          '<p class="now">📍 ' + esc(a.now) + '</p>' +
          '<div class="nums"><div><span>' + (a.k === 'btc' ? '2015~' : '2001~') + ' 연평균</span><b class="' + ud(s.cagr) + '">' + spct(s.cagr) + '</b></div><div><span>최대 하락(달)</span><b class="down">' + pct(s.mdd) + '</b></div><div><span>나쁜 해</span><b>' + s.worst.y + ' <i class="down">' + spct(s.worst.ret, 0) + '</i></b></div><div><span>좋은 해</span><b>' + s.best.y + ' <i class="up">' + spct(s.best.ret, 0) + '</i></b></div><div><span>손실 해</span><b>' + s.lossYears + '/' + s.nYears + '</b></div><div><span>흔들림(해)</span><b>' + pct(s.vol, 0) + '</b></div></div>' +
          '<div class="spark">' + spark + '</div>' +
          '<table class="kv"><tr><td>세금</td><td>' + esc(a.tax) + '</td></tr><tr><td>보호·위험</td><td>' + esc(a.prot) + '</td></tr><tr><td>꺼내 쓰기</td><td>' + esc(a.liq) + '</td></tr><tr><td>좋은 점</td><td>' + esc(a.good) + '</td></tr><tr><td>주의</td><td>' + esc(a.bad) + '</td></tr><tr><td>과거 기록</td><td>' + esc(H.notes[Object.keys(a.proxy)[0]] || '') + (Object.keys(a.proxy).length > 1 ? ' (섞어서 대략)' : '') + '</td></tr></table></div>';
      }).join('')).join('');
  }

  // ---------- 🧾 세금 ----------
  function renderTax() {
    const fin = st.fin * 1e4, other = st.other * 1e4;
    const r = S.yearTax({ fin, other, other2: st.other2 * 1e4, split: st.split }), one = S.yearTax({ fin, other });
    $('taxOut').innerHTML = '<div class="sumrow"><div><span>먼저 떼는 세금(15.4%)</span><b>' + won(r.withheld) + '</b></div><div><span>종합과세로 더 낼 몫(어림)</span><b class="' + (r.extra ? 'down' : '') + '">' + (r.extra ? '+' + won(r.extra) : '없음') + '</b></div><div><span>세금 합계(어림)</span><b>' + won(r.total) + '</b></div><div><span>세후</span><b>' + won(fin - r.total) + '</b></div></div>' +
      (st.split && one.total > r.total ? '<p class="okc small">부부가 나누면 혼자 받을 때보다 약 <b>' + won(one.total - r.total) + '</b> 덜 냅니다(' + (st.other2 ? '배우자 다른 소득 ' + wonw(st.other2 * 1e4) + ' 반영' : '배우자는 다른 소득이 없다고 봄') + ').</p>' : '') +
      ((st.split ? fin / 2 : fin) > 1e7 ? '<p class="small">🏥 ' + (st.split ? '한 사람 몫 ' : '') + '이자+배당이 1,000만 원을 넘어 <b>건강보험료</b> 계산에 금융소득 전액이 들어갑니다(피부양자는 소득 2,000만 원 넘으면 빠짐).</p>' : '');
    const ck = { ok: '<span class="ck ok">✔</span>', diff: '<span class="ck diff">≈</span>', need: '<span class="ck need">?</span>' };
    $('rules').innerHTML = D.RULES.map((r2) => '<div class="rule"><div class="rt">' + ck[r2.chk] + ' <b>' + esc(r2.t) + '</b></div><div class="rv">' + esc(r2.v) + '</div><div class="rd muted">' + esc(r2.d) + ' · ' + esc(r2.src) + '</div></div>').join('');
    const tips = [
      '<b>예금 10억 × 3.6% = 이자 3,600만 원</b> → 2,000만 원을 넘어 금융소득종합과세. 다른 소득이 많을수록 세율이 올라감.',
      '<b>금융소득에 안 잡히는 곳</b>: 국내 주식·국내 주식형 ETF의 사고판 차익, 해외주식 직접 투자 차익(양도세 22%, 250만 원 공제), KRX 금현물 차익.',
      '<b>세금 혜택 통장</b>: ISA(번 돈 200만 원까지 비과세, 넘는 몫 9.9%), 연금저축·IRP(넣을 때 세금 돌려받고 55세 넘어 3.3~5.5%).',
      '<b>고배당 분리과세(2026~2028)</b>: 조건 맞는 고배당 상장사를 <b>직접</b> 사면 2,000만 원까지 14% 등으로 끝낼 수 있음(ETF·리츠는 아님).',
      '<b>부부 나누기</b>: 배우자에게 10년 동안 6억 원까지는 증여세 없이 넘길 수 있어, 금융소득 2,000만 원 기준을 두 사람이 따로 씀.',
      '<b>집</b>: 1주택이면 양도세 비과세(2년 보유, 12억까지), 종부세는 2027년분부터 실거주 1주택 14억까지 안 냄. 2채부터는 취득세가 8~12%로 뜀.',
    ];
    $('taxTips').innerHTML = tips.map((t) => '<li>' + t + '</li>').join('');
  }
  $('finFrom').addEventListener('click', () => { st.fin = firstYear(planOf(st.plan)).fin / 1e4; save(); syncNums(); renderTax(); });

  // ---------- ✏️ 내 숫자 ----------
  const COLS = { dep: '예금·파킹', kbond: '한국 국채', ust: '미국 국채(원화)', kospi: '코스피·고배당', sp500: 'S&P500·미국 배당', ndx: '나스닥100', house: '집·상가(월세 포함)', gold: '금', btc: '비트코인', cpi: '물가' };
  const cur = () => st.mine.find((b) => b.k === st.cur) || st.mine[0];
  function say(id, t) { const el = $(id); el.textContent = t; clearTimeout(el._t); el._t = setTimeout(() => { el.textContent = ''; }, 7000); }
  // 두 번 눌러야 하는 단추(지우기·처음으로)
  function twice(btn, fn) {
    const label = btn.textContent; let t = 0;
    const back = () => { clearTimeout(t); delete btn.dataset.sure; btn.textContent = label; };
    btn.addEventListener('click', () => { if (btn.dataset.sure) { back(); fn(); return; } btn.dataset.sure = '1'; btn.textContent = '정말이면 한 번 더 누르기'; t = setTimeout(back, 4000); });
    return back;
  }
  function replaceAll(o) { Object.assign(st, G.clean(o, D)); rowsFor = ''; save(); syncNums(); render(); }
  function addBasket(from) {
    if (st.mine.length >= G.MAX_MINE) return false;
    keep();
    const u = cur().u, b = { k: G.newKey(st.mine), n: G.cleanName(from ? '내 ' + from.n.replace(/^\S+\s/, '') : '', st.mine.length), u, w: from ? G.toUnit(from.w, u, st.total) : {} };
    st.mine.push(b); st.cur = st.plan = b.k; save();
    return true;
  }

  let rowsFor = '';
  function buildRows() { // 칸은 바구니·단위가 바뀔 때만 새로 그림(넣는 중에 커서가 안 튀게)
    const b = cur();
    rowsFor = b.k + b.u;
    $('bRows').innerHTML = Object.keys(D.GROUPS).map((g) => '<p class="gl"><span class="dot" style="background:' + GCOL[g] + '"></span>' + D.GROUPS[g] + '</p>' +
      D.ASSETS.filter((a) => a.grp === g).map((a) => '<div class="arow"><label for="b_' + a.k + '">' + a.e + ' ' + esc(a.n) + '</label><span class="inp"><input type="number" id="b_' + a.k + '" data-a="' + a.k + '" min="0" step="any" inputmode="decimal" placeholder="0"><i>' + (b.u === 'won' ? '만 원' : '%') + '</i></span><output id="o_' + a.k + '" for="b_' + a.k + '"></output></div>').join('')).join('');
  }
  function fillRows() {
    const b = cur(), t = G.sum(b.w), am = G.amounts(b.w, st.total), w = b.u === 'won' ? am : b.w, show = (v) => (!v ? '' : b.u === 'won' ? v : G.showPct(v));
    D.ASSETS.forEach((a) => {
      const el = $('b_' + a.k); if (document.activeElement !== el) el.value = show(w[a.k]);
      $('o_' + a.k).innerHTML = am[a.k] ? '<b>' + won(am[a.k] * 1e4) + '</b><small>' + G.showPct(b.w[a.k] / t * 100) + '%</small>' : '';
    });
    const off = b.u === 'pct' && t > 0 && Math.abs(t - 100) > 0.049;
    $('bSum').innerHTML = !t ? '아직 비어 있습니다. 칸에 숫자를 넣거나, 위에서 다른 바구니를 가져오세요.' : b.u === 'won' ? '합계 <b>' + wonw(totalWon()) + '</b> <span class="muted">— ‘가진 돈’도 이 합계로 맞춥니다.</span>'
      : '합계 <b class="' + (off ? 'down' : 'okc') + '">' + (+t.toFixed(1)) + '%</b>' + (off ? ' <span class="muted">— 100%가 아니어도 비율대로 나눠 계산합니다.</span>' : '');
    $('bFit').hidden = !off;
    $('bDel').hidden = st.mine.length < 2; $('bAdd').hidden = st.mine.length >= G.MAX_MINE; $('bUndo').hidden = !undo;
  }
  $('bRows').addEventListener('input', (e) => {
    const k = e.target.dataset.a; if (!k) return;
    const b = cur(); let v = G.num(e.target.value, 0, G.W_MAX, 0);
    if (b.u === 'won') { // 만 원 단위. 다른 칸은 넣은 그대로 두고, 모두 합쳐 1,000억을 넘으면 이 칸만 줄인다
      b.w = G.amounts(b.w, st.total); delete b.w[k];
      v = Math.min(Math.round(v), G.W_MAX - G.sum(b.w));
    }
    if (v > 0) b.w[k] = v; else delete b.w[k];
    if (b.u === 'won' && G.sum(b.w) > 0) st.total = G.sum(b.w) / 1e4;
    st.plan = b.k; save(); syncNums(); fillRows(); soon();
  });
  $('bRows').addEventListener('change', (e) => { const k = e.target.dataset.a; if (k) { const b = cur(), w = b.u === 'won' ? G.amounts(b.w, st.total) : b.w; e.target.value = !w[k] ? '' : b.u === 'won' ? w[k] : G.showPct(w[k]); } });
  $('bName').addEventListener('input', (e) => { const b = cur(); b.n = G.cleanName(e.target.value, st.mine.indexOf(b)); save(); $('bUndo').hidden = true; renderMyChips(); });
  $('bName').addEventListener('change', (e) => { e.target.value = cur().n; });
  $('bAdd').addEventListener('click', () => { if (addBasket(null)) { render(); $('bName').focus(); } });
  $('bClear').addEventListener('click', () => { keep(); cur().w = {}; save(); render(); });
  $('bFit').addEventListener('click', () => { keep(); const b = cur(); b.w = G.percents(b.w); save(); render(); });
  $('bUndo').addEventListener('click', () => { if (!undo) return; const o = Object.assign(JSON.parse(undo), { tab: st.tab }, whole ? {} : { vs: st.vs, startY: st.startY }); undo = null; replaceAll(o); });
  const delBack = twice($('bDel'), () => { if (st.mine.length < 2) return; keep(); const k = cur().k; st.mine = st.mine.filter((b) => b.k !== k); st.cur = st.mine[0].k; if (st.plan === k) st.plan = st.cur; save(); render(); });
  $('bFrom').addEventListener('change', (e) => {
    const src = planList().find((p) => p.k === e.target.value); e.target.value = '';
    if (!src) return;
    keep(); const b = cur(); b.w = G.toUnit(src.w, b.u, st.total); st.plan = b.k; save(); render();
    say('bMsg', '‘' + src.n + '’의 나눔을 가져왔습니다. 마음에 안 들면 ‘방금 것 되돌리기’를 누르세요.');
  });

  function renderMyChips() {
    chips($('myPlans'), planList(), st.plan, pickPlan);
    chips($('bChips'), st.mine.map((b) => ({ k: b.k, n: '🎚️ ' + b.n })), cur().k, (k) => { st.cur = st.plan = k; save(); render(); });
  }
  function renderMy() {
    const p = planOf(st.plan), b = cur(), Y = st.horizon;
    renderMyChips();
    $('flowText').innerHTML = '🗓️ ' + flowWords();
    if (!Object.keys(S.norm(p.w)).length) $('myKpis').innerHTML = '<p class="muted">이 바구니는 비어 있습니다. 아래 ‘내 바구니’에 금액을 넣어 주세요.</p>';
    else {
      const m = mc(p), f = firstYear(p), past = bt(p);
      $('myKpis').innerHTML = kpiHtml(goalKpis(m).concat([
        [inYears(Y) + ' 가운데', won(m.real.p50[Y]), '오늘 돈 가치 · ' + viewSay(), ''],
        [inYears(Y) + ' 나쁠 때', won(m.real.p10[Y]), '10번 중 1번은 이보다 적음', ''],
        ['첫해 세후 현금', won(f.net / 12) + '/달', '한 해 이자·배당·월세 ' + won(f.inc.total) + ' - 세금 ' + won(f.tx.total) + ' · ' + taxWho(), ''],
        ['과거에 가장 크게 빠진 폭', pct(past.mdd), '이 돈이면 ' + won(totalWon() * past.mdd), 'down'],
      ]));
    }
    // 내 바구니
    if (document.activeElement !== $('bName')) $('bName').value = b.n;
    chips($('bUnit'), [{ k: 'won', n: '금액으로 (만 원)' }, { k: 'pct', n: '비율로 (%)' }], b.u, (u) => { const c = cur(); if (c.u === u) return; c.w = G.toUnit(c.w, u, st.total); c.u = u; save(); render(); });
    $('bFrom').innerHTML = '<option value="">고르면 바로 채워집니다</option>' + planList().filter((x) => x.k !== b.k).map((x) => '<option value="' + esc(x.k) + '">' + esc(x.n) + '</option>').join('');
    if (rowsFor !== b.k + b.u) { delBack(); buildRows(); }
    fillRows();
    // 다른 바구니와 차이
    const mine = G.amounts(b.w, st.total), to = G.amounts(D.PLANS.find((x) => x.k === st.vs).w, st.total);
    chips($('vsChips'), D.PLANS, st.vs, (k) => { st.vs = k; save(true); renderMy(); });
    $('vsTable').innerHTML = !G.sum(b.w) ? '<p class="muted small">위 칸에 금액을 넣으면 나옵니다.</p>' : '<table class="mix"><thead><tr><th>자산</th><th>내 것</th><th>견줄 것</th><th>차이</th></tr></thead><tbody>' + D.ASSETS.filter((a) => mine[a.k] || to[a.k]).map((a) => {
      const x = mine[a.k] || 0, z = to[a.k] || 0, d = z - x;
      return '<tr><td>' + a.e + ' ' + esc(a.n) + '</td><td>' + (x ? won(x * 1e4) : '-') + '</td><td>' + (z ? won(z * 1e4) : '-') + '</td><td class="' + (d > 0 ? 'up' : d < 0 ? 'down' : 'muted') + '">' + (d ? (d > 0 ? '+' : '') + won(d * 1e4) : '같음') + '</td></tr>';
    }).join('') + '</tbody></table>';
    fillRates();
  }

  // 금리·배당률·앞으로 수익률
  (function buildRates() {
    const row = (id, attr, label, ph) => '<div class="arow two"><label for="' + id + '">' + label + '</label><span class="inp"><input type="number" id="' + id + '" ' + attr + ' step="any" inputmode="decimal" placeholder="' + ph + '"><i>%</i></span></div>';
    $('yRows').innerHTML = D.ASSETS.filter((a) => a.it !== 'none').map((a) => row('y_' + a.k, 'data-y="' + a.k + '" min="0"', a.e + ' ' + esc(a.n), a.y)).join('');
    $('tRows').innerHTML = Object.keys(COLS).map((c) => row('t_' + c, 'data-t="' + c + '"', esc(COLS[c]), +(D.VIEWS.base.t[c] * 100).toFixed(2))).join('');
  })();
  function fillRates() {
    D.ASSETS.forEach((a) => { const el = $('y_' + a.k); if (el && document.activeElement !== el) el.value = st.y[a.k] === undefined ? '' : st.y[a.k]; });
    Object.keys(COLS).forEach((c) => { const el = $('t_' + c); if (document.activeElement !== el) el.value = st.t[c] === undefined ? '' : st.t[c]; });
    const n = Object.keys(st.y).length + Object.keys(st.t).length + (st.drag !== G.LIM.drag[2] ? 1 : 0);
    $('rateState').textContent = n ? '내 숫자 ' + n + '칸 쓰는 중' : '지금은 모두 기본값';
    $('rateReset').hidden = !n;
  }
  $('rateBox').addEventListener('input', (e) => {
    const y = e.target.dataset.y, t = e.target.dataset.t; if (!y && !t) return;
    const v = G.num(e.target.value, y ? G.Y_LIM[0] : G.T_LIM[0], y ? G.Y_LIM[1] : G.T_LIM[1], null), o = y ? st.y : st.t;
    if (v === null) delete o[y || t]; else o[y || t] = v;
    if (t) st.view = Object.keys(st.t).length ? 'my' : st.view === 'my' ? 'base' : st.view;
    save(); soon();
  });
  $('rateBox').addEventListener('change', (e) => { const y = e.target.dataset.y, t = e.target.dataset.t; if (y || t) { const v = (y ? st.y : st.t)[y || t]; e.target.value = v === undefined ? '' : v; } });
  $('rateReset').addEventListener('click', () => { keep(); st.y = {}; st.t = {}; st.drag = G.LIM.drag[2]; if (st.view === 'my') st.view = 'base'; save(); syncNums(); render(); });

  // 다른 기기로 옮기기
  $('mvCopy').addEventListener('click', () => {
    const t = '10억플랜 내 숫자 ' + JSON.stringify(st), box = $('mvBox'); box.value = t; box.focus(); box.select();
    const done = () => say('mvMsg', '복사했습니다. 다른 기기의 이 칸에 붙여 넣고 ‘불러오기’를 누르세요.');
    const hand = () => { let ok = false; try { ok = document.execCommand('copy'); } catch (x) { /* 아래 안내로 */ } if (ok) done(); else say('mvMsg', '위 글을 길게 눌러 직접 복사해 주세요.'); };
    if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(done, hand); else hand();
  });
  $('mvLoad').addEventListener('click', () => {
    const t = $('mvBox').value, i = t.indexOf('{'), j = t.lastIndexOf('}'); let o = null;
    try { o = JSON.parse(t.slice(i, j + 1)); } catch (x) { /* 아래에서 알림 */ }
    if (!o || typeof o !== 'object' || o.total === undefined || !Array.isArray(o.mine)) { say('mvMsg', '10억 플랜에서 복사한 글이 아니거나 일부가 잘렸습니다. 다시 복사해 주세요.'); return; }
    keep(true); replaceAll(Object.assign(o, { tab: 'my' })); say('mvMsg', '불러왔습니다. 잘못 불러왔으면 ‘내 바구니’의 ‘방금 것 되돌리기’를 누르세요.');
  });
  twice($('mvReset'), () => { keep(true); replaceAll({ tab: 'my' }); goTab('my'); });
  document.querySelectorAll('[data-go]').forEach((el) => el.addEventListener('click', () => goTab(el.dataset.go, el.dataset.at)));

  // ---------- ℹ️ 설명 ----------
  function renderInfo() {
    const n = H.notes;
    const m = [
      '과거 기록은 2001년 1월~2026년 12월의 <b>달마다 원화 수익률</b>입니다. 해마다 1월에 처음 비중으로 다시 맞춘다고 보고, 세금·수수료는 빼기 전입니다.',
      '자산마다 쓴 원자료: ' + ['dep', 'kbond', 'kospi', 'sp500', 'ndx', 'ust', 'gold', 'house', 'btc', 'cpi', 'fx'].map((c) => '<br>· ' + esc(n[c])).join(''),
      '‘앞으로’는 실제 26개 해를 무작위로 2,000번 이어 붙입니다(같은 씨앗이라 늘 같은 결과). 보는 눈에 따라 줄마다 평균만 옮기고 흔들림은 그대로 둡니다. 단 비트코인은 2017년 같은 해가 결과를 부풀리지 않게 흔들림을 절반으로 줄입니다(과거 그대로 빼고). 비트코인 기록이 없는 2001~2014년이 뽑히면 비트코인만 있는 해에서 따로 뽑습니다.',
      '더 넣는 돈·꺼내 쓰는 돈·연금은 달마다 나눠 움직이므로 그해 한가운데에 움직인 것으로 어림하고, 물가만큼 늘려 셉니다. 연금은 꺼내 쓸 돈에서 뺍니다.',
      '‘첫해 들어오는 돈’은 지금(2026년 12월) 예금 금리·배당률·임대수익률을 그대로 곱한 값입니다.',
      '세금 계산은 어림값입니다(배당 가산·각종 공제 빼고). 집 월세는 2천만 원까지 14%(경비 50%, 월세 말고 합쳐 내는 소득이 2천만 원 이하면 200만 원 더 뺌)와 합쳐 내기 가운데 적은 쪽, 상가·오피스텔 월세는 늘 다른 소득과 합쳐 경비 40%로 봅니다. 건강보험료는 넣지 않았습니다.',
      '한계: 주택은 전국 지수라 서울 아파트와 다르고, 상가·오피스텔·리츠·배당 ETF는 비슷한 줄로 대신 봤습니다. 2026년 12월은 24일 무렵까지입니다.',
    ];
    $('method').innerHTML = m.map((x) => '<li>' + x + '</li>').join('');
    $('refs').innerHTML = D.REFS.map((r) => '<li><a href="' + esc(r.u) + '" target="_blank" rel="noopener">' + esc(r.n) + '</a> <span class="muted">(' + esc(r.l) + ')</span> — ' + esc(r.use) + '</li>').join('');
    $('appInfo').innerHTML = '10억 플랜 v' + APP_VERSION + ' · 숫자 기준일 ' + D.ASOF + ' · 과거 기록 만든 날 ' + esc(n.made) + '<br>무료 · 만든이 단디';
    $('updBox').innerHTML = window.updButton ? window.updButton(APP_VERSION) : '';
  }

  function render() {
    if (!H) return;
    ({ plan: renderPlan, my: renderMy, cmp: renderCmp, fut: renderFut, past: renderPast, asset: renderAsset, tax: renderTax, info: renderInfo })[st.tab]();
  }

  $('ver').textContent = 'v' + APP_VERSION;
  // 받는 중(0.4초 넘을 때만)·실패 안내를 맨 위에
  const note = document.createElement('div'); note.className = 'card'; note.textContent = '과거 기록을 받는 중…';
  const slow = setTimeout(() => document.querySelector('main').prepend(note), 400);
  fetch('data/history.json').then((r) => { if (!r.ok) throw new Error('응답 ' + r.status); return r.json(); }).then((h) => { H = S.loadHistory(h); clearTimeout(slow); note.remove(); showTab(st.tab); })
    .catch((e) => {
      clearTimeout(slow); document.querySelector('main').prepend(note);
      note.innerHTML = '<span class="down">과거 기록을 받지 못했습니다(' + esc(e instanceof SyntaxError ? '받은 자료가 깨졌어요' : e.message) + ').</span><button class="btn block" type="button" onclick="location.reload()">다시 불러오기</button>';
    });

})();
