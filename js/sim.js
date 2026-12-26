/* 계산 엔진 — 화면 없이 숫자만 낸다(시험 tools/test.cjs 에서도 그대로 씀).
 * 과거 기록: data/history.json (달마다 원화 수익률, 2001-01 ~ 2026-12)
 * 바구니(weights): { 자산키: 비중% } — 자산은 data.js 의 ASSETS(proxy = 과거 기록 어느 줄로 볼지) */
(function (root) {
  'use strict';

  // ---------- 과거 기록 읽기 ----------
  function loadHistory(h) {
    const cols = h.cols, sy = +h.start.slice(0, 4), sm = +h.start.slice(5, 7);
    const months = h.data.map((row, i) => {
      const idx = sm - 1 + i;
      const r = {};
      cols.forEach((c, j) => { r[c] = row[j]; });
      return { y: sy + Math.floor(idx / 12), m: (idx % 12) + 1, r };
    });
    const years = {};
    months.forEach((mo) => { (years[mo.y] = years[mo.y] || []).push(mo); });
    const yearList = Object.keys(years).map(Number).sort((a, b) => a - b);
    // 해마다 수익률(자산 줄별)
    const ann = {};
    yearList.forEach((y) => {
      ann[y] = {};
      cols.forEach((c) => {
        if (c === 'fx') { ann[y].fx = years[y][years[y].length - 1].r.fx; return; }
        let g = 1, ok = true;
        years[y].forEach((mo) => { const v = mo.r[c]; if (v === null || v === undefined) ok = false; else g *= 1 + v; });
        ann[y][c] = ok ? g - 1 : null;
      });
    });
    return { cols, months, years, yearList, ann, notes: h.notes };
  }

  // 자산 하나의 그 달(또는 그해) 수익률: proxy 섞기, 기록 없는 줄(비트코인 2015년 전)은 예금으로 대신
  function proxyRet(r, proxy) {
    let s = 0;
    for (const c in proxy) { const v = r[c]; s += proxy[c] * (v === null || v === undefined ? r.dep : v); }
    return s;
  }
  function hasHole(r, proxy) { for (const c in proxy) if (r[c] === null || r[c] === undefined) return true; return false; }

  function norm(weights) {
    let t = 0; for (const k in weights) t += Math.max(0, +weights[k] || 0);
    const w = {}; if (t <= 0) return w;
    for (const k in weights) if (+weights[k] > 0) w[k] = +weights[k] / t;
    return w;
  }

  // ---------- 과거로 돌려보기(달마다, 해마다 1월에 처음 비중으로 다시 맞춤) ----------
  function backtest(H, weights, assets, opt) {
    opt = opt || {};
    const fromY = opt.fromY || H.yearList[0], toY = opt.toY || H.yearList[H.yearList.length - 1];
    const drag = (opt.drag || 0) / 100 / 12;    // 세금·비용으로 해마다 빠지는 몫(%p) → 달로 나눔
    const W = norm(weights), A = {}; assets.forEach((a) => { A[a.k] = a; });
    let hold = {}, v = 1, peak = 1, mdd = 0, mddAt = null, peakAt = null, cpiG = 1, holes = false;
    const path = [], years = [];
    let yStart = 1, yStartReal = 1;
    H.months.forEach((mo) => {
      if (mo.y < fromY || mo.y > toY) return;
      if (mo.m === 1 || !path.length) { hold = {}; for (const k in W) hold[k] = v * W[k]; yStart = v; yStartReal = v / cpiG; }
      let nv = 0;
      for (const k in hold) {
        const a = A[k]; if (!a) continue;
        if (hasHole(mo.r, a.proxy)) holes = true;
        hold[k] *= 1 + proxyRet(mo.r, a.proxy) - drag;
        nv += hold[k];
      }
      v = nv; cpiG *= 1 + (mo.r.cpi || 0);
      if (v > peak) { peak = v; peakAt = mo.y + '-' + String(mo.m).padStart(2, '0'); }
      const dd = v / peak - 1;
      if (dd < mdd) { mdd = dd; mddAt = { from: peakAt || ((fromY - 1) + '-12'), to: mo.y + '-' + String(mo.m).padStart(2, '0'), peak }; }
      path.push({ t: mo.y + '-' + String(mo.m).padStart(2, '0'), v, real: v / cpiG });
      if (mo.m === 12 || (mo.y === toY && mo === H.years[toY][H.years[toY].length - 1])) {
        years.push({ y: mo.y, ret: v / yStart - 1, realRet: (v / cpiG) / yStartReal - 1, cpi: H.ann[mo.y] ? H.ann[mo.y].cpi : null });
      }
    });
    const n = path.length;
    const cagr = n ? Math.pow(v, 12 / n) - 1 : 0;
    const realCagr = n ? Math.pow(v / cpiG, 12 / n) - 1 : 0;
    let worst = null, best = null, loss = 0;
    years.forEach((y) => { if (!worst || y.ret < worst.ret) worst = y; if (!best || y.ret > best.ret) best = y; if (y.ret < 0) loss++; });
    // 회복: 가장 깊게 떨어진 뒤 이전 고점을 되찾은 달
    let recovered = null;
    if (mddAt) {
      // 고점 값은 mddAt.peak (시작하자마자 내린 경우 고점 = 처음 넣은 돈 1)
      let after = false;
      for (const p of path) {
        if (!after) { if (p.t === mddAt.to) after = true; continue; }
        if (p.v >= mddAt.peak) { recovered = p.t; break; }
      }
    }
    return { path, years, end: v, endReal: v / cpiG, cagr, realCagr, mdd, mddAt, recovered, worst, best, lossYears: loss, nYears: years.length, holes };
  }

  // ---------- 앞으로(몬테카를로: 2001~2026 실제 해를 무작위로 뽑아 이어 붙임) ----------
  function rng(seed) { // mulberry32 — 같은 씨앗이면 늘 같은 숫자
    let a = seed >>> 0;
    return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  }

  // 보는 눈(view): 'hist' = 과거 그대로 / 그 밖 = 줄마다 해마다 로그 수익률을 같은 만큼 옮겨, 기하평균이 목표(target)와 같게(흔들림·같이 움직임은 그대로)
  function yearTable(H, view, targets) {
    const cols = H.cols.filter((c) => c !== 'fx');
    const yrs = H.yearList.filter((y) => H.years[y].length === 12), rows = yrs.map((y) => H.ann[y]);
    // 비트코인은 2017년 +1,300% 같은 해가 섞여 있어, 그대로 뽑으면 '해마다 비중 다시 맞추기'가 비현실적으로 큰 덤을 만든다.
    // 그래서 과거 그대로가 아닌 보는 눈에서는 흔들림(평균에서 벗어난 몫)을 절반으로 줄인다(최근 몇 해 흔들림이 줄어든 것과도 맞음).
    const SQUEEZE = { btc: 0.5 };
    const shift = {}, mean = {}, sq = {};
    cols.forEach((c) => {
      shift[c] = 0; sq[c] = 1;
      if (view === 'hist' || !targets || targets[c] === undefined) return;
      const xs = rows.map((r) => r[c]).filter((v) => v !== null && v !== undefined);
      mean[c] = xs.reduce((s, v) => s + Math.log(1 + v), 0) / xs.length;
      shift[c] = Math.log(1 + targets[c]) - mean[c];
      sq[c] = SQUEEZE[c] || 1;
    });
    const adj = rows.map((r) => {
      const o = {};
      cols.forEach((c) => {
        const v = r[c];
        if (v === null || v === undefined) { o[c] = null; return; }
        const l = Math.log(1 + v);
        o[c] = (sq[c] === 1 ? Math.exp(l + shift[c]) : Math.exp(mean[c] + shift[c] + sq[c] * (l - mean[c]))) - 1;
      });
      return o;
    });
    const btcYears = adj.filter((r) => r.btc !== null);
    return { rows: adj, yrs, btcYears, shift };
  }

  function quantile(sorted, q) { if (!sorted.length) return 0; const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }

  /* opt: years·sims·start(원)·view·targets·drag(%p)
   *  add·addYears            한 달 더 넣는 돈(원, 오늘 돈)과 몇 년 동안
   *  withdrawMonthly·wdStart  한 달 꺼내 쓰는 돈과 몇 년 뒤부터
   *  pension·penStart        연금처럼 들어와 덜 꺼내도 되는 돈과 몇 년 뒤부터(꺼내 쓰는 돈까지만 줄임)
   *  goal                    닿고 싶은 돈(원, 오늘 돈)
   * 넣고 꺼내는 돈은 달마다 나눠 움직이므로 그해 한가운데에 한 번 움직인 것으로 어림한다. 모두 물가만큼 늘려 센다. */
  function monteCarlo(H, weights, assets, opt) {
    opt = opt || {};
    const years = opt.years || 20, sims = opt.sims || 2000, start = opt.start === undefined ? 1e9 : Math.max(0, opt.start);
    const W = norm(weights), A = {}; assets.forEach((a) => { A[a.k] = a; });
    const T = yearTable(H, opt.view || 'base', opt.targets);
    const rnd = rng(opt.seed || 20261225);
    const drag = (opt.drag || 0) / 100;
    const add = (opt.add || 0) * 12, addYears = opt.addYears === undefined ? years : opt.addYears;
    const wd = (opt.withdrawMonthly || 0) * 12, wdStart = opt.wdStart || 0;
    const pen = (opt.pension || 0) * 12, penStart = opt.penStart || 0;
    // 해마다 들어오고 나가는 돈(오늘 돈). + 넣음, - 꺼냄
    const flow = [0];
    for (let t = 1; t <= years; t++) flow.push((t <= addYears ? add : 0) - (wd && t > wdStart ? Math.max(0, wd - (t > penStart ? pen : 0)) : 0));
    // 줄(해)마다 바구니 수익률을 미리 셈: 비트코인 몫은 따로(2015년 전 해가 뽑히면 다른 해의 비트코인을 대신 뽑으려고)
    let btcW = 0;
    for (const k in W) if (A[k]) btcW += W[k] * (A[k].proxy.btc || 0);
    // 둘을 섞어 대신 본 자산(리츠 = 집 반·주식 반)은 과거 계산처럼 달마다 섞는다. 보는 눈의 평균 옮기기는 열두 달에 고르게 나눔
    const mixYear = (a, y) => {
      let g = 1;
      H.years[y].forEach((mo) => { let x = 0; for (const c in a.proxy) { const v = mo.r[c]; x += a.proxy[c] * ((1 + (v === null || v === undefined ? mo.r.dep : v)) * Math.exp((T.shift[c] || 0) / 12) - 1); } g *= 1 + x; });
      return g - 1;
    };
    const rowG = T.rows.map((r, i) => {
      let g = 0;
      for (const k in W) {
        const a = A[k]; if (!a) continue;
        if (Object.keys(a.proxy).length > 1) { g += W[k] * mixYear(a, T.yrs[i]); continue; }
        for (const c in a.proxy) if (c !== 'btc') g += W[k] * a.proxy[c] * (r[c] === null || r[c] === undefined ? r.dep : r[c]);
      }
      return g;
    });
    const real = Array.from({ length: years + 1 }, () => []);
    const nom = Array.from({ length: years + 1 }, () => []);
    const annRets = [], brokeAt = [];
    let belowStart = 0, reached = 0;
    for (let s = 0; s < sims; s++) {
      let v = start, cpiG = 1, dead = false, logSum = 0;
      real[0].push(v); nom[0].push(v);
      for (let t = 1; t <= years; t++) {
        const i = Math.floor(rnd() * T.rows.length), r = T.rows[i], pick = rnd();
        let g = rowG[i];
        // 같은 해의 비트코인을 쓴다(주식과 함께 빠진 해가 그대로 들어감). 기록 없는 해만 있는 해 가운데서 뽑음
        if (btcW) g += btcW * (r.btc !== null && r.btc !== undefined ? r.btc : T.btcYears.length ? T.btcYears[Math.floor(pick * T.btcYears.length)].btc : r.dep);
        const m = Math.max(0, 1 + g - drag), inf = 1 + (r.cpi || 0);
        logSum += Math.log(Math.max(1e-9, m));
        if (!dead) {
          v = v * m + flow[t] * cpiG * Math.sqrt(inf) * Math.sqrt(m);
          if (v <= 0) { v = 0; if (flow[t] < 0) { dead = true; brokeAt.push(t); } }
        }
        cpiG *= inf;
        nom[t].push(v); real[t].push(v / cpiG);
      }
      annRets.push(Math.exp(logSum / years) - 1);
      const last = real[years][s];
      if (last < start) belowStart++;
      if (opt.goal && last >= opt.goal) reached++;
    }
    [real, nom].forEach((arr) => arr.forEach((a) => a.sort((x, y) => x - y)));
    const pct = (arr, q) => arr.map((a) => quantile(a, q));
    annRets.sort((x, y) => x - y); brokeAt.sort((x, y) => x - y);
    const alive = [1]; for (let t = 1, j = 0; t <= years; t++) { while (j < brokeAt.length && brokeAt[j] <= t) j++; alive.push(1 - j / sims); }
    return {
      years, sims,
      real: { p10: pct(real, 0.1), p25: pct(real, 0.25), p50: pct(real, 0.5), p75: pct(real, 0.75), p90: pct(real, 0.9) },
      nom: { p10: pct(nom, 0.1), p50: pct(nom, 0.5), p90: pct(nom, 0.9) },
      ann: { p10: quantile(annRets, 0.1), p50: quantile(annRets, 0.5), p90: quantile(annRets, 0.9) },
      success: 1 - brokeAt.length / sims, alive,
      brokeFirst: brokeAt.length >= sims * 0.1 ? brokeAt[Math.max(0, Math.ceil(sims * 0.1) - 1)] : null, // 10번 중 1번은 이 해까지 바닥남
      belowStart: belowStart / sims, goalP: opt.goal ? reached / sims : null, shift: T.shift, flow,
    };
  }

  // ---------- 첫해 들어오는 돈(지금 금리·배당률 기준) ----------
  function income(weights, assets, total, yields) {
    const W = norm(weights);
    const out = { rows: [], interest: 0, dividend: 0, rent: 0, none: 0, total: 0 };
    assets.forEach((a) => {
      const w = W[a.k]; if (!w) return;
      const amt = total * w, y = a.it === 'none' ? 0 : (yields && yields[a.k] !== undefined ? yields[a.k] : a.y) / 100; // 금·코인은 이자가 없음
      const inc = amt * y;
      out.rows.push({ k: a.k, amt, y, inc, type: a.it });
      out[a.it] = (out[a.it] || 0) + inc; out.total += inc;
    });
    return out;
  }

  // ---------- 세금(대략) ----------
  // 종합소득세 기본세율(2023년 귀속부터, 2026년 그대로) — [상한, 세율, 누진공제]
  const BRACKETS = [[14e6, 0.06, 0], [50e6, 0.15, 1.26e6], [88e6, 0.24, 5.76e6], [150e6, 0.35, 15.44e6], [300e6, 0.38, 19.94e6], [500e6, 0.40, 25.94e6], [1e9, 0.42, 35.94e6], [Infinity, 0.45, 65.94e6]];
  function progTax(base) {
    if (base <= 0) return 0;
    for (const [cap, r, d] of BRACKETS) if (base <= cap) return base * r - d;
    return 0;
  }
  // 금융소득(이자+배당) 세금: 2천만 원까지 14%, 넘으면 다른 소득과 합쳐 누진(비교과세로 더 큰 쪽). 지방세 10% 더함.
  // 배당 가산(Gross-up)·배당세액공제·각종 공제는 빼고 본 '대략'이다. other = 다른 종합소득 과세표준(공제 뒤)
  // 금액은 원 단위로 맞춘다: 셈하다 생긴 0.000000004원 때문에 '2천만 원 넘음'이 되지 않게
  const wonInt = (v) => Math.max(0, Math.round(v || 0));
  function finTax(fin, other) {
    fin = wonInt(fin); other = wonInt(other);
    const withheld = fin * 0.154;
    const otherTax = progTax(other);
    if (fin <= 20e6) return { fin, withheld, total: withheld, extra: 0, comp: false, rate: fin ? withheld / fin : 0 };
    const a = progTax(other + (fin - 20e6)) + 20e6 * 0.14;   // 종합과세
    const b = otherTax + fin * 0.14;                          // 비교과세(분리했을 때)
    const nat = Math.max(a, b) - otherTax;                   // 금융소득 때문에 늘어나는 국세
    const total = nat * 1.1;
    return { fin, withheld, total, extra: wonInt(total - withheld), comp: true, rate: total / fin };
  }

  /* 한 사람이 한 해에 내는 세금(어림): 이자·배당 + 집 월세 + 상가·오피스텔 월세
   *  집 월세: 1주택(기준시가 12억 이하)이면 0. 한 해 2천만 원까지는 14%(경비 50%, 월세 말고 합쳐 내는 소득이 2천만 이하면 200만 더 뺌)로 따로 끝내기와 합쳐 내기 가운데 적은 쪽, 넘으면 합쳐 냄
   *  상가·오피스텔(업무용) 월세: 금액과 상관없이 다른 소득과 합쳐 누진
   *  합쳐 낼 때 경비는 40%로 봄(국세청 단순경비율 집 42.6%·점포 41.5% 근처, 2025년 귀속 고시) */
  const RENT_COST = 0.4;
  function personTax(o) {
    const other = wonInt(o.other), fin = wonInt(o.fin), apt = o.oneHome ? 0 : wonInt(o.apt), shop = wonInt(o.shop);
    const base = other + shop * (1 - RENT_COST), shopTax = (progTax(base) - progTax(other)) * 1.1;
    const f1 = finTax(fin, base);
    let best = null;
    if (apt <= 20e6) best = { apt: Math.max(0, apt * 0.5 - (!f1.comp && base <= 20e6 ? 2e6 : 0)) * 0.154, f: f1 };
    if (apt > 0) {
      const b2 = base + apt * (1 - RENT_COST), c = { apt: (progTax(b2) - progTax(base)) * 1.1, f: finTax(fin, b2) };
      if (!best || c.apt + c.f.total < best.apt + best.f.total) best = c;
    }
    return { fin: best.f, finTax: best.f.total, aptTax: best.apt, shopTax, rentTax: best.apt + shopTax, total: best.f.total + best.apt + shopTax };
  }
  // 부부가 반씩 나눠 가졌으면(split) 두 사람 몫을 따로 셈해 더한다. other2 = 배우자의 다른 소득
  function yearTax(o) {
    if (!o.split) { const a = personTax(o); return Object.assign({}, a, { comp: a.fin.comp, extra: a.fin.extra, withheld: a.fin.withheld }); }
    const half = { fin: (o.fin || 0) / 2, apt: (o.apt || 0) / 2, shop: (o.shop || 0) / 2, oneHome: o.oneHome };
    const a = personTax(Object.assign({}, half, { other: o.other })), b = personTax(Object.assign({}, half, { other: o.other2 }));
    const r = {}; ['finTax', 'aptTax', 'shopTax', 'rentTax', 'total'].forEach((k) => { r[k] = a[k] + b[k]; });
    r.comp = a.fin.comp || b.fin.comp; r.extra = a.fin.extra + b.fin.extra; r.withheld = a.fin.withheld + b.fin.withheld;
    return r;
  }

  // 기간 수익률 — b 는 backtest 결과. from 달 끝 → to 달 끝(둘 다 'YYYY-MM'). 과거 그림과 같은 기록을 그대로 쓴다
  function periodReturn(b, from, to) {
    const at = (t) => { let v = 1; for (const p of b.path) { if (p.t > t) break; v = p.v; } return v; };
    const f = at(from); return f > 0 ? at(to) / f - 1 : null;
  }

  root.Sim = { V: '0.2.1', periodReturn, loadHistory, backtest, monteCarlo, income, finTax, personTax, yearTax, progTax, norm, yearTable, quantile, rng, proxyRet };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
