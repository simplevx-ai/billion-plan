# 과거 실제 기록 → data/history.json (달마다 원화 기준 수익률, 2001-01 ~ 2026-12)
# 쓰는 법: python tools/build_history.py <내려받은 자료 폴더>
#   폴더 안 (FRED CSV): DEXKOUS(원/달러) QKRN628BIS(한국 주택 BIS) IR3TIB01KRM156N(3개월 금리)
#                       IRLTLT01KRM156N(국채 10년 금리) FPCPITOTLZGKOR(물가)
#   (야후 일봉 JSON, period1=2000-10 interval=1d): d_%5EKS11 d_%5ENDX d_BTC-USD d_%5ESP500TR d_GC%3DF d_%5ETNX
#   (월봉은 빈 달·같은 값이 겹치는 일이 있어 일봉에서 달 마지막 값을 뽑는다)
#   histret.html(다모다란 연 수익률) — 맞는지 대조만 함
import csv, html, json, os, re, sys, datetime

SRC = sys.argv[1]
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'data', 'history.json')
START, END = (2001, 1), (2026, 12)
KOSPI_DIV = 0.017      # 코스피 배당 대략(가격 지수에 더함, 해마다)
NDX_DIV = 0.007        # 나스닥100 배당 대략
RENT = 0.02            # 주택 순임대수익 대략(해마다, 세·비용 뺀 값)
DUR = 7.5              # 국채 10년 지수의 듀레이션 대략
CPI_2026 = 0.027       # 2026년 물가(공식 연간값 나오기 전: 한국은행 11월 전망 2.7%)

def p(n): return os.path.join(SRC, n)
def ym(y, m): return '%d-%02d' % (y, m)
def prev(y, m): return (y - 1, 12) if m == 1 else (y, m - 1)
def months():
    y, m = START
    while (y, m) <= END:
        yield y, m
        y, m = (y + 1, 1) if m == 12 else (y, m + 1)

def fred(n):
    out = {}
    with open(p(n + '.csv'), encoding='utf-8') as f:
        r = csv.reader(f); next(r)
        for d, v in r:
            try: out[d] = float(v)
            except ValueError: pass
    return out

def yahoo_month_end(n):
    """일봉에서 달마다 마지막 값. 일봉 시각은 그 거래소의 장 시작 시각(UTC)이라 거래소 시간대(gmtoffset)를 더해 날짜를 읽는다.
    (+12시간처럼 어림하면 미국 장 마지막 날이 다음 달 1일로 넘어가 해마다 값이 틀어짐) 마지막에 지금 값(meta)도 붙임."""
    d = json.load(open(p(n + '.json'), encoding='utf-8'))['chart']['result'][0]
    off = d['meta'].get('gmtoffset', 0)
    pts = []
    for t, v in zip(d['timestamp'], d['indicators']['quote'][0]['close']):
        if v is not None: pts.append((t, v))
    mt, mp = d['meta'].get('regularMarketTime'), d['meta'].get('regularMarketPrice')
    if mt and mp and mt > pts[-1][0]: pts.append((mt, mp))
    out = {}
    for t, v in pts:
        dt = datetime.datetime.fromtimestamp(t + off, datetime.timezone.utc).date()
        out[ym(dt.year, dt.month)] = v      # 시간 순이라 늦은 값이 남음
    return out

def ffill(series, key_list):
    last = None; out = {}
    for k in key_list:
        if k in series: last = series[k]
        out[k] = last
    return out

allk = [ym(*prev(*START))] + [ym(y, m) for y, m in months()]

# 원/달러: 달마다 마지막 값
fxd = {}
for d, v in sorted(fred('DEXKOUS').items()): fxd[d[:7]] = v
fx = ffill(fxd, allk)

ks = ffill(yahoo_month_end('d_%5EKS11'), allk)
nd = ffill(yahoo_month_end('d_%5ENDX'), allk)
sp = ffill(yahoo_month_end('d_%5ESP500TR'), allk)
gd = ffill(yahoo_month_end('d_GC%3DF'), allk)
tn = ffill(yahoo_month_end('d_%5ETNX'), allk)
btr = yahoo_month_end('d_BTC-USD')

# 다모다란 연 수익률(달러): 금은 야후 월봉 초기(2001~2004 등)에 빈 달이 많아 해마다 합이 다모다란 값과 같도록 달 수익률을 고르게 맞춤
dam = {}
t = open(p('histret.html'), encoding='latin-1').read()
for row in re.findall(r'<tr[^>]*>(.*?)</tr>', t, re.S):
    c = [html.unescape(re.sub(r'<[^>]+>', '', x)).strip() for x in re.findall(r'<td[^>]*>(.*?)</td>', row, re.S)]
    if c and re.fullmatch(r'(19|20)\d\d', c[0] or ''):
        dam[int(c[0])] = (float(c[1].rstrip('%')) / 100, float(c[7].rstrip('%')) / 100)
gold_fix = {}
for y in range(START[0], END[0] + 1):
    if y in dam:
        b = gd[ym(y, 12)] / gd[ym(y - 1, 12)]
        gold_fix[y] = ((1 + dam[y][1]) / b) ** (1 / 12)
    else:
        gold_fix[y] = 1.0

r3 = ffill({k[:7]: v for k, v in fred('IR3TIB01KRM156N').items()}, allk)
r10 = ffill({k[:7]: v for k, v in fred('IRLTLT01KRM156N').items()}, allk)

# 주택(BIS 분기): 분기 안 석 달에 같은 비율로 나눔, 마지막 분기 뒤는 값 변화 0(임대만)
hq = {k[:7]: v for k, v in fred('QKRN628BIS').items()}
def house_m(y, m):
    qm = ((m - 1) // 3) * 3 + 1
    q, pq = ym(y, qm), (ym(y, qm - 3) if qm > 1 else ym(y - 1, 10))
    g = (hq[q] / hq[pq]) ** (1 / 3) - 1 if q in hq and pq in hq else 0.0
    return g + RENT / 12

cpiy = {int(d[:4]): v / 100 for d, v in fred('FPCPITOTLZGKOR').items()}
cpiy[2026] = CPI_2026

COLS = ['dep', 'kbond', 'kospi', 'sp500', 'ndx', 'ust', 'gold', 'house', 'btc', 'cpi', 'fx']
data = []
for y, m in months():
    k, pk = ym(y, m), ym(*prev(y, m))
    f = fx[k] / fx[pk]
    y0, y1 = r10[pk] / 100, r10[k] / 100
    u0, u1 = tn[pk] / 100, tn[k] / 100
    b = (btr[k] / btr[pk] * f - 1) if (k in btr and pk in btr and y >= 2015) else None
    row = [
        r3[k] / 100 / 12,
        y0 / 12 - DUR * (y1 - y0),
        ks[k] / ks[pk] - 1 + KOSPI_DIV / 12,
        sp[k] / sp[pk] * f - 1,
        (nd[k] / nd[pk] + NDX_DIV / 12) * f - 1,
        (1 + u0 / 12 - DUR * (u1 - u0)) * f - 1,
        gd[k] / gd[pk] * gold_fix[y] * f - 1,
        house_m(y, m),
        b,
        (1 + cpiy[y]) ** (1 / 12) - 1,
        round(fx[k], 2),
    ]
    data.append([round(v, 5) if isinstance(v, float) and i < 10 else v for i, v in enumerate(row)])

notes = {
    'made': datetime.date.today().isoformat(),
    'range': '2001-01 ~ 2026-12 (2026년 12월은 24일 무렵까지)',
    'dep': '예금·CMA: 한국 3개월 금리(FRED IR3TIB01KRM156N), 세금 빼기 전. 2026-12는 11월 값',
    'kbond': '한국 국채 10년: 금리(FRED IRLTLT01KRM156N, 달 평균) 변화 × 듀레이션 %.1f 로 계산한 추정치. 2026-12는 11월 값' % DUR,
    'kospi': '코스피(야후 ^KS11 달 마지막 값) + 배당 해마다 %.1f%%' % (KOSPI_DIV * 100),
    'sp500': 'S&P500 배당 포함(야후 ^SP500TR) × 원/달러 변화',
    'ndx': '나스닥100(야후 ^NDX) + 배당 해마다 %.1f%% × 원/달러 변화' % (NDX_DIV * 100),
    'ust': '미국 국채 10년: 금리(야후 ^TNX) 변화 × 듀레이션 %.1f 추정 × 원/달러 변화' % DUR,
    'gold': '금(야후 GC=F 달 흐름, 해마다 합은 다모다란 값에 맞춤, 2026은 야후 그대로) × 원/달러 변화',
    'house': '한국 주택 가격(BIS 전국 지수, FRED QKRN628BIS, 분기를 석 달로 나눔) + 순임대 해마다 %.0f%% 가정. 2026년 4분기는 가격 변화 0' % (RENT * 100),
    'btc': '비트코인(야후 BTC-USD) × 원/달러 변화, 2015-01부터',
    'cpi': '한국 소비자물가(세계은행 FPCPITOTLZGKOR) 해마다 값을 12달로 나눔, 2026년은 임시 %.1f%%' % (CPI_2026 * 100),
    'fx': '원/달러 달 마지막 값(FRED DEXKOUS)',
}
os.makedirs(os.path.dirname(OUT), exist_ok=True)
with open(OUT, 'w', encoding='utf-8') as f:
    json.dump({'notes': notes, 'start': ym(*START), 'cols': COLS, 'data': data}, f, ensure_ascii=False, separators=(',', ':'))
print('ok', len(data), 'months ->', OUT)

# 대조: 해마다 S&P500(달러) 수익률을 다모다란 값과 견줌
worst = 0
for y in range(2001, 2026):
    a = sp[ym(y, 12)] / sp[ym(y - 1, 12)] - 1
    worst = max(worst, abs(a - dam[y][0]))
print('S&P 다모다란과 가장 큰 차이 %.4f' % worst)
