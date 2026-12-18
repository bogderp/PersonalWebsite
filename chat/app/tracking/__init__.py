from app.config import ChatSettings
from app.recorder import NullRecorder, Recorder
from app.store import Store


def build_recorder(settings: ChatSettings, store: Store) -> Recorder:
    # Task 15 replaces this with the SQLite and Langfuse recorder.
    return NullRecorder()
