import argparse
import logging
import signal
from threading import Event

from .config import Config
from .service import run
from .server import serve


def main() -> None:
    parser = argparse.ArgumentParser(description="SmartCycle mock-only gateway")
    parser.add_argument("--once", action="store_true", help="Run one mock poll and exit")
    parser.add_argument("--serve", action="store_true", help="Start authenticated loopback mock gateway API")
    args = parser.parse_args()
    try:
        config = Config.from_env()
    except ValueError as error:
        parser.error(str(error))
    logging.basicConfig(level=config.log_level,
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    stop = Event()
    signal.signal(signal.SIGINT, lambda *_: stop.set())
    signal.signal(signal.SIGTERM, lambda *_: stop.set())
    if args.serve:
        if args.once: parser.error('--once and --serve cannot be combined')
        serve(config, stop)
    else:
        run(config, once=args.once, stop=stop)


if __name__ == "__main__":
    main()
