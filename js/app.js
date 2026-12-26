/* 화면 — 계산은 Sim, 숫자·설명은 DATA */
(function () {
  'use strict';
  const APP_VERSION = '0.1.2';
  const D = window.DATA, S = window.Sim;
  const A = {}; D.ASSETS.forEach((a) => { A[a.k] = a; });
  const GCOL = { keep: '#3d5a80', income: '#2ec4b6', grow: '#8e5bd6', real: '#d99a00' };
  const KEY = 'billion-plan-v1';
  const CUSTOM = { k: 'custom', n: '🎚️ 내 마음대로', s: '직접 나누기', d: '아래 칸에서 자산마다 비중을 바꿔 보세요.' };

  // ---------- 저장 ----------
  const st = Object.assign({ plan: 'balance', total: 10, wd: 0, custom: null, futPlan: 'balance', view: 'base', horizon: 20, drag: 0.5, pastPlan: 'balance', startY: 2001, tab: 'plan', fin: 3000, other: 0, split: false }, load());
  if (!st.custom) st.custom = Object.assign({}, D.PLANS.find((p) => p.k === 'balance').w);
  function load() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(KEY, JSON.stringify(st)); } catch (e) { /* 저장 못 해도 계산은 됨 */ } }

  // ---------- 모양 ----------
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  const pct = (x, d) => (x === null || x === undefined || isNaN(x)) ? '-' : (x * 100).toFixed(d === undefined ? 1 : d) + '%';
  const spct = (x, d) => (x === null || x === undefined || isNaN(x)) ? '-' : (x > 0 ? '+' : '') + pct(x, d);
  const ud = (x) => (x > 0.0005 ? 'up' : x < -0.0005 ? 'down' : '');
  function won(v) { // 원 → '12.3억' / '3,055만'
    const a = Math.abs(v);
    if (a >= 1e8) return (v / 1e8).toFixed(a >= 1e10 ? 0 : a >= 1e9 ? 1 : 2).replace(/\.0+$/, '') + '억';
    if (a >= 1e4) return Math.round(v / 1e4).toLocaleString('ko-KR') + '만';
    return Math.round(v).toLocaleString('ko-KR') + '원';
  }
  const totalWon = () => Math.max(0.1, +st.total || 10) * 1e8;
  const planList = () => D.PLANS.concat([Object.assign({}, CUSTOM, { w: st.custom })]);
  const planOf = (k) => planList().find((p) => p.k === k) || D.PLANS[2];

  let H = null;
  const cacheBT = {}, cacheMC = {};
  function bt(p) { const key = p.k + JSON.stringify(p.w); return cacheBT[key] || (cacheBT[key] = S.backtest(H, p.w, D.ASSETS, {})); }
  function mc(p, o) {
    const key = [p.k, JSON.stringify(p.w), o.view, o.years, o.wd, o.drag].join('|');
    return cacheMC[key] || (cacheMC[key] = S.monteCarlo(H, p.w, D.ASSETS, { years: o.years, sims: 2000, view: o.view, targets: D.VIEWS[o.view].t, withdrawMonthly: o.wd * 1e4, drag: o.drag, start: totalWon() }));
  }

  // ---------- 탭 ----------
  document.querySelectorAll('.tab').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab)));
  function showTab(t) {
    st.tab = t; save();
    document.querySelectorAll('.tab').forEach((b) => b.classList.toggle('on', b.dataset.tab === t));
    document.querySelectorAll('main > section').forEach((s) => { s.hidden = s.id !== 'tab-' + t; });
    render();
  }

  function chips(el, items, cur, onPick) {
    el.innerHTML = items.map((it) => '<button type="button" class="chip' + (it.k === cur ? ' on' : '') + '" data-k="' + esc(it.k) + '">' + esc(it.n) + '</button>').join('');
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
    $('nowfoot').textContent = '2026년 12월 숫자 (기준일 ' + D.ASOF + '). 금리·지수는 날마다 바뀝니다.';
    chips($('planChips'), planList(), st.plan, (k) => { st.plan = k; save(); renderPlan(); });
    const p = planOf(st.plan);
    $('planDesc').innerHTML = '<b>' + esc(p.s) + '</b> · ' + esc(p.d);
    $('total').value = st.total; $('wd').value = st.wd;
    const W = S.norm(p.w), T = totalWon();

    // 막대
    const order = D.ASSETS.filter((a) => W[a.k]);
    $('stack').innerHTML = order.map((a) => '<i style="width:' + (W[a.k] * 100).toFixed(2) + '%;background:' + GCOL[a.grp] + ';opacity:' + (0.55 + 0.45 * ((a.risk % 3) / 2)).toFixed(2) + '" title="' + esc(a.n) + ' ' + pct(W[a.k], 0) + '"></i>').join('');
    $('mixRows').innerHTML = '<table class="mix"><thead><tr><th>자산</th><th>비중</th><th>금액</th><th>지금 이자·배당</th></tr></thead><tbody>' +
      order.map((a) => '<tr><td><span class="dot" style="background:' + GCOL[a.grp] + '"></span>' + a.e + ' ' + esc(a.n) + '</td><td>' + pct(W[a.k], W[a.k] * 100 % 1 ? 1 : 0) + '</td><td>' + won(T * W[a.k]) + '</td><td>' + (a.y ? a.y.toFixed(1) + '%' : '없음') + '</td></tr>').join('') +
      '</tbody></table><p class="small muted">' + Object.keys(D.GROUPS).map((g) => '<span class="dot" style="background:' + GCOL[g] + '"></span>' + D.GROUPS[g]).join(' &nbsp; ') + '</p>';

    // 내 마음대로
    $('customBox').hidden = p.k !== 'custom';
    if (p.k === 'custom') {
      $('sliders').innerHTML = D.ASSETS.map((a) => '<div class="sl"><label for="w_' + a.k + '">' + a.e + ' ' + esc(a.n) + '</label><input type="range" id="w_' + a.k + '" min="0" max="100" step="5" value="' + (st.custom[a.k] || 0) + '"><output>' + (st.custom[a.k] || 0) + '</output></div>').join('');
      $('sliders').oninput = (e) => {
        if (e.target.type !== 'range') return;
        const k = e.target.id.slice(2); st.custom[k] = +e.target.value; e.target.nextElementSibling.textContent = e.target.value; save();
        clearTimeout(renderPlan.t); renderPlan.t = setTimeout(renderPlanNums, 120);
      };
    }
    renderPlanNums();
  }

  function renderPlanNums() {
    const p = planOf(st.plan), W = S.norm(p.w), T = totalWon();
    if (!Object.keys(W).length) { $('kpis').innerHTML = '<p class="muted">비중을 하나 이상 넣어 주세요.</p>'; ['incomeBox', 'warns', 'steps'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    if (p.k === 'custom') { // 막대·표만 다시
      const order = D.ASSETS.filter((a) => W[a.k]);
      $('stack').innerHTML = order.map((a) => '<i style="width:' + (W[a.k] * 100).toFixed(2) + '%;background:' + GCOL[a.grp] + '"></i>').join('');
      $('mixRows').querySelector('tbody').innerHTML = order.map((a) => '<tr><td><span class="dot" style="background:' + GCOL[a.grp] + '"></span>' + a.e + ' ' + esc(a.n) + '</td><td>' + pct(W[a.k], 0) + '</td><td>' + won(T * W[a.k]) + '</td><td>' + (a.y ? a.y.toFixed(1) + '%' : '없음') + '</td></tr>').join('');
    }
    const b = bt(p), m = mc(p, { view: 'base', years: 20, wd: +st.wd || 0, drag: 0.5 });
    const inc = S.income(p.w, D.ASSETS, T);
    const fin = inc.interest + inc.dividend, tx = S.finTax(fin, 0);
    const rentTax = inc.rent * 0.154 * 0.5; // 월세: 2천만 원 이하 분리과세(필요경비 50%) 어림
    const net = inc.total - tx.total - rentTax;
    const k = [
      ['과거 연평균', spct(b.cagr), '2001~2026 · 물가 빼면 ' + spct(b.realCagr), ud(b.cagr)],
      ['가장 크게 빠진 폭', pct(b.mdd), b.mddAt ? b.mddAt.from + ' → ' + b.mddAt.to : '없음', 'down'],
      ['손실 난 해', b.lossYears + '번 / ' + b.nYears + '년', '가장 나쁜 해 ' + b.worst.y + ' ' + spct(b.worst.ret), ''],
      ['20년 뒤 (가운데)', won(m.real.p50[20]), '오늘 돈 가치 · 조심스럽게 본 값', ''],
      ['20년 뒤 (나쁠 때)', won(m.real.p10[20]), '10번 중 1번은 이보다 적음', ''],
      ['첫해 세후 현금', won(net / 12) + '/달', '한 해 ' + won(net) + ' (세전 ' + won(inc.total) + ')', ''],
    ];
    if (+st.wd > 0) k.push(['20년 돈이 버틴 비율', pct(m.success, 0), '한 달 ' + won(st.wd * 1e4) + '씩(물가만큼 늘려) 꺼내 쓸 때', m.success >= 0.9 ? 'okc' : m.success >= 0.7 ? '' : 'down']);
    $('kpis').innerHTML = k.map((x) => '<div class="kpi"><span>' + esc(x[0]) + '</span><b class="' + x[3] + '">' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>').join('');

    // 경고
    const w = [];
    if (tx.comp) w.push(['🧾', '이자+배당이 한 해 <b>' + won(fin) + ' 원</b>으로 <b>2,000만 원을 넘어 금융소득종합과세</b> 대상입니다(' + (tx.extra >= 1e5 ? '다른 소득이 없어도 더 낼 세금 약 ' + won(tx.extra) + ' 원' : '다른 소득이 없으면 더 낼 세금은 거의 없지만, 사업·근로소득이 있으면 그 세율로 늘어남') + '). 건강보험료에도 잡힙니다. 부부 나누기·ISA·연금·해외주식 직접·국내 주식형 ETF 같은 길을 세금 탭에서 보세요.']);
    else if (fin > 1e7) w.push(['🏥', '이자+배당이 한 해 ' + won(fin) + ' 원으로 1,000만 원을 넘어 <b>건강보험료</b>(지역가입자·피부양자)에 금융소득 전액이 잡힙니다.']);
    const dep = T * ((W.deposit || 0) + (W.cash || 0));
    if (dep > 1e8) w.push(['🏦', '예금·파킹이 ' + won(dep) + '입니다. 예금자보호는 금융회사마다 1억 원이라 <b>' + Math.ceil(dep / 1e8) + '곳 넘게</b> 나눠야 전부 보호됩니다.']);
    if ((W.btc || 0) + (W.ndx || 0) + (W.kospi || 0) >= 0.4) w.push(['🎢', '주식·코인 비중이 커서 <b>1년 안에 ' + pct(Math.min(-0.25, b.mdd), 0) + ' 넘게 빠지는 때</b>가 올 수 있습니다. 그때 팔지 않고 버틸 수 있는지가 이 바구니의 핵심입니다.']);
    if (W.apt || W.shop) w.push(['🏠', '집은 취득세(1주택 1~3%, 다주택 8~12%)·보유세·중개비가 크고 팔기까지 오래 걸립니다. 서울 전역·경기 12곳은 <b>토지거래허가(2년 실거주)</b>, 대출 한도 6억/4억/2억. 과거 기록은 <b>전국</b> 주택 지수라 서울 아파트와 다릅니다.']);
    if (W.btc && b.holes) w.push(['🪙', '비트코인은 2015년 전 기록이 없어 그 전 기간은 예금으로 계산했습니다.']);
    if (b.mddAt && b.mddAt.to >= '2026-01') w.push(['📉', '이 바구니가 가장 크게 빠진 때는 <b>바로 올해 하반기</b>(' + b.mddAt.from + ' → ' + b.mddAt.to + ')입니다. 코스피 -48%·금 -34%에 원화가 강해져(1,556→1,341원) 해외 자산까지 함께 내렸습니다.']);
    $('warns').innerHTML = w.map((x) => '<div class="warnrow"><span>' + x[0] + '</span><p>' + x[1] + '</p></div>').join('');

    // 들어오는 돈
    const tl = { interest: '이자', dividend: '배당', rent: '월세', none: '-' };
    $('incomeBox').innerHTML = '<table class="mix"><thead><tr><th>자산</th><th>금액</th><th>비율</th><th>한 해</th><th>종류</th></tr></thead><tbody>' +
      inc.rows.filter((r) => r.inc > 0).map((r) => '<tr><td>' + A[r.k].e + ' ' + esc(A[r.k].n) + '</td><td>' + won(r.amt) + '</td><td>' + pct(r.y) + '</td><td>' + won(r.inc) + '</td><td>' + tl[r.type] + '</td></tr>').join('') +
      '</tbody></table>' +
      '<div class="sumrow"><div><span>세전 한 해</span><b>' + won(inc.total) + '</b></div><div><span>이자·배당 세금(어림)</span><b class="down">-' + won(tx.total) + '</b></div>' + (inc.rent ? '<div><span>월세 세금(어림)</span><b class="down">-' + won(rentTax) + '</b></div>' : '') + '<div><span>세후 한 달</span><b>' + won(net / 12) + '</b></div></div>' +
      '<p class="small muted">주식·금·코인의 값 오름은 여기 넣지 않았습니다(팔아야 생기는 돈). 금리·배당률은 해마다 바뀝니다. 이자·배당 세금은 다른 소득이 없다고 보고 계산했습니다.</p>';

    // 순서
    const steps = [
      '<b>비상금</b>: 생활비 6~12달치를 파킹통장·CMA에 (바로 꺼낼 돈).',
      '<b>예금은 금융회사마다 1억 원 이하</b>로 나눠 넣기 (예금자보호 1인 1억).',
      '<b>세금 혜택 통장부터 채우기</b>: ISA 한 해 2,000만 원, 연금저축·IRP 한 해 1,800만 원(900만 원까지 세금 돌려받음). 해마다 다시 채움.',
      '<b>주식·코인은 몇 달에 나눠 넣는 사람이 많음</b>(6~12달). 목돈을 한 번에 넣는 쪽이 평균 성적은 더 좋았다는 연구(뱅가드 등)도 있지만, 넣자마자 빠지면 후회가 큼 — 둘 다 알고 고르기.',
      '<b>금융소득 2,000만 원</b> 넘는지 계산: 넘으면 부부 나누기(배우자 증여 10년 6억 공제), 해외주식 직접·국내 주식형 ETF·금현물처럼 금융소득에 안 잡히는 곳 쓰기.',
      '<b>1년에 한 번 처음 비중으로 다시 맞추기</b>: 많이 오른 것 조금 팔고, 내린 것 조금 사기.',
      '<b>“반 토막 나도 안 팔 수 있나?”</b>를 먼저 정하기: 위 ‘가장 크게 빠진 폭’ 숫자가 견딜 수 있는 만큼인 바구니를 고름.',
    ];
    if (W.apt || W.shop) steps.push('<b>집</b>: 취득세·보유세·대출 한도·토지거래허가(실거주 2년)·전월세 시세를 먼저 확인하고, 나머지 금융 자산은 위 순서대로.');
    $('steps').innerHTML = steps.map((s) => '<li>' + s + '</li>').join('');
  }

  $('total').addEventListener('change', (e) => { st.total = Math.max(0.1, +e.target.value || 10); save(); for (const k in cacheMC) delete cacheMC[k]; render(); });
  $('wd').addEventListener('change', (e) => { st.wd = Math.max(0, +e.target.value || 0); $('wd2').value = st.wd; save(); render(); });
  $('resetCustom').addEventListener('click', () => { st.custom = Object.assign({}, D.PLANS.find((p) => p.k === 'balance').w); save(); renderPlan(); });

  // ---------- ⚖️ 비교 ----------
  const CRISES = [
    { n: 'IT 거품 꺼짐', f: '2000-12', t: '2002-09' },
    { n: '금융위기', f: '2007-10', t: '2009-02' },
    { n: '코로나', f: '2020-01', t: '2020-03' },
    { n: '금리 급등', f: '2021-12', t: '2022-10' },
    { n: '2026 하반기', f: '2026-05', t: '2026-11' },
  ];
  function renderCmp() {
    const plans = D.PLANS.concat(st.plan === 'custom' && Object.keys(S.norm(st.custom)).length ? [planOf('custom')] : []);
    const T = totalWon();
    let h = '<thead><tr><th>바구니</th><th>과거 연평균</th><th>물가 빼면</th><th>최대 하락</th><th>나쁜 해</th><th>손실 해</th><th>첫해 현금(세전/달)</th><th>20년 뒤 가운데</th><th>20년 뒤 나쁠 때</th></tr></thead><tbody>';
    plans.forEach((p) => {
      const b = bt(p), m = mc(p, { view: 'base', years: 20, wd: 0, drag: 0.5 }), inc = S.income(p.w, D.ASSETS, T);
      h += '<tr' + (p.k === st.plan ? ' class="me"' : '') + '><td>' + esc(p.n) + '</td><td class="' + ud(b.cagr) + '">' + spct(b.cagr) + '</td><td class="' + ud(b.realCagr) + '">' + spct(b.realCagr) + '</td><td class="down">' + pct(b.mdd) + '</td><td>' + b.worst.y + ' <span class="down">' + spct(b.worst.ret) + '</span></td><td>' + b.lossYears + '</td><td>' + won(inc.total / 12) + '</td><td>' + won(m.real.p50[20]) + '</td><td>' + won(m.real.p10[20]) + '</td></tr>';
    });
    $('cmpTable').innerHTML = h + '</tbody>';

    // 해마다 + 위기
    const yrs = H.yearList;
    let y = '<thead><tr><th>해</th>' + plans.map((p) => '<th>' + esc(p.n.split(' ').slice(1).join(' ') || p.n) + '</th>').join('') + '<th>물가</th></tr></thead><tbody>';
    const per = plans.map((p) => { const o = {}; bt(p).years.forEach((r) => { o[r.y] = r.ret; }); return o; });
    yrs.slice().reverse().forEach((yy) => {
      y += '<tr><td>' + yy + (yy === 2026 ? '*' : '') + '</td>' + per.map((o) => '<td class="' + ud(o[yy]) + '">' + spct(o[yy]) + '</td>').join('') + '<td>' + pct(H.ann[yy].cpi) + '</td></tr>';
    });
    y += '<tr class="sep"><td colspan="' + (plans.length + 2) + '">크게 흔들린 때 (고점 달 → 바닥 달)</td></tr>';
    CRISES.forEach((c) => {
      y += '<tr><td>' + esc(c.n) + '<br><small class="muted">' + c.f + '→' + c.t + '</small></td>' + plans.map((p) => { const r = S.periodReturn(H, p.w, D.ASSETS, c.f, c.t); return '<td class="' + ud(r) + '">' + spct(r) + '</td>'; }).join('') + '<td></td></tr>';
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
    chips($('futPlans'), planList(), st.futPlan, (k) => { st.futPlan = k; save(); renderFut(); });
    chips($('views'), Object.keys(D.VIEWS).map((k) => ({ k, n: D.VIEWS[k].n })), st.view, (k) => { st.view = k; save(); renderFut(); });
    $('viewDesc').textContent = D.VIEWS[st.view].d;
    chips($('horizons'), [10, 20, 30].map((n) => ({ k: String(n), n: n + '년' })), String(st.horizon), (k) => { st.horizon = +k; save(); renderFut(); });
    $('wd2').value = st.wd; $('drag').value = st.drag;
    const p = planOf(st.futPlan), Y = st.horizon;
    if (!Object.keys(S.norm(p.w)).length) { $('futKpis').innerHTML = '<p class="muted">이 바구니는 비중이 비어 있습니다. 플랜 탭에서 넣어 주세요.</p>'; ['futWarn', 'fan', 'futTable'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const m = mc(p, { view: st.view, years: Y, wd: +st.wd || 0, drag: +st.drag || 0 });
    const T = totalWon();
    $('futTitle').textContent = p.n + ' · ' + Y + '년 · ' + D.VIEWS[st.view].n;
    const k = [
      ['해마다 (가운데)', spct(m.ann.p50), '물가 빼기 전 · 10번 중 8번: ' + spct(m.ann.p10) + ' ~ ' + spct(m.ann.p90), ud(m.ann.p50)],
      [Y + '년 뒤 가운데', won(m.real.p50[Y]), '오늘 돈 가치 (그때 돈으로는 ' + won(m.nom.p50[Y]) + ')', ''],
      [Y + '년 뒤 나쁠 때', won(m.real.p10[Y]), '10번 중 1번은 이보다 적음', ''],
      [Y + '년 뒤 좋을 때', won(m.real.p90[Y]), '10번 중 1번은 이보다 많음', ''],
      ['시작보다 줄어 있을 확률', pct(m.belowStart, 0), '오늘 돈 가치로 ' + won(T) + '보다 적음', m.belowStart > 0.3 ? 'down' : ''],
    ];
    if (+st.wd > 0) k.push(['돈이 버틴 비율', pct(m.success, 0), m.brokeAvgYear ? '바닥난 경우 평균 ' + m.brokeAvgYear.toFixed(0) + '년째' : '끝까지 바닥 안 남', m.success >= 0.9 ? 'okc' : m.success >= 0.7 ? '' : 'down']);
    $('futKpis').innerHTML = k.map((x) => '<div class="kpi"><span>' + esc(x[0]) + '</span><b class="' + x[3] + '">' + esc(x[1]) + '</b><small>' + esc(x[2]) + '</small></div>').join('');
    const fw = [], Wf = S.norm(p.w);
    if (Wf.btc && st.view === 'hist') fw.push('🪙 <b>과거 그대로</b>에서는 비트코인의 2017년(+1,300%) 같은 해가 여러 번 뽑혀 숫자가 터무니없이 커집니다. 비트코인이 든 바구니는 ‘조심스럽게’나 ‘나쁘게’로 보세요.');
    else if (Wf.btc) fw.push('🪙 비트코인은 이 보는 눈에서 연 ' + pct(D.VIEWS[st.view].t.btc, 0) + ' 평균에 흔들림을 과거의 절반으로 줄여 계산했습니다. 그래도 크게 흔들려, 비중이 크면 결과 폭이 아주 넓습니다.');
    if (st.view === 'hist') fw.push('📌 과거 26년은 한국·미국 주식과 금이 유난히 좋았던 때라, 이 결과는 가장 좋게 본 쪽에 가깝습니다.');
    $('futWarn').innerHTML = fw.map((x) => '<div class="warnrow"><p>' + x + '</p></div>').join('');
    const xt = []; for (let i = 0; i <= Y; i += Y > 20 ? 5 : Y > 10 ? 4 : 2) xt.push({ i, l: i === 0 ? '지금' : i + '년' });
    $('fan').innerHTML = lineChart([{ pts: m.real.p50, cls: 'l-main' }], { bands: [{ lo: m.real.p10, hi: m.real.p90, cls: 'band1' }, { lo: m.real.p25, hi: m.real.p75, cls: 'band2' }], fmt: won, xticks: xt, baseline: T, zero: true, label: '앞으로 그림' });
    const rows = [1, 3, 5, 10, 15, 20, 30].filter((t) => t <= Y);
    $('futTable').innerHTML = '<thead><tr><th>몇 년 뒤</th><th>나쁠 때(10%)</th><th>조금 나쁨(25%)</th><th>가운데</th><th>조금 좋음(75%)</th><th>좋을 때(90%)</th></tr></thead><tbody>' +
      rows.map((t) => '<tr><td>' + t + '년</td><td>' + won(m.real.p10[t]) + '</td><td>' + won(m.real.p25[t]) + '</td><td><b>' + won(m.real.p50[t]) + '</b></td><td>' + won(m.real.p75[t]) + '</td><td>' + won(m.real.p90[t]) + '</td></tr>').join('') + '</tbody>';
  }
  $('wd2').addEventListener('change', (e) => { st.wd = Math.max(0, +e.target.value || 0); save(); renderFut(); });
  $('drag').addEventListener('change', (e) => { st.drag = Math.min(3, Math.max(0, +e.target.value || 0)); save(); renderFut(); });

  // ---------- 🕰️ 과거 ----------
  function renderPast() {
    chips($('pastPlans'), planList(), st.pastPlan, (k) => { st.pastPlan = k; save(); renderPast(); });
    const ys = [2001, 2005, 2008, 2010, 2015, 2020, 2022, 2024];
    chips($('startYears'), ys.map((y) => ({ k: String(y), n: y + '년' })), String(st.startY), (k) => { st.startY = +k; save(); renderPast(); });
    const p = planOf(st.pastPlan), T = totalWon();
    if (!Object.keys(S.norm(p.w)).length) { $('pastTitle').textContent = '과거'; $('pastKpis').innerHTML = '<p class="muted">이 바구니는 비중이 비어 있습니다. 플랜 탭에서 넣어 주세요.</p>'; ['pastChart', 'crisisTable'].forEach((id) => { $(id).innerHTML = ''; }); return; }
    const b = S.backtest(H, p.w, D.ASSETS, { fromY: st.startY }), d = S.backtest(H, { deposit: 1 }, D.ASSETS, { fromY: st.startY });
    $('pastTitle').textContent = st.startY + '년 1월에 ' + won(T) + '을 ' + p.n + '에 넣었다면';
    const k = [
      ['지금(2026-12) 얼마', won(T * b.end), '오늘 돈 가치로 ' + won(T * b.endReal), ud(b.end - 1)],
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
      CRISES.map((c) => '<tr><td>' + esc(c.n) + ' <small class="muted">' + c.f + '→' + c.t + '</small></td>' + plans.map((x) => { const r = S.periodReturn(H, x.w, D.ASSETS, c.f, c.t); return '<td class="' + ud(r) + '">' + spct(r) + '<br><small class="muted">' + (r > 0 ? '+' : '') + won(T * r) + '</small></td>'; }).join('') + '</tr>').join('') + '</tbody>';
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
    ['fin', 'other'].forEach((id) => { if (document.activeElement !== $(id)) $(id).value = st[id]; }); $('split').checked = !!st.split;
    const fin = Math.max(0, +st.fin || 0) * 1e4, other = Math.max(0, +st.other || 0) * 1e4;
    let r;
    if (st.split) { const a = S.finTax(fin / 2, other), b2 = S.finTax(fin / 2, 0); r = { withheld: a.withheld + b2.withheld, total: a.total + b2.total, extra: a.extra + b2.extra, comp: a.comp || b2.comp }; }
    else r = S.finTax(fin, other);
    const one = S.finTax(fin, other);
    $('taxOut').innerHTML = '<div class="sumrow"><div><span>먼저 떼는 세금(15.4%)</span><b>' + won(r.withheld) + '</b></div><div><span>종합과세로 더 낼 몫(어림)</span><b class="' + (r.extra ? 'down' : '') + '">' + (r.extra ? '+' + won(r.extra) : '없음') + '</b></div><div><span>세금 합계(어림)</span><b>' + won(r.total) + '</b></div><div><span>세후</span><b>' + won(fin - r.total) + '</b></div></div>' +
      (st.split && one.total > r.total ? '<p class="okc small">부부가 나누면 혼자 받을 때보다 약 <b>' + won(one.total - r.total) + '</b> 덜 냅니다.</p>' : '') +
      ((st.split ? fin / 2 : fin) > 1e7 ? '<p class="small">🏥 ' + (st.split ? '한 사람 몫 ' : '') + '이자+배당이 1,000만 원을 넘어 <b>건강보험료</b> 계산에 금융소득 전액이 들어갑니다(피부양자는 소득 2,000만 원 넘으면 빠짐).</p>' : '');
    const ck = { ok: '<span class="ck ok">✔</span>', diff: '<span class="ck diff">≈</span>', need: '<span class="ck need">?</span>' };
    $('rules').innerHTML = D.RULES.map((r2) => '<div class="rule"><div class="rt">' + ck[r2.chk] + ' <b>' + esc(r2.t) + '</b></div><div class="rv">' + esc(r2.v) + '</div><div class="rd muted">' + esc(r2.d) + ' · ' + esc(r2.src) + '</div></div>').join('');
    const tips = [
      '<b>예금 10억 × 3.4% = 이자 3,400만 원</b> → 2,000만 원을 넘어 금융소득종합과세. 다른 소득이 많을수록 세율이 올라감.',
      '<b>금융소득에 안 잡히는 곳</b>: 국내 주식·국내 주식형 ETF의 사고판 차익, 해외주식 직접 투자 차익(양도세 22%, 250만 원 공제), KRX 금현물 차익.',
      '<b>세금 혜택 통장</b>: ISA(번 돈 200만 원까지 비과세, 넘는 몫 9.9%), 연금저축·IRP(넣을 때 세금 돌려받고 55세 넘어 3.3~5.5%).',
      '<b>고배당 분리과세(2026~2028)</b>: 조건 맞는 고배당 상장사를 <b>직접</b> 사면 2,000만 원까지 14% 등으로 끝낼 수 있음(ETF·리츠는 아님).',
      '<b>부부 나누기</b>: 배우자에게 10년 동안 6억 원까지는 증여세 없이 넘길 수 있어, 금융소득 2,000만 원 기준을 두 사람이 따로 씀.',
      '<b>집</b>: 1주택이면 양도세 비과세(2년 보유, 12억까지), 종부세는 2027년분부터 실거주 1주택 14억까지 안 냄. 2채부터는 취득세가 8~12%로 뜀.',
    ];
    $('taxTips').innerHTML = tips.map((t) => '<li>' + t + '</li>').join('');
  }
  ['fin', 'other'].forEach((id) => {
    $(id).addEventListener('input', (e) => { st[id] = Math.max(0, +e.target.value || 0); save(); renderTax(); });
    $(id).addEventListener('change', (e) => { e.target.value = st[id]; });
  });
  $('split').addEventListener('change', (e) => { st.split = e.target.checked; save(); renderTax(); });

  // ---------- ℹ️ 설명 ----------
  function renderInfo() {
    const n = H.notes;
    const m = [
      '과거 기록은 2001년 1월~2026년 12월의 <b>달마다 원화 수익률</b>입니다. 해마다 1월에 처음 비중으로 다시 맞춘다고 보고, 세금·수수료는 빼기 전입니다.',
      '자산마다 쓴 원자료: ' + ['dep', 'kbond', 'kospi', 'sp500', 'ndx', 'ust', 'gold', 'house', 'btc', 'cpi', 'fx'].map((c) => '<br>· ' + esc(n[c])).join(''),
      '‘앞으로’는 실제 26개 해를 무작위로 2,000번 이어 붙입니다(같은 씨앗이라 늘 같은 결과). 보는 눈에 따라 줄마다 평균만 옮기고 흔들림은 그대로 둡니다. 단 비트코인은 2017년 같은 해가 결과를 부풀리지 않게 흔들림을 절반으로 줄입니다(과거 그대로 빼고).',
      '‘첫해 들어오는 돈’은 지금(2026년 12월) 예금 금리·배당률·임대수익률을 그대로 곱한 값입니다.',
      '세금 계산은 어림값입니다(배당 가산·공제 빼고, 다른 소득 없음으로 봄).',
      '한계: 주택은 전국 지수라 서울 아파트와 다르고, 상가·오피스텔·리츠·배당 ETF는 비슷한 줄로 대신 봤습니다. 2026년 12월은 24일 무렵까지입니다.',
    ];
    $('method').innerHTML = m.map((x) => '<li>' + x + '</li>').join('');
    $('refs').innerHTML = D.REFS.map((r) => '<li><a href="' + esc(r.u) + '" target="_blank" rel="noopener">' + esc(r.n) + '</a> <span class="muted">(' + esc(r.l) + ')</span> — ' + esc(r.use) + '</li>').join('');
    $('appInfo').innerHTML = '10억 플랜 v' + APP_VERSION + ' · 숫자 기준일 ' + D.ASOF + ' · 과거 기록 만든 날 ' + esc(n.made) + '<br>무료 · 만든이 단디';
    $('updBox').innerHTML = window.updButton ? window.updButton(APP_VERSION) : '';
  }

  function render() {
    if (!H) return;
    ({ plan: renderPlan, cmp: renderCmp, fut: renderFut, past: renderPast, asset: renderAsset, tax: renderTax, info: renderInfo })[st.tab]();
  }

  $('ver').textContent = 'v' + APP_VERSION;
  // 받는 중(0.4초 넘을 때만)·실패 안내를 맨 위에
  const note = document.createElement('div'); note.className = 'card'; note.textContent = '과거 기록을 받는 중…';
  const slow = setTimeout(() => document.querySelector('main').prepend(note), 400);
  fetch('data/history.json').then((r) => { if (!r.ok) throw new Error('응답 ' + r.status); return r.json(); }).then((h) => { H = S.loadHistory(h); clearTimeout(slow); note.remove(); showTab(st.tab || 'plan'); })
    .catch((e) => {
      clearTimeout(slow); document.querySelector('main').prepend(note);
      note.innerHTML = '<span class="down">과거 기록을 받지 못했습니다(' + esc(e instanceof SyntaxError ? '받은 자료가 깨졌어요' : e.message) + ').</span><button class="btn block" type="button" onclick="location.reload()">다시 불러오기</button>';
    });

  if ('serviceWorker' in navigator) window.addEventListener('load', () => navigator.serviceWorker.register('sw.js').catch(() => {}));
})();
