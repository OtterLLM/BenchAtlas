"""Freeze the same GET endpoints for static hosting. Same as `python -m pipeline site`."""

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from pipeline.site import export

if __name__ == "__main__":
    export()
