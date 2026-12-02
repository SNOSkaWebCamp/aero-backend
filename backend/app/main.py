from typing import Annotated

from fastapi import Depends, FastAPI, HTTPException, status
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session
from fastapi.middleware.cors import CORSMiddleware

from app.api.bookings import router as bookings_router
from app.api.equipment import router as equipment_router
app = FastAPI(title="AERO API")
app.include_router(equipment_router)
app.include_router(bookings_router)
from app.api.auth import router as auth_router
from app.core.db import get_db
app.include_router(auth_router)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # Для разработки можно так
    allow_methods=["*"],
    allow_headers=["*"],
)

@app.get("/health", tags=["health"])
def health(db: Annotated[Session, Depends(get_db)]) -> dict[str, str]:
    try:
        db.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="База данных недоступна",
        ) from error
    return {"status": "ok"}
