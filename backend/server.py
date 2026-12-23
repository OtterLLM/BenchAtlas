"""Development and local review server. The database is outside the public root."""

import gzip
import hashlib
import http.server
import mimetypes
import sqlite3
from functools import lru_cache
from urllib.parse import parse_qsl, unquote, urlsplit

from . import api


@lru_cache(maxsize=64)
def cached_resource(database, version, route):
    body = api.read(database, route, {})
    return body, gzip.compress(body, compresslevel=4, mtime=0)


class Handler(http.server.BaseHTTPRequestHandler):
    def do_HEAD(self):
        self.do_GET()

    def do_GET(self):
        try:
            url = urlsplit(self.path)
            path = unquote(url.path)
            if path.startswith(api.PREFIX):
                route = path[len(api.PREFIX) :]
                params = dict(parse_qsl(url.query, keep_blank_values=True, max_num_fields=10))
                database = self.server.database
                if route.endswith(".json"):
                    body, packed = cached_resource(database, database.stat().st_mtime_ns, route)
                    return self.reply(200, body, packed=packed)
                return self.reply(200, api.read(database, route, params))
            root = self.server.assets
            file = (root / ("index.html" if path == "/" else path.lstrip("/"))).resolve()
            if not file.is_relative_to(root) or not file.is_file():
                raise LookupError
            mime = (
                "text/javascript"
                if file.suffix == ".js"
                else mimetypes.guess_type(file.name)[0] or "application/octet-stream"
            )
            self.reply(200, file.read_bytes(), mime)
        except LookupError:
            self.reply(404, b'{"error":"not found"}')
        except ValueError as err:
            self.reply(400, api.encode({"error": "invalid parameter", "name": str(err)}))
        except (ConnectionError, BrokenPipeError):
            pass
        except (OSError, sqlite3.Error) as err:
            self.log_error("%s", err)
            self.reply(500, b'{"error":"unable to load resource"}')

    def reply(self, status, data, mime="application/json", packed=None):
        use_gzip = packed and "gzip" in self.headers.get("Accept-Encoding", "")
        data = packed if use_gzip else data
        tag = '"' + hashlib.sha256(data).hexdigest() + '"'
        if status == 200 and self.headers.get("If-None-Match") == tag:
            status = 304
        self.send_response(status)
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        self.send_header("ETag", tag)
        if packed:
            self.send_header("Vary", "Accept-Encoding")
        if use_gzip:
            self.send_header("Content-Encoding", "gzip")
        self.send_header("Content-Type", mime + "; charset=utf-8")
        if status != 304:
            self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        if self.command != "HEAD" and status != 304:
            self.wfile.write(data)


def server(host="127.0.0.1", port=19980, database=api.DEFAULT_DB):
    if not database.is_file():
        raise FileNotFoundError(database)
    api.read(database, "health", {})
    httpd = http.server.ThreadingHTTPServer((host, port), Handler)
    httpd.database = database
    httpd.assets = api.ROOT / "frontend"
    return httpd
