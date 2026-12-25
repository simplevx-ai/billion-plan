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
    const drag = (opt.drag || 0) / 12;    // 세금·비용으로 해마다 빠지는 몫(%p) → 달로 나눔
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
      if (dd < mdd) { mdd = dd; mddAt = { from: peakAt || (fromY + '-01'), to: mo.y + '-' + String(mo.m).padStart(2, '0'), peak }; }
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
    const rows = H.yearList.filter((y) => H.years[y].length === 12).map((y) => H.ann[y]);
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
    return { rows: adj, btcYears, shift };
  }

  function quantile(sorted, q) { if (!sorted.length) return 0; const i = (sorted.length - 1) * q, lo = Math.floor(i), hi = Math.ceil(i); return sorted[lo] + (sorted[hi] - sorted[lo]) * (i - lo); }

  function monteCarlo(H, weights, assets, opt) {
    opt = opt || {};
    const years = opt.years || 20, sims = opt.sims || 2000, start = opt.start || 1e9;
    const W = norm(weights), A = {}; assets.forEach((a) => { A[a.k] = a; });
    const T = yearTable(H, opt.view || 'base', opt.targets);
    const rnd = rng(opt.seed || 20261225);
    const drag = (opt.drag || 0) / 100;
    const wd0 = (opt.withdrawMonthly || 0) * 12;   // 오늘 돈 기준 한 해 꺼내 쓰는 돈
    const real = Array.from({ length: years + 1 }, () => []);
    const nom = Array.from({ length: years + 1 }, () => []);
    let broke = 0, belowStart = 0, brokeYearSum = 0;
    const annRets = [];
    for (let s = 0; s < sims; s++) {
      let v = start, cpiG = 1, dead = false, logSum = 0;
      real[0].push(v); nom[0].push(v);
      for (let t = 1; t <= years; t++) {
        const r = T.rows[Math.floor(rnd() * T.rows.length)];
        const rb = T.btcYears.length ? T.btcYears[Math.floor(rnd() * T.btcYears.length)].btc : r.dep;
        if (!dead && wd0) { v -= wd0 * cpiG; if (v <= 0) { v = 0; dead = true; broke++; brokeYearSum += t; } }
        let g = 0;
        for (const k in W) {
          const a = A[k]; if (!a) continue;
          let x = 0;
          for (const c in a.proxy) { let rv = c === 'btc' ? rb : r[c]; if (rv === null || rv === undefined) rv = r.dep; x += a.proxy[c] * rv; }
          g += W[k] * x;
        }
        g -= drag;
        logSum += Math.log(Math.max(1e-9, 1 + g));
        if (!dead) v *= 1 + g;
        cpiG *= 1 + (r.cpi || 0);
        nom[t].push(v); real[t].push(v / cpiG);
      }
      annRets.push(Math.exp(logSum / years) - 1);
      if (real[years][real[years].length - 1] < start) belowStart++;
    }
    const pct = (arr, q) => arr.map((a) => quantile(a.slice().sort((x, y) => x - y), q));
    annRets.sort((x, y) => x - y);
    return {
      years, sims,
      real: { p10: pct(real, 0.1), p25: pct(real, 0.25), p50: pct(real, 0.5), p75: pct(real, 0.75), p90: pct(real, 0.9) },
      nom: { p10: pct(nom, 0.1), p50: pct(nom, 0.5), p90: pct(nom, 0.9) },
      ann: { p10: quantile(annRets, 0.1), p50: quantile(annRets, 0.5), p90: quantile(annRets, 0.9) },
      success: 1 - broke / sims, brokeAvgYear: broke ? brokeYearSum / broke : null,
      belowStart: belowStart / sims, shift: T.shift,
    };
  }

  // ---------- 첫해 들어오는 돈(지금 금리·배당률 기준) ----------
  function income(weights, assets, total, yields) {
    const W = norm(weights);
    const out = { rows: [], interest: 0, dividend: 0, rent: 0, none: 0, total: 0 };
    assets.forEach((a) => {
      const w = W[a.k]; if (!w) return;
      const amt = total * w, y = (yields && yields[a.k] !== undefined ? yields[a.k] : a.y) / 100;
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
  function finTax(fin, other) {
    other = Math.max(0, other || 0);
    const withheld = fin * 0.154;
    const otherTax = progTax(other);
    if (fin <= 20e6) return { fin, withheld, total: withheld, extra: 0, comp: false, rate: fin ? withheld / fin : 0 };
    const a = progTax(other + (fin - 20e6)) + 20e6 * 0.14;   // 종합과세
    const b = otherTax + fin * 0.14;                          // 비교과세(분리했을 때)
    const nat = Math.max(a, b) - otherTax;                   // 금융소득 때문에 늘어나는 국세
    const total = nat * 1.1;
    return { fin, withheld, total, extra: Math.max(0, total - withheld), comp: true, rate: total / fin };
  }


  // 기간 수익률(달마다 처음 비중으로 맞춘다고 보고 어림) — from/to 는 'YYYY-MM', from 달 끝 → to 달 끝
  function periodReturn(H, weights, assets, from, to) {
    const W = norm(weights), A = {}; assets.forEach((a) => { A[a.k] = a; });
    let g = 1;
    H.months.forEach((mo) => {
      const t = mo.y + '-' + String(mo.m).padStart(2, '0');
      if (t <= from || t > to) return;
      let x = 0; for (const k in W) if (A[k]) x += W[k] * proxyRet(mo.r, A[k].proxy);
      g *= 1 + x;
    });
    return g - 1;
  }

  root.Sim = { periodReturn, loadHistory, backtest, monteCarlo, income, finTax, progTax, norm, yearTable, quantile, rng, proxyRet };
  if (typeof module !== 'undefined') module.exports = root.Sim;
})(typeof window !== 'undefined' ? window : globalThis);
