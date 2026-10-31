"""Small in-process helpers: answer cache, per-IP rate limit, JSONL trace. One server, no Redis."""
from __future__ import annotations

import json
import threading
import time
from collections import OrderedDict, deque
from pathlib import Path
from typing import Any


class TTLCache:
    """LRU cache with a time-to-live."""

    def __init__(self, size: int = 500, ttl_s: float = 3600, clock=time.monotonic):
        self.size, self.ttl_s, self._clock = size, ttl_s, clock
        self._d: OrderedDict[str, tuple[float, Any]] = OrderedDict()
        self._lock = threading.Lock()

    def get(self, key: str) -> Any | None:
        with self._lock:
            item = self._d.get(key)
            if item is None:
                return None
            ts, value = item
            if self._clock() - ts > self.ttl_s:
                del self._d[key]
                return None
            self._d.move_to_end(key)
            return value

    def put(self, key: str, value: Any) -> None:
        with self._lock:
            self._d[key] = (self._clock(), value)
            self._d.move_to_end(key)
            while len(self._d) > self.size:
                self._d.popitem(last=False)


class RateLimiter:
    """Sliding window: at most `limit` requests per `window_s` per key."""

    def __init__(self, limit: int = 12, window_s: float = 60, clock=time.monotonic):
        self.limit, self.window_s, self._clock = limit, window_s, clock
        self._hits: dict[str, deque[float]] = {}
        self._lock = threading.Lock()

    def allow(self, key: str) -> bool:
        now = self._clock()
        with self._lock:
            q = self._hits.setdefault(key, deque())
            while q and now - q[0] > self.window_s:
                q.popleft()
            if len(q) >= self.limit:
                return False
            q.append(now)
            if len(self._hits) > 5000:                      # forget idle visitors
                for k in [k for k, v in self._hits.items() if not v or now - v[-1] > self.window_s]:
                    del self._hits[k]
            return True


class Trace:
    """Append one JSON line per request: masked question, chunk ids, answer, milliseconds."""

    def __init__(self, path: Path | str | None):
        self.path = Path(path) if path else None
        self._lock = threading.Lock()
        if self.path:
            self.path.parent.mkdir(parents=True, exist_ok=True)

    def write(self, record: dict) -> None:
        if not self.path:
            return
        record = {"ts": time.strftime("%Y-%m-%dT%H:%M:%S"), **record}
        with self._lock, self.path.open("a", encoding="utf-8") as f:
            f.write(json.dumps(record, ensure_ascii=False) + "\n")
