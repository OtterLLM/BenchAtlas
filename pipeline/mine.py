"""Stage 3b. Decide which task each repository measures, with a stated grade of evidence.

  grade 1  a hand-written rule matched sampled rows
  grade 2  sampled rows sit close to a prototype learned from rows already known, or the card
           names the place and the rows are closer to it than those of 95% of unrelated repositories
  grade 3  only the dataset card (name, tags, description) says so

Three kinds of place exist:
  task        fine-grained tasks with row rules, tools/collection/tasks.txt and glossary.json
  landmark    broad fields seeded by card patterns, tools/collection/landmarks.txt
  discovered  clusters of what is left, founded by enough independent publishers

Every place owns a row prototype and a card prototype in the ledger. A daily run reads them
unchanged; a weekly run (discover=True) learns them again and may found new places. Discovered
places are kept for ever and are shown under their keywords until someone names them in
database/landmarks.json.
"""

import collections
import hashlib
import json
import os
import re
import time
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

import numpy as np

from . import config, state
from .encode import unit

DISCOVERED = config.LEDGER / "discovered.json"
PROTOTYPES = config.LEDGER / "prototypes.npz"
NAMES = config.DATA / "landmarks.json"
SEEDS = config.RULES / "landmarks.txt"
MINE = dict(
    seed_repo_cap=8,  # rows from one repository that may shape a prototype
    floor=0.44,  # no row joins a place below this centred cosine
    margin=0.02,  # a second place on the same row must be this close to the first
    share=0.2,  # part of a repository's sampled rows needed for a grade 2 link
    # Centred cosine a card needs, by where the pattern was found: nowhere, description, tags, name.
    card=(0.50, 0.24, 0.12, 0.08),
    card_margin=0.10,
    agree=0.95,  # rows must beat this part of unrelated repositories to confirm a card
    publishers=12,  # independent publishers needed to found a place
    cohesion=0.55,
)
WORD = re.compile(r"[a-z][a-z0-9+#-]{2,}|[\u4e00-\u9fff]{2,}")


def centre(vectors, mean):
    return unit(unit(vectors) - mean)


def slugify(name):
    return re.sub(r"[^a-z0-9]+", "-", name.lower()).strip("-")


def seeds():
    """Landmarks from the text file: names, terrain filters and the card pattern."""
    out, place = [], None
    for line in SEEDS.read_text(encoding="utf8").splitlines():
        if line.startswith("["):
            place = [s.strip() for s in line.strip("[]").split(">")]
        elif line and line[0] != "#":
            zh, en, capability, method, pattern = line.split("|", 4)
            out.append(
                dict(key=slugify(en), zh=zh, en=en, section=place[0], continent=place[1], region=place[2])
                | dict(capability=capability, method=method, pattern=re.compile(pattern, re.I))
            )
    return out


def fine_tasks():
    """(title, section) of the fine-grained tasks: row patterns first, then structured labels."""
    import task_index

    out = [(r[0], task_index.sections[r[1]]) for r in task_index.rules]
    glossary = json.loads((config.RULES / "glossary.json").read_text(encoding="utf8"))
    return out + [(v[0], v[3]) for v in glossary.values()]


def discovered():
    return json.loads(DISCOVERED.read_text(encoding="utf8")) if DISCOVERED.exists() else []


def load():
    db = state.connect()
    rows = json.loads((config.HUB / "atlas.json").read_text())["rows"]
    index = {r[0]: i for i, r in enumerate(rows)}
    query = "SELECT slug,config,split,revision,row_no,field,size,options,rules,vector FROM piece ORDER BY id"
    pieces, vectors = [], []
    blank = bytes(config.ENCODER["dims"])
    for p in db.execute(query):
        if p[0] in index:
            pieces.append(p[:9])
            vectors.append(p[9] or blank)
    vectors = np.frombuffer(b"".join(vectors), np.int8).reshape(-1, config.ENCODER["dims"])
    cards = np.zeros((len(rows), config.ENCODER["dims"]), np.int8)
    for slug, v in db.execute("SELECT slug,vector FROM card"):
        if slug in index:
            cards[index[slug]] = np.frombuffer(v, np.int8)
    return rows, index, pieces, vectors, cards


def learn(ids, owner, x, cap, strict=0.0):
    """Mean over repositories, so one large suite cannot define a place alone.

    The floor is measured with each repository left out of the prototype it is compared to.
    """
    groups = collections.defaultdict(list)
    for i in ids:
        if len(groups[owner[i]]) < cap:
            groups[owner[i]].append(i)
    parts = np.array([unit(x[g].mean(0)) for g in groups.values()])
    core = unit(parts.mean(0))
    if len(parts) >= 5:  # drop the loosest fifth: patterns do misfire
        near = parts @ core
        parts = parts[near >= np.quantile(near, 0.2)]
        core = unit(parts.mean(0))
    if len(parts) < 4:
        return core, MINE["floor"] + 0.12, len(parts)
    total = parts.sum(0)
    held = [float(p @ unit(total - p)) for p in parts]
    return core, min(0.8, max(MINE["floor"] + strict, float(np.quantile(held, 0.35)))), len(parts)


STOP = set(
    "the and for with that this from are was were has have can you your not its our their which into over more"
    " than use used using data dataset datasets benchmark benchmarks bench eval evals evaluation evaluating test"
    " tests testing model models language languages llm llms task tasks question questions answer answers"
    " huggingface contains based each all any one two new set split train validation english multilingual text"
    " large small public available paper arxiv github code license version introduced first across between such"
    " provides designed evaluate card description summary homepage overview needed information following details"
    " question-answering text-generation example examples samples various different including results result"
    " file files format json jsonl csv parquet generated created load usage print import"
    " 数据集 评测 测试 基准 模型 数据".split()
)


def bag(slug, card):
    tags, text = card
    raw = re.sub("([a-z])([A-Z])", r"\1 \2", slug.split("/")[-1]).replace("_", " ").replace("-", " ")
    words = WORD.findall((raw + " " + " ".join(tags) + " " + text[:420]).lower())
    return {w for w in words if w not in STOP}


def keywords(groups, background, top=5):
    """Class-based TF-IDF over names, tags and descriptions."""
    total = collections.Counter(w for words in background for w in words)
    out = []
    for members in groups:
        local = collections.Counter(w for words in members for w in words)
        need = max(3, 0.12 * len(members))
        score = {
            w: c / len(members) * np.log(len(background) / (1 + total[w]))
            for w, c in local.items()
            if c >= need
        }
        out.append([w for w, _ in sorted(score.items(), key=lambda kv: (-kv[1], kv[0]))[:top]])
    return out


def found(points, owners, names, seed):
    """Spherical k-means; keep only tight clusters that several publishers share."""
    from sklearn.cluster import KMeans

    if len(points) < 200:
        return []
    k = min(120, len(points) // 40)
    km = KMeans(k, n_init=3, random_state=seed).fit(points)
    keep = []
    for j in range(k):  # names[i] is the bare repository name: copies of one dataset are not a field
        ids = np.flatnonzero(km.labels_ == j)
        near = points[ids] @ unit(points[ids].mean(0))
        tight = ids[near >= MINE["cohesion"]]
        people = collections.Counter(owners[i] for i in tight)
        # One prolific publisher makes a series, not a field.
        titles = {re.sub(r"[^a-z]", "", names[i].lower()) for i in tight}
        if (
            len(people) >= MINE["publishers"]
            and people.most_common(1)[0][1] <= 0.4 * len(tight)
            and len(titles) >= 0.7 * len(tight)
        ):
            keep.append((unit(points[tight].mean(0)), tight))
    return keep


def scan_part(part):
    """Pattern strength for some cards. Runs in a worker process."""
    patterns = [m["pattern"] for m in seeds()]
    out = np.zeros((len(part), len(patterns)), np.int8)
    for i, (slug, tags, text) in enumerate(part):
        raw = slug.split("/")[-1]
        name = raw + " " + re.sub("([a-z])([A-Z])", r"\1 \2", raw).replace("_", " ").replace("-", " ")
        tag, text = " , ".join(tags), text[:600]
        whole = "\n".join((name, tag, text))
        for k, pattern in enumerate(patterns):
            if pattern.search(whole):
                out[i, k] = 3 if pattern.search(name) else 2 if pattern.search(tag) else 1
    return out


def pattern_strength(rows, cards_text):
    """Where each landmark pattern occurs: 0 nowhere, 1 description, 2 tags, 3 name."""
    jobs = [(r[0], *cards_text.get(r[0], [[], ""])) for r in rows]
    # The same cards and the same rules give the same table, so keep the last one.
    mark = hashlib.sha256(json.dumps(jobs).encode() + SEEDS.read_bytes()).hexdigest()
    saved = config.CACHE / "patterns.npz"
    if saved.exists():
        with np.load(saved) as z:
            if str(z["mark"]) == mark:
                return z["table"]
    parts = [jobs[i : i + 700] for i in range(0, len(jobs), 700)]
    workers = min(24, os.cpu_count() or 4)
    with ProcessPoolExecutor(workers, mp_context=get_context("spawn")) as pool:
        table = np.concatenate(list(pool.map(scan_part, parts)))
    np.savez_compressed(saved, table=table, mark=mark)
    return table


def run(discover=True):
    began = time.time()

    def clock(stage):
        print(f"mine: {stage} at {time.time() - began:.0f}s", flush=True)

    rows, index, pieces, raw, raw_cards = load()
    cards_text = json.loads((config.HUB / "cards.json").read_text())
    has = raw.any(1)
    slug_of = np.array([index[p[0]] for p in pieces], int)
    owner_of = [r[0].split("/")[0].lower() for r in rows]
    store = {}
    if PROTOTYPES.exists():
        with np.load(PROTOTYPES, allow_pickle=False) as z:
            store = {k: z[k] for k in z.files}
    if "mean" not in store:
        # One vote per repository keeps large suites from moving the origin.
        firsts = np.unique(slug_of[has], return_index=True)[1]
        store["mean"] = unit(raw[has][firsts]).mean(0).astype(np.float32)
        store["card_mean"] = unit(raw_cards).mean(0).astype(np.float32)
    x = np.zeros(raw.shape, np.float32)
    x[has] = centre(raw[has], store["mean"])
    cards = centre(raw_cards, store["card_mean"]).astype(np.float32)

    titles = [title for title, _ in fine_tasks()]
    marks, known = seeds(), discovered()
    names = titles + [m["key"] for m in marks] + [m["key"] for m in known]
    nt, nm = len(titles), len(marks)
    position = {n: i for i, n in enumerate(names)}
    rules = [set(json.loads(p[8])) if p[8] else set() for p in pieces]
    strength = pattern_strength(rows, cards_text)
    clock("patterns")
    of_repo = collections.defaultdict(list)
    for i in np.flatnonzero(has):
        of_repo[int(slug_of[i])].append(int(i))

    clock("load")

    # Prototypes: learned on a weekly run, read back on a daily one.
    dims = x.shape[1]
    protos, floors = np.zeros((len(names), dims), np.float32), np.full(len(names), 9.0)
    card_protos = np.zeros((len(names), dims), np.float32)

    def recall(k):
        key = names[k]
        if "row:" + key in store:
            protos[k], floors[k] = store["row:" + key][:-1], store["row:" + key][-1]
        if "card:" + key in store:
            card_protos[k] = store["card:" + key]

    for k in range(len(names)):
        recall(k)
    if discover or "row:" + titles[0] not in store:
        hits = collections.defaultdict(list)
        for i, found_rules in enumerate(rules):
            if has[i]:
                for name in found_rules:
                    hits[position[name]].append(i)
        for k in range(nt):
            if hits[k]:
                protos[k], floors[k], _ = learn(hits[k], slug_of, x, MINE["seed_repo_cap"])
        # Several repositories of one owner count as one voice.
        voice = np.unique(owner_of, return_inverse=True)[1]
        for j in range(nm):
            k = nt + j
            strong = np.flatnonzero(strength[:, j] >= 2)
            weak = np.flatnonzero(strength[:, j] >= 1)
            pool = strong if len({owner_of[r] for r in strong}) >= 12 else weak
            core, _, n = learn(pool, voice, cards, 6)
            card_protos[k] = core
            good = [r for r in pool if cards[r] @ core >= 0.2 and of_repo.get(int(r))]
            if len(good) >= 6:
                ids = [i for r in good for i in of_repo[int(r)][:6]]
                protos[k], floors[k], n = learn(ids, slug_of, x, 6, strict=0.06)

    clock("prototypes")

    def assign(lo, hi, second):
        """Best places among names[lo:hi] for every row, with an optional close second."""
        pick, score = np.full((len(pieces), 2), -1), np.zeros((len(pieces), 2), np.float32)
        P, T = protos[lo:hi], floors[lo:hi]
        if not len(P):
            return pick, score
        for start in range(0, len(pieces), 40000):
            block = slice(start, start + 40000)
            s = x[block] @ P.T
            s[~has[block]] = -1
            ok = np.where(s >= T, s, -1)
            order = np.argsort(-ok, 1)[:, :2]
            if order.shape[1] < 2:
                order = np.pad(order, ((0, 0), (0, 1)))
            top = np.take_along_axis(ok, order, 1)
            order[top < 0] = -1
            order[(top[:, 1] < top[:, 0] - MINE["margin"]) | (not second), 1] = -1
            pick[block], score[block] = np.where(order >= 0, order + lo, -1), top
        return pick, score

    links = collections.defaultdict(dict)
    matches = collections.defaultdict(dict)
    read = collections.Counter(slug_of[has].tolist())

    def link_rows(pick, score):
        semantic = collections.Counter()
        for i in np.flatnonzero(pick[:, 0] >= 0):
            for k in pick[i]:
                if k >= 0:
                    semantic[int(slug_of[i]), int(k)] += 1
        for i in np.flatnonzero(pick[:, 0] >= 0):
            r = int(slug_of[i])
            for k, s in zip(pick[i], score[i]):
                k = int(k)
                if k >= 0 and k not in matches[i]:
                    if semantic[r, k] >= max(2, MINE["share"] * read[r]) or read[r] <= 3:
                        matches[i][k] = (2, round(float(s), 3))

    for i, found_rules in enumerate(rules):
        for name in found_rules:
            matches[i][position[name]] = (1, 1.0)
    link_rows(*assign(0, nt, True))
    link_rows(*assign(nt, nt + nm, False))

    def collect():
        links.clear()
        for i, found_places in matches.items():
            r = int(slug_of[i])
            for k, (grade, s) in found_places.items():
                entry = links[r].setdefault(k, [9, 0, 0.0])
                entry[0], entry[1], entry[2] = min(entry[0], grade), entry[1] + 1, max(entry[2], s)

    collect()
    clock("rows")

    # Grade 3: what the card says, for every repository, readable or not.
    need = np.array(MINE["card"], np.float32)
    for start in range(0, len(rows), 8000):
        block = slice(start, start + 8000)
        s = cards[block] @ card_protos[nt : nt + nm].T
        ok = s >= need[strength[block]]
        total = np.where(ok, s + 0.12 * strength[block], -1)
        order = np.argsort(-total, 1)[:, :2]
        for i, (a, b) in enumerate(order):
            r = start + i
            for k in (a, b):
                if total[i, k] < 0 or total[i, k] < total[i, a] - MINE["card_margin"]:
                    continue
                links[r].setdefault(nt + int(k), [3, 0, round(float(s[i, k]), 3)])
    # A card and the rows behind it can agree although no single row is typical enough by itself.
    # The bar is what rows of unrelated repositories reach, so a loose prototype gets a high bar.
    middle = np.array([unit(x[ids].mean(0)) for ids in of_repo.values()]) if of_repo else np.zeros((0, dims))
    who = np.array(list(of_repo), int)
    for j in range(nm):
        k = nt + j
        if not len(who) or not protos[k].any():
            continue
        near = middle @ protos[k]
        unrelated = np.array([strength[r, j] == 0 and k not in links[int(r)] for r in who])
        if unrelated.sum() < 100:
            continue
        bar = max(0.15, float(np.quantile(near[unrelated], MINE["agree"])))
        for r, v in zip(who.tolist(), near):
            entry = links[r].get(k)
            if entry and entry[0] == 3 and v >= bar:
                ids = sorted(of_repo[r], key=lambda i: -float(x[i] @ protos[k]))
                ids = [i for i in ids if x[i] @ protos[k] >= bar][: max(1, len(ids) // 2)]
                for i in ids:
                    matches[i][k] = (2, round(float(x[i] @ protos[k]), 3))
                if ids:
                    links[r][k] = [2, len(ids), round(float(v), 3)]
    clock("agreement")
    clock("cards")

    # Discovered places are joined as they were founded: by the average question of a repository
    # that nothing else explains. Judging single rows would empty them again a week later.
    free = [r for r in range(len(rows)) if not links.get(r) and len(of_repo.get(r, [])) >= 2]
    points = np.array([unit(x[of_repo[r]].mean(0)) for r in free]) if free else np.zeros((0, dims))

    def nearest():
        """(repository position in free, place, score) for every one inside a discovered place."""
        if not free or len(names) == nt + nm:
            return []
        near = points @ protos[nt + nm :].T
        near[near < floors[nt + nm :]] = -1
        best = near.argmax(1)
        return [(i, nt + nm + int(best[i]), float(near[i, best[i]])) for i in np.flatnonzero(near.max(1) > 0)]

    def title(r):
        return rows[r][0].split("/")[-1]

    # Found new places from the questions that are left. Cards are not used: what unrelated cards
    # share is mostly README boilerplate.
    fresh = []
    if discover:
        inside = {i for i, _, _ in nearest()}
        left = [i for i in range(len(free)) if i not in inside]
        rest = [free[i] for i in left]
        for core, members in found(points[left], [owner_of[r] for r in rest], [title(r) for r in rest], 11):
            fresh.append((core, [rest[i] for i in members], float((points[left][members] @ core).min())))
    clock("clusters")
    if fresh:
        bags = {i: bag(r[0], cards_text.get(r[0], [[], ""])) for i, r in enumerate(rows)}
        words = keywords([[bags[r] for r in f[1]] for f in fresh], list(bags.values()))
        for (core, members, floor), label in zip(fresh, words):
            if len(label) < 3:
                continue  # nothing its members share in words, so nothing to tell a reader
            key = "m" + hashlib.sha1("\n".join(sorted(rows[r][0] for r in members)).encode()).hexdigest()[:9]
            store["row:" + key] = np.append(core, floor).astype(np.float32)
            names.append(key)
            protos, floors = np.vstack([protos, core]), np.append(floors, floor)
            top = sorted(members, key=lambda r: (-rows[r][4], -rows[r][5]))[:6]
            known.append(dict(key=key, words=label, repos=[rows[r][0] for r in top], size=len(members)))
    for i, k, score in nearest():
        r = free[i]
        links[r][k] = [2, len(of_repo[r]), round(score, 3)]
        for j in of_repo[r]:
            matches[j][k] = (2, round(float(x[j] @ protos[k]), 3))
    # An editor can dismiss a cluster. It keeps its members, so it is not found again next week.
    named = json.loads(NAMES.read_text(encoding="utf8")) if NAMES.exists() else {}
    dismissed = {k for k, name in enumerate(names) if named.get(name, {}).get("hide")}
    for table in (links, matches) if dismissed else ():
        for found_places in table.values():
            for k in dismissed & found_places.keys():
                del found_places[k]
    for k in range(nt + nm):
        if protos[k].any():
            store["row:" + names[k]] = np.append(protos[k], floors[k]).astype(np.float32)
        if card_protos[k].any():
            store["card:" + names[k]] = card_protos[k]
    return dict(
        rows=rows, index=index, pieces=pieces, names=names, matches=matches, links=links, marks=marks,
        known=known, store=store, x=x, cards=cards, slug_of=slug_of, has=has, tasks=nt, seeded=nm,
        fresh=len(fresh), strength=strength, cards_text=cards_text,
    )


def save(result):
    DISCOVERED.parent.mkdir(parents=True, exist_ok=True)
    DISCOVERED.write_text(json.dumps(result["known"], ensure_ascii=False, indent=1) + "\n", encoding="utf8")
    np.savez_compressed(PROTOTYPES, **result["store"])
