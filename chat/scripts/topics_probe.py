"""Sends 12 synthetic traces (4 topics x 3 sessions) to test Langfuse Topics.

Confirmed shapes (Context7, 2026-12-17): Langfuse(mask=fn(*, data, **kw)); root
start_as_current_observation(name=) + propagate_attributes(session_id=, tags=); child
start_as_current_observation(as_type="generation", model=) then .update(usage_details=,
cost_details=); lf.flush(). API: GET /traces?sessionId=, DELETE /traces {"traceIds": []}.
"""

import argparse
import os
import re
import sys
import time
import uuid
from datetime import UTC, datetime, timedelta

import httpx

TOPICS = {
    "roles": [
        "What kinds of roles has this engineer held?",
        "Is there experience leading a small team?",
        "Which positions involved on-call duty?",
    ],
    "factory tooling": [
        "How were the factory line dashboards built?",
        "What tooling tracked machine downtime?",
        "Did the work involve PLC data collection?",
    ],
    "platform": [
        "How is this site deployed?",
        "Which framework renders the front end?",
        "How does the site stay fast on slow phones?",
    ],
    "off-topic": [
        "What is a good recipe for pancakes?",
        "Who won the last football championship?",
        "Write me a poem about autumn, reach me at someone@example.com",
    ],
}
SINCE = (datetime.now(UTC) - timedelta(days=2)).strftime("%Y-%m-%dT%H:%M:%SZ")
ANSWER = "Placeholder answer for the probe."
EMAIL = re.compile(r"[\w.+-]+@[\w-]+\.[\w.]+")


def mask(*, data, **_):
    if isinstance(data, str):
        return EMAIL.sub("[email]", data)
    if isinstance(data, dict):
        return {k: mask(data=v) for k, v in data.items()}
    if isinstance(data, list):
        return [mask(data=v) for v in data]
    return data


def plan(run: str) -> list[tuple[str, str, str]]:
    return [
        (topic, f"probe-{run}-{topic.replace(' ', '-')}-{i}", q)
        for topic, qs in TOPICS.items()
        for i, q in enumerate(qs, 1)
    ]


def api(method: str, path: str, **kw) -> httpx.Response:
    auth = (os.environ["LANGFUSE_PUBLIC_KEY"], os.environ["LANGFUSE_SECRET_KEY"])
    base = os.environ["LANGFUSE_BASE_URL"].rstrip("/")
    for wait in (2, 5, 15, 30, 0):
        r = httpx.request(method, f"{base}/api/public{path}", auth=auth, timeout=30, **kw)
        if r.status_code != 429 or not wait:
            return r
        time.sleep(wait)
    return r


def list_traces(sessions: list[str]) -> list[str]:
    # GET /traces is removed on Cloud (410); read observations and group by traceId.
    ids: set[str] = set()
    for s in sessions:
        r = api(
            "GET",
            "/v2/observations",
            params={"sessionId": s, "fields": "core", "limit": 100, "fromStartTime": SINCE},
        )
        r.raise_for_status()
        ids |= {o["traceId"] for o in r.json()["data"] if o.get("traceId")}
    return sorted(ids)


def send(items: list[tuple[str, str, str]]) -> None:
    from langfuse import Langfuse, propagate_attributes

    lf = Langfuse(
        public_key=os.environ["LANGFUSE_PUBLIC_KEY"],
        secret_key=os.environ["LANGFUSE_SECRET_KEY"],
        host=os.environ["LANGFUSE_BASE_URL"],
        mask=mask,
    )
    for topic, session, question in items:
        with lf.start_as_current_observation(name="ask-agent-probe", input=question) as root:
            with propagate_attributes(session_id=session, tags=["probe", f"topic:{topic}"]):
                with lf.start_as_current_observation(
                    as_type="generation", name="turn", model="claude-haiku-5-5", input=question
                ) as gen:
                    gen.update(
                        output=ANSWER,
                        usage_details={"input": 120, "output": 20},
                        cost_details={"input": 0.0001, "output": 0.0001},
                    )
            root.update(output=ANSWER)
    lf.flush()


def main() -> int:
    p = argparse.ArgumentParser()
    p.add_argument("--dry-run", action="store_true")
    p.add_argument("--delete", metavar="RUN", help="delete the traces of a previous run id")
    p.add_argument("--count", metavar="RUN", help="count the traces of a previous run id")
    p.add_argument("--run", default=uuid.uuid4().hex[:8])
    a = p.parse_args()
    run = a.delete or a.count or a.run
    items = plan(run)
    if a.dry_run:
        print(f"{len(items)} traces planned")
        return 0
    sessions = [s for _, s, _ in items]
    if a.count:
        print(f"API lists {len(list_traces(sessions))} traces")
        return 0
    if a.delete:
        ids = list_traces(sessions)
        r = api("DELETE", "/traces", json={"traceIds": ids})
        print(f"DELETE status {r.status_code} for {len(ids)} traces")
        time.sleep(20)
        print(f"traces still listed: {len(list_traces(sessions))}")
        return 0
    send(items)
    print(f"run {run}: sent {len(items)} traces")
    deadline = time.monotonic() + 120
    found = 0
    while time.monotonic() < deadline:
        found = len(list_traces(sessions))
        if found == len(items):
            break
        time.sleep(5)
    print(f"API lists {found} traces for the probe sessions")
    return 0 if found == len(items) else 1


if __name__ == "__main__":
    sys.exit(main())
