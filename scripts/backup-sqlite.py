"""Create and verify a consistent SQLite backup. Never overwrites a destination.

For a coherent multi-service recovery set, pause admissions and stop all writers first.
This tool does not change services, remove data, or checkpoint/truncate a live journal.
"""
import argparse
from pathlib import Path
import sqlite3
from contextlib import closing


def backup(source: Path, destination: Path):
    source = source.resolve(strict=True)
    destination = destination.resolve()
    if source == destination:
        raise ValueError('Source and destination must differ')
    with destination.open('xb'):
        pass
    try:
        with closing(sqlite3.connect(source.as_uri() + '?mode=ro', uri=True)) as src:
            with closing(sqlite3.connect(destination)) as dst:
                src.backup(dst)
                if dst.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                    raise RuntimeError('Backup integrity check failed; retain for investigation')
    except Exception:
        # Retain incomplete artifacts; never silently claim success or delete data.
        raise


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('source', type=Path)
    parser.add_argument('destination', type=Path)
    args = parser.parse_args()
    backup(args.source, args.destination)
    print('Backup created and integrity verified. Source unchanged.')
