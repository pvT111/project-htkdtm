from typing import Any, Dict, Optional

from fastapi import APIRouter, Depends, Query
from supabase import Client

from src.backend.api.dependencies import get_current_user_optional, get_db
from src.backend.api.schemas.recommendation import (
    PriorityMode,
    RecommendationContextRequest,
    SmartRecommendationResponse,
)
from src.backend.api.services import recommendation_service

router = APIRouter(prefix="/api/recommendations", tags=["Smart Recommendations"])


@router.get("/for-you", response_model=SmartRecommendationResponse)
def get_recommendations_for_you(
    session_id: Optional[str] = Query(default=None, min_length=3, max_length=100),
    priority: PriorityMode = Query(default="balanced"),
    limit: int = Query(default=6, ge=1, le=20),
    user: Optional[Dict[str, Any]] = Depends(get_current_user_optional),
    db: Client = Depends(get_db),
):
    """Gợi ý phòng thông minh cá nhân hóa theo lịch sử hành vi, ngữ nghĩa và giá hời."""
    req = RecommendationContextRequest(session_id=session_id, priority=priority, limit=limit)
    user_id = user.get("sub") if user else None
    return recommendation_service.get_smart_recommendations(db=db, request=req, user_id=user_id)


@router.post("", response_model=SmartRecommendationResponse)
def post_smart_recommendations(
    payload: RecommendationContextRequest,
    user: Optional[Dict[str, Any]] = Depends(get_current_user_optional),
    db: Client = Depends(get_db),
):
    """Gợi ý phòng thông minh kết hợp hành vi, ngữ cảnh nhu cầu và pgvector."""
    user_id = user.get("sub") if user else None
    return recommendation_service.get_smart_recommendations(db=db, request=payload, user_id=user_id)
