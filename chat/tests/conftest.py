from pathlib import Path

import pytest


@pytest.fixture
def chat_env(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> Path:
    monkeypatch.setenv("DATA_DIR", str(tmp_path))
    monkeypatch.setenv("CHAT_KNOWLEDGE_DIR", str(tmp_path / "knowledge"))
    return tmp_path
