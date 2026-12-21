import mimetypes
from contextlib import asynccontextmanager
from pathlib import Path

from apscheduler.schedulers.background import BackgroundScheduler
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.api import admin, auth, bookings, equipment, images
from app.api.categories import router as categories_router
from app.core.config import settings
from app.core.db import SessionLocal
from app.kafka import close_booking_producer
from app.services.booking_service import expire_stale_bookings
from app.services.email_auth import cleanup_auth_records


def run_expire_stale_bookings() -> None:
    with SessionLocal() as db:
        expire_stale_bookings(db)


def run_cleanup_auth_records() -> None:
    with SessionLocal() as db:
        cleanup_auth_records(db)


@asynccontextmanager
async def lifespan(_: FastAPI):
    scheduler = BackgroundScheduler()
    scheduler.add_job(run_expire_stale_bookings, "interval", minutes=5)
    scheduler.add_job(run_cleanup_auth_records, "interval", minutes=5)
    scheduler.start()
    try:
        yield
    finally:
        scheduler.shutdown()
        close_booking_producer()


app = FastAPI(title="Equipment Rental Marketplace API", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:3000",
        "http://127.0.0.1:3000",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

upload_path = Path(settings.upload_dir)
upload_path.mkdir(parents=True, exist_ok=True)
mimetypes.add_type("image/webp", ".webp")
app.mount("/uploads", StaticFiles(directory=upload_path), name="uploads")

app.include_router(auth.router)
app.include_router(equipment.router)
app.include_router(equipment.owner_router)
app.include_router(images.router)
app.include_router(bookings.router)
app.include_router(bookings.owner_router)
app.include_router(categories_router)
app.include_router(admin.router)

@app.get("/health")
def health():
    return {"status": "ok"}
