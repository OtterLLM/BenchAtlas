"""Side documents for the data-sea layers: keyword lenses and the OpenAlex comparison.

These never influence the terrain, so a failed download keeps the last good document.
"""

import json
import runpy
import shutil
import sqlite3
import sys

from . import config


def script(name):
    """Run a research script exactly as documented: python name.py <snapshot folder>."""
    argv = sys.argv
    sys.argv = [name, str(config.HUB)]
    try:
        runpy.run_path(str(config.RULES / name), run_name="__main__")
    finally:
        sys.argv = argv


def fallback(name):
    """Take the document from the published snapshot when this run could not make it."""
    target = config.HUB / f"{name}.json"
    source = config.DATA / "atlas.sqlite3"
    if target.exists() or not source.exists():
        return
    db = sqlite3.connect(source.resolve().as_uri() + "?mode=ro", uri=True)
    row = db.execute("SELECT payload FROM reference WHERE name=?", (name,)).fetchone()
    db.close()
    if row:
        json.loads(row[0])
        target.write_text(row[0], encoding="utf8")


def run(weekly=False):
    script("signals.py")
    if weekly:
        try:
            shutil.rmtree(config.HUB / "context", ignore_errors=True)  # downloads of the last run
            script("hub_fields.py")
            script("fetch_context.py")
            script("context_index.py")
        except Exception as error:  # an outside service; the atlas does not depend on it
            print("context not refreshed:", type(error).__name__, error, flush=True)
    fallback("context")
    if not (config.HUB / "context.json").exists():
        raise SystemExit("no OpenAlex comparison yet: run `python -m pipeline context` once")
