"""Freeze the read-only API into files for GitHub Pages or any other static host."""

import shutil
from contextlib import closing
from datetime import datetime, timezone
from pathlib import Path

from backend import api

from . import config

OUT = config.ROOT / "dist"
PARTS = ("css", "js", "img", "fonts", "api")
SITE = "https://otterllm.github.io/BenchAtlas/"


def export(out=OUT, database=api.DEFAULT_DB):
    out = Path(out)
    for name in PARTS:  # only generated parts are replaced
        if (out / name).exists():
            shutil.rmtree(out / name)
    shutil.copytree(config.ROOT / "frontend", out, dirs_exist_ok=True)
    (out / ".nojekyll").touch()
    today = datetime.now(timezone.utc).date().isoformat()
    (out / "sitemap.xml").write_text(
        '<?xml version="1.0" encoding="UTF-8"?>\n'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'
        f"  <url><loc>{SITE}</loc><lastmod>{today}</lastmod></url>\n"
        "</urlset>\n",
        encoding="utf-8",
    )
    (out / "robots.txt").write_text(
        f"User-agent: *\nAllow: /\n\nSitemap: {SITE}sitemap.xml\n",
        encoding="utf-8",
    )
    count = size = 0
    with closing(api.connect(Path(database))) as db:
        for route in api.snapshot_routes(db):
            target = out / api.PREFIX.strip("/") / route
            target.parent.mkdir(parents=True, exist_ok=True)
            size += target.write_bytes(api.encode(api.dispatch(db, route, {})))
            count += 1
    print(f"{count} API files, {size / 1e6:.1f} MB, in {out}", flush=True)
