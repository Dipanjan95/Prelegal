"""Passwords, session tokens, and a limit on guessing passwords."""

import hashlib
import hmac
import secrets
import time
import unicodedata
from collections.abc import Callable
from threading import Lock, Semaphore

# These settings are one of the options that OWASP recommends for scrypt. Each hash
# takes 16 MB of memory, so only a few are made at the same time.
SCRYPT = {"n": 2**14, "r": 8, "p": 5}
hashing = Semaphore(4)


def hash_password(password: str) -> str:
    """Hashes a password for storage, as its salt and hash."""
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt).hex()}"


def verify_password(password: str, stored: str) -> bool:
    salt, expected = (bytes.fromhex(part) for part in stored.split("$"))
    return hmac.compare_digest(_scrypt(password, salt), expected)


def _scrypt(password: str, salt: bytes) -> bytes:
    # The same password can be typed as different characters on another keyboard.
    data = unicodedata.normalize("NFC", password).encode("utf-8")
    with hashing:
        return hashlib.scrypt(data, salt=salt, **SCRYPT)


def new_token() -> str:
    return secrets.token_urlsafe(32)


def hash_token(token: str) -> str:
    """Hashes a session token. It is random, so it doesn't need a slow hash."""
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


class FailedSignIns:
    """Counts wrong passwords for each email, to slow down guessing."""

    LIMIT = 10
    WINDOW_SECONDS = 15 * 60

    def __init__(self, clock: Callable[[], float] = time.monotonic):
        self._clock = clock
        self._lock = Lock()
        self._times: dict[str, list[float]] = {}

    def try_add(self, email: str) -> bool:
        """
        Counts a password as wrong, unless there were too many already. Returns whether
        it may be checked. This comes before checking it, so that guesses sent at the
        same time all count, and `clear` follows if the password was right.
        """
        with self._lock:
            self._forget_old()
            times = self._times.setdefault(email, [])
            if len(times) >= self.LIMIT:
                return False
            times.append(self._clock())
            return True

    def clear(self, email: str) -> None:
        with self._lock:
            self._times.pop(email, None)

    def _forget_old(self) -> None:
        start = self._clock() - self.WINDOW_SECONDS
        recent = {email: [t for t in times if t > start] for email, times in self._times.items()}
        self._times = {email: times for email, times in recent.items() if times}
