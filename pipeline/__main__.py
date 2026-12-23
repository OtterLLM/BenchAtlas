"""BenchAtlas pipeline: crawl, sample, mine, chart, publish.

  python -m pipeline daily      new repositories and samples; places and coastlines stay put
  python -m pipeline weekly     also learns prototypes, looks for new places, redraws the chart
  python -m pipeline site       freeze the API and the frontend into dist/
  python -m pipeline pull|push  restore or store the state between runs (see store.py)

Single stages, in order: harvest sample digest context build. `rescan` applies edited row
rules to previews that are still in the cache.
"""

import argparse
import time

STAGES = ("harvest", "sample", "digest", "context", "build")


def main(argv=None):
    parser = argparse.ArgumentParser(
        prog="python -m pipeline", description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("command", choices=("daily", "weekly", "site", "pull", "push", "rescan", *STAGES))
    parser.add_argument("--minutes", type=float, help="stop sampling after this long; the rest waits for the next run")
    parser.add_argument("--limit", type=int, help="sample at most this many repositories")
    parser.add_argument("--weekly", action="store_true", help="for a single stage: use its weekly form")
    parser.add_argument("--reuse", action="store_true", help="harvest: reuse the downloaded metadata")
    parser.add_argument("--keep-text", action="store_true", help="digest: keep previews for rescan and audits")
    parser.add_argument("--force", action="store_true", help="publish although the quality gate objects")
    parser.add_argument("--tag", help="pull: a stored state other than the latest")
    args = parser.parse_args(argv)
    if args.command == "pull":
        from . import store

        return store.pull(args.tag)
    if args.command == "push":
        from . import store

        return store.push()
    if args.command == "site":
        from . import site

        return site.export()
    if args.command == "rescan":
        from . import digest

        return digest.rescan()
    weekly = args.weekly or args.command == "weekly"
    for stage in STAGES if args.command in ("daily", "weekly") else (args.command,):
        began = time.time()
        print(f"== {stage}", flush=True)
        stage_run(stage, weekly, args)
        print(f"== {stage} done in {time.time() - began:.0f}s", flush=True)


def stage_run(stage, weekly, args):
    if stage == "harvest":
        from . import harvest

        harvest.run(args.reuse)
    elif stage == "sample":
        from . import sample

        sample.run(args.limit, args.minutes)
    elif stage == "digest":
        from . import digest

        digest.run(keep_text=args.keep_text)
    elif stage == "context":
        from . import context

        context.run(weekly)
    elif stage == "build":
        from . import build, mine
        from .encode import Encoder

        build.run(mine.run(discover=weekly), Encoder(), refit=weekly, force=args.force)


if __name__ == "__main__":
    main()
