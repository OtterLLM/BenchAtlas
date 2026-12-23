"""Stage 3a. Turn cached previews into the row index: rule hits, field names and vectors.

After this step the question text is no longer needed and the shard can be deleted.
"""

import datetime as dt
import gzip
import hashlib
import json
import os
import re
from concurrent.futures import ProcessPoolExecutor
from multiprocessing import get_context

from . import config, state
from .sample import SHARDS

SENSITIVE = re.compile(r"anatomy|medic|virology|clinical|medical|sexual", re.I)

# Column names tried when a dataset uses none of the usual ones. They feed the encoder only: the
# row rules were written for question columns and would misfire on arbitrary text.
ASKING = re.compile(r"question|prompt|instruct|quer(y|ies)|problem|issue|claim|utterance|request|scenario|puzzle|exercise|statement", re.I)
TELLING = re.compile(r"text|sentence|passage|caption|transcript|context|document|article|content|dialog|conversation|review|abstract|title|story|paragraph|news|description|code|smiles|sequence", re.I)
ASIDE = re.compile(r"(^|_)(id|ids|uid|uuid|url|uri|path|file|filename|hash|sha\w*|md5|key|revision|version|date|time|timestamp|model|type|lang|language|answer|answers|response|prediction|output|solution|label|score|name|count|length|len|num|index|idx|status|source)$", re.I)


def other_text(row, inputs):
    """(column, text) from the best-named column that holds prose, or (None, "")."""
    for wanted in (ASKING, TELLING):
        for column, value in row.items():
            if not wanted.search(column) or ASIDE.search(column):
                continue
            value = " ".join(inputs(value).split())
            if len(value) >= 20 and value != "[media]" and sum(c.isalpha() for c in value) >= 0.5 * len(value):
                return column, value
    return None, ""


def labels():
    """Structured label values that name a task by themselves: {normalised label: task title}."""
    return {k: v[0] for k, v in json.loads((config.RULES / "glossary.json").read_text(encoding="utf8")).items()}


def label_key(value):
    value = re.sub("([a-z])([A-Z])", r"\1 \2", str(value))
    return re.sub(r"[\W_]+", " ", value.lower()).strip()


def spread(items, n):
    """Evenly spaced picks, keeping the first."""
    if len(items) <= n:
        return items
    return [items[i * len(items) // n] for i in range(n)]


def parse(job):
    """Rule hits for all preview rows, text for an even subset. Runs in a worker process.

    Rows that match the sensitive-content filter are listed separately and never encoded.
    """
    path, dims = job
    import task_index as t
    from collect_tasks import SKIP

    doc = json.load(gzip.open(path))
    slug = doc["slug"]
    look = t.active(slug, dims) if dims is not None else []
    out, withheld = [], []
    closed = bool(t.BADREPO.search(slug))
    named = labels()
    for s in doc["sets"]:
        cfg, split = s["config"], s["split"]
        blocked = closed or SKIP.search(cfg) or t.BAD.search(cfg)
        ready, seen = [], set()
        for pos, raw in s["rows"]:
            if not isinstance(raw, dict):
                continue
            x, small, text = t.fields(raw, cfg)
            sig, q = "\n".join(small.values()), "\n".join(text.values())
            column, field_text = next(iter(text), None), q
            if not q and not blocked:
                column, field_text = other_text(x, t.inputs)
            unsafe = blocked or t.BAD.search(field_text + " " + sig) or SENSITIVE.search(sig)
            hits = {}
            if not unsafe and (q or sig or x.get("queries") or "tool_steps" in x):
                for k, pattern, columns in look:
                    if columns:
                        pairs = [(c, t.inputs(x.get(c))) for c in columns if x.get(c)]
                    elif pattern.search(sig + "\n" + q):
                        pairs = list(small.items()) + list(text.items())
                    else:
                        continue
                    field = next((name for name, value in pairs if pattern.search(value)), None)
                    if field:
                        hits[t.rules[k][0]] = field
                for column, value in small.items():
                    for part in str(value).split("\n"):
                        if title := named.get(label_key(part)):
                            hits.setdefault(title, column)
            choices = x.get("options", x.get("choices", []))
            if isinstance(choices, dict):
                choices = choices.get("text", [])
            count = len(choices) if isinstance(choices, list) else 0
            if unsafe:
                withheld.append((cfg, split, pos))
                continue
            body = " ".join(field_text.split())[: config.SAMPLE["text"]]
            key = body[:90].lower()
            fresh = len(body) >= 12 and key not in seen
            seen.add(key)
            ready.append((pos, column, len(field_text), count, hits, body if fresh else ""))
        texts = spread([r for r in ready if r[5]], config.SAMPLE["keep"])
        chosen = {r[0] for r in texts}
        # Rule hits are kept up to 40 per configuration; the remainder repeats the same evidence.
        hit_rows = spread([r for r in ready if r[4]], 40)
        for r in {r[0]: r for r in texts + hit_rows}.values():
            out.append((slug, cfg, split, s["revision"] or "", *r[:4], r[4], r[5] if r[0] in chosen or r[4] else ""))
    return slug, out, withheld


def cards(encoder, db):
    """Encode names, tags and descriptions. Unchanged cards keep their vector."""
    from identify import norm

    data = json.loads((config.HUB / "cards.json").read_text())
    known = dict(db.execute("SELECT slug,digest FROM card"))
    names, texts, marks = [], [], []
    for slug, (tags, text) in data.items():
        title = norm(re.sub("([a-z])([A-Z])", r"\1 \2", slug.split("/")[-1]))
        body = f"{title}. {' , '.join(tags[:14])}. {text[:420]}"
        mark = hashlib.sha1(body.encode()).hexdigest()[:16]
        if known.get(slug) != mark:
            names.append(slug), texts.append(body), marks.append(mark)
    if texts:
        vectors = encoder(texts)
        db.executemany(
            "INSERT OR REPLACE INTO card VALUES (?,?,?)",
            ((s, m, v.tobytes()) for s, m, v in zip(names, marks, vectors)),
        )
        db.commit()
    print(len(texts), "cards encoded,", len(data) - len(texts), "unchanged", flush=True)


def rescan(processes=None):
    """Apply edited rules to previews that are still cached. Vectors stay as they are, except that
    rows now withheld are removed and previews that gave no rows at all are read again by run()."""
    db = state.connect()
    dims = {r[0]: r[2] for r in json.loads((config.HUB / "atlas.json").read_text())["rows"]}
    names = {hashlib.sha256(s.encode()).hexdigest()[:20] + ".json.gz": s for s in dims}
    done = {k for (k,) in db.execute("SELECT value FROM meta WHERE key LIKE 'shard:%'")}
    jobs = [(p, dims[names[p.name]]) for p in sorted(SHARDS.glob("*.json.gz")) if p.name in done and p.name in names]
    changed = dropped = 0
    with ProcessPoolExecutor(processes or min(32, os.cpu_count() or 4), mp_context=get_context("spawn")) as pool:
        for start in range(0, len(jobs), 3000):
            parsed = list(pool.map(parse, jobs[start : start + 3000], chunksize=16))
            hits = [
                (json.dumps(r[8], ensure_ascii=False), slug, r[1], r[2], r[4])
                for slug, rows, _ in parsed
                for r in rows
                if r[8]
            ]
            gone = [(slug, *place) for slug, _, withheld in parsed for place in withheld]
            with db:
                db.executemany(
                    "UPDATE piece SET rules=NULL WHERE slug=? AND rules IS NOT NULL", ((s,) for s, _, _ in parsed)
                )
                db.executemany("DELETE FROM piece WHERE slug=? AND config=? AND split=? AND row_no=?", gone)
                db.executemany("UPDATE piece SET rules=? WHERE slug=? AND config=? AND split=? AND row_no=?", hits)
            changed += len(hits)
            dropped += len(gone)
            print(start + len(parsed), "/", len(jobs), "rescanned", flush=True)
    full = {s for (s,) in db.execute("SELECT DISTINCT slug FROM piece")}
    again = [("shard:" + p.name,) for p, _ in jobs if names[p.name] not in full]
    with db:
        db.executemany("DELETE FROM meta WHERE key=?", again)
    print(changed, "rows with rule hits,", dropped, "withheld,", len(again), "previews to read again", flush=True)


def run(encoder=None, keep_text=False, processes=None):
    from .encode import Encoder

    db = state.connect()
    encoder = encoder or Encoder()
    cards(encoder, db)
    dims = {r[0]: r[2] for r in json.loads((config.HUB / "atlas.json").read_text())["rows"]}
    done = {k for (k,) in db.execute("SELECT value FROM meta WHERE key LIKE 'shard:%'")}
    paths = [p for p in sorted(SHARDS.glob("*.json.gz")) if p.name not in done]
    names = {hashlib.sha256(s.encode()).hexdigest()[:20] + ".json.gz": s for s in dims}
    jobs = [(p, dims.get(names.get(p.name))) for p in paths if p.name in names]
    print(len(jobs), "previews to index", flush=True)
    processes = processes or min(32, os.cpu_count() or 4)
    # The encoder already runs threads here, so workers must start clean instead of forking.
    pool = ProcessPoolExecutor(processes, mp_context=get_context("spawn"))
    for start in range(0, len(jobs), 2000):
        part = jobs[start : start + 2000]
        parsed = list(pool.map(parse, part, chunksize=8))
        rows = [r for _, rs, _ in parsed for r in rs]
        texts = [i for i, r in enumerate(rows) if r[9]]
        vectors = dict(zip(texts, encoder([rows[i][9] for i in texts]))) if texts else {}
        db.executemany("DELETE FROM piece WHERE slug=?", ((s,) for s, _, _ in parsed))
        db.executemany(
            "INSERT OR REPLACE INTO piece(slug,config,split,revision,row_no,field,size,options,rules,vector)"
            " VALUES (?,?,?,?,?,?,?,?,?,?)",
            (
                (*r[:8], json.dumps(r[8], ensure_ascii=False) if r[8] else None)
                + (vectors[i].tobytes() if i in vectors else None,)
                for i, r in enumerate(rows)
            ),
        )
        stamp = dt.datetime.now(dt.timezone.utc).isoformat()
        db.executemany(
            "INSERT OR REPLACE INTO meta VALUES (?,?)", (("shard:" + p.name, p.name) for p, _ in part)
        )
        db.execute("INSERT OR REPLACE INTO meta VALUES ('indexed',?)", (stamp,))
        db.commit()
        if not keep_text:
            for p, _ in part:
                p.unlink(missing_ok=True)
        print(start + len(part), "/", len(jobs), "previews,", len(rows), "rows", flush=True)
    pool.shutdown()
