from typing import Any, Dict, List, Optional
from fastapi import HTTPException, status
from supabase import Client

from src.backend.api.dependencies import validate_uuid
from src.backend.api.schemas.interaction import (
    InteractionCreate,
    InteractionResponse,
    SearchHistoryCreate,
    SearchHistoryDTO,
)
from src.backend.api.schemas.listing import ListingCardDTO
from src.backend.api.services.listing_service import FACT_EMBEDDED_SELECT, flatten_fact_row


def record_interaction(
    db: Client,
    payload: InteractionCreate,
    user_id: Optional[str] = None,
) -> InteractionResponse:
    """Ghi nhận hành vi người dùng thật vào fact_user_interactions và cập nhật bộ đếm."""
    clean_fact_id = validate_uuid(payload.fact_id, "fact_id")
    fact_res = (
        db.table("fact_rental_listings")
        .select("view_count, wishlist_count")
        .eq("fact_id", clean_fact_id)
        .limit(1)
        .execute()
    )
    if not fact_res.data and payload.action_type != "unwishlist":
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Không tìm thấy phòng trọ.")

    if payload.action_type == "wishlist" and user_id:
        try:
            db.table("user_wishlist").insert({
                "user_id": user_id,
                "fact_id": clean_fact_id,
                "fact_id_snapshot": clean_fact_id,
                "listing_snapshot": payload.metadata.get("listing_snapshot"),
            }).execute()
        except Exception:
            existing = (
                db.table("user_wishlist")
                .select("fact_id_snapshot")
                .eq("user_id", user_id)
                .eq("fact_id_snapshot", clean_fact_id)
                .limit(1)
                .execute()
                .data
                or []
            )
            if existing:
                return InteractionResponse(fact_id=clean_fact_id, action_type=payload.action_type)
            raise

    if payload.action_type == "unwishlist" and user_id:
        removed = (
            db.table("user_wishlist")
            .delete()
            .eq("user_id", user_id)
            .eq("fact_id_snapshot", clean_fact_id)
            .select("fact_id_snapshot")
            .execute()
            .data
            or []
        )
        if not removed:
            return InteractionResponse(fact_id=clean_fact_id, action_type=payload.action_type)

    row: Dict[str, Any] = {
        "session_id": payload.session_id,
        "fact_id": clean_fact_id if fact_res.data else None,
        "fact_id_snapshot": clean_fact_id,
        "action_type": payload.action_type,
        "metadata": payload.metadata,
    }
    if user_id:
        row["user_id"] = user_id

    db.table("fact_user_interactions").insert(row).execute()

    if payload.action_type in ("view", "wishlist", "unwishlist") and fact_res.data:
        cur = fact_res.data[0]
        updates: Dict[str, int] = {}
        if payload.action_type == "view":
            updates["view_count"] = int(cur.get("view_count") or 0) + 1
        elif payload.action_type == "wishlist":
            updates["wishlist_count"] = int(cur.get("wishlist_count") or 0) + 1
        elif payload.action_type == "unwishlist":
            updates["wishlist_count"] = max(0, int(cur.get("wishlist_count") or 0) - 1)
        db.table("fact_rental_listings").update(updates).eq("fact_id", clean_fact_id).execute()

    return InteractionResponse(fact_id=clean_fact_id, action_type=payload.action_type)


def get_wishlist(db: Client, session_id: str, user_id: str) -> List[ListingCardDTO]:
    """Lấy danh sách phòng đang nằm trong Wishlist của session_id."""
    rows = (
        db.table("user_wishlist")
        .select("fact_id, fact_id_snapshot, listing_snapshot, created_at")
        .eq("user_id", user_id)
        .order("created_at", desc=True)
        .execute()
        .data
        or []
    )
    active_ids = [str(entry.get("fact_id_snapshot") or entry.get("fact_id")) for entry in rows]
    if not active_ids:
        return []

    facts = (
        db.table("fact_rental_listings")
        .select(FACT_EMBEDDED_SELECT)
        .in_("fact_id", active_ids)
        .execute()
        .data
        or []
    )
    by_id = {str(row["fact_id"]): ListingCardDTO(**flatten_fact_row(row)) for row in facts}
    snapshot_by_id = {
        str(entry.get("fact_id_snapshot") or entry.get("fact_id")): entry.get("listing_snapshot")
        for entry in rows
    }
    for fact_id in active_ids:
        if fact_id not in by_id:
            snapshot = snapshot_by_id.get(fact_id) or {}
            by_id[fact_id] = ListingCardDTO(**{
                **snapshot,
                "fact_id": fact_id,
                "source": snapshot.get("source", ""),
                "external_id": snapshot.get("external_id", ""),
                "title": snapshot.get("title") or "Tin đăng không còn tồn tại",
                "price": snapshot.get("price") or 0,
                "is_active": False,
                "room_status": "da_go",
            })
    return [by_id[fact_id] for fact_id in active_ids]


def save_search_history(
    db: Client,
    payload: SearchHistoryCreate,
    user_id: Optional[str] = None,
) -> SearchHistoryDTO:
    """Lưu lịch sử tìm kiếm của người dùng."""
    row: Dict[str, Any] = {
        "session_id": payload.session_id,
        "raw_query": payload.raw_query,
        "parsed_filters": payload.parsed_filters,
        "results_count": payload.results_count,
    }
    if user_id:
        row["user_id"] = user_id

    res = db.table("search_history").insert(row).execute()
    created = res.data[0]
    return SearchHistoryDTO(
        search_id=created["search_id"],
        session_id=created["session_id"],
        raw_query=created.get("raw_query"),
        parsed_filters=created.get("parsed_filters") or {},
        results_count=int(created.get("results_count") or 0),
        created_at=str(created.get("created_at")) if created.get("created_at") else None,
    )


def get_search_history(db: Client, session_id: str, limit: int = 15) -> List[SearchHistoryDTO]:
    """Lấy lịch sử tìm kiếm gần nhất theo session_id."""
    rows = (
        db.table("search_history")
        .select("*")
        .eq("session_id", session_id)
        .order("created_at", desc=True)
        .limit(limit)
        .execute()
        .data
        or []
    )
    return [
        SearchHistoryDTO(
            search_id=r["search_id"],
            session_id=r["session_id"],
            raw_query=r.get("raw_query"),
            parsed_filters=r.get("parsed_filters") or {},
            results_count=int(r.get("results_count") or 0),
            created_at=str(r.get("created_at")) if r.get("created_at") else None,
        )
        for r in rows
    ]


def delete_search_history(db: Client, session_id: str, search_id: int) -> Dict[str, Any]:
    result = (
        db.table("search_history")
        .delete()
        .eq("search_id", search_id)
        .eq("session_id", session_id)
        .execute()
    )
    return {"status": "ok", "search_id": search_id, "deleted": bool(result.data)}
