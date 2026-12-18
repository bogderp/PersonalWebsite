from pathlib import Path

import pytest

from app.config import ChatSettings
from app.knowledge import CONTACT_RULES, load_knowledge
from app.redact import StreamRedactor, strip_contacts
from tests.test_knowledge import doc, make_dir, settings
from tests.test_turn import answer, drain, make, new_conv

REAL = Path("/private/tmp/mp/career-knowledge/public")
LINK = "[Get in touch](#contact)"


def run(chunks: list[str]) -> str:
    r = StreamRedactor()
    return "".join(r.feed(c) for c in chunks) + r.flush()


@pytest.mark.parametrize(
    "chunks",
    [
        ["mail a@b.com now"],
        ["mail a@", "b.com now"],
        ["mail a", "@b", ".com now"],
        ["mail bogdan.poz", "derca@gmail", ".com", " now"],
        list("mail a@b.com now"),
        ["mail a@b.co", "m"],
    ],
)
def test_split_address_never_leaks(chunks):
    out = run(chunks)
    assert "@" not in out and LINK in out


def test_text_without_address_is_unchanged_and_not_delayed_past_the_word():
    r = StreamRedactor()
    assert r.feed("Hello wor") == "Hello "
    assert r.feed("ld ") == "world "
    assert run(["a ", "b"]) == "a b"


def test_links_and_handles_survive():
    t = "see [x](https://github.com/bogderp) and linkedin.com/in/me"
    assert run([t]) == t


def test_strip_contacts_keeps_years_and_urls():
    t = "2019 - 2023, 2019-2023 at github.com/x; call +40 721 234 567 or 0721 234 567"
    out = strip_contacts(t)
    assert "2019 - 2023, 2019-2023" in out and "github.com/x" in out
    assert "721" not in out


def test_load_strips_email_and_phone_everywhere(tmp_path):
    make_dir(
        tmp_path,
        {"a.md": doc("a", "mail me@x.io or +1 (555) 123-4567", title="me@x.io")},
        policy="policy mail p@q.org",
    )
    k = load_knowledge(settings(tmp_path))
    assert "@" not in k.system_prompt and "555" not in k.system_prompt
    assert "@" not in k.text_of("a") and "@" not in k.title_of("a")


@pytest.mark.skipif(not REAL.is_dir(), reason="career export not on this machine")
def test_real_export_has_no_address_after_load():
    k = load_knowledge(ChatSettings(chat_knowledge_dir=REAL))
    assert "@" not in k.system_prompt
    assert all("@" not in k.text_of(i) for i in k.doc_ids)


def test_prompt_carries_contact_link_instruction(tmp_path):
    make_dir(tmp_path, {"a.md": doc("a", "x")})
    p = load_knowledge(settings(tmp_path)).system_prompt
    assert CONTACT_RULES in p and "[get in touch](#contact)" in p and "Sources:" in p
    assert p.index("RULES") < p.index("(#contact)")


async def test_turn_redacts_address_split_across_chunks(tmp_path):
    deps, _ = make(tmp_path, [answer("Write to bob@exa", "mple.com please")])
    events = await drain(deps, new_conv(deps))
    sent = "".join(e.data["delta"] for e in events if e.name == "text")
    assert "@" not in sent and LINK in sent
    assert "@" not in deps.recorder.records[0].answer
    with deps.store.immediate() as con:
        rows = con.execute("SELECT content FROM messages").fetchall()
    assert all("@" not in r[0] for r in rows)
