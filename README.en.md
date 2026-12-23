# BenchAtlas · a chart of evaluation frontiers

[中文](README.md)

BenchAtlas draws public evaluation datasets as a sea chart. You can watch benchmarks accumulate, spread and meet, then go back to the repository and the question behind any point. It covers evaluation repositories on Hugging Face from 2022 to today. Years are repository creation years. The interface opens in English; switch with “中 / EN” at the top right and the choice is remembered, or add `?lang=zh` to the address for Chinese.

## Run it locally

You need Python 3.10 or later. The website itself has no third-party dependencies. In the folder with `start.py`:

```sh
python start.py
```

Open the [frontier map](http://127.0.0.1:19980/) or the [volcano view](http://127.0.0.1:19980/#volcano). The default port is 19980; use `--port` to change it. The map works offline. Question text, source repositories and papers need a connection. Stop the server with Ctrl+C.

If you cloned from git and have no `database/atlas.sqlite3`, fetch the latest one with `python -m pipeline pull` (needs a logged-in `gh`).

## Three ways to read the chart

1. **Compare years.** Play the timeline, or switch to the volcano view and click the ridge of an earlier year under water. All years share one height scale.
2. **Zoom in.** Names go from continents to provinces to tasks. At 4.2× the repository layer opens as a field of light. Each star is a repository, larger when more downloaded and liked. The popular ones are lit and named first; zoom in and more appear.
3. **Add instance-level screening.** The “Sample” seal at the top of the side panel says how many candidates passed instance-level screening, did not pass, or stay unplaced. Switch on “+ Instance-level screening” to keep only repositories whose individual questions fit a task, and compare the two shapes.

Drag to pan, wheel or pinch to zoom. Drag the compass sideways to turn the map, up or down to tip it between the contour map and the side view, and click it to reset. You can also switch dragging from “Pan” to “Turn” below the map. Both views work the same way. The right button or Shift does the other of the two for a moment.

## What the data covers

The snapshot of 2026-12-22 screens 1,197,502 visible dataset records and keeps 42,250 evaluation candidates. 31,480 of them (75%) shape the terrain:

| Instance-level screening | Repositories | Meaning |
| --- | ---: | --- |
| Passed: rule match | 7,225 | A hand-written rule matched sampled rows |
| Passed: close in meaning | 5,290 | Sampled rows sit near a prototype learned from rule matches, or the card names the task and the rows support it |
| Did not pass | 18,965 | No readable questions, or none that fit a task; name, tags and description decide |

The other 10,770 are unplaced for lack of information. They appear on the repository layer and do not raise any mountain. The pipeline read sample rows from 30,749 repositories. The chart shows where public evaluation repositories are, not model ability, research value or everything people care about.

## Automatic updates

```sh
pip install -r pipeline/requirements.txt
python -m pipeline daily      # crawl, sample, classify; the coastline stays put
python -m pipeline weekly     # also relearns prototypes, finds new landmarks, refits the layout
python -m pipeline site       # writes dist/ for GitHub Pages
```

`.github/workflows/atlas.yml` runs the same commands daily and weekly. SQLite is the build-time source of truth, GitHub Releases keep the state between runs, and GitHub Pages serves static JSON shards. There is no live database. [docs/pipeline.md](docs/pipeline.md) (Chinese) explains the storage choice and the steps for a first deployment:

1. Push this folder as the root of a public repository.
2. On the machine that has the full `cache/`, log in with `gh` and run `python -m pipeline push` once.
3. In Settings → Pages, set the source to **GitHub Actions**.
4. Run the `atlas` workflow by hand with mode `site`.

## Layout

| Path | Role |
| --- | --- |
| `frontend/` | HTML, CSS and native ES modules. Requests live in `js/api.js`, English strings in `js/locales/en.js`. |
| `backend/` | Read-only HTTP server and queries, standard library only. |
| `pipeline/` | Crawl, sample, mine, lay out, gate, store state, export. |
| `database/` | `atlas.sqlite3` is the only runtime source and is built by the pipeline. `schema.sql` defines it; the JSON files hold hand-made notes, place names and translations. |
| `tools/collection/` | Task rules, landmark patterns, review records and the recognition scripts the pipeline calls. |
| `tests/` | Snapshot invariants, HTTP interface, translation coverage, pipeline logic. |

Run the tests with `python -m unittest discover -s tests`. Pipeline tests are skipped when its requirements are not installed.

The metadata base table is licensed under Apache-2.0, see [DATA-LICENSE.txt](DATA-LICENSE.txt). The site stores row numbers, classifications and hand-written summaries, never the question text itself. The fonts are Latin subsets of IM Fell English and EB Garamond, see [OFL.txt](frontend/fonts/OFL.txt).
