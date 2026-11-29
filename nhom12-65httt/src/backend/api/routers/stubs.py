from typing import Any, Dict

from fastapi import APIRouter, HTTPException, status

from src.backend.api.services.natural_search_service import (
    NaturalSearchRequest,
    NaturalSearchResponse,
    parse_natural_search,
)

router = APIRouter(prefix="/api", tags=["Integrations"])


@router.post("/recommendations")
def recommendations_placeholder(payload: Dict[str, Any]):
    """Recommendation endpoint retained until vector recommendation is configured."""
    raise HTTPException(
        status_code=status.HTTP_501_NOT_IMPLEMENTED,
        detail="Vector recommendations are not configured.",
    )


@router.post("/search/natural", response_model=NaturalSearchResponse)
def natural_search(payload: NaturalSearchRequest):
    """Convert a Vietnamese room search into structured listing filters."""
    return parse_natural_search(payload.query)
