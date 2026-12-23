"""Keep the state between runs on machines that forget everything, such as GitHub runners.

One snapshot is a set of files plus a manifest with their checksums. Snapshots are immutable:
a run adds a new one and prunes the oldest, so a broken upload never damages the last good
state and going back is `python -m pipeline pull --tag <older tag>`.

Where snapshots live:
  default               GitHub Releases of the current repository, tag data-<time>, through `gh`
  BENCHATLAS_STORE=dir  a folder, for a cron job on your own server
"""

import datetime as dt
import gzip
import hashlib
import json
import os
import shutil
import sqlite3
import subprocess
import tempfile
from contextlib import closing
from pathlib import Path

from . import config

PREFIX = "data-"
KEEP = 7
FILES = {
    "atlas.sqlite3.gz": config.DATA / "atlas.sqlite3",
    "state.sqlite3.gz": config.STATE,
    "chart.json": config.LEDGER / "chart.json",
    "discovered.json": config.LEDGER / "discovered.json",
    "prototypes.npz": config.LEDGER / "prototypes.npz",
}


class Folder:
    def __init__(self, path):
        self.path = Path(path)

    def tags(self):
        return [p.name for p in self.path.glob(PREFIX + "*") if p.is_dir()]

    def get(self, tag, dest):
        shutil.copytree(self.path / tag, dest, dirs_exist_ok=True)

    def put(self, tag, source, notes):
        part = self.path / ("part-" + tag)
        shutil.copytree(source, part)
        part.rename(self.path / tag)

    def drop(self, tag):
        shutil.rmtree(self.path / tag)


class Releases:
    def gh(self, *args):
        return subprocess.run(("gh", "release", *map(str, args)), check=True, stdout=subprocess.PIPE, text=True).stdout

    def tags(self):
        listing = json.loads(self.gh("list", "--limit", 200, "--json", "tagName,isDraft"))
        return [r["tagName"] for r in listing if r["tagName"].startswith(PREFIX) and not r["isDraft"]]

    def get(self, tag, dest):
        self.gh("download", tag, "--dir", dest)

    def put(self, tag, source, notes):
        files = sorted(Path(source).iterdir())
        self.gh("create", tag, *files, "--title", tag, "--notes", notes, "--latest=false")

    def drop(self, tag):
        self.gh("delete", tag, "--cleanup-tag", "--yes")


def backend():
    folder = os.environ.get("BENCHATLAS_STORE")
    return Folder(folder) if folder else Releases()


def checksum(path):
    mark = hashlib.sha256()
    with open(path, "rb") as f:
        while block := f.read(1 << 20):
            mark.update(block)
    return mark.hexdigest()


def complete(folder):
    """A snapshot counts only when every listed file arrived unchanged."""
    path = folder / "manifest.json"
    if not path.exists():
        return False
    listed = json.loads(path.read_text(encoding="utf8"))["files"]
    return set(listed) == set(FILES) and all(
        (folder / name).exists() and checksum(folder / name) == mark for name, mark in listed.items()
    )


def pull(tag=None):
    store = backend()
    tags = [tag] if tag else sorted(store.tags(), reverse=True)
    if not tags:
        raise SystemExit("no stored state yet: run `python -m pipeline push` once where the full state exists")
    config.CACHE.mkdir(parents=True, exist_ok=True)
    for name in tags:
        with tempfile.TemporaryDirectory(dir=config.CACHE) as temp:
            temp = Path(temp)
            store.get(name, temp)
            if not complete(temp):
                print(name, "is incomplete, trying the one before", flush=True)
                continue
            for file, target in FILES.items():
                target.parent.mkdir(parents=True, exist_ok=True)
                part = target.with_name(target.name + ".part")
                if file.endswith(".gz"):
                    with gzip.open(temp / file) as source, open(part, "wb") as out:
                        shutil.copyfileobj(source, out, 1 << 20)
                else:
                    shutil.copyfile(temp / file, part)
                part.replace(target)
        print("state restored from", name, flush=True)
        return name
    raise SystemExit("no complete snapshot found")


def push():
    missing = [str(p) for p in FILES.values() if not p.exists()]
    if missing:
        raise SystemExit("nothing to store, missing: " + ", ".join(missing))
    store = backend()
    tag = PREFIX + dt.datetime.now(dt.timezone.utc).strftime("%Y%m%d-%H%M%S")
    with tempfile.TemporaryDirectory(dir=config.CACHE) as temp:
        temp = Path(temp)
        out = temp / "out"
        out.mkdir()
        for file, source in FILES.items():
            if not file.endswith(".gz"):
                shutil.copyfile(source, out / file)
                continue
            copy = temp / "copy.sqlite3"  # a consistent copy even while something still writes
            with closing(sqlite3.connect(source)) as live, closing(sqlite3.connect(copy)) as db:
                live.backup(db)
            with open(copy, "rb") as raw, gzip.open(out / file, "wb", compresslevel=4) as packed:
                shutil.copyfileobj(raw, packed, 1 << 20)
        marks = {file: checksum(out / file) for file in FILES}
        (out / "manifest.json").write_text(json.dumps(dict(tag=tag, files=marks), indent=1) + "\n")
        size = sum(p.stat().st_size for p in out.iterdir()) / 1e6
        store.put(tag, out, "Pipeline state. atlas.sqlite3.gz is the published database; it holds no question text.")
    for old in sorted(store.tags(), reverse=True)[KEEP:]:
        store.drop(old)
    print(f"stored {tag}, {size:.0f} MB", flush=True)
    return tag
