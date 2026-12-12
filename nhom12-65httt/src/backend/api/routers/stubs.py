from fastapi import APIRouter

from src.backend.api.services.natural_search_service import (
    NaturalSearchRequest,
    NaturalSearchResponse,
    parse_natural_search,
)

router = APIRouter(prefix="/api", tags=["Integrations"])


@router.post("/search/natural", response_model=NaturalSearchResponse)
def natural_search(payload: NaturalSearchRequest):
    """Convert a Vietnamese room search into structured listing filters."""
    return parse_natural_search(payload.query)
