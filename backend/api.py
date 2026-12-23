"""Small read-only HTTP contract. No dependency on the frontend or collection tools."""

import hashlib
import json
import re
import sqlite3
from contextlib import closing
from pathlib import Path

from . import queries

ROOT = Path(__file__).resolve().parents[1]
DEFAULT_DB = ROOT / "database" / "atlas.sqlite3"
PREFIX = "/api/v1/"


def connect(path):
    return sqlite3.connect(path.resolve().as_uri() + "?mode=ro", uri=True)


def encode(data):
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"), allow_nan=False).encode()


def version(conn):
    """Identifies one snapshot in shard URLs, so a browser never mixes two of them."""
    atlas = conn.execute("SELECT payload FROM reference WHERE name IN ('atlas','survey') ORDER BY name").fetchall()
    return hashlib.sha256("".join(p for (p,) in atlas).encode()).hexdigest()[:10]


def snapshot_routes(conn):
    yield "frontier.json"
    yield "i18n/en.json"
    for (place,) in conn.execute("SELECT id FROM place ORDER BY id"):
        yield f"tasks/{place}.json"
    for y in queries.years(conn):
        yield f"catalog/{y}.json"
    for (group,) in conn.execute("SELECT DISTINCT id/500 FROM repository"):
        yield f"configs/{group}.json"


def dispatch(conn, route, args):
    def number(key, default=None, upper=10**7):
        value = args.get(key)
        if value is None:
            return default
        if not value.isdecimal() or not 0 <= int(value) <= upper:
            raise ValueError(key)
        return int(value)

    if route == "health":
        return {"api": 2, "version": version(conn), "years": queries.years(conn)}
    if route == "frontier.json":
        return queries.frontier(conn, version(conn))
    if route == "i18n/en.json":
        return queries.translations(conn)
    resource = re.fullmatch(r"(catalog|configs|tasks)/([0-9]{1,6})\.json", route)
    if resource:
        kind, value = resource.groups()
        if kind == "tasks":
            return queries.place(conn, int(value))
        if kind == "catalog" and int(value) in queries.years(conn):
            return queries.catalog(conn, int(value))
        if (
            kind == "configs"
            and int(value) <= conn.execute("SELECT max(id)/500 FROM repository").fetchone()[0]
        ):
            return queries.configurations(conn, int(value))
        raise LookupError
    year = number("year", upper=9999)
    if year is not None and year not in queries.years(conn):
        raise ValueError("year")
    limit, offset = number("limit", 30, 200), number("offset", 0)
    if not limit:
        raise ValueError("limit")
    if route == "repositories":
        return queries.find(conn, args.get("q", "").strip(), year, number("domain"), limit, offset)
    m = re.fullmatch(r"tasks/([0-9]{1,6})/samples", route)
    if m:
        return queries.instances(conn, int(m.group(1)), year, limit, offset)
    raise LookupError


def read(path, route, args):
    with closing(connect(path)) as conn:
        return encode(dispatch(conn, route, args))
