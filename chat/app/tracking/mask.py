import re
from typing import Any

EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
PHONE = re.compile(r"(?<!\w)\+?\d[\d\s().-]{7,}\d")
IPV4 = re.compile(r"\b\d{1,3}(?:\.\d{1,3}){3}\b")


def mask_pii(*, data: Any, **kwargs: Any) -> Any:
    """Langfuse `mask=` hook. IPs are masked too: the visitor key is the only identity."""
    if isinstance(data, str):
        data = EMAIL.sub("[email]", data)
        data = IPV4.sub("[ip]", data)
        return PHONE.sub("[phone]", data)
    if isinstance(data, dict):
        return {k: mask_pii(data=v) for k, v in data.items()}
    if isinstance(data, list | tuple):
        return [mask_pii(data=v) for v in data]
    return data
