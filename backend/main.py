from contextlib import asynccontextmanager
from dotenv import load_dotenv

load_dotenv()

from fastapi import FastAPI
from fastapi.staticfiles import StaticFiles
from pathlib import Path
from fastapi.middleware.cors import CORSMiddleware

from core.config import settings
from core.database import Base, engine
from core.db_compat import ensure_sqlite_compat

# Import models before create_all so SQLAlchemy sees every table.
from auth import models as auth_models  # noqa: F401
from tickets import models as ticket_models  # noqa: F401

from auth.router import router as auth_router
from tickets.router import router as tickets_router
from routers.chat import router as chat_router
from routers.orders import router as orders_router
from analytics import analytics_router
from voice import voice_router
from vision import vision_router
from admin import admin_router
from channels import channels_router
from knowledge import knowledge_router
from handoff import handoff_router


@asynccontextmanager
async def lifespan(app: FastAPI):
    if settings.DATABASE_URL.startswith("sqlite"):
        Base.metadata.create_all(bind=engine)
        ensure_sqlite_compat(engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="2.0.0",
    docs_url="/docs",
    lifespan=lifespan,
)

origins = [
    origin for origin in {
        settings.FRONTEND_URL,
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
        "http://localhost:3002",
        "http://127.0.0.1:3002",
    } if origin
]

app.add_middleware(
    CORSMiddleware,
    allow_origins=origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Include every API router exactly once.
for router in (
    auth_router,
    tickets_router,
    chat_router,
    orders_router,
    analytics_router,
    voice_router,
    vision_router,
    admin_router,
    channels_router,
    knowledge_router,
    handoff_router,
):
    app.include_router(router, prefix="/api")


UPLOAD_DIR = Path(__file__).resolve().parent / "uploads"
UPLOAD_DIR.mkdir(exist_ok=True)
app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")


@app.get("/api/health")
def health():
    return {"status": "ok", "app": settings.APP_NAME, "version": "2.0.0"}
