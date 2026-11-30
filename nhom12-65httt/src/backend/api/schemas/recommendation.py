from typing import Any, Dict, List, Literal, Optional
from pydantic import BaseModel, Field

from src.backend.api.schemas.listing import ListingCardDTO


PriorityMode = Literal[
    "balanced",
    "best_value",
    "low_risk",
    "near_university",
    "full_amenities",
]


class RecommendationContextRequest(BaseModel):
    session_id: Optional[str] = Field(default=None, min_length=3, max_length=100)
    target_university: Optional[str] = Field(default=None, max_length=150)
    preferred_districts: List[str] = Field(default_factory=list)
    max_budget: Optional[float] = Field(default=None, ge=0)
    min_area: Optional[float] = Field(default=None, ge=0)
    priority: PriorityMode = "balanced"
    context_note: Optional[str] = Field(default=None, max_length=400)
    exclude_ids: List[str] = Field(default_factory=list)
    limit: int = Field(default=6, ge=1, le=20)


class SmartRecommendationItemDTO(ListingCardDTO):
    smart_score: float = 0.0
    reasons: List[str] = Field(default_factory=list)
    match_source: str = "value_trust"


class SmartRecommendationResponse(BaseModel):
    items: List[SmartRecommendationItemDTO]
    strategy: str
    profile_summary: Dict[str, Any] = Field(default_factory=dict)
    has_personalization: bool = False
    vector_enabled: bool = False
