"""Legacy admin router placeholder.

The real admin router is backend/admin.py and is imported in main.py.
This file used to contain unfinished sample code that referenced undefined
names. Keeping this harmless placeholder prevents accidental import failures.
"""
from fastapi import APIRouter

router = APIRouter(prefix="/legacy-admin", tags=["legacy-admin"])


@router.get("/disabled")
def disabled():
    return {"message": "Legacy admin router is disabled. Use /api/admin endpoints."}
