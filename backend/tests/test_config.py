import pytest

from app.config import DEFAULT_LLM_MODEL, Settings


def test_the_ai_settings_come_from_the_environment(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("OPENROUTER_API_KEY", "a-key")
    monkeypatch.setenv("PRELEGAL_LLM_MODEL", "openrouter/another/model")
    monkeypatch.setenv("PRELEGAL_LLM_REASONING", "low")
    settings = Settings.from_env()
    assert settings.openrouter_api_key == "a-key"
    assert settings.llm_model == "openrouter/another/model"
    assert settings.llm_reasoning == "low"
    assert "a-key" not in repr(settings)


def test_empty_ai_settings_use_the_defaults(monkeypatch: pytest.MonkeyPatch):
    for name in ("OPENROUTER_API_KEY", "PRELEGAL_LLM_MODEL", "PRELEGAL_LLM_REASONING"):
        monkeypatch.setenv(name, "")
    settings = Settings.from_env()
    assert settings.openrouter_api_key is None
    assert settings.llm_model == DEFAULT_LLM_MODEL
    assert settings.llm_reasoning == "none"
