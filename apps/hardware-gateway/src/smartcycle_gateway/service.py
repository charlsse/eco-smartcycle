import logging
from threading import Event

from .config import Config
from .transport import MockTransport, Transport

logger = logging.getLogger(__name__)


def run(config: Config, *, once: bool = False, stop: Event | None = None,
        transport: Transport | None = None) -> None:
    stopped = stop if stop is not None else Event()
    adapter = transport if transport is not None else MockTransport()
    try:
        adapter.open()
        logger.info("Gateway started: mock-only; no hardware connected")
        while not stopped.is_set():
            adapter.poll()
            if once:
                break
            stopped.wait(config.poll_seconds)
    finally:
        adapter.close()
        logger.info("Gateway stopped")
