"""Where the database lives.

Resolution order (first match wins):
  1. `--db PATH` passed to the app:  uv run streamlit run app.py -- --db data/demo.db
  2. DYNASTY_DB environment variable
  3. `db_path = "..."` in local_settings.toml at the project root (git-ignored, per machine)
  4. data/dynasty.db inside the project
"""

from __future__ import annotations

import os
import sys
import tomllib
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[2]
DEFAULT_DB = PROJECT_ROOT / "data" / "dynasty.db"
LOCAL_SETTINGS = PROJECT_ROOT / "local_settings.toml"


def db_path() -> Path:
    argv = sys.argv
    if "--db" in argv:
        i = argv.index("--db")
        if i + 1 < len(argv):
            return _resolve(argv[i + 1])
    if env := os.environ.get("DYNASTY_DB"):
        return _resolve(env)
    if LOCAL_SETTINGS.exists():
        with LOCAL_SETTINGS.open("rb") as f:
            settings = tomllib.load(f)
        if settings.get("db_path"):
            return _resolve(settings["db_path"])
    return DEFAULT_DB


def _resolve(raw: str) -> Path:
    p = Path(raw).expanduser()
    return p if p.is_absolute() else PROJECT_ROOT / p
