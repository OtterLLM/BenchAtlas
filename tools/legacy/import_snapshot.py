"""Build a checked, replaceable SQLite snapshot from the five collection files."""

import argparse
import json
import sqlite3
import tempfile
from pathlib import Path
from placement import layout

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "database"


def read(folder, name):
    return json.loads((folder / (name + ".json")).read_text(encoding="utf8"))


def insert(db, table, rows):
    rows = iter(rows)
    first = next(rows, None)
    if first is not None:
        statement = f"INSERT INTO {table} VALUES ({','.join('?'*len(first))})"
        db.execute(statement, first)
        db.executemany(statement, rows)


def populate(db, folder):
    atlas, f, coast = (read(folder, k) for k in ("atlas", "fine", "shore"))
    records = atlas.pop("rows")
    xy = {key: (x, y) for key, x, y in coast["xy"]}
    regions = {title: (c, r) for c, r, names in read(DATA, "regions") for title in names}
    domains, topics, domains_by_topic = (
        atlas.pop(k) for k in ("domains", "topics", "topicDomains")
    )
    insert(db, "domain", ((i, d[0]) for i, d in enumerate(domains)))
    insert(db, "topic", ((i, t, domains_by_topic[i]) for i, t in enumerate(topics)))
    tasks = f["tasks"] + [[raw, None, groups, []] for raw, groups in f["extra"]]
    tids = {t[0]: i for i, t in enumerate(tasks)}
    for i, (name, section, _, _) in enumerate(tasks):
        trial = section is None
        coords = (None, None) if trial else f["coords"][i]
        nav = (None, None) if trial else regions[name]
        db.execute(
            "INSERT INTO task VALUES (?,?,?,?,?,?,?,?,?,?,?)",
            (i, name, section, *coords, f["novel"].get(name), *nav, *xy[name], trial),
        )
    points = layout(f, records, xy)
    insert(db, "repository", ((i, *r[:7], *r[10:], *points[i]) for i, r in enumerate(records)))
    insert(
        db,
        "repository_topic",
        ((i, j, t) for i, r in enumerate(records) for j, t in enumerate(r[7])),
    )
    ids = {r[0]: i for i, r in enumerate(records)}
    insert(db, "assessment", ((ids[k], *a) for k, a in read(DATA, "assessments").items()))
    insert(
        db,
        "configuration",
        (
            (int(i), n, json.dumps(meta, ensure_ascii=False, separators=(",", ":")))
            for i, (n, meta) in f["config"].items()
        ),
    )
    insert(db, "source", ((i, *r) for i, r in enumerate(f["refs"])))
    links = []
    for task, (_, _, groups, reviews) in enumerate(tasks):
        notes = {(s, row): (summary, j) for j, (s, row, summary) in enumerate(reviews)}
        for ref, field, values in groups:
            for row, size, n in values:
                links.append(
                    (
                        task,
                        ref,
                        row,
                        field,
                        size,
                        n,
                        *notes.get((ref, row), (None, None)),
                        len(links),
                    )
                )
    insert(db, "sample", sorted({v[1:3] for v in links}))
    insert(db, "match", links)
    sources = {(records[r][0], cfg, split): i for i, (r, cfg, split, _) in enumerate(f["refs"])}
    insert(
        db,
        "crossing",
        (
            (i, y, tids[a], tids[b], sources[repo, cfg, split], pos, text)
            for i, (y, a, b, repo, cfg, split, pos, text) in enumerate(coast["proofs"])
        ),
    )
    docs = dict(
        atlas=atlas,
        sections=f["sections"],
        coverage=f["coverage"],
        stats=f["stats"],
        context=read(folder, "context"),
        signals=read(folder, "signals"),
        papers=read(DATA, "papers"),
        arc=read(DATA, "arc"),
    )
    insert(db, "reference", ((k, json.dumps(v, ensure_ascii=False)) for k, v in docs.items()))
    assert db.execute("PRAGMA foreign_key_check").fetchall() == []
    assert (
        db.execute("SELECT count(*) FROM repository WHERE anchor IS NOT NULL").fetchone()[0]
        == f["stats"]["repos"]
    )
    assert (
        db.execute(
            "SELECT count(*) FROM match m JOIN task t ON t.id=m.task WHERE t.trial=0"
        ).fetchone()[0]
        == f["stats"]["links"]
    )


def build(folder, output):
    with tempfile.TemporaryDirectory(dir=output.parent) as temp:
        dest = Path(temp) / "atlas.tmp"
        db = sqlite3.connect(dest)
        try:
            db.executescript((DATA / "schema.sql").read_text(encoding="utf8"))
            with db:
                populate(db, folder)
            assert db.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        finally:
            db.close()
        dest.replace(output)
    print(f"{output}  {output.stat().st_size:,} bytes")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--output", type=Path, default=DATA / "atlas.sqlite3")
    args = parser.parse_args()
    build(args.snapshot, args.output)
