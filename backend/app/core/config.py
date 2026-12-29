import os
from pathlib import Path

BACKEND_DIR = Path(__file__).resolve().parents[2]
DATA_DIR = Path(os.environ.get("COMMITLY_DATA_DIR", BACKEND_DIR / "data")).resolve()
DATA_DIR.mkdir(parents=True, exist_ok=True)
CLONES_DIR = DATA_DIR / "clones"; CLONES_DIR.mkdir(exist_ok=True)
SECRETS_DIR = DATA_DIR / "secrets"; SECRETS_DIR.mkdir(exist_ok=True)
KNOWN_HOSTS = DATA_DIR / "known_hosts"
DATABASE_URL = os.environ.get("DATABASE_URL", f"sqlite:///{DATA_DIR/'commitly.db'}")
CORS_ORIGINS = [o.strip() for o in os.environ.get("COMMITLY_CORS_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173").split(",") if o.strip()]
MASTER_KEY_ENV = os.environ.get("COMMITLY_MASTER_KEY")
SCHEDULER_ENABLED = os.environ.get("COMMITLY_SCHEDULER", "1") not in ("0", "false", "no")
DEFAULT_SYNC_MINUTES = int(os.environ.get("COMMITLY_SYNC_INTERVAL_MINUTES", "60"))
