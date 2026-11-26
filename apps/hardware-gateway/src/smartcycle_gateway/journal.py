"""Exclusive process lease: one gateway owns a journal/transport at a time."""
import os

class JournalLease:

    def __init__(self, path):
        self.file = None
        if path == ':memory:':
            return
        handle = open(path + '-lock', 'a+b')
        try:
            if os.fstat(handle.fileno()).st_size == 0:
                handle.write(b'0')
                handle.flush()
            handle.seek(0)
            if os.name == 'nt':
                import msvcrt
                msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                import fcntl
                fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
            self.file = handle
        except OSError:
            handle.close()
            raise RuntimeError('Another gateway owns this journal; concurrent processes are prohibited') from None

    def close(self):
        if self.file is not None:
            self.file.close()
            self.file = None
