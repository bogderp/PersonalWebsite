from dataclasses import dataclass

from app.config import ChatSettings
from app.copy import ChatCopy, load_copy
from app.knowledge import Knowledge, KnowledgeStore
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
    knowledge_store: KnowledgeStore
    model: ModelClient | None
    limits: Limits
    ledger: Ledger
    stream_gate: StreamGate
    secret: bytes
    recorder: Recorder
    mailer: Mailer | None

    @property
    def knowledge(self) -> Knowledge | None:
        return self.knowledge_store.get()

    @knowledge.setter
    def knowledge(self, value: Knowledge | None) -> None:
        self.knowledge_store.override(value)


def build_deps(
    settings: ChatSettings, model: ModelClient | None = None, mailer: Mailer | None = None
) -> Deps:
    store = Store(settings.data_dir / "chat.sqlite3")
    store.init()
    if model is None and settings.anthropic_api_key:
        model = AnthropicClient(settings)
    if mailer is None and settings.smtp_configured:
        mailer = SmtpMailer(settings)
    return Deps(
        settings=settings,
        store=store,
        copy=load_copy(settings.content_dir),
        knowledge_store=KnowledgeStore(settings),
        model=model,
        limits=Limits(store, settings),
        ledger=Ledger(store, settings),
        stream_gate=StreamGate(settings),
        secret=load_secret(store, settings),
        recorder=build_recorder(settings, store),
        mailer=mailer,
    )
