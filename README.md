<div align="center">

<img src="frontend/img/icon.svg" width="84" alt="">

# BenchAtlas

### What are we testing AI on, and where is that frontier moving?

<a href="README.md"><img src="https://img.shields.io/badge/EN-9c3c20?style=for-the-badge" alt="EN"></a>
<a href="README.zh.md"><img src="https://img.shields.io/badge/ZH-cdbb95?style=for-the-badge" alt="ZH"></a>

[**Open the live atlas**](https://otterllm.github.io/BenchAtlas/) &nbsp;·&nbsp;
[Index your benchmark](#for-benchmark-authors-how-to-get-indexed) &nbsp;·&nbsp;
[Contribute](#contribute) &nbsp;·&nbsp;
[How it works](#how-it-works)

[![Live atlas](https://img.shields.io/badge/live-otterllm.github.io%2FBenchAtlas-1d6354?style=flat-square)](https://otterllm.github.io/BenchAtlas/)
[![Crawl: daily](https://img.shields.io/badge/crawl-daily-1d6354?style=flat-square)](#always-current)
[![Terrain: weekly](https://img.shields.io/badge/terrain-weekly-1d6354?style=flat-square)](#always-current)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-9c3c20?style=flat-square)](#contribute)
[![Pipeline status](https://img.shields.io/github/actions/workflow/status/OtterLLM/BenchAtlas/atlas.yml?branch=main&style=flat-square&label=pipeline)](https://github.com/OtterLLM/BenchAtlas/actions/workflows/atlas.yml)

<a href="https://otterllm.github.io/BenchAtlas/"><img src="docs/media/land-grows.gif" width="720" alt="The map from 2022 to 2026: land grows as evaluation repositories accumulate, and new fields appear in red"></a>

</div>

## Why an atlas

Every benchmark is a question someone thought worth measuring. A score tells you how one model answered it. Put the questions side by side and you can see where people are looking, what has just appeared, and what has gone quiet.

That picture is getting hard to see. We count 9,790 evaluation repositories created on Hugging Face in 2025, and 28,005 in 2026 up to 22 December. No one can read them all, and a list sorted by downloads shows only the most popular.

BenchAtlas reads their metadata and a sample of their questions, then draws them as a sea chart. Similar tasks lie close together. A mountain rises as more publishers take on the same task. Play the years to watch the land grow, or zoom in until you reach a single repository and the questions behind it.

<table>
<tr>
<td width="50%"><a href="docs/media/zoom-to-repository.gif"><img src="docs/media/zoom-to-repository.gif" alt="Hovering a region of the map, then zooming through its tasks down to one repository"></a></td>
<td width="50%"><a href="docs/media/side-view.gif"><img src="docs/media/side-view.gif" alt="The map tips over into a side view, with the terrain of earlier years below the water"></a></td>
</tr>
<tr>
<td><b>From a field to a repository.</b> Hover a region, zoom into its tasks, and open any repository.</td>
<td><b>Earlier years lie on the seabed.</b> Tip the map over to compare the terrain year by year.</td>
</tr>
</table>

## Always current

**We crawl Hugging Face every day and redraw the terrain every week.** Between two redraws every place keeps its position, so you can find it again.

| | Every day | Every Sunday |
| --- | :---: | :---: |
| Find new and changed evaluation repositories | ✓ | ✓ |
| Read sample questions and add repositories to the map | ✓ | ✓ |
| Learn again what each task looks like, and look for new fields | | ✓ |
| Redraw the terrain | | ✓ |

## For benchmark authors: how to get indexed

There is no form to fill in. If your benchmark is a public dataset on Hugging Face, the daily crawl can find it by itself. Three things make that reliable and help it land in the right place.

**1. Add the `benchmark` tag.** This is the surest signal. Without it we rely on the repository name (`…Bench`) or a sentence in the card such as “a benchmark for…”, and may miss you. An [`eval.yaml`](https://huggingface.co/docs/hub/eval-results#registering-a-benchmark) file works too.

**2. Say what you test in the first two sentences of the card.** We read the name, the tags and only the opening of the description.

**3. Make the questions readable.** Keep the repository ungated and check that the Dataset Viewer shows your rows. Put questions in a column such as `question`, `prompt`, `instruction` or `problem`, and in a `test` split. We preview up to 100 rows from the start of the split, for up to three configurations, so shuffle rows that are sorted by topic.

A dataset card that does all this:

```markdown
---
tags:
  - benchmark
configs:
  - config_name: default
    data_files:
      - split: test
        path: test.jsonl
---

# SheetFixBench

SheetFixBench is a benchmark for repairing broken spreadsheet formulas.
Each question gives a sheet and a wrong formula, and asks for the correct one.
```

**Check the result.** After the next daily run, open the [atlas](https://otterllm.github.io/BenchAtlas/), press <kbd>/</kbd> and search for your repository name.

| What the atlas says | What it means | What to do |
| --- | --- | --- |
| Passed instance-level screening | Your questions match a task on the map | Nothing, you are set |
| Did not pass | Placed by the card alone | Check the Viewer and the column names |
| Unplaced | The card and the questions say too little | Rewrite the first two sentences |
| No result | Not recognised as an evaluation | Add the `benchmark` tag |

Good to know:

- Changes to the card are picked up by the next daily run.
- Questions are read once. If we could not read them, we try again after 30 days. If you changed them after we read them, [open an issue](https://github.com/OtterLLM/BenchAtlas/issues/new).
- For safety, security, medicine and similar topics we do not index questions. The card alone decides the place.
- Is your benchmark in the wrong place, or is its field missing from the map? [Open an issue](https://github.com/OtterLLM/BenchAtlas/issues/new) with the repository link, or send a pull request.

## Contribute

**Pull requests are welcome.** Most of what shapes the map sits in plain text files, so a fix is often a single line.

| You want to | Edit | Takes effect |
| --- | --- | --- |
| Add a field that is missing from the map | [`tools/collection/landmarks.txt`](tools/collection/landmarks.txt) | Next weekly run, for every repository |
| Add or correct a rule for a specific task | [`tools/collection/tasks.txt`](tools/collection/tasks.txt) | Repositories read after the merge |
| Improve the English name of a task | [`database/en.json`](database/en.json) | Next daily run |
| Improve the site | [`frontend/`](frontend/) | On merge |
| Improve the crawler or the classifier | [`pipeline/`](pipeline/) | Next daily run |

A field is one line under the closest heading in `landmarks.txt`: Chinese name, English name, capability, method, and a pattern to look for in names, tags and descriptions. This is the entry for machine translation:

```text
机器翻译质量|Machine translation|语言理解|文本分析|machine.translation|\bwmt\d*|\bflores|translation (?:qual|bench|eval|pair)|parallel corp|机器翻译
```

If you do not write Chinese, leave those parts in English and say so in the pull request.

Run `python -m unittest discover -s tests` before you open the pull request.

## How it works

```mermaid
flowchart LR
    A["Hugging Face<br/>1,197,502 datasets"] --> B["Evaluation candidates<br/>42,250"]
    B --> C["Sample rows<br/>read from 30,749"]
    C --> D["Match to tasks and fields<br/>287 places"]
    D --> E["Terrain<br/>31,480 repositories"]
```

Snapshot of 22 December 2026. The [live atlas](https://otterllm.github.io/BenchAtlas/) always shows the latest numbers.

Every repository on the map carries the evidence that put it there:

| Instance-level screening | Repositories | Evidence |
| --- | ---: | --- |
| Passed: rule match | 7,225 | A hand-written rule matched sampled rows |
| Passed: close in meaning | 5,290 | Sampled rows are close to known questions of the same task |
| Did not pass | 18,965 | Name, tags and description only |

The other 10,770 candidates say too little to be placed. They appear as single points and raise no land. Switch on “+ Instance-level screening” in the atlas to see the terrain without the third row.

**What the map does not tell you.** It shows where public evaluation repositories on Hugging Face are. It does not measure how capable models are or how much a topic matters. Open water can mean that no one has asked, that answers are hard to score, or that the data is not public. Years are repository creation years. Placement is automatic: in a blind check, a language model judged 104 of 128 “close in meaning” matches correct, and no person has reviewed that check.

Read more (in Chinese): [methods](docs/methods.md) · [pipeline and storage](docs/pipeline.md) · [API](docs/api.md) · [research notes](docs/RESEARCH.md)

## Run it locally

The site needs Python 3.10 or later and no other packages. The second command fetches the latest data and needs a logged-in [`gh`](https://cli.github.com/).

```sh
git clone https://github.com/OtterLLM/BenchAtlas.git && cd BenchAtlas
python -m pipeline pull
python start.py            # http://127.0.0.1:19980
```

To run the crawler or host your own copy, see [pipeline and storage](docs/pipeline.md).

<details>
<summary>Repository layout</summary>

| Path | Contents |
| --- | --- |
| `frontend/` | The site: HTML, CSS and native ES modules, no build step |
| `backend/` | Read-only HTTP server and queries, standard library only |
| `pipeline/` | Crawl, sample, classify, lay out, check, store and export |
| `database/` | Schema, place names, translations and hand-written notes |
| `tools/collection/` | Rules for tasks and fields, and review records |
| `tests/` | Data invariants, HTTP interface, translations, pipeline logic |

</details>

## Citation

```bibtex
@misc{benchatlas2026,
  title        = {BenchAtlas: A Living Map of AI Evaluation},
  author       = {{OtterLLM}},
  year         = {2026},
  howpublished = {\url{https://github.com/OtterLLM/BenchAtlas}}
}
```

## Credits and data terms

Dataset metadata comes from [cfahlgren1/hub-stats](https://huggingface.co/datasets/cfahlgren1/hub-stats), under [Apache-2.0](DATA-LICENSE.txt). BenchAtlas publishes row numbers, classifications and short summaries, never the original question text, which stays under the terms of its own repository. The typefaces are IM Fell English and EB Garamond, under the [Open Font License](frontend/fonts/OFL.txt).
