"""Record stage durations on the current request, including child tasks."""

from collections import Counter
from contextlib import contextmanager
from contextvars import ContextVar
from time import perf_counter

durations: ContextVar[Counter | None] = ContextVar("durations", default=None)


@contextmanager
def stage(name):
    started = perf_counter()
    try:
        yield
    finally:
        if (values := durations.get()) is not None:
            values[name] += (perf_counter() - started) * 1000
