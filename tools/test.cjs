// node tools/test.cjs — 숫자·계산 점검 (틀리면 끝 코드 1)
const path = require('path');
const S = require(path.join(__dirname, '../js/sim.js'));
const D = require(path.join(__dirname, '../js/data.js'));
const H = S.loadHistory(require(path.join(__dirname, '../data/history.json')));
let bad = 0;
const ok = (c, m) => { if (!c) { bad++; console.log('✗', m); } else console.log('✓', m); };
const near = (a, b, tol) => Math.abs(a - b) <= tol;

// 1. 자료
ok(H.months.length === 312, '달 312개 (2001-01~2026-12): ' + H.months.length);
const cols = H.cols.filter((c) => c !== 'fx');
ok(H.months.every((m) => cols.every((c) => c === 'btc' || (typeof m.r[c] === 'number' && isFinite(m.r[c])))), '비트코인 말고 빈칸 없음');
ok(H.months.every((m) => cols.every((c) => m.r[c] === null || Math.abs(m.r[c]) < 3)), '한 달 수익률이 ±300% 안');
ok(H.months.filter((m) => m.r.btc !== null)[0].y === 2015, '비트코인은 2015년부터');

// 2. 자산·바구니
const colset = new Set(H.cols);
ok(D.ASSETS.every((a) => Object.keys(a.proxy).every((c) => colset.has(c))), '자산 proxy 줄 이름이 모두 있음');
ok(D.ASSETS.every((a) => near(Object.values(a.proxy).reduce((s, v) => s + v, 0), 1, 1e-9)), '자산 proxy 비중 합 1');
const ak = new Set(D.ASSETS.map((a) => a.k));
D.PLANS.forEach((p) => {
  const sum = Object.values(p.w).reduce((s, v) => s + v, 0);
  ok(near(sum, 100, 1e-9) && Object.keys(p.w).every((k) => ak.has(k)), '바구니 ' + p.k + ' 합 100·자산 이름 맞음 (' + sum + ')');
});
ok(Object.keys(D.VIEWS).every((v) => v === 'hist' || cols.every((c) => D.VIEWS[v].t[c] !== undefined)), '보는 눈마다 모든 줄 목표 있음');

// 3. 과거 계산
const dep = S.backtest(H, { deposit: 1 }, D.ASSETS, {});
ok(near(dep.cagr, 0.031, 0.003) && dep.mdd === 0, '예금만 연 3.1% 쯤·하락 0: ' + (dep.cagr * 100).toFixed(2));
const sp = S.backtest(H, { sp500: 1 }, D.ASSETS, {});
ok(near(sp.cagr, 0.091, 0.01), 'S&P500 원화 연 9% 쯤: ' + (sp.cagr * 100).toFixed(2));
const y2008 = sp.years.find((y) => y.y === 2008).ret;
ok(y2008 > -0.2 && y2008 < 0, '2008년 S&P500 원화는 환율 덕에 -20%보다 덜 빠짐: ' + (y2008 * 100).toFixed(1));
const ks = S.backtest(H, { kospi: 1 }, D.ASSETS, {});
ok(ks.years.find((y) => y.y === 2008).ret < -0.35, '2008년 코스피 -35% 넘게 빠짐');
ok(ks.years.find((y) => y.y === 2025).ret > 0.6, '2025년 코스피 +60% 넘게 오름');
const g = S.backtest(H, D.PLANS.find((p) => p.k === 'growth').w, D.ASSETS, {});
const s = S.backtest(H, D.PLANS.find((p) => p.k === 'safe').w, D.ASSETS, {});
ok(g.cagr > s.cagr && g.mdd < s.mdd, '고수익이 원금 지키기보다 많이 벌고 더 많이 빠짐');
ok(near(S.periodReturn(H, { deposit: 1 }, D.ASSETS, '2001-12', '2002-12'), dep.years.find((y) => y.y === 2002).ret, 1e-9), '기간 수익률 = 그해 수익률(예금 2002)');

// 4. 앞으로
const o = { years: 20, view: 'base', targets: D.VIEWS.base.t };
const m1 = S.monteCarlo(H, D.PLANS[2].w, D.ASSETS, o), m2 = S.monteCarlo(H, D.PLANS[2].w, D.ASSETS, o);
ok(m1.real.p50[20] === m2.real.p50[20], '같은 조건이면 같은 결과');
ok(m1.real.p10[20] < m1.real.p50[20] && m1.real.p50[20] < m1.real.p90[20], '10% < 가운데 < 90%');
const T = S.yearTable(H, 'base', D.VIEWS.base.t);
cols.forEach((c) => {
  const xs = T.rows.map((r) => r[c]).filter((v) => v !== null);
  const geo = Math.exp(xs.reduce((a, v) => a + Math.log(1 + v), 0) / xs.length) - 1;
  ok(near(geo, D.VIEWS.base.t[c], 1e-9), '조심스럽게 ' + c + ' 기하평균 = 목표 ' + D.VIEWS.base.t[c]);
});
const w0 = S.monteCarlo(H, { deposit: 1 }, D.ASSETS, Object.assign({}, o, { withdrawMonthly: 1e7 }));
ok(w0.success < 0.05, '예금만에서 한 달 1,000만 원 꺼내면 20년 못 버팀: ' + w0.success);
const w1 = S.monteCarlo(H, { deposit: 1 }, D.ASSETS, Object.assign({}, o, { withdrawMonthly: 1e6 }));
ok(w1.success > 0.99, '예금만에서 한 달 100만 원은 20년 버팀: ' + w1.success);

// 5. 세금
const t1 = S.finTax(2e7, 0), t2 = S.finTax(3e7, 0), t3 = S.finTax(3e7, 1e8);
ok(near(t1.total, 2e7 * 0.154, 1) && !t1.comp, '2천만 원은 15.4%로 끝');
ok(t2.comp && near(t2.total, 3e7 * 0.154, 1), '3천만 원·다른 소득 없음 → 비교과세로 15.4%와 같음');
ok(t3.total > t2.total + 1e6, '다른 소득 1억이면 더 냄: +' + Math.round((t3.total - t2.total) / 1e4) + '만');
ok(near(S.progTax(5e7), 5e7 * 0.15 - 1.26e6, 1), '누진세 5천만 원 = 624만');
const inc = S.income(D.PLANS.find((p) => p.k === 'depo').w, D.ASSETS, 1e9);
ok(near(inc.total, 9e8 * 0.034 + 1e8 * 0.025, 1), '예금만 첫해 이자 3,310만');

console.log(bad ? '\n틀린 곳 ' + bad + '개' : '\n모두 통과');
process.exit(bad ? 1 : 0);
