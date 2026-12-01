"""Test isolation: keep fixture ticks (e.g. RELIANCE @ 1369.50) out of the real runtime quote cache."""
import os
import tempfile

os.environ.setdefault(
    "ALGO_LIVE_QUOTES_CACHE_FILE",
    os.path.join(tempfile.mkdtemp(prefix="algo_test_cache_"), "live_quotes_cache.json"),
)
