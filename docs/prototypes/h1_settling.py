"""H1 Settling prototype: grow -> found -> claim, yearly, on AFMG 1.161 terrain. Numbers here are the 'pack'."""
import json, sys, heapq, time, math, random
import numpy as np

HAB  = [0, 4, 10, 22, 30, 50, 100, 80, 90, 12, 4, 0, 12]        # AFMG biome habitability
COST = [10, 200, 150, 60, 50, 70, 70, 80, 90, 200, 1000, 5000, 150]  # AFMG biome crossing cost (glacier 5000)

P = dict(
    cultures=14, capital_spacing=0.12,     # share of map diagonal
    river=1.6, river_flux_ref=120, coast=1.15, mountain_from=50, mountain=0.35, hill_from=35, hill=0.75,
    temp_best=(8, 24), temp_falloff=18,
    sea_cost=600, sea_floor=0.08, sea_relief_per_year=0.02, height_cost=6,
    growth=0.010, density=0.25,             # people per unit of (score * area)
    crowded=0.6, settlers=0.25, settlers_min=250, found_cooldown=5, reach=1200, dist_scale=400,
    claim_base=260, claim_per_sqrt_pop=1.5, claim_max=520, start_share=0.5,
    min_site=6, town_floor=250,
    strife_radius=0.07, strife_loss=(0.15, 0.35), strife_pause=20,
)

# One entry per people: yearly growth, and the yearly chance of strife per 20 towns of a state.
PEOPLES = dict(
    orc=dict(name='orc', growth=0.014, strife=0.075), human=dict(name='human', growth=0.010, strife=0.030),
    dwarf=dict(name='dwarf', growth=0.008, strife=0.015), gnome=dict(name='gnome', growth=0.008, strife=0.015),
    elf=dict(name='elf', growth=0.006, strife=0.006),
)
MIXED = [PEOPLES[k] for k in ('orc', 'human', 'dwarf', 'elf')]   # capital k belongs to MIXED[k % 4]

def load(path):
    w = json.load(open(path)); n = w['n']
    g = dict(n=n, nb=w['c'], xy=np.array(w['p'], float), h=np.array(w['h']), biome=np.array(w['biome']), fl=np.array(w['fl'], float),
             r=np.array(w['r']), area=np.array(w['area'], float), temp=np.array(w['temp'], float), t=np.array(w['t']), burgs=w['burgs'], W=float(np.array(w['p'])[:,0].max()), H=float(np.array(w['p'])[:,1].max()))
    g['land'] = g['h'] >= 20
    return g

def site_scores(g, p):
    hab = np.array(HAB, float)[g['biome']]
    lo, hi = p['temp_best']; T = g['temp']
    tf = np.where(T < lo, np.clip(1 - (lo - T) / p['temp_falloff'], 0, 1), np.where(T > hi, np.clip(1 - (T - hi) / p['temp_falloff'], 0, 1), 1.0))
    s = hab * tf
    riv = (g['r'] > 0) * np.clip(g['fl'] / p['river_flux_ref'], 0.25, 1.0)
    s = s * (1 + (p['river'] - 1) * riv)
    s = s * np.where(g['t'] == 1, p['coast'], 1.0)
    s = s * np.where(g['h'] >= p['mountain_from'], p['mountain'], np.where(g['h'] >= p['hill_from'], p['hill'], 1.0))
    s[~g['land']] = 0
    return s

def step_costs(g, p):
    c = np.array(COST, float)[g['biome']] + np.clip(g['h'] - 20, 0, None) * p['height_cost']
    return c

def dijkstra(g, land_cost, sea_cost, sources, budgets, stop_at=None):
    """Multi-source. sources: list of (cell, owner). budgets: dict owner->max cost. Returns owner[], cost[]."""
    n = g['n']; owner = [-1] * n; cost = [math.inf] * n; nb = g['nb']; land = g['land']
    pq = []
    for cell, o in sources:
        cost[cell] = 0.0; owner[cell] = o; pq.append((0.0, cell, o))
    heapq.heapify(pq)
    while pq:
        d, u, o = heapq.heappop(pq)
        if d > cost[u] or owner[u] != o: continue
        b = budgets[o]
        for v in nb[u]:
            if v >= n: continue
            nd = d + (land_cost[v] if land[v] else sea_cost)
            if nd < cost[v] and nd <= b:
                cost[v] = nd; owner[v] = o; heapq.heappush(pq, (nd, v, o))
    return owner, cost

def run(g, p, years, seed=1, snaps=()):
    rnd = random.Random(seed)
    S = site_scores(g, p); LC = step_costs(g, p); land = g['land']; n = g['n']
    worth = S * g['area'] * p['density']               # people a cell can feed
    diag = math.hypot(g['W'], g['H'])
    # year 0: capitals on best sites, spaced apart
    order = np.argsort(-S); caps = []
    for c in order:
        if S[c] < p['min_site']: break
        if all(np.hypot(*(g['xy'][c] - g['xy'][k])) > p['capital_spacing'] * diag for k in caps):
            caps.append(int(c))
            if len(caps) == p['cultures']: break
    towns = [dict(cell=c, pop=-1.0, state=i, founded=0, last_found=-99, cap=0.0, parent=None) for i, c in enumerate(caps)]
    town_at = {t['cell']: i for i, t in enumerate(towns)}
    pressure = [0] * len(caps)
    strife_log = []
    hist = []; snap = {}; timing = dict(claim=0.0, found=0.0)
    owner = [-1] * n
    for year in range(years + 1):
        # claim
        t0 = time.perf_counter()
        budgets = {i: min(p['claim_max'], p['claim_base'] + p['claim_per_sqrt_pop'] * math.sqrt(max(t['pop'], 400.0))) for i, t in enumerate(towns)}
        owner, _ = dijkstra(g, LC, p['sea_cost'], [(t['cell'], i) for i, t in enumerate(towns)], budgets)
        ow = np.array(owner)
        capv = np.bincount(ow[(ow >= 0) & land], weights=worth[(ow >= 0) & land], minlength=len(towns))
        for i, t in enumerate(towns):
            t['cap'] = max(capv[i], 50.0)
            if t['pop'] < 0: t['pop'] = p['start_share'] * t['cap']
        timing['claim'] += time.perf_counter() - t0
        if year in snaps: snap[year] = (ow.copy(), [dict(t) for t in towns])
        claimed = int(((ow >= 0) & land & (S > 0)).sum()); habitable = int((land & (S > 0)).sum())
        shares = None
        if p.get('peoples'):
            stv = np.array([t['state'] % len(p['peoples']) for t in towns]); mm = (ow >= 0) & land & (S > 0)
            shares = (np.bincount(stv[ow[mm]], minlength=len(p['peoples'])) / habitable).tolist()
        hist.append((year, len(towns), sum(t['pop'] for t in towns), claimed / habitable, shares))
        if year == years: break
        # grow
        for t in towns:
            pe = p['peoples'][t['state'] % len(p['peoples'])] if p.get('peoples') else None
            gr = (pe['growth'] - pe.get('flat', 0)) if pe else p['growth']
            t['pop'] += gr * t['pop'] * (1 - t['pop'] / t['cap'])
        if p.get('peoples'):
            bystate = {}
            for i, t in enumerate(towns): bystate.setdefault(t['state'], []).append(i)
            for st in sorted(bystate):
                pe = p['peoples'][st % len(p['peoples'])]; ids = bystate[st]
                if pe.get('strife', 0) and rnd.random() < min(0.5, pe['strife'] * len(ids) / 20):
                    c = towns[rnd.choice(ids)]; cx = g['xy'][c['cell']]; R = p['strife_radius'] * diag; strife_log.append((year, st))
                    for i in ids:
                        t = towns[i]
                        if np.hypot(*(g['xy'][t['cell']] - cx)) <= R:
                            t['pop'] = max(p['town_floor'], t['pop'] * (1 - rnd.uniform(*p['strife_loss']))); t['last_found'] = year + p['strife_pause']
        # found
        t0 = time.perf_counter()
        failed = set(); wanted = set()
        for i in range(len(towns)):   # in ID order: founding draws no randomness
            t = towns[i]
            if t['pop'] < p['crowded'] * t['cap'] or year - t['last_found'] < t.get('wait', p['found_cooldown']) or t['pop'] < 4 * p['settlers_min']: continue
            st = t['state']; wanted.add(st)
            sea = p['sea_cost'] * max(p['sea_floor'], 1 - p['sea_relief_per_year'] * pressure[st])
            _, cost = dijkstra(g, LC, sea, [(t['cell'], 0)], {0: p['reach']})
            cst = np.array(cost); own = np.array(owner)
            ok = np.isfinite(cst) & land & (own == -1) & (S >= p['min_site'])
            if ok.any():
                sc = np.where(ok, S / (1 + cst / p['dist_scale']), -1.0); bc = int(sc.argmax())
            else: bc = -1
            if bc < 0:
                failed.add(st); t['wait'] = min(80, t.get('wait', p['found_cooldown']) * 2); t['last_found'] = year; continue
            t['wait'] = p['found_cooldown']
            move = max(p['settlers_min'], p['town_floor'], p['settlers'] * t['pop']); t['pop'] -= move; t['last_found'] = year
            towns.append(dict(cell=bc, pop=move, state=st, founded=year + 1, last_found=year, cap=0.0, parent=i)); town_at[bc] = len(towns) - 1
            owner[bc] = len(towns) - 1
            # keep others off its doorstep this year
            for v in g['nb'][bc]:
                if v < n and owner[v] == -1: owner[v] = len(towns) - 1
        founded_now = {t['state'] for t in towns if t['founded'] == year + 1}
        for st in failed - founded_now: pressure[st] += 1
        timing['found'] += time.perf_counter() - t0
    return dict(strife=strife_log, towns=towns, owner=np.array(owner), hist=hist, snap=snap, S=S, timing=timing, pressure=pressure, caps=caps)

if __name__ == '__main__' and len(sys.argv) > 2:
    g = load(sys.argv[1]); years = int(sys.argv[2]); mode = sys.argv[3] if len(sys.argv) > 3 else 'human'
    p = dict(P, peoples=MIXED if mode == 'mixed' else [dict(PEOPLES['human'], strife=0) if mode == 'human-no-strife' else PEOPLES['human']])
    t0 = time.perf_counter(); r = run(g, p, years); el = time.perf_counter() - t0
    print(f"{mode}: cells {g['n']} land {int(g['land'].sum())}  {years} years in {el:.1f}s  (claim {r['timing']['claim']:.1f}s, found {r['timing']['found']:.1f}s)  capitals {len(r['caps'])}  strife events {len(r['strife'])}")
    for y, nt, pop, share, sh in r['hist']:
        if y % 100 == 0: print(f"  year {y:5d}: towns {nt:5d}  people {pop:12,.0f}  habitable land claimed {share:6.1%}" + ('  by people: ' + ' '.join(f"{q['name']} {x:.0%}" for q, x in zip(p['peoples'], sh)) if len(p['peoples']) > 1 else ''))
    pops = sorted((t['pop'] for t in r['towns']), reverse=True)
    print('  town populations: max %d, median %d, min %d' % (pops[0], pops[len(pops) // 2], pops[-1]))
