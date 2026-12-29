import os
from dataclasses import dataclass, field
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]
DEFAULT_LLM_MODEL = "openrouter/nvidia/nemotron-3.5-super-vl:free"
DEFAULT_LLM_REASONING = "none"


@dataclass(frozen=True)
class Settings:
    database_path: Path
    static_dir: Path
    documents_dir: Path
    # Without a key, everything except the AI chat works.
    openrouter_api_key: str | None = field(default=None, repr=False)
    llm_model: str = DEFAULT_LLM_MODEL
    # "none", or how much the model should reason: "low", "medium" or "high".
    llm_reasoning: str = DEFAULT_LLM_REASONING

    @classmethod
    def from_env(cls) -> "Settings":
        """Reads the settings, with defaults that suit running from the repo."""
        return cls(
            database_path=Path(
                os.getenv("PRELEGAL_DATABASE_PATH", BACKEND_DIR / "data" / "prelegal.db")
            ),
            static_dir=Path(
                os.getenv("PRELEGAL_STATIC_DIR", BACKEND_DIR.parent / "frontend" / "out")
            ),
            documents_dir=Path(
                os.getenv("PRELEGAL_DOCUMENTS_DIR", BACKEND_DIR.parent / "documents")
            ),
            # Docker Compose passes an empty string for a variable that is not set.
            openrouter_api_key=os.getenv("OPENROUTER_API_KEY") or None,
            llm_model=os.getenv("PRELEGAL_LLM_MODEL") or DEFAULT_LLM_MODEL,
            llm_reasoning=os.getenv("PRELEGAL_LLM_REASONING") or DEFAULT_LLM_REASONING,
        )
