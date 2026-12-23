"""Stage 4. One coordinate for every place and every repository, and the height scale.

Places: t-SNE over a blended affinity (names, questions, cards, shared repositories, shared
publishers, a slight pull inside one province). A refit starts from the previous chart and moves
known places only part of the way, so readers find them again. A daily run does not refit.

Repositories: a deterministic spiral around the place they support best. Notable ones, which
become craters, get their own clearing first.
"""

import collections
import json
import math
import zlib

import numpy as np

from . import config
from .encode import unit

SHEET = np.array([1000.0, 625.0])
CHART = config.LEDGER / "chart.json"
DRIFT = 0.35  # part of the way a known place moves in one weekly refit
LAND = 0.40  # share of the sheet above water when every year is shown
GRID = 2  # no two repositories share a cell of this size
GOLDEN = math.pi * (3 - math.sqrt(5))


def members(result):
    """Repositories and publishers per place."""
    repos = collections.defaultdict(set)
    for r, places in result["links"].items():
        for k in places:
            repos[k].add(r)
    owner = [r[0].split("/")[0].lower() for r in result["rows"]]
    people = {k: {owner[r] for r in v} for k, v in repos.items()}
    return repos, people


SHAPE = (2.5, 3.1, 1.45)  # height of a place: constant, per log publisher, per log repository


def shape(authors, repos):
    return SHAPE[0] + SHAPE[1] * np.log1p(authors) + SHAPE[2] * np.log1p(repos)


def affinity(result, places, repos, people, encoder):
    n = len(places)
    names = unit(encoder([f"{p['title']}. {p['en']}. {p['region']}" for p in places]).astype(np.float32))
    names = unit(names - names.mean(0))
    x, cards, slug_of = result["x"], result["cards"], result["slug_of"]
    centre = np.zeros((n, cards.shape[1]), np.float32)
    asked, seen = np.zeros_like(centre), np.zeros(n, bool)
    rows_of = collections.defaultdict(lambda: collections.defaultdict(list))
    for i, found in result["matches"].items():
        for k in found:
            rows_of[k][int(slug_of[i])].append(i)
    for k in range(n):
        if repos[k]:
            centre[k] = unit(cards[sorted(repos[k])].mean(0))
        parts = [unit(x[v[:12]].mean(0)) for v in rows_of[k].values()]
        if parts:
            asked[k], seen[k] = unit(np.mean(parts, 0)), True

    def shared(sets):
        keys = {v: i for i, v in enumerate(sorted(set().union(*sets.values())))}
        m = np.zeros((n, len(keys)), np.float32)
        for k, s in sets.items():
            m[k, [keys[v] for v in s]] = 1
        m /= np.maximum(1, m.sum(0)) ** 0.5  # a repository spread over many places says less
        m = unit(m)
        return np.sqrt(np.clip(m @ m.T, 0, 1))

    card = np.clip(centre @ centre.T, 0, 1)
    both = seen[:, None] & seen[None]
    text = np.where(both, np.clip(asked @ asked.T, 0, 1), card)
    region = np.array([p["continent"] + "/" + p["region"] for p in places])
    continent = np.array([p["continent"] for p in places])
    s = 0.34 * np.clip(names @ names.T, 0, 1) + 0.22 * text + 0.14 * card
    s += 0.15 * shared(repos) + 0.10 * shared(people)
    s += 0.12 * (region[:, None] == region[None]) + 0.10 * (continent[:, None] == continent[None])
    return s


def spread(xy, radii, home, rounds=420):
    """Push places apart by the size of their mountains, holding them near the projection."""
    from scipy.spatial.distance import cdist

    want = np.maximum(24, 0.74 * (radii[:, None] + radii[None]))
    np.fill_diagonal(want, 0)
    for _ in range(rounds):
        d = cdist(xy, xy)
        push = np.maximum(0, want - d) / (d + 1e-4)
        xy = xy + 0.22 * (xy * push.sum(1)[:, None] - push @ xy) + 0.03 * (home - xy)
        xy = np.clip(xy, 0, SHEET)
    return xy


def project(s, start, radii):
    from sklearn.manifold import TSNE

    d = 1 / (0.05 + s) ** 0.5
    np.fill_diagonal(d, 0)
    init = (start - start.mean(0)) / start.std(0)[0] * 1e-2 if start is not None else "random"
    model = TSNE(
        metric="precomputed", init=init, perplexity=9, random_state=27, method="exact",
        learning_rate=60, early_exaggeration=6 if start is None else 3, max_iter=1500,
    )
    xy = model.fit_transform(d).astype(float)
    if start is not None:  # same orientation as before
        a, b = xy - xy.mean(0), start - start.mean(0)
        u, _, v = np.linalg.svd(a.T @ b)
        xy = a @ u @ v
    else:
        xy = (xy - xy.mean(0)) @ np.linalg.svd(xy - xy.mean(0), full_matrices=False)[2].T
    # Ranks blended with values fill a rectangle without the empty corners of a round cloud.
    rank = np.argsort(np.argsort(xy, 0), 0) / (len(xy) - 1)
    span = (xy - xy.min(0)) / np.ptp(xy, 0)
    return (0.55 * rank + 0.45 * span) * SHEET


def land_share(xy, radii):
    gx, gy = np.meshgrid(np.arange(-40, 1041, 8), np.arange(-40, 666, 8))
    grid = np.c_[gx.ravel(), gy.ravel()]
    d2 = ((grid[:, None] - xy[None]) ** 2).sum(-1)
    # terrain.js puts the shore where the radius exceeds the distance by 8.6; its noise averages out.
    return float((np.sqrt(d2) < radii - 8.6).any(1).mean())


def calibrate(xy, authors, repos):
    """Scale the height formula until land covers the wanted share of the sheet."""
    lo, hi = 0.3, 4.0
    for _ in range(24):
        mid = (lo + hi) / 2
        if land_share(xy, mid * shape(authors, repos)) < LAND:
            lo = mid
        else:
            hi = mid
    k = (lo + hi) / 2
    return dict(zip(("base", "authors", "repos"), (round(k * v, 3) for v in SHAPE)))


def places_chart(result, places, encoder, refit):
    """Coordinates of all places. New ones enter beside their nearest relatives."""
    saved = json.loads(CHART.read_text(encoding="utf8")) if CHART.exists() else {}
    old = saved.get("places", {})
    repos, people = members(result)
    authors = np.array([len(people.get(k, ())) for k in range(len(places))])
    count = np.array([len(repos.get(k, ())) for k in range(len(places))])
    known = np.array([p["key"] in old for p in places])
    if known.all() and saved.get("relief") and not refit:
        xy = np.array([old[p["key"]] for p in places])
        return xy, saved["relief"], saved
    s = affinity(result, places, repos, people, encoder)
    start = None
    if known.sum() >= 0.5 * len(places):
        start = np.array([old.get(p["key"], (np.nan, np.nan)) for p in places], float)
        for k in np.flatnonzero(~known):
            near = [j for j in np.argsort(-s[k]) if known[j]][:3]
            w = s[k][near]
            start[k] = (np.array([old[places[j]["key"]] for j in near]) * w[:, None]).sum(0) / w.sum()
            start[k] += 7 * np.array([math.cos(k * GOLDEN), math.sin(k * GOLDEN)])
    radii = 1.55 * shape(authors, count)
    if start is not None and not refit:
        xy = start.copy()
        moved = spread(xy, radii, xy, 80)
        xy[~known] = moved[~known]
        relief = saved["relief"]
    else:
        xy = project(s, start, radii)
        if start is not None:
            xy = np.where(known[:, None], start + DRIFT * (xy - start), 0.5 * (xy + start))
        xy = spread(xy, radii, xy.copy())
        relief = calibrate(xy, authors, count)
    xy = np.round(xy, 2)
    doc = dict(relief=relief, places={p["key"]: xy[k].tolist() for k, p in enumerate(places)})
    return xy, relief, doc


def save(doc):
    """Called once the snapshot is accepted, so a rejected run leaves yesterday's chart alone."""
    CHART.parent.mkdir(parents=True, exist_ok=True)
    CHART.write_text(json.dumps(doc, ensure_ascii=False, indent=1) + "\n", encoding="utf8")


def scatter(rows, anchor, hint, notable, xy, before):
    """Coordinates per repository. `before` maps a name to yesterday's x, y, (place, nearest place)
    and whether it was a crater; a repository whose places did not change stays there."""
    taken, out = {}, {}

    def cell(x, y):
        return round(x / GRID), round(y / GRID)

    def inside(x, y):
        return -36 <= x <= 1036 and -34 <= y <= 659

    # Craters of the previous chart stay where they are. New ones start from an angle that
    # depends on the name, because row numbers shift whenever a repository is added.
    craters, chosen = [], set(notable)
    for r in notable:
        spot = before.get(rows[r][0])
        if spot and spot[3] and spot[2] == (anchor.get(r), hint[r]):
            craters.append(spot[:2])
            taken[cell(*spot[:2])] = r
            out[r] = spot[:2]
    for r in notable:
        if r in out:
            continue
        cx, cy = xy[anchor[r]]
        phase = zlib.crc32(rows[r][0].encode()) / 2**32 * math.tau
        best = None
        for j in range(60):
            a, d = phase + j * GOLDEN, 6 + math.sqrt(j) * 4.4
            x, y = cx + d * math.cos(a), cy + d * math.sin(a)
            gap = min((math.hypot(x - u, y - v) for u, v in craters), default=50)
            score = min(16, gap) - d * 0.16
            if inside(x, y) and (best is None or score > best[0]):
                best = score, round(x, 2), round(y, 2)
        craters.append(best[1:])
        taken[cell(*best[1:])] = r
        out[r] = best[1:]
    for r in range(len(rows)):
        spot = before.get(rows[r][0])
        if r not in chosen and spot and spot[2] == (anchor.get(r), hint[r]) and cell(*spot[:2]) not in taken:
            taken[cell(*spot[:2])] = r
            out[r] = spot[:2]
    # Prominent repositories stand near the summit, unplaced ones drift outside the foothills.
    groups = collections.defaultdict(list)
    for r in range(len(rows)):
        if r not in out:
            groups[hint[r]].append(r)
    for k in sorted(groups):
        cx, cy = xy[k]
        order = sorted(groups[k], key=lambda r: (anchor.get(r) is None, -rows[r][4], -rows[r][5], r))
        j = 0
        for r in order:
            if anchor.get(r) is None and j < 160:
                j = 160
            while True:
                a, d = j * GOLDEN + k, 3 + math.sqrt(j) * 1.75
                j += 1
                x, y = cx + d * math.cos(a), cy + d * math.sin(a)
                if inside(x, y) and cell(x, y) not in taken:
                    break
            u, v = cell(x, y)
            taken[u, v] = r
            # Jitter inside the cell hides the grid.
            jx, jy = ((r * 0.6180339887) % 1 - 0.5) * 0.9, ((r * 0.7548776662) % 1 - 0.5) * 0.9
            out[r] = round(u * GRID + jx, 2), round(v * GRID + jy, 2)
    return out
