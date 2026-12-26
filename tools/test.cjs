// node tools/test.cjs — 숫자·계산 점검 (틀리면 끝 코드 1)
const path = require('path');
const S = require(path.join(__dirname, '../js/sim.js'));
const D = require(path.join(__dirname, '../js/data.js'));
const G = require(path.join(__dirname, '../js/state.js'));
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
ok(near(S.periodReturn(dep, '2001-12', '2002-12'), dep.years.find((y) => y.y === 2002).ret, 1e-9), '기간 수익률 = 그해 수익률(예금 2002)');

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
ok(near(inc.total, 9e8 * 0.036 + 1e8 * 0.025, 1), '예금만 첫해 이자 3,490만');

// 6. 12-26 재검토에서 고친 것
const d1 = S.backtest(H, { deposit: 1 }, D.ASSETS, { drag: 1 });
ok(near(dep.cagr - d1.cagr, 0.0103, 0.0008), '과거 계산 drag 1 = 연 1%p 쯤 덜 범: ' + ((dep.cagr - d1.cagr) * 100).toFixed(2));
ok(S.backtest(H, { kospi: 1 }, D.ASSETS, { fromY: 2008 }).mddAt.from === '2007-12', '첫 달부터 내린 해는 고점이 지난해 12월');
// 비트코인만 담고 같은 해 짝을 보기: 2022년이 뽑히면 나스닥·비트코인이 함께 빠져야 함 → 반반 바구니의 나쁜 해가 두 자산이 함께 빠진 해만큼 나쁨
const half = S.monteCarlo(H, { ndx: 50, btc: 50 }, D.ASSETS, { years: 1, view: 'hist', targets: null });
const y22 = 0.5 * H.ann[2022].ndx + 0.5 * H.ann[2022].btc;
ok(half.real.p10[1] < 1e9 * (1 + y22) * 1.25, '나스닥·비트코인이 같은 해에 함께 빠진 것이 들어감');
// 넣고 꺼내기: 수익률이 늘 3%·물가 0인 가짜 기록으로 손계산과 견주기
const flat = { cols: ['dep', 'btc', 'cpi', 'fx'], yearList: [1], years: { 1: Array(12).fill({}) }, ann: { 1: { dep: 0.03, btc: null, cpi: 0 } } };
const AS = [{ k: 'x', proxy: { dep: 1 } }], run = (o2) => S.monteCarlo(flat, { x: 1 }, AS, Object.assign({ sims: 3, view: 'hist', start: 1e8 }, o2));
ok(near(run({ years: 10 }).real.p50[10], 1e8 * Math.pow(1.03, 10), 1), '넣고 꺼내지 않으면 복리 그대로');
const monthly = (v, f, y) => { const m = Math.pow(1.03, 1 / 12); for (let i = 0; i < y * 12; i++) v = v * m + f * Math.sqrt(m); return v; };
ok(near(run({ years: 10, add: 1e6 }).real.p50[10], monthly(1e8, 1e6, 10), 1e5), '달마다 100만 원 넣기 = 달마다 센 값과 10만 원 안');
ok(near(run({ years: 10, withdrawMonthly: 5e5 }).real.p50[10], monthly(1e8, -5e5, 10), 1e5), '달마다 50만 원 꺼내기 = 달마다 센 값과 10만 원 안');
ok(near(run({ years: 10, withdrawMonthly: 5e5, wdStart: 10 }).real.p50[10], 1e8 * Math.pow(1.03, 10), 1), '10년 뒤부터 꺼내면 10년까지는 그대로');
ok(near(run({ years: 10, withdrawMonthly: 5e5, pension: 9e5 }).real.p50[10], 1e8 * Math.pow(1.03, 10), 1), '연금이 꺼내 쓸 돈보다 많으면 줄지 않음(남는 연금은 안 더함)');
const br = run({ years: 20, withdrawMonthly: 1e6 });
ok(br.brokeFirst === 10, '바닥난 해 = 10년째');
ok(br.success === 0 && br.alive[9] === 1 && br.alive[10] === 0 && br.real.p50[20] === 0, '1억에서 달마다 100만 원이면 10년째 바닥, 그 뒤 0원');
ok(run({ years: 10, goal: 1.3e8 }).goalP === 1 && run({ years: 10, goal: 1.4e8 }).goalP === 0, '목표 닿을 확률');

// 7. 월세·부부 세금
const pt = (o2) => S.personTax(o2);
ok(near(pt({ apt: 1.2e7, other: 5e7 }).aptTax, 6e6 * 0.154, 1), '집 월세 1,200만·다른 소득 5천만 → 92.4만 (200만 공제 없음)');
ok(near(pt({ apt: 1.2e7, fin: 1.5e7, other: 1e7 }).aptTax, 4e6 * 0.154, 1) && near(pt({ apt: 1.2e7, fin: 3e7, other: 1e7 }).aptTax, 7.2e5 * 1.1, 1), '이자·배당이 2천만 원을 넘으면 집 월세 200만 공제가 없어져 합쳐 내는 쪽(79.2만)이 적음');
ok(near(pt({ apt: 1.9e7, fin: 1.9e7, other: 1.4e7 }).aptTax, 7.5e6 * 0.154, 1), '2천만 원 안이면 200만 공제');
ok(pt({ apt: 1.2e7, oneHome: true }).total === 0, '한 채뿐인 집 월세는 0');
ok(pt({ shop: 1.2e7, other: 5e7 }).shopTax > 6e6 * 0.154 * 1.5, '상가 월세는 다른 소득과 합쳐 더 냄: ' + Math.round(pt({ shop: 1.2e7, other: 5e7 }).shopTax / 1e4) + '만');
ok(pt({ apt: 2.4e7, other: 5e7 }).aptTax > 1.2e7 * 0.154, '집 월세 2천만 원 넘으면 합쳐 냄');
ok(near(S.yearTax({ fin: 3e7, other: 0 }).total, S.finTax(3e7, 0).total, 1), '월세 없으면 예전 계산과 같음');
const sp1 = S.yearTax({ fin: 4e7, other: 1e8 }), sp2 = S.yearTax({ fin: 4e7, other: 1e8, split: true, other2: 0 }), sp3 = S.yearTax({ fin: 5e7, other: 1e8, split: true, other2: 1e8 });
ok(sp2.total < sp1.total && near(sp2.total, 4e7 * 0.154, 1), '반씩 나누면 각자 2천만 → 15.4%로 끝');
ok(sp3.comp && sp3.total > 5e7 * 0.154, '배우자도 소득이 있으면 줄어드는 폭이 작음');
ok(S.finTax(-5, 0).total === 0, '음수를 넣어도 세금 0');

// 8. 내가 넣은 숫자
const base = G.clean(null, D);
ok(base.total === 10 && base.wd === 0 && base.plan === 'balance' && base.view === 'base' && base.horizon === 20 && base.mine.length === 1, '처음 값');
const old = G.clean({ plan: 'custom', total: 12, wd: 300, custom: { kospi: 40, gold: 60 }, futPlan: 'growth', view: 'bad', horizon: 30, drag: 0.5, tab: 'fut', fin: 3000, other: 0, split: false }, D);
ok(old.plan === 'custom' && old.mine[0].w.gold === 60 && old.total === 12 && old.wd === 300 && old.view === 'bad' && old.horizon === 30 && old.tab === 'fut', '옛 판(0.1.2)에 저장한 값이 그대로 넘어옴');
const evil = G.clean({ tab: 'x', view: '__proto__', horizon: -5, total: 1e300, wd: 'abc', age: 'NaN', mine: [{ k: 'balance', n: '<img src=x onerror=alert(1)>', w: { kospi: -3, gold: '7', zzz: 9 } }, 5, null], plan: 'none', y: { deposit: 99, zzz: 1 }, t: 'x', startY: 1990, split: 'yes' }, D);
ok(evil.tab === 'plan' && evil.view === 'base' && evil.horizon === 1 && evil.total === 1000 && evil.wd === 0 && evil.age === null && evil.plan === 'balance' && evil.startY === 2001 && evil.split === false, '깨진 값은 쓸 수 있는 값으로');
ok(evil.mine.length === 1 && evil.mine[0].k === 'm1' && evil.mine[0].w.gold === 7 && !('kospi' in evil.mine[0].w) && !('zzz' in evil.mine[0].w) && evil.y.deposit === 30 && !('zzz' in evil.y), '바구니·금리도 있는 자산만, 범위 안으로');
ok(G.clean({ view: 'my' }, D).view === 'base' && G.clean({ view: 'my', t: { kospi: 5 } }, D).view === 'my', '내 예상은 넣은 수익률이 있을 때만');
ok(JSON.stringify(G.clean(JSON.parse(JSON.stringify(old)), D)) === JSON.stringify(old), '저장했다 다시 읽어도 같음');
let same = true; D.PLANS.forEach((p) => [10, 9.835, 0.0123, 777.7777].forEach((t) => { if (G.sum(G.amounts(p.w, t)) !== G.manOf(t)) same = false; }));
ok(same, '금액으로 나눠도 합계가 만 원까지 딱 맞음');
ok(near(G.sum(G.percents({ cash: 1, gold: 1, btc: 1 })), 100, 1e-9), '셋으로 똑같이 나눠도 합 100%');
const am = G.amounts({ deposit: 30000, kospi: 20000 }, 5); ok(am.deposit === 30000 && am.kospi === 20000, '3억·2억을 넣으면 그대로 3억·2억');
const f1 = G.flow(G.clean({ age: 55, add: 100, wd: 400, wdFrom: 60, pen: 120 }, D));
ok(f1.addYears === 5 && f1.wdStart === 5 && f1.penStart === 10, '55살: 60살까지 넣고, 60살부터 꺼내고, 연금은 65살부터');
const f2 = G.flow(G.clean({ add: 100, wd: 400, wdFrom: 60 }, D)); ok(f2.wdStart === 0 && f2.addYears === 20 && f2.penStart === 0, '나이를 비우면 지금부터로 봄');
const f3 = G.flow(G.clean({ age: 60, add: 100, wd: 300 }, D)); ok(f3.addYears === 0 && G.flow(G.clean({ age: 60, add: 100, wd: 300, addTo: 63 }, D)).addYears === 3 && G.flow(G.clean({ age: 60, add: 100 }, D)).addYears === 20, '나이를 넣고 바로 꺼내 쓰면 더 넣기는 0년, 나이를 적으면 그때까지, 안 꺼내면 끝까지');
const mt = G.myTargets(G.clean({ t: { kospi: 3 } }, D), D); ok(mt.kospi === 0.03 && mt.gold === 0.05, '내 예상: 넣은 줄만 바뀜');

// 9. 12-26 챗GPT 검토에서 고친 것
const T805 = Math.round((80500 / 1e4) * 1e8), i805 = S.income({ apt: 80000, gold: 500 }, D.ASSETS, (80500 / 1e4) * 1e8);
ok(i805.rent !== 2e7 && near(S.yearTax({ apt: i805.rent, other: 5e7 }).total, 1540000, 1) && T805 === 805000000, '월세가 딱 2천만 원이면 154만(소수점 찌꺼기로 316만이 되지 않음)');
ok(S.finTax(20000000.000000004, 1e8).comp === false && S.finTax(20000001, 1e8).comp === true, '이자·배당 2천만 원 경계');
ok(S.finTax(20010000, 0).extra === 0, '더 낼 몫이 없으면 딱 0');
D.PLANS.forEach((p) => { const b = S.backtest(H, p.w, D.ASSETS, {}), v = (t) => b.path.find((x) => x.t === t).v; const r = S.periodReturn(b, '2026-05', '2026-11'); if (!near(r, v('2026-11') / v('2026-05') - 1, 1e-12) || r < b.mdd - 1e-12) ok(false, '위기 때 수익률이 과거 그림과 다름 ' + p.n); });
ok(near(S.periodReturn(S.backtest(H, D.PLANS.find((p) => p.k === 'balance').w, D.ASSETS, {}), '2026-05', '2026-11'), -0.1904, 0.0001), '균형 2026-05→11 = -19.04%(과거 그림과 같음)');
const one = (y) => ({ cols: H.cols, months: H.months, yearList: [y], years: { [y]: H.years[y] }, ann: { [y]: H.ann[y] } });
ok([2008, 2025].every((y) => near(S.monteCarlo(one(y), { reits: 1 }, D.ASSETS, { years: 1, sims: 2, view: 'hist', start: 1e9 }).nom.p50[1] / 1e9 - 1, S.backtest(H, { reits: 1 }, D.ASSETS, { fromY: y, toY: y }).end - 1, 1e-9)), '리츠: 앞으로(과거 그대로)와 과거 계산이 같은 해에 같음');
const mixT = { house: -0.2, kospi: 0.4, dep: 0.03, cpi: 0.025 }, sh = S.yearTable(H, 'my', mixT).shift, pick19 = S.monteCarlo(H, { reits: 1 }, D.ASSETS, { years: 1, sims: 4000, view: 'my', targets: mixT, start: 1 });
const want = H.yearList.filter((y) => H.years[y].length === 12).map((y) => H.years[y].reduce((g, m) => g * (0.5 * (1 + m.r.house) * Math.exp(sh.house / 12) + 0.5 * (1 + m.r.kospi) * Math.exp(sh.kospi / 12)), 1)).sort((a, b) => a - b);
ok(near(pick19.nom.p50[1], (want[12] + want[13]) / 2, 0.02), '리츠: 내 예상을 바꿔도 달마다 섞어 셈');
const tie = { cash: 1, deposit: 5 }, ti1 = G.amounts(tie, 0.0003), ti2 = G.toUnit(G.toUnit(tie, 'pct', 0.0003), 'won', 0.0003), ti3 = G.amounts({ deposit: 5, cash: 1 }, 0.0003); ok(JSON.stringify(ti1) === JSON.stringify(ti2) && ti3.cash === ti1.cash && ti3.deposit === ti1.deposit, '끝자리가 똑같이 남아도 늘 같은 쪽에 줌');
ok(S.monteCarlo(H, { deposit: 1 }, D.ASSETS, { years: 1, sims: 5, start: 0 }).real.p50[1] === 0, '0원으로 시작하면 0원');
const tiny = G.clean({ plan: 'custom', total: 0.0001, mine: [{ k: 'custom', u: 'won', w: { deposit: 1 } }] }, D); ok(tiny.total === 0.0001, '1만 원을 넣고 다시 열어도 1만 원');
const rt = G.toUnit(G.toUnit({ cash: 1, deposit: 99999 }, 'pct', 10), 'won', 10); ok(rt.cash === 1 && rt.deposit === 99999, '금액→비율→금액으로 바꿔도 1만 원이 그대로');
ok(G.showPct(33.333333) === 33.33 && G.showPct(0.001) === 0.001 && G.showPct(20) === 20, '비율 보여 주기');
const gy = G.clean({ y: { gold: 10, deposit: 4 } }, D); ok(!('gold' in gy.y) && gy.y.deposit === 4 && S.income({ gold: 1 }, D.ASSETS, 1e9, { gold: 10 }).total === 0, '금·코인에는 이자가 안 붙음');
const fs = require('fs'), rd = (f) => fs.readFileSync(path.join(__dirname, '..', f), 'utf8');
const ver = rd('js/app.js').match(/APP_VERSION = '([^']+)'/)[1], html = rd('index.html');
ok([D.V, S.V, G.V, html.match(/data-v="([^"]+)"/)[1], rd('sw.js').match(/billion-plan-v([0-9.]+)/)[1]].every((v) => v === ver) && (html.match(/\?v=([0-9.]+)/g) || []).length === 5 && html.match(/\?v=([0-9.]+)/g).every((v) => v === '?v=' + ver), '여섯 곳의 버전이 모두 같음: ' + ver);
ok(rd('sw.js').match(/FILES = \[([^\]]+)\]/)[1].split(',').map((f) => f.trim().slice(1, -1)).every((f) => f === './' || fs.existsSync(path.join(__dirname, '..', f))), '저장본 목록의 파일이 모두 있음');

console.log(bad ? '\n틀린 곳 ' + bad + '개' : '\n모두 통과');
process.exit(bad ? 1 : 0);
