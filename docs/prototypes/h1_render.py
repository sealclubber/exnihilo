import sys; sys.path.insert(0, __import__('os').path.dirname(__file__))
import h1_settling as h1, json, numpy as np, matplotlib; matplotlib.use('Agg')
import matplotlib.pyplot as plt
path, out, title = sys.argv[1:4]
years = [0, 100, 200, 400, 700, 1000]
g = h1.load(path); r = h1.run(g, dict(h1.P, peoples=h1.MIXED), 1000, snaps=years)
w = json.load(open(path))
cols = plt.get_cmap('tab20')(np.arange(20))
xy = g['xy']; land = g['land']; ms = 5.5 if g['n'] > 5000 else 8
fig, axes = plt.subplots(2, 4, figsize=(26, 12), facecolor='#1b2430')
def base(ax, t):
    ax.set_facecolor('#27425c'); ax.set_xlim(0, g['W']); ax.set_ylim(g['H'], 0); ax.set_xticks([]); ax.set_yticks([]); ax.set_aspect('equal'); ax.set_title(t, color='white', fontsize=15)
    ax.scatter(xy[land, 0], xy[land, 1], s=ms, c=np.where(r['S'][land] >= h1.P['min_site'], '#b9b49a', '#e8eef0'), marker='s', linewidths=0)
for ax, y in zip(axes.flat, years):
    ow, towns = r['snap'][y]; st = np.array([t['state'] for t in towns])
    m = (ow >= 0) & land
    base(ax, f"year {y}: {len(towns)} towns, {sum(t['pop'] for t in towns):,.0f} people")
    ax.scatter(xy[m, 0], xy[m, 1], s=ms, c=cols[st[ow[m]] % 20], marker='s', linewidths=0)
    tc = np.array([t['cell'] for t in towns]); tp = np.array([t['pop'] for t in towns])
    ax.scatter(xy[tc, 0], xy[tc, 1], s=np.clip(tp / 900, 1.5, 60), c='black', linewidths=0)
    cp = [t['cell'] for t in towns if t['parent'] is None]
    ax.scatter(xy[cp, 0], xy[cp, 1], s=70, facecolors='none', edgecolors='white', linewidths=1.3)
ax = axes.flat[6]; base(ax, 'site score (what the land is worth)')
ax.scatter(xy[land, 0], xy[land, 1], s=ms, c=r['S'][land], cmap='YlGn', marker='s', linewidths=0)
rv = (g['r'] > 0) & land; ax.scatter(xy[rv, 0], xy[rv, 1], s=1.2, c='#2a6fb0', linewidths=0)
ax = axes.flat[7]; stA = np.array(w['state']); m = land & (stA > 0)
base(ax, f"AFMG's own answer: {len(g['burgs'])} towns")
ax.scatter(xy[m, 0], xy[m, 1], s=ms, c=cols[stA[m] % 20], marker='s', linewidths=0)
bc = np.array([b['cell'] for b in g['burgs']]); bp = np.array([b['pop'] for b in g['burgs']]) * 1000
ax.scatter(xy[bc, 0], xy[bc, 1], s=np.clip(bp / 900, 1.5, 60), c='black', linewidths=0)
fig.suptitle(title, color='white', fontsize=20); plt.tight_layout(); plt.savefig(out, dpi=70, facecolor=fig.get_facecolor())
