"""Stage 2. Read public Dataset Viewer previews, incrementally and with a budget.

Order: never-tried newest repositories first within an even draw over year x domain, so a run
that stops early is still balanced. Row text lives only in the local shard cache until the
mining stage has turned it into rule hits and vectors.
"""

import collections
import datetime as dt
import gzip
import hashlib
import json
import random
import threading
import time
from concurrent.futures import ThreadPoolExecutor, as_completed

import requests

from . import config, state

URL = "https://datasets-server.huggingface.co/"
PREFER = ("test", "valid", "eval", "dev", "train")
SHARDS = config.CACHE / "viewer"


class Viewer:
    """Shared pause on 429 so every worker honours Retry-After together."""

    def __init__(self):
        self.local = threading.local()
        self.lock = threading.Lock()
        self.pause = 0
        self.codes = collections.Counter()

    def get(self, api, params):
        if not hasattr(self.local, "session"):
            self.local.session = requests.Session()
            self.local.session.headers["User-Agent"] = "bench-metadata-sampler/2.0"
        for attempt in range(3):
            while (wait := self.pause - time.monotonic()) > 0:
                time.sleep(min(wait, 2))
            try:
                with self.local.session.get(URL + api, params=params, timeout=(8, 20), stream=True) as r:
                    self.codes[r.status_code] += 1
                    if r.status_code == 429:
                        delay = max(10, int(r.headers.get("retry-after") or 40))
                        with self.lock:
                            self.pause = max(self.pause, time.monotonic() + delay)
                        continue
                    if r.status_code in (500, 502, 503, 504) and attempt == 0:
                        time.sleep(1.5)
                        continue
                    if not r.ok:
                        return None, str(r.status_code)
                    body = bytearray()
                    for block in r.iter_content(65536):
                        body.extend(block)
                        if len(body) > 4_000_000:
                            return None, "large"
                    return json.loads(body), r.headers.get("x-revision")
            except (requests.RequestException, ValueError):
                self.codes["error"] += 1
                time.sleep(1 + attempt)
        return None, "timeout"


def queue(rows, tried, skip, seeds, now):
    """Unseen first, then repositories whose last attempt is old. Even draw over strata."""
    limit = (now - dt.timedelta(days=config.SAMPLE["retry_days"])).isoformat()
    strata = collections.defaultdict(list)
    first = []
    for r in rows:
        slug = r[0]
        if r[6] or skip.search(slug):
            continue
        status, when = tried.get(slug, (None, ""))
        if status == "ok" or (status and when > limit):
            continue
        if slug.lower() in seeds or r[3] <= 1:
            first.append(slug)
        else:
            strata[r[1] // 10000, r[2]].append(r)
    draw = random.Random(20261223)
    lanes = []
    for key in sorted(strata):
        lane = sorted(strata[key], key=lambda r: (-r[4], -r[5], r[0]))
        # Alternate the visible head with a random draw, so neither popularity nor noise dominates.
        tail = lane[:]
        draw.shuffle(tail)
        mixed = dict.fromkeys(r[0] for pair in zip(lane, tail) for r in pair)
        lanes.append(list(mixed))
    order = first
    for depth in range(max(map(len, lanes), default=0)):
        order.extend(lane[depth] for lane in lanes if depth < len(lane))
    return order


def read(viewer, slug, skip, many):
    listing, note = viewer.get("splits", {"dataset": slug})
    if listing is None:
        return dict(slug=slug, status="retry" if note in ("timeout", "429") else "closed", sets=[])
    options = collections.defaultdict(list)
    for s in listing.get("splits", []):
        if not skip.search(s["config"]):
            options[s["config"]].append(s["split"])
    names = sorted(options, key=lambda c: (c not in ("default", "main", "all", "full"), c))
    limit = config.SAMPLE["configs_seed" if many else "configs"]
    if len(names) > limit:
        names = names[:1] + sorted(random.Random(71).sample(names[1:], limit - 1))
    sets = []
    for name in names:
        rank = lambda s: next((i for i, k in enumerate(PREFER) if k in s.lower()), 9)
        split = min(options[name], key=rank)
        q = dict(dataset=slug, config=name, split=split)
        page, revision = viewer.get("first-rows", q)
        if not (page and page.get("rows")) and revision not in ("401", "403", "404", "501"):
            page, revision = viewer.get("rows", {**q, "offset": 0, "length": 12})
        if page and page.get("rows"):
            sets.append(dict(config=name, split=split, revision=revision, rows=page["rows"]))
    return dict(slug=slug, status="ok" if sets else "closed", sets=sets)


def record(db, done):
    """One short transaction, so other stages can write while sampling continues."""
    with db:
        db.executemany("INSERT OR REPLACE INTO probe VALUES (?,?,NULL,?,?,?)", done)
    done.clear()


def run(limit=None, minutes=None):
    from collect_tasks import SEEDS, SKIP, trim

    rows = json.loads((config.HUB / "atlas.json").read_text())["rows"]
    db = state.connect()
    tried = {s: (st, when) for s, st, when in db.execute("SELECT slug,status,tried FROM probe")}
    now = dt.datetime.now(dt.timezone.utc)
    todo = queue(rows, tried, SKIP, set(SEEDS), now)
    backlog = len(todo)
    todo = todo[:limit]
    print(f"{backlog} repositories waiting, {len(todo)} in this run", flush=True)
    SHARDS.mkdir(parents=True, exist_ok=True)
    viewer, begun, tally = Viewer(), time.monotonic(), collections.Counter()

    def job(slug):
        if minutes and time.monotonic() - begun > minutes * 60:
            return None
        doc = read(viewer, slug, SKIP, slug.lower() in SEEDS)
        for s in doc["sets"]:
            s["rows"] = [[a["row_idx"], trim(a["row"])] for a in s["rows"]]
        doc["stamp"] = dt.datetime.now(dt.timezone.utc).isoformat()
        if doc["sets"]:
            path = SHARDS / (hashlib.sha256(slug.encode()).hexdigest()[:20] + ".json.gz")
            part = path.with_suffix(".part")
            with gzip.open(part, "wt", compresslevel=5) as out:
                json.dump(doc, out, ensure_ascii=False)
            part.replace(path)
        return slug, doc["status"], doc["stamp"], len(doc["sets"]), sum(len(s["rows"]) for s in doc["sets"])

    done = []
    with ThreadPoolExecutor(config.SAMPLE["workers"]) as pool:
        for n, future in enumerate(as_completed([pool.submit(job, s) for s in todo]), 1):
            try:
                result = future.result()
            except Exception as error:  # one malformed preview must not end the run
                tally["failed " + type(error).__name__] += 1
                continue
            if result is None:
                continue
            slug, status, stamp, sets, count = result
            tally[status] += 1
            done.append((slug, status, stamp, sets, count))
            if n % 500 == 0:
                record(db, done)
                rate = n / (time.monotonic() - begun)
                print(n, dict(tally), dict(viewer.codes), f"{rate:.1f}/s", flush=True)
    record(db, done)
    print("sampled", dict(tally), dict(viewer.codes), flush=True)
    return dict(tally)
