import os
from dataclasses import dataclass
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[1]


@dataclass(frozen=True)
class Settings:
    database_path: Path
    static_dir: Path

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
        )
