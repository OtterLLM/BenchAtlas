"""The published snapshot and the HTTP boundary.

The database changes every day, so these tests state what must hold for any snapshot instead of
quoting the numbers of one. A few hand-checked facts about allenai/ai2_arc are quoted exactly.
"""

import gzip
import json
import re
import sqlite3
import threading
import unittest
from collections import Counter
from urllib.error import HTTPError
from urllib.request import ProxyHandler, Request, build_opener

from backend import api, queries
from backend.server import server


class SnapshotTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.db = api.connect(api.DEFAULT_DB)
        cls.front = json.loads(api.encode(api.dispatch(cls.db, "frontier.json", {})))

    @classmethod
    def tearDownClass(cls):
        cls.db.close()

    def one(self, query, *args):
        return self.db.execute(query, args).fetchone()[0]

    def test_consistency(self):
        self.assertEqual(self.one("PRAGMA integrity_check"), "ok")
        self.assertFalse(self.db.execute("PRAGMA foreign_key_check").fetchall())
        with self.assertRaises(sqlite3.OperationalError):
            self.db.execute("UPDATE repository SET likes=likes WHERE id=0")

    def test_repositories_have_one_spot_and_one_year(self):
        years = queries.years(self.db)
        self.assertEqual(list(years), list(range(2022, max(years) + 1)))
        ids, positions = [], set()
        for y, n in years.items():
            rows = queries.catalog(self.db, y)
            self.assertEqual(len(rows), n)
            self.assertTrue(all(r[2] // 10000 == y for r in rows))
            ids += [r[0] for r in rows]
            positions.update((r[8], r[9]) for r in rows)
        self.assertEqual(sorted(ids), list(range(len(ids))))
        self.assertEqual(len(positions), len(ids))

    def test_survey_counts_come_from_the_tables(self):
        survey = self.front["survey"]
        self.assertEqual(survey["candidates"], self.one("SELECT count(*) FROM repository"))
        self.assertEqual(survey["charted"], self.one("SELECT count(*) FROM repository WHERE anchor IS NOT NULL"))
        best = Counter(g for (g,) in self.db.execute("SELECT min(grade) FROM link GROUP BY repo"))
        self.assertEqual(survey["charted"], sum(best.values()))
        for annual in survey["years"].values():
            self.assertLessEqual(annual["charted"], annual["candidates"])

    def test_mountain_sizes_follow_the_links(self):
        end = max(queries.years(self.db))
        counted = dict(
            self.db.execute(
                """SELECT l.place, count(*) || ',' || count(DISTINCT lower(substr(r.slug,1,instr(r.slug||'/','/')-1)))
                FROM link l JOIN repository r ON r.id=l.repo GROUP BY 1"""
            )
        )
        for place, publishers, repos in self.db.execute(
            "SELECT place,publishers,repos FROM yearly WHERE span='all' AND year=?", (end,)
        ):
            self.assertEqual(counted[place], f"{repos},{publishers}")

    def test_row_evidence_is_backed_by_rows(self):
        self.assertEqual(self.one("SELECT count(*) FROM link WHERE grade<3 AND rows=0"), 0)
        self.assertEqual(self.one("SELECT count(*) FROM link WHERE grade=3 AND rows>0"), 0)
        orphans = """SELECT count(*) FROM (SELECT DISTINCT m.place, s.repo FROM match m JOIN source s ON s.id=m.source
            EXCEPT SELECT place, repo FROM link WHERE grade<3)"""
        self.assertEqual(self.one(orphans), 0)

    def test_places_are_complete(self):
        for t in self.front["tasks"]:
            self.assertTrue(t["title"] and t["continent"] and t["region"] and t["stats"]["all"][-1][1])
            if not t["named"]:
                self.assertGreaterEqual(len(t["words"]), 3)
        self.assertGreater(len(self.front["volcanoes"]), 12)

    def test_no_question_text_is_published(self):
        """Only hand-written summaries may accompany a row; vectors and raw rows stay local."""
        names = {n for (n,) in self.db.execute("SELECT name FROM pragma_table_list WHERE schema='main'")}
        self.assertFalse(names & {"piece", "probe", "card"})
        self.assertLess(self.one("SELECT count(*) FROM match WHERE summary IS NOT NULL"), 600)

    def test_hand_checked_rows(self):
        for bucket in (1, 2):
            numbers = [k for part in self.front["arc"] for k in part[bucket]]
            self.assertEqual(sorted(numbers), list(range(100)))
        found = self.db.execute(
            """SELECT p.title FROM match m JOIN place p ON p.id=m.place
            JOIN source s ON m.source=s.id JOIN repository r ON r.id=s.repo
            WHERE r.slug='allenai/ai2_arc' AND s.config='ARC-Challenge' AND m.row_no=3 AND m.summary IS NOT NULL"""
        ).fetchall()
        self.assertEqual(found, [("设计对照实验",)])


class WebTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.http = server(port=0)
        cls.address = f"http://127.0.0.1:{cls.http.server_port}"
        cls.worker = threading.Thread(target=cls.http.serve_forever, daemon=True)
        cls.worker.start()

    @classmethod
    def tearDownClass(cls):
        cls.http.shutdown()
        cls.http.server_close()
        cls.worker.join()

    def get(self, url, headers=None):
        return build_opener(ProxyHandler({})).open(
            Request(self.address + url, headers=headers or {}), timeout=10
        )

    def test_default_port(self):
        import inspect

        self.assertEqual(inspect.signature(server).parameters["port"].default, 19980)

    def test_shell(self):
        with self.get("/") as f:
            text = f.read().decode()
        self.assertLess(len(text), 30000)
        self.assertNotIn("application/json", text)
        for part in ('data-grain="3"', 'type="module"', 'id="language"', 'id="sampleBadge"'):
            self.assertIn(part, text)
        # The sampling notice is the first thing in the side panel.
        self.assertRegex(text, re.compile(r'<aside id="mapLog">\s*(<!--.*?-->\s*)?<\w+ id="sampleBadge"', re.S))
        for path, kind in (("/js/main.js", "javascript"), ("/fonts/fell.woff2", "font"), ("/img/icon.svg", "svg")):
            with self.get(path) as f:
                self.assertIn(kind, f.headers["Content-Type"])

    def test_compression_and_cache(self):
        with self.get("/api/v1/frontier.json", {"Accept-Encoding": "gzip"}) as f:
            self.assertEqual(f.headers["Content-Encoding"], "gzip")
            self.assertEqual(json.loads(gzip.decompress(f.read()))["api"], 2)
            tag = f.headers["ETag"]
        with self.assertRaises(HTTPError) as cm:
            self.get("/api/v1/frontier.json", {"If-None-Match": tag, "Accept-Encoding": "gzip"})
        self.assertEqual(cm.exception.code, 304)

    def test_pagination(self):
        with self.get("/api/v1/repositories?year=2026&limit=4") as f:
            first_four = json.load(f)
        with self.get("/api/v1/repositories?year=2026&offset=2&limit=2") as f:
            second = json.load(f)
        self.assertEqual(second["total"], first_four["total"])
        self.assertEqual(second["items"], first_four["items"][2:])

    def test_catalog(self):
        with self.get("/api/v1/repositories?q=allenai%2Fai2_arc&year=2022&limit=1") as f:
            row = json.load(f)["items"][0]
        self.assertEqual(row["slug"], "allenai/ai2_arc")
        with self.get(f"/api/v1/configs/{row['id'] // 500}.json") as f:
            self.assertEqual(json.load(f)[str(row["id"])][0], 2)
        with self.get(f"/api/v1/tasks/{row['task_id']}.json") as f:
            self.assertIn(row["id"], [m[0][0] for m in json.load(f)["repos"]])
        with self.get(f"/api/v1/tasks/{row['task_id']}/samples?year=2022&limit=3") as f:
            self.assertTrue(all(x["created"] // 10000 == 2022 for x in json.load(f)["items"]))
        with self.get("/api/v1/repositories?q=%27%20or%201%3D1") as f:
            self.assertEqual(json.load(f)["total"], 0)

    def test_every_snapshot_file_answers(self):
        with api.connect(api.DEFAULT_DB) as db:
            routes = list(api.snapshot_routes(db))
        self.assertEqual(len(routes), len(set(routes)))
        for route in routes[:3] + routes[-3:]:
            with self.subTest(route=route), self.get("/api/v1/" + route) as f:
                data = json.load(f)
                self.assertTrue(isinstance(data, dict) if route.startswith("configs/") else data)

    def test_bad_request(self):
        for url, status in [
            ("/database/atlas.sqlite3", 404),
            ("/%2E%2E/backend/api.py", 404),
            ("/api/v1/repositories?year=1999", 400),
            ("/api/v1/repositories?limit=0", 400),
            ("/api/v1/tasks/999999/samples", 404),
            ("/api/v1/tasks/999999.json", 404),
            ("/api/v1/catalog/1980.json", 404),
        ]:
            with self.subTest(url=url), self.assertRaises(HTTPError) as caught:
                self.get(url)
            self.assertEqual(caught.exception.code, status)
