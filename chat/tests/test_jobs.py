import asyncio
import sys
from pathlib import Path

import pytest

from app import jobs
from app.config import ChatSettings
from app.deps import build_deps

CONTENT = Path(__file__).resolve().parents[2] / "content" / "example"


def deps_for(tmp_path):
    return build_deps(ChatSettings(data_dir=tmp_path, chat_knowledge_dir=CONTENT / "knowledge"))


@pytest.fixture
def mods(tmp_path, monkeypatch):
    path = tmp_path / "mods"
    path.mkdir()
    monkeypatch.syspath_prepend(str(path))
    return path


async def test_job_module_missing_is_skipped_but_other_import_errors_fail(
    tmp_path, mods, monkeypatch, caplog
):
    (mods / "t14_job_ok.py").write_text("ran = []\nasync def run(deps):\n    ran.append(deps)\n")
    (mods / "t14_job_broken.py").write_text("import t14_not_a_real_dependency\n")
    deps = deps_for(tmp_path)

    monkeypatch.setattr(jobs, "JOB_MODULES", ("t14_job_missing", "t14_job_ok"))
    tasks = jobs.start_jobs(deps)
    assert len(tasks) == 1
    await asyncio.gather(*tasks)
    assert sys.modules["t14_job_ok"].ran == [deps]
    assert "t14_job_missing" in caplog.text

    monkeypatch.setattr(jobs, "JOB_MODULES", ("t14_job_ok", "t14_job_broken"))
    with pytest.raises(ModuleNotFoundError):
        jobs.start_jobs(deps)


async def test_stop_jobs_cancels_running_jobs(tmp_path, mods, monkeypatch):
    (mods / "t14_job_forever.py").write_text(
        "import asyncio\nasync def run(deps):\n    await asyncio.Event().wait()\n"
    )
    monkeypatch.setattr(jobs, "JOB_MODULES", ("t14_job_forever",))
    tasks = jobs.start_jobs(deps_for(tmp_path))
    await jobs.stop_jobs(tasks)
    assert all(t.done() for t in tasks)


async def test_a_crashing_job_is_logged_not_raised(tmp_path, mods, monkeypatch, caplog):
    (mods / "t14_job_crash.py").write_text("async def run(deps):\n    raise RuntimeError('x')\n")
    monkeypatch.setattr(jobs, "JOB_MODULES", ("t14_job_crash",))
    await asyncio.gather(*jobs.start_jobs(deps_for(tmp_path)))
    assert "crashed" in caplog.text
