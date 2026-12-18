from dataclasses import dataclass

from app.config import ChatSettings
from app.copy import ChatCopy, load_copy
from app.knowledge import ExportInvalid, ExportMissing, Knowledge, load_knowledge
from app.ledger import Ledger
from app.limits import Limits, StreamGate
from app.mailer import Mailer, SmtpMailer
from app.model import AnthropicClient, ModelClient
from app.recorder import Recorder
from app.store import Store
from app.tracking import build_recorder
from app.visitor import load_secret


@dataclass
class Deps:
    settings: ChatSettings
    store: Store
    copy: ChatCopy
    knowledge: Knowledge | None
    model: ModelClient | None
    limits: Limits
    ledger: Ledger
    stream_gate: StreamGate
    secret: bytes
    recorder: Recorder
    mailer: Mailer | None


def build_deps(
    settings: ChatSettings, model: ModelClient | None = None, mailer: Mailer | None = None
) -> Deps:
    store = Store(settings.data_dir / "chat.sqlite3")
    store.init()
    try:
        knowledge = load_knowledge(settings)
    except ExportMissing, ExportInvalid:
        knowledge = None
    if model is None and settings.anthropic_api_key:
        model = AnthropicClient(settings)
    if mailer is None and settings.smtp_configured:
        mailer = SmtpMailer(settings)
    return Deps(
        settings=settings,
        store=store,
        # The image copies content/<set>/ to /app/content/, so the copy sits beside knowledge/.
        copy=load_copy(settings.chat_knowledge_dir.parent),
        knowledge=knowledge,
        model=model,
        limits=Limits(store, settings),
        ledger=Ledger(store, settings),
        stream_gate=StreamGate(settings),
        secret=load_secret(store, settings),
        recorder=build_recorder(settings, store),
        mailer=mailer,
    )
