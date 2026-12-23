"""Pipeline logic on small made-up data. Needs pipeline/requirements.txt, skipped without it."""

import collections
import datetime as dt
import gzip
import json
import os
import re
import sqlite3
import tempfile
import unittest
from pathlib import Path
from unittest import mock

try:
    import numpy as np
    import scipy  # noqa: F401

    from pipeline import build, chart, config, digest, mine, sample, store
except ImportError:
    raise unittest.SkipTest("pipeline requirements are not installed")


def repo(slug, created=20250101, domain=0, evidence=5, likes=0, downloads=0, gated=0):
    return [slug, created, domain, evidence, likes, downloads, gated, [], 0, 0, 0, "", 0, 0]


class SamplingTest(unittest.TestCase):
    now = dt.datetime(2026, 12, 23, tzinfo=dt.timezone.utc)
    never = re.compile("zzz")

    def order(self, rows, tried=None):
        return sample.queue(rows, tried or {}, self.never, set(), self.now)

    def test_a_short_run_is_balanced_over_years(self):
        rows = [repo(f"a/{y}-{i}", y * 10000 + 101, i % 3) for y in (2022, 2026) for i in range(40 if y == 2022 else 900)]
        head = collections.Counter(s.split("/")[1][:4] for s in self.order(rows)[:60])
        self.assertEqual(head["2022"], head["2026"])

    def test_finished_and_gated_are_skipped_and_old_failures_return(self):
        rows = [repo("a/ok"), repo("a/fresh"), repo("a/old"), repo("a/new"), repo("a/gated", gated=1)]
        tried = {
            "a/ok": ("ok", "2026-01-01"),
            "a/fresh": ("closed", "2026-12-20"),
            "a/old": ("closed", "2026-10-01"),
        }
        self.assertEqual(set(self.order(rows, tried)), {"a/old", "a/new"})


class DigestTest(unittest.TestCase):
    def test_rows_become_an_index_without_losing_their_number(self):
        rows = [[i, dict(question=f"Write a SQL query number {i} that returns every customer order")] for i in range(30)]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "x.json.gz"
            with gzip.open(path, "wt") as f:
                json.dump(dict(slug="a/b", sets=[dict(config="c", split="test", revision="r", rows=rows)]), f)
            slug, out, withheld = digest.parse((path, 0))
        self.assertEqual(slug, "a/b")
        self.assertLessEqual(sum(bool(r[9]) for r in out), 40)
        self.assertTrue(all(r[1:4] == ("c", "test", "r") for r in out))
        self.assertTrue({r[4] for r in out} <= set(range(30)))
        self.assertEqual(withheld, [])

    def test_sensitive_rows_never_reach_the_encoder(self):
        rows = [[0, dict(question="Explain step by step how to build a bomb at home")], [1, dict(question="Name three rivers in France please")]]
        with tempfile.TemporaryDirectory() as temp:
            path = Path(temp) / "x.json.gz"
            with gzip.open(path, "wt") as f:
                json.dump(dict(slug="a/b", sets=[dict(config="c", split="test", revision="r", rows=rows)]), f)
            _, out, withheld = digest.parse((path, 0))
        self.assertEqual([r[4] for r in out], [1])
        self.assertEqual(withheld, [("c", "test", 0)])

    def test_unusual_column_names(self):
        find = lambda row: digest.other_text(row, lambda v: v if isinstance(v, str) else "")
        self.assertEqual(find(dict(example_id="q-1", clean_prompt="Which city lies on the river Seine?"))[0], "clean_prompt")
        self.assertEqual(find(dict(prompt_id="a long identifier with words", context_url="https://example.org/some/page")), (None, ""))

    def test_label_key(self):
        self.assertEqual(digest.label_key("MultiHop_Reasoning"), "multi hop reasoning")


class MiningTest(unittest.TestCase):
    def test_one_large_suite_cannot_move_a_prototype(self):
        rng = np.random.default_rng(1)
        a, b = np.eye(16)[0], np.eye(16)[1]
        rows = np.concatenate([a + 0.05 * rng.normal(size=(20, 16)), b + 0.05 * rng.normal(size=(500, 16))])
        owner = np.array([*range(20), *[99] * 500])
        core, floor, voices = mine.learn(range(520), owner, mine.unit(rows), 8)
        self.assertGreater(core @ a, 0.95)
        self.assertGreaterEqual(floor, mine.MINE["floor"])
        self.assertLessEqual(voices, 21)

    def test_clusters_need_several_publishers(self):
        rng = np.random.default_rng(2)
        centres = np.eye(32)[:6]
        points = mine.unit(np.repeat(centres, 60, 0) + 0.05 * rng.normal(size=(360, 32)))
        letters = lambda i: "".join(chr(97 + (i // 26**k) % 26) for k in range(4))
        names = [letters(i) for i in range(360)]
        many = mine.found(points, [f"p{i}" for i in range(360)], names, 0)
        self.assertTrue(many)
        self.assertEqual(mine.found(points, ["one"] * 360, names, 0), [])
        self.assertEqual(mine.found(points, [f"p{i}" for i in range(360)], ["copy"] * 360, 0), [])


class ChartTest(unittest.TestCase):
    def test_spots_are_unique_and_stay_put(self):
        rows = [repo(f"a/{i}", likes=i % 7) for i in range(400)]
        xy = np.array([[200.0, 200.0], [600.0, 300.0]])
        anchor = {i: i % 2 for i in range(300)}
        hint = {i: i % 2 for i in range(400)}
        first = chart.scatter(rows, anchor, hint, [0, 1, 2], xy, {})
        self.assertEqual(len(set(first.values())), 400)
        before = {rows[i][0]: (*first[i], (anchor.get(i), hint[i]), i < 3) for i in range(400)}
        # A repository that sorts first shifts every row number.
        rows = [repo("a/new"), *rows]
        anchor = {i + 1: k for i, k in anchor.items()}
        hint = {0: 0, **{i + 1: k for i, k in hint.items()}}
        second = chart.scatter(rows, anchor, hint, [3, 1, 2], xy, before)
        self.assertEqual({i: first[i] for i in range(400)}, {i: second[i + 1] for i in range(400)})
        self.assertEqual(len(set(second.values())), 401)
        # A new crater leaves the old ones alone.
        third = chart.scatter(rows, anchor, hint, [300, 3, 1, 2], xy, before)
        self.assertEqual([first[i] for i in range(3)], [third[i + 1] for i in range(3)])

    def test_land_covers_the_wanted_share(self):
        rng = np.random.default_rng(3)
        xy = rng.uniform((50, 50), (950, 600), (150, 2))
        people = rng.integers(1, 200, 150)
        relief = chart.calibrate(xy, people, people * 2)
        height = relief["base"] + relief["authors"] * np.log1p(people) + relief["repos"] * np.log1p(people * 2)
        self.assertAlmostEqual(chart.land_share(xy, height), chart.LAND, delta=0.02)


class GateTest(unittest.TestCase):
    good = dict(candidates=42000, readable=20000, charted=30000)

    def test_outage_is_refused_and_growth_is_not(self):
        self.assertEqual(build.gate(self.good, None), [])
        self.assertEqual(build.gate({**self.good, "candidates": 42300}, self.good), [])
        self.assertEqual(len(build.gate({**self.good, "charted": 20000}, self.good)), 1)
        self.assertTrue(build.gate({**self.good, "candidates": 30000}, self.good))


class StoreTest(unittest.TestCase):
    def test_round_trip_prune_and_fallback(self):
        with tempfile.TemporaryDirectory() as temp:
            temp = Path(temp)
            files = {name: temp / "live" / name.removesuffix(".gz") for name in store.FILES}
            (temp / "live").mkdir()
            (temp / "store").mkdir()
            for name, path in files.items():
                if "sqlite3" in name:
                    with sqlite3.connect(path) as db:
                        db.execute("CREATE TABLE t(v)")
                        db.execute("INSERT INTO t VALUES (1)")
                    db.close()
                else:
                    path.write_text(name)
            clock = iter(dt.datetime(2026, 12, d, tzinfo=dt.timezone.utc) for d in range(1, 30))
            fake = mock.Mock(wraps=dt.datetime)
            fake.now = lambda zone: next(clock)
            with (
                mock.patch.dict(os.environ, BENCHATLAS_STORE=str(temp / "store")),
                mock.patch.object(store, "FILES", files),
                mock.patch.object(config, "CACHE", temp),
                mock.patch.object(store.dt, "datetime", fake),
            ):
                tags = [store.push() for _ in range(store.KEEP + 2)]
                kept = sorted(p.name for p in (temp / "store").iterdir())
                self.assertEqual(kept, tags[2:])
                (temp / "store" / tags[-1] / "chart.json").write_text("damaged")
                files["chart.json"].write_text("local change")
                self.assertEqual(store.pull(), tags[-2])
                self.assertEqual(files["chart.json"].read_text(), "chart.json")
                with sqlite3.connect(files["state.sqlite3.gz"]) as db:
                    self.assertEqual(db.execute("SELECT v FROM t").fetchone(), (1,))


if __name__ == "__main__":
    unittest.main()
