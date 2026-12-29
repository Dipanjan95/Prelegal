import pytest

from app import security
from app.security import FailedSignIns, hash_password, verify_password


@pytest.mark.parametrize("n", [2, 2**14])
def test_only_the_right_password_is_accepted(monkeypatch: pytest.MonkeyPatch, n: int):
    monkeypatch.setitem(security.SCRYPT, "n", n)
    stored = hash_password("correct horse")
    assert "correct" not in stored
    assert verify_password("correct horse", stored)
    assert not verify_password("Correct horse", stored)


def test_the_real_settings_are_strong():
    # The tests replace n, so this reads the source.
    source = security.__loader__.get_source("app.security")
    assert 'SCRYPT = {"n": 2**14, "r": 8, "p": 5}' in source


def test_the_same_password_has_a_different_hash_each_time():
    assert hash_password("password 1") != hash_password("password 1")


def test_accents_can_be_typed_in_different_ways():
    assert verify_password("Zoe\u0308 1234", hash_password("Zo\u00eb 1234"))


def test_guessing_is_blocked_for_a_while():
    now = 1000.0
    failed = FailedSignIns(clock=lambda: now)
    for _ in range(FailedSignIns.LIMIT):
        assert not failed.is_blocked("ada@example.com")
        failed.add("ada@example.com")
    assert failed.is_blocked("ada@example.com")
    assert not failed.is_blocked("bob@example.com")

    now += FailedSignIns.WINDOW_SECONDS
    assert not failed.is_blocked("ada@example.com")


def test_signing_in_forgets_the_failures():
    failed = FailedSignIns()
    for _ in range(FailedSignIns.LIMIT):
        failed.add("ada@example.com")
    failed.clear("ada@example.com")
    assert not failed.is_blocked("ada@example.com")
