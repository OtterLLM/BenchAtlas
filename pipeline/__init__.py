"""BenchAtlas data pipeline: harvest -> sample -> mine -> chart -> build -> publish."""

from . import config  # noqa: F401  thread limits must be set before numpy loads
