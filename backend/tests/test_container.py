"""Checks a running Prelegal container. Set PRELEGAL_URL to its address to run."""

import os

import httpx2
import pytest

URL = os.getenv("PRELEGAL_URL")

pytestmark = pytest.mark.skipif(not URL, reason="PRELEGAL_URL is not set")


@pytest.mark.parametrize(
    ("path", "content_type", "text"),
    [
        ("/", "text/html", "Sign in"),
        ("/create/", "text/html", "Create an agreement"),
        # The page data that the browser loads when moving between pages.
        ("/create/index.txt", "text/plain", "AgreementCreator"),
        ("/documents/pilot.json", "application/json", "Pilot Period"),
        ("/api/health", "application/json", "ok"),
    ],
)
def test_the_container_serves_the_app(path: str, content_type: str, text: str):
    response = httpx2.get(f"{URL}{path}")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith(content_type)
    assert text in response.text


def test_the_container_has_the_chat():
    # An empty request is rejected before it reaches the AI model.
    assert httpx2.post(f"{URL}/api/chat", json={}).status_code == 422


def test_the_container_serves_the_pdf_fonts():
    response = httpx2.get(f"{URL}/fonts/NotoSans-Regular.ttf")
    assert response.status_code == 200
    assert response.content.startswith(b"\x00\x01\x00\x00")
