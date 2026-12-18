import re

CONTACT_LINK = "[Get in touch](#contact)"
EMAIL = re.compile(r"[\w.+-]+@[\w-]+(?:\.[\w-]+)+")
# Narrow on purpose: bare year ranges like "2019 - 2023" must survive.
PHONE = re.compile(
    r"(?<![\w/])(?:\+\d[\d\s().-]{7,}\d|\(?\d{3}\)?[\s.-]\d{3}[\s.-]\d{4}|0\d{2,3}[\s.-]\d{3}[\s.-]\d{3,4})(?!\w)"
)
_PENDING = re.compile(r"[\w.+@-]*\Z")


def strip_contacts(text: str) -> str:
    return PHONE.sub("", EMAIL.sub("", text))


def redact_email(text: str) -> str:
    return EMAIL.sub(CONTACT_LINK, text)


class StreamRedactor:
    """Holds back the trailing word so an address split across chunks is still caught."""

    def __init__(self) -> None:
        self._held = ""

    def feed(self, chunk: str) -> str:
        buf = self._held + chunk
        cut = _PENDING.search(buf).start()  # type: ignore[union-attr]
        self._held = buf[cut:]
        return redact_email(buf[:cut])

    def flush(self) -> str:
        out, self._held = redact_email(self._held), ""
        return out
