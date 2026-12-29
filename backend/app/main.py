from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from .api.routes import router
from .core.config import CORS_ORIGINS
from .database.session import init_db
from .scheduler.jobs import start_scheduler

app = FastAPI(title="Commitly API", version="1.0.0",
              description="Personal Git activity analytics platform")
app.add_middleware(CORSMiddleware, allow_origins=CORS_ORIGINS, allow_credentials=True,
                   allow_methods=["*"], allow_headers=["*"])
app.include_router(router, prefix="/api/v1")

@app.on_event("startup")
def on_startup():
    init_db()
    start_scheduler()

@app.get("/health")
def health():
    return {"status": "ok", "service": "commitly"}
