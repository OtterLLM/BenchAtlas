"""Stage 5. Write the public snapshot, check it, and only then replace the previous one."""

import collections
import hashlib
import json
import sqlite3
import tempfile
from pathlib import Path

import numpy as np

from . import chart, config, mine, state

OUTPUT = config.DATA / "atlas.sqlite3"


def read(name, folder=config.DATA):
    return json.loads((folder / (name + ".json")).read_text(encoding="utf8"))


def describe(result):
    """Names and terrain filters of every place, in id order."""
    english = read("en")
    regions = {t: (c, r) for c, r, names in read("regions") for t in names}
    skills = read("coordinates", config.RULES)
    places = []
    skills.update({v[0]: v[1:3] for v in read("glossary", config.RULES).values()})
    for title, section in mine.fine_tasks():
        continent, region = regions[title]
        places.append(
            dict(key=title, title=title, en=english[title], kind="task", named=True, words=[])
            | dict(section=section, continent=continent, region=region)
            | dict(capability=skills[title][0], method=skills[title][1])
        )
    for m in result["marks"]:
        fields = {k: m[k] for k in ("key", "en", "section", "continent", "region", "capability", "method")}
        places.append(dict(fields, title=m["zh"], kind="landmark", named=True, words=[]))
    names = read("landmarks") if mine.NAMES.exists() else {}
    marks = np.array([proto(result, p["key"]) for p in places])
    for m in result["known"]:
        given = names.get(m["key"], {})
        near = places[int(np.argmax(marks @ proto(result, m["key"])))]  # borrow the setting next door
        base = {k: near[k] for k in ("section", "continent", "region", "capability", "method")}
        words = " / ".join(m["words"][:3])
        title = dict(title=given["zh"], en=given["en"]) if "zh" in given else dict(title=words, en=words)
        places.append(base | {k: v for k, v in given.items() if k in base} | title
                      | dict(key=m["key"], kind="discovered", named="zh" in given, words=m["words"]))
    return places


def prune(result, places):
    """Leave out places without any evidence and renumber the rest."""
    used = sorted({k for d in result["links"].values() for k in d})
    new = {k: i for i, k in enumerate(used)}
    result["links"] = {r: {new[k]: v for k, v in d.items()} for r, d in result["links"].items() if d}
    result["matches"] = {i: {new[k]: v for k, v in d.items()} for i, d in result["matches"].items() if d}
    result["notes"] = {(new[k], i): v for (k, i), v in result["notes"].items()}
    result["pairs"] = [(y, new[a], new[b], *rest) for y, a, b, *rest in result["pairs"]]
    result["names"] = [result["names"][k] for k in used]
    result["seeded"] = sum(places[k]["kind"] == "landmark" for k in used)
    result["tasks"] = sum(places[k]["kind"] == "task" for k in used)
    empty = [p["title"] for k, p in enumerate(places) if k not in new]
    if empty:
        print("places without evidence left out:", ", ".join(empty), flush=True)
    return [places[k] for k in used]


def proto(result, key):
    store, dims = result["store"], config.ENCODER["dims"]
    return store["card:" + key] if "card:" + key in store else store.get("row:" + key, np.zeros(dims + 1))[:dims]


def attach_reviewed(result, places):
    """Merge the hand-checked examples and drop the matches a reviewer rejected."""
    index, pieces = result["index"], result["pieces"]
    position = {p["title"]: k for k, p in enumerate(places)}
    audit = read("audit", config.RULES)
    rejected = {tuple(e) for e in audit["exclude"]}
    moved = {(a, *rest): b for *rest, a, b in audit["move"]}
    for i, found in list(result["matches"].items()):
        slug, cfg, split, _, row = pieces[i][:5]
        for k in list(found):
            title = places[k]["title"]
            if (title, slug, cfg, split, row) in rejected:
                del found[k]
            elif (title, slug, cfg, split, row) in moved:
                found[position[moved[title, slug, cfg, split, row]]] = found.pop(k)
    where = {(p[0], p[1], p[2], p[4]): i for i, p in enumerate(pieces)}
    notes, extra = {}, {}
    checked = [(e["task"], e["repo"], e["cfg"], e["split"], e["row"], e["rev"], e["field"], e["zh"])
               for e in read("examples", config.RULES)]
    pairs = []
    for year, a, b, slug, cfg, split, row, text, rev, field in audit["pairs"]:
        if slug in index:
            pairs.append((year, position[a], position[b], slug, cfg, split, row, field, text, rev))
            checked += [(t, slug, cfg, split, row, rev, field, None) for t in (a, b)]
    for title, slug, cfg, split, row, rev, field, text in checked:
        if slug not in index:
            continue  # deleted upstream
        key = slug, cfg, split, row
        if key not in where:
            where[key] = len(pieces)
            pieces.append((slug, cfg, split, rev, row, field, 0, 0, None))
            extra[len(pieces) - 1] = index[slug]
        i, k = where[key], position[title]
        result["matches"].setdefault(i, {})[k] = (1, 1.0)
        if text:
            notes[k, i] = (text, field)
    if extra:
        result["slug_of"] = np.append(result["slug_of"], list(extra.values()))
        dims = result["x"].shape[1]
        result["x"] = np.vstack([result["x"], np.zeros((len(extra), dims), np.float32)])
    # Rebuild row links after the corrections; card links stay as they are.
    links = {r: {k: v for k, v in d.items() if v[0] == 3} for r, d in result["links"].items()}
    for i, found in result["matches"].items():
        r = int(result["slug_of"][i])
        for k, (grade, s) in found.items():
            entry = links.setdefault(r, {}).get(k)
            if entry is None or entry[0] == 3:
                entry = links[r][k] = [9, 0, 0.0]
            entry[0], entry[1], entry[2] = min(entry[0], grade), entry[1] + 1, max(entry[2], s)
    result["links"] = {r: d for r, d in links.items() if d}
    return notes, pairs


def anchors(result):
    """The place a repository supports best, or a nearby one when it supports none."""
    links, nt = result["links"], result["tasks"]
    anchor = {}
    for r, d in links.items():
        # Rows outrank the card. A single stray row in a large suite does not outrank it.
        def weight(k):
            grade, n, s = d[k]
            return (n >= 3 or grade == 3, {1: 2, 2: 2, 3: 1}[grade] if n >= 3 else 1, n if grade < 3 else 0, s, -k)

        anchor[r] = max(d, key=weight)
    keys = result["names"]
    protos = np.array([proto(result, key) for key in keys])
    hint = np.argmax(result["cards"] @ protos[nt : nt + result["seeded"]].T, 1) + nt
    return anchor, {r: anchor.get(r, int(hint[r])) for r in range(len(result["rows"]))}


def craters(result, anchor):
    """Notable charted repositories: the reviewed ones and the most liked of each year."""
    rows, links = result["rows"], result["links"]
    reviewed = set(read("assessments"))
    by_year = collections.defaultdict(list)
    for r in anchor:
        if any(v[0] < 3 for v in links[r].values()):
            by_year[rows[r][1] // 10000].append(r)
    chosen = []
    for year in sorted(by_year):
        order = sorted(by_year[year], key=lambda r: (rows[r][0] not in reviewed, -rows[r][4], -rows[r][5], r))
        chosen += order[: config.CRATERS]
    return sorted(chosen, key=lambda r: (rows[r][0] not in reviewed, -rows[r][4], r))


def sizes(result, places, years):
    """(publishers, repositories, rows, readable repositories) per place, span and year."""
    rows = result["rows"]
    table = collections.defaultdict(list)
    for r, d in result["links"].items():
        for k, (grade, n, _) in d.items():
            table[k].append((rows[r][1] // 10000, rows[r][0].split("/")[0].lower(), n, grade < 3))
    out = []
    for k in range(len(places)):
        for span in ("one", "all"):
            for y in years:
                part = [v for v in table[k] if (v[0] == y if span == "one" else v[0] <= y)]
                out.append((k, span, y, len({v[1] for v in part}), len(part), sum(v[2] for v in part), sum(v[3] for v in part)))
    return out


def meetings(result, pairs, yearly, source_of):
    """Two known tasks found on one row for the first time, backed by several publishers."""
    rows, nt = result["rows"], result["tasks"]
    first = {}
    for k, span, y, _, n, _, _ in yearly:
        if span == "one" and n and k not in first:
            first[k] = y
    seen = collections.defaultdict(lambda: collections.defaultdict(list))
    for i, found in result["matches"].items():
        ruled = sorted(k for k, (grade, _) in found.items() if k < nt and grade == 1)
        if 2 <= len(ruled) <= 4:
            y = rows[int(result["slug_of"][i])][1] // 10000
            for n, a in enumerate(ruled):
                for b in ruled[n + 1 :]:
                    seen[a, b][y].append(i)
    out, used = [], set()
    for year, a, b, slug, cfg, split, row, field, text, rev in pairs:
        a, b = sorted((a, b))
        used.add((a, b))
        count = len(seen.get((a, b), {}).get(year, ())) or 1
        out.append((year, a, b, source_of(result["index"][slug], cfg, split, rev), row, field, text, count, 1))
    fresh = collections.defaultdict(list)
    for (a, b), by_year in seen.items():
        y = min(by_year)
        people = {rows[int(result["slug_of"][i])][0].split("/")[0].lower() for i in by_year[y]}
        if (a, b) not in used and first[a] < y and first[b] < y and len(people) >= 2:
            fresh[y].append((len(people), len(by_year[y]), a, b, min(by_year[y])))
    for y in sorted(fresh):
        for _, count, a, b, i in sorted(fresh[y], key=lambda v: (-v[0], -v[1], v[2:]))[:24]:
            slug, cfg, split, rev, row, field = result["pieces"][i][:6]
            out.append((y, a, b, source_of(int(result["slug_of"][i]), cfg, split, rev), row, field or "", None, count, 0))
    return out


def survey(result, places, years, audit):
    from collect_tasks import SKIP

    rows, links = result["rows"], result["links"]
    db = state.connect()
    probes = {s: (st, n) for s, st, n in db.execute("SELECT slug,status,rows_read FROM probe")}
    configs = db.execute("SELECT count(*) FROM (SELECT DISTINCT slug,config FROM piece)").fetchone()[0]
    best = {r: min(v[0] for v in d.values()) for r, d in links.items()}
    used = collections.Counter(int(result["slug_of"][i]) for i, found in result["matches"].items() if found)

    def line(part):
        ok = [r for r in part if probes.get(rows[r][0], ("", 0))[0] == "ok"]
        on = [r for r in part if r in best]
        return dict(candidates=len(part), readable=len(ok), charted=len(on),
                    cards=sum(best[r] == 3 for r in on), rows=sum(used[r] for r in on))

    everyone = range(len(rows))
    grades = collections.Counter(best.values())
    return line(everyone) | dict(
        grades=[grades[1], grades[2], grades[3]],
        unplaced=len(rows) - len(best),
        gated=sum(r[6] for r in rows),
        sensitive=sum(1 for r in rows if not r[6] and SKIP.search(r[0])),
        probed=len(probes),
        rows_read=sum(n for _, n in probes.values()),
        suites=configs,
        configs=config.SAMPLE["configs"],
        publishers=mine.MINE["publishers"],
        audit=audit,
        years={y: line([r for r in everyone if rows[r][1] // 10000 == y]) for y in years},
        until={y: line([r for r in everyone if rows[r][1] // 10000 <= y]) for y in years},
    )


def insert(db, table, rows):
    rows = list(rows)
    if rows:
        db.executemany(f"INSERT INTO {table} VALUES ({','.join('?' * len(rows[0]))})", rows)


def previous(path=OUTPUT):
    """Yesterday's positions and size, for stability and for the quality gate."""
    if not path.exists():
        return {}, None
    db = sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)
    try:
        if db.execute("PRAGMA user_version").fetchone()[0] != 2:
            return {}, None
        keys = dict(db.execute("SELECT id,key FROM place"))
        craters = {r for r, in db.execute("SELECT DISTINCT repo FROM crater")}
        spots = {
            s: (x, y, None if a is None else keys[a], keys[n], r in craters)
            for r, s, x, y, a, n in db.execute("SELECT id,slug,x,y,anchor,near FROM repository")
        }
        return spots, json.loads(db.execute("SELECT payload FROM reference WHERE name='survey'").fetchone()[0])
    finally:
        db.close()


def translations(places):
    book = read("en")
    book.update({p["title"]: p["en"] for p in places})
    return book


def populate(db, result, places, xy, relief, before):
    atlas = read("atlas", config.HUB)
    rows = result["rows"]
    years = sorted(int(y) for y in atlas["annual"])
    notes, pairs = result["notes"], result["pairs"]
    anchor, hint = anchors(result)
    sections = list(dict.fromkeys(p["section"] for p in places))
    insert(db, "domain", ((i, d[0]) for i, d in enumerate(atlas["domains"])))
    insert(db, "topic", ((i, t, atlas["topicDomains"][i]) for i, t in enumerate(atlas["topics"])))
    insert(db, "place", (
        (k, p["key"], p["title"], p["kind"], int(p["named"]), sections.index(p["section"]), p["capability"],
         p["method"], p["continent"], p["region"], " ".join(p["words"]) or None, *map(float, xy[k]))
        for k, p in enumerate(places)
    ))
    notable = craters(result, anchor)
    where = {p["key"]: k for k, p in enumerate(places)}
    kept = {s: (x, y, (where.get(a), where.get(n)), c) for s, (x, y, a, n, c) in before.items()}
    points = chart.scatter(rows, anchor, hint, notable, xy, kept)
    lines = collections.Counter(p[0] for p in result["pieces"])
    insert(db, "repository", (
        (i, *r[:7], *points[i], anchor.get(i), hint[i], None, *r[11:14], lines[r[0]]) for i, r in enumerate(rows)
    ))
    insert(db, "repository_topic", ((i, j, t) for i, r in enumerate(rows) for j, t in enumerate(r[7])))
    index = result["index"]
    insert(db, "assessment", ((index[s], *a) for s, a in read("assessments").items() if s in index))
    setup = read("config", config.HUB)
    insert(db, "configuration", (
        (int(i), n, json.dumps(meta, ensure_ascii=False, separators=(",", ":"))) for i, (n, meta) in setup.items()
    ))
    insert(db, "link", ((k, r, v[0], v[1]) for r, d in result["links"].items() for k, v in d.items()))

    sources = {}

    def source_of(r, cfg, split, rev):
        return sources.setdefault((r, cfg, split, rev or ""), len(sources))

    shown, table = collections.Counter(), []
    order = sorted(result["matches"], key=lambda i: (-max((k, i) in notes for k in result["matches"][i] or [0]), i))
    for i in order:
        slug, cfg, split, rev, row, field, size, options, ruled = result["pieces"][i]
        fields = json.loads(ruled) if ruled else {}
        r = int(result["slug_of"][i])
        for k, (grade, _) in result["matches"][i].items():
            text, told = notes.get((k, i), (None, None))
            if text is None and shown[k, r, cfg] >= config.SHOWN_ROWS:
                continue
            shown[k, r, cfg] += 1
            name = told or (fields.get(places[k]["title"]) or field or "" if grade == 1 else "@near")
            table.append((k, source_of(r, cfg, split, rev), row, name, size, min(options or 0, 8), text))
    yearly = sizes(result, places, years)
    crossings = meetings(result, pairs, yearly, source_of)
    insert(db, "source", ((i, *key) for key, i in sources.items()))
    insert(db, "match", table)
    insert(db, "crossing", ((i, *c) for i, c in enumerate(crossings)))
    insert(db, "crater", ((r, k, v[1]) for r in notable for k, v in result["links"][r].items() if v[0] < 3))
    insert(db, "yearly", yearly)
    insert(db, "translation", translations(places).items())
    slug, rev = config.ARC
    docs = dict(
        atlas={k: v for k, v in atlas.items() if k not in ("rows", "domains", "topics", "topicDomains")},
        survey=survey(result, places, years, read("audit", config.RULES).get("semantic", dict(n=0, good=0))),
        relief=relief, sections=sections, papers=read("papers"), arc=read("arc"),
        arcSource=[index[slug], rev] if slug in index else None,
        context=read("context", config.HUB), signals=read("signals", config.HUB),
    )
    insert(db, "reference", ((k, json.dumps(v, ensure_ascii=False)) for k, v in docs.items()))
    return docs["survey"]


def gate(now, then):
    """Refuse a snapshot that looks like an upstream outage rather than a day of change."""
    problems = []
    if then:
        for key, floor in (("candidates", 0.97), ("readable", 0.95), ("charted", 0.93)):
            if now[key] < floor * then[key]:
                problems.append(f"{key} fell from {then[key]:,} to {now[key]:,}")
    if now["charted"] < 0.3 * now["candidates"]:
        problems.append(f"only {now['charted']:,} of {now['candidates']:,} candidates are charted")
    return problems


def run(result, encoder, refit=False, force=False, output=OUTPUT):
    places = describe(result)
    result["notes"], result["pairs"] = attach_reviewed(result, places)
    places = prune(result, places)
    before, then = previous(output)
    xy, relief, sheet = chart.places_chart(result, places, encoder, refit)
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        dest = Path(temp) / "atlas.tmp"
        db = sqlite3.connect(dest)
        try:
            db.executescript((config.DATA / "schema.sql").read_text(encoding="utf8"))
            with db:
                now = populate(db, result, places, xy, relief, {} if refit else before)
            assert db.execute("PRAGMA foreign_key_check").fetchall() == []
            assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
            db.execute("VACUUM")
        finally:
            db.close()
        problems = gate(now, then)
        if problems and not force:
            raise SystemExit("snapshot rejected: " + "; ".join(problems))
        dest.replace(output)
    chart.save(sheet)
    mine.save(result)
    digest = hashlib.sha256(output.read_bytes()).hexdigest()[:12]
    print(f"{output.name} {output.stat().st_size / 1e6:.1f} MB {digest}", {k: v for k, v in now.items() if not isinstance(v, dict)})
    return now
