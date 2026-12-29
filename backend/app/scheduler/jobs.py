from apscheduler.schedulers.background import BackgroundScheduler
from ..database.session import SessionLocal
from ..services.git_service import sync_all
from ..core.config import SCHEDULER_ENABLED, DEFAULT_SYNC_MINUTES

_scheduler = None

def _job():
    db = SessionLocal()
    try: sync_all(db)
    finally: db.close()

def start_scheduler():
    global _scheduler
    if not SCHEDULER_ENABLED: return None
    _scheduler = BackgroundScheduler(daemon=True)
    _scheduler.add_job(_job, "interval", minutes=DEFAULT_SYNC_MINUTES, id="sync_all", replace_existing=True)
    _scheduler.start()
    return _scheduler

def get_scheduler(): return _scheduler
