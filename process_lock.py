"""Small cross-platform file lock for the local engine and native host."""
import os
import time


def acquire(file, timeout=0):
    if os.name == 'nt':
        import msvcrt
        file.seek(0, os.SEEK_END)
        if file.tell() == 0:
            file.write(b'\0')
            file.flush()
    else:
        import fcntl
    deadline = time.monotonic() + timeout
    while True:
        try:
            if os.name == 'nt':
                file.seek(0)
                msvcrt.locking(file.fileno(), msvcrt.LK_NBLCK, 1)
            else:
                fcntl.flock(file, fcntl.LOCK_EX | fcntl.LOCK_NB)
            return True
        except OSError:
            if time.monotonic() >= deadline:
                return False
            time.sleep(.2)
