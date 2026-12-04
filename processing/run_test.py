"""CORS accuracy test: standalone (SPP) vs DGNSS vs RTK-style kinematic vs static,
using Survey of India CORS RINEX (Day 182, 1 Jul 2026). Base = DEHD."""
import json, math, subprocess, sys, statistics as S, os
RAW = sys.argv[1]; OUT = sys.argv[2]; os.makedirs(OUT, exist_ok=True)
st = json.load(open(f'{RAW}/stations.json'))
def obs(c): return f'{RAW}/{c}00IND_R_20261820000_01D_30S_MO.rnx'
NAV = f'{RAW}/DEHD00IND_R_20261820000_01D_MN.rnx'
def enu(ref, X, Y, Z):
    lat, lon = math.radians(ref[3]), math.radians(ref[4])
    dx, dy, dz = X-ref[0], Y-ref[1], Z-ref[2]
    e = -math.sin(lon)*dx + math.cos(lon)*dy
    n = -math.sin(lat)*math.cos(lon)*dx - math.sin(lat)*math.sin(lon)*dy + math.cos(lat)*dz
    u = math.cos(lat)*math.cos(lon)*dx + math.cos(lat)*math.sin(lon)*dy + math.sin(lat)*dz
    return e, n, u
def dist(a, b): return math.dist(st[a][:3], st[b][:3])/1000
def run(mode, rover, base=None, extra=()):
    pos = f'{OUT}/{rover}_{mode}' + (f'_{base}' if base else '') + '.pos'
    cmd = ['rnx2rtkp', '-p', str(mode), '-f', '2', '-ti', '30', '-e', '-o', pos, *extra]
    if base: cmd += ['-r', *map(str, st[base][:3])]
    cmd += [obs(rover)] + ([obs(base)] if base else []) + [NAV]
    subprocess.run(cmd, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    rows = []
    for l in open(pos):
        if l.startswith('%') or not l.strip(): continue
        p = l.split()
        X, Y, Z, q = float(p[2]), float(p[3]), float(p[4]), int(p[5])
        rows.append((*enu(st[rover], X, Y, Z), q))
    return rows
def stats(rows, qual=None):
    r = [x for x in rows if qual is None or x[3] in qual]
    if not r: return None
    h = [math.hypot(e, n) for e, n, u, q in r]; v = [abs(u) for e, n, u, q in r]
    h95 = sorted(h)[int(0.95*len(h))-1]
    return dict(epochs=len(r), h_rms=math.sqrt(S.fmean([x*x for x in h])), h95=h95,
                v_rms=math.sqrt(S.fmean([x*x for x in v])))
res = {'base': 'DEHD', 'date': '2026-07-01 (DOY 182)', 'rovers': {}}
rovers = sorted([c for c in st if c != 'DEHD'], key=lambda c: dist('DEHD', c))
for c in rovers:
    if not os.path.exists(obs(c)) or os.path.getsize(obs(c)) < 1_000_000: print('skip (short file)', c); continue
    spp = stats(run(0, c)); dgps = stats(run(1, c, 'DEHD'))
    kin_rows = run(2, c, 'DEHD'); kin_fix = stats(kin_rows, {1}); kin_all = stats(kin_rows)
    fix_rate = sum(1 for x in kin_rows if x[3] == 1)/max(len(kin_rows), 1)
    stat_rows = run(3, c, 'DEHD'); static = stats(stat_rows[-1:]) if stat_rows else None
    res['rovers'][c] = dict(baseline_km=round(dist('DEHD', c), 1), lat=st[c][3], lon=st[c][4],
        spp=spp, dgnss=dgps, kinematic_fixed=kin_fix, kinematic_all=kin_all,
        fix_rate=round(fix_rate, 3), static_final=static)
    f = lambda d, k: f"{d[k]:.3f}" if d else '  -  '
    print(f"{c} {dist('DEHD',c):6.1f}km  SPP {f(spp,'h_rms')}  DGNSS {f(dgps,'h_rms')}  "
          f"KIN {f(kin_all,'h_rms')} fix {fix_rate:.0%}  STATIC {f(static,'h_rms')}", flush=True)
json.dump(res, open(f'{OUT}/accuracy_results.json', 'w'), indent=1)
