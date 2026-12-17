from dataclasses import dataclass


@dataclass(frozen=True)
class Usage:
    input: int
    cache_write: int
    cache_read: int
    output: int
