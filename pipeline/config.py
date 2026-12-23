"""Paths and tunable numbers. Every value that shapes the map is listed here."""

import os
import sys
from pathlib import Path

# OpenBLAS aborts on machines with more cores than it was built for.
for _name in ("OPENBLAS_NUM_THREADS", "OMP_NUM_THREADS"):
    os.environ.setdefault(_name, str(min(32, os.cpu_count() or 4)))

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "database"
RULES = ROOT / "tools" / "collection"
CACHE = Path(os.environ.get("BENCHATLAS_CACHE", ROOT / "cache"))
HUB = CACHE / "hub"  # upstream snapshot and the derived JSON documents
STATE = CACHE / "state.sqlite3"  # incremental memory: probes, sampled row index, vectors
MODEL = CACHE / "model"
LEDGER = CACHE / "ledger"  # what a later run must remember: prototypes, discovered places, chart

# The research scripts keep the lexical rules. They are imported, never copied.
if str(RULES) not in sys.path:
    sys.path.insert(0, str(RULES))

SAMPLE = dict(
    workers=20,  # about 28 requests/s, the rate probed on 2026-12-23 without a single 429
    configs=3,  # configurations read per repository
    configs_seed=24,  # for well-known suites with one task per configuration
    keep=12,  # rows kept per configuration for the semantic index
    text=700,  # characters of question text passed to the encoder, never published
    retry_days=30,  # transient failures and unreadable repositories are retried after this
)

ENCODER = dict(
    repo="Xenova/multilingual-e5-small",
    revision="761b726dd34fb83930e26aab4e9ac3899aa1fa78",
    files=("onnx/model_quantized.onnx", "tokenizer.json"),
    tokens=128,
    dims=384,
)

# The reading exercise in the catalogue quotes this pinned revision.
ARC = ("allenai/ai2_arc", "210d026faf9955653af8916fad021475a3f00453")
CRATERS = 72  # most-liked charted repositories per creation year drawn as volcanoes
SHOWN_ROWS = 8  # rows listed per repository, configuration and place
