import datetime
import logging
import math
import unicodedata
from collections import defaultdict
from typing import Any, Dict, List, Optional, Set, Tuple

from supabase import Client

from src.backend.api.dependencies import validate_uuid
from src.backend.api.schemas.recommendation import (
    RecommendationContextRequest,
    SmartRecommendationItemDTO,
    SmartRecommendationResponse,
)
from src.backend.api.services.listing_service import FACT_EMBEDDED_SELECT, flatten_fact_row
from src.backend.etl.embedding_service import (
    EMBEDDING_DIMENSIONS,
    GeminiEmbeddingService,
    cosine_similarity,
    parse_pgvector,
)

logger = logging.getLogger(__name__)

UNAVAILABLE_STATUSES = {"da_thue", "het_phong", "het_han", "da_go", "ngung_dang", "ngung"}

ACTION_WEIGHTS = {
    "contact_click": 4.0,
    "wishlist": 3.5,
    "compare": 2.5,
    "view": 1.0,
    "unwishlist": -3.0,
}

PRIORITY_WEIGHTS = {
    "balanced": (0.35, 0.30, 0.25, 0.10),
    "best_value": (0.30, 0.20, 0.40, 0.10),
    "low_risk": (0.30, 0.20, 0.40, 0.10),
    "near_university": (0.45, 0.25, 0.20, 0.10),
    "full_amenities": (0.45, 0.25, 0.20, 0.10),
}

AMENITY_FIELDS = (
    "has_air_conditioner",
    "has_water_heater",
    "has_washing_machine",
    "has_private_bathroom",
    "has_elevator",
    "has_flexible_hours",
    "has_refrigerator",
    "has_kitchen",
    "has_balcony",
    "has_parking",
    "has_security",
    "has_mezzanine",
)


def _fold(text: str) -> str:
    normalized = unicodedata.normalize("NFD", str(text or "").lower())
    folded = "".join(c for c in normalized if unicodedata.category(c) != "Mn").replace("\u0111", "d")
    return " ".join(folded.split())


def _time_decay(created_at: Optional[str], half_life_days: float = 14.0) -> float:
    if not created_at:
        return 1.0
    try:
        dt = datetime.datetime.fromisoformat(str(created_at).replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        age_days = max(0.0, (datetime.datetime.now(datetime.timezone.utc) - dt).total_seconds() / 86400.0)
        return 0.5 ** (age_days / half_life_days)
    except Exception:
        return 1.0


def _weighted_median(pairs: List[Tuple[float, float]]) -> Optional[float]:
    valid = sorted((val, w) for val, w in pairs if val > 0 and w > 0)
    if not valid:
        return None
    total_w = sum(w for _, w in valid)
    acc = 0.0
    for val, w in valid:
        acc += w
        if acc >= total_w * 0.5:
            return val
    return valid[-1][0]


def _normalize_vector(vec: List[float]) -> Optional[List[float]]:
    norm = math.sqrt(sum(v * v for v in vec))
    if norm <= 0.0:
        return None
    return [v / norm for v in vec]


def _blend_vectors(vec_a: Optional[List[float]], vec_b: Optional[List[float]], weight_a: float = 0.6) -> Optional[List[float]]:
    if vec_a and vec_b and len(vec_a) == len(vec_b):
        combined = [a * weight_a + b * (1.0 - weight_a) for a, b in zip(vec_a, vec_b)]
        return _normalize_vector(combined)
    return vec_a or vec_b


def _fetch_active_candidates(db: Client) -> Tuple[List[Dict[str, Any]], Dict[str, Dict[str, Any]], Dict[str, int]]:
    """Load active non-duplicate listings with parsed vectors and report counts."""
    query = (
        db.table("fact_rental_listings")
        .select(FACT_EMBEDDED_SELECT)
        .eq("is_active", True)
        .eq("is_duplicate", False)
    )
    rows: List[Dict[str, Any]] = []
    offset = 0
    batch_size = 1000
    while True:
        batch = query.range(offset, offset + batch_size - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < batch_size:
            break
        offset += batch_size

    by_id: Dict[str, Dict[str, Any]] = {}
    candidates: List[Dict[str, Any]] = []
    for row in rows:
        flat = flatten_fact_row(row, include_detail=True)
        flat["_vector"] = parse_pgvector(row.get("embedding"))
        fid = flat["fact_id"]
        by_id[fid] = flat
        if str(flat.get("room_status") or "").lower() not in UNAVAILABLE_STATUSES:
            candidates.append(flat)

    report_counts: Dict[str, int] = defaultdict(int)
    try:
        reports = (
            db.table("listing_reports")
            .select("fact_id, status")
            .in_("status", ["pending", "reviewed", "resolved"])
            .execute()
            .data
            or []
        )
        for rep in reports:
            if rep.get("fact_id"):
                report_counts[str(rep["fact_id"])] += 1
    except Exception:
        pass

    return candidates, by_id, report_counts


def _load_user_signals(
    db: Client,
    session_id: Optional[str],
    user_id: Optional[str],
) -> Tuple[List[Dict[str, Any]], Set[str], List[Dict[str, Any]]]:
    interactions: List[Dict[str, Any]] = []
    saved_ids: Set[str] = set()
    searches: List[Dict[str, Any]] = []

    if user_id:
        try:
            rows = (
                db.table("fact_user_interactions")
                .select("*")
                .eq("user_id", user_id)
                .order("created_at", desc=True)
                .limit(100)
                .execute()
                .data
                or []
            )
            interactions.extend(rows)
        except Exception:
            pass
        try:
            wl = (
                db.table("user_wishlist")
                .select("fact_id, fact_id_snapshot")
                .eq("user_id", user_id)
                .execute()
                .data
                or []
            )
            for row in wl:
                fid = row.get("fact_id_snapshot") or row.get("fact_id")
                if fid:
                    saved_ids.add(str(fid))
        except Exception:
            pass

    if session_id:
        try:
            sess_rows = (
                db.table("fact_user_interactions")
                .select("*")
                .eq("session_id", session_id)
                .order("created_at", desc=True)
                .limit(100)
                .execute()
                .data
                or []
            )
            seen_keys = {(r.get("interaction_id"), r.get("fact_id"), r.get("action_type"), r.get("created_at")) for r in interactions}
            for r in sess_rows:
                key = (r.get("interaction_id"), r.get("fact_id"), r.get("action_type"), r.get("created_at"))
                if key not in seen_keys:
                    interactions.append(r)
        except Exception:
            pass
        try:
            searches = (
                db.table("search_history")
                .select("*")
                .eq("session_id", session_id)
                .order("created_at", desc=True)
                .limit(15)
                .execute()
                .data
                or []
            )
        except Exception:
            pass

    return interactions, saved_ids, searches


def _build_user_profile(
    request: RecommendationContextRequest,
    interactions: List[Dict[str, Any]],
    saved_ids: Set[str],
    searches: List[Dict[str, Any]],
    by_id: Dict[str, Dict[str, Any]],
) -> Dict[str, Any]:
    fact_scores: Dict[str, float] = defaultdict(float)
    latest_wishlist_state: Dict[str, str] = {}
    viewed_ids: Set[str] = set()

    # Interactions are ordered newest-first; keep newest wishlist/unwishlist decision.
    for row in interactions:
        fid = str(row.get("fact_id_snapshot") or row.get("fact_id") or "")
        if not fid:
            continue
        action = str(row.get("action_type") or "")
        if action in ("wishlist", "unwishlist") and fid not in latest_wishlist_state:
            latest_wishlist_state[fid] = action
        if action in ("view", "compare"):
            viewed_ids.add(fid)
        weight = ACTION_WEIGHTS.get(action, 0.0) * _time_decay(row.get("created_at"))
        fact_scores[fid] += weight

    excluded_ids: Set[str] = set(saved_ids)
    for fid, state in latest_wishlist_state.items():
        if state in ("wishlist", "unwishlist"):
            excluded_ids.add(fid)
    for raw_id in request.exclude_ids:
        try:
            excluded_ids.add(validate_uuid(raw_id, "exclude_ids"))
        except Exception:
            pass

    price_pairs: List[Tuple[float, float]] = []
    area_pairs: List[Tuple[float, float]] = []
    district_weights: Dict[str, float] = defaultdict(float)
    uni_weights: Dict[str, float] = defaultdict(float)
    type_weights: Dict[str, float] = defaultdict(float)
    amenity_weights: Dict[str, float] = defaultdict(float)
    total_pos_weight = 0.0
    pos_vec_sum = [0.0] * EMBEDDING_DIMENSIONS
    neg_vec_sum = [0.0] * EMBEDDING_DIMENSIONS
    has_pos_vec = False
    has_neg_vec = False

    for fid, score in fact_scores.items():
        item = by_id.get(fid)
        if not item:
            continue
        vec = item.get("_vector")
        if score > 0:
            total_pos_weight += score
            if item.get("price"):
                price_pairs.append((float(item["price"]), score))
            if item.get("area"):
                area_pairs.append((float(item["area"]), score))
            if item.get("district"):
                district_weights[_fold(item["district"])] += score
            if item.get("nearest_university"):
                uni_weights[_fold(item["nearest_university"])] += score
            if item.get("type_code"):
                type_weights[item["type_code"]] += score
            for key in AMENITY_FIELDS:
                if item.get(key):
                    amenity_weights[key] += score
            if vec:
                has_pos_vec = True
                for i, v in enumerate(vec):
                    pos_vec_sum[i] += v * score
        elif score < 0 and vec:
            has_neg_vec = True
            mag = abs(score)
            for i, v in enumerate(vec):
                neg_vec_sum[i] += v * mag

    # Incorporate recent search history signals gently.
    search_budgets: List[Tuple[float, float]] = []
    for idx, entry in enumerate(searches):
        pf = entry.get("parsed_filters") or {}
        w = max(0.3, 1.0 - idx * 0.06)
        if pf.get("district"):
            district_weights[_fold(pf["district"])] += 1.2 * w
        if pf.get("property_type"):
            type_weights[str(pf["property_type"])] += 1.0 * w
        if pf.get("max_price"):
            try:
                search_budgets.append((float(pf["max_price"]), w))
            except (TypeError, ValueError):
                pass
        if isinstance(pf.get("amenities"), str):
            for am in pf["amenities"].split(","):
                col = am.strip() if am.strip().startswith("has_") else f"has_{am.strip()}"
                if col in AMENITY_FIELDS:
                    amenity_weights[col] += 0.6 * w
                    total_pos_weight = max(total_pos_weight, 1.0)

    # Explicit context overrides/supplements implicit profile.
    for dist in request.preferred_districts:
        if dist.strip():
            district_weights[_fold(dist)] += 5.0
    if request.target_university and request.target_university.strip():
        uni_weights[_fold(request.target_university)] += 6.0

    target_budget = request.max_budget or _weighted_median(price_pairs) or _weighted_median(search_budgets)
    target_area = request.min_area or (
        sum(a * w for a, w in area_pairs) / sum(w for _, w in area_pairs) if area_pairs else None
    )

    user_vector: Optional[List[float]] = None
    if has_pos_vec:
        if has_neg_vec:
            combined = [p - 0.25 * n for p, n in zip(pos_vec_sum, neg_vec_sum)]
            user_vector = _normalize_vector(combined)
        else:
            user_vector = _normalize_vector(pos_vec_sum)

    amenity_prefs = {
        key: min(1.0, weight / max(total_pos_weight, 1.0))
        for key, weight in amenity_weights.items()
        if weight > 0
    }

    has_behavior = bool(price_pairs or district_weights or type_weights or searches)
    has_explicit_context = bool(
        request.target_university
        or request.preferred_districts
        or request.max_budget
        or request.min_area
        or request.context_note
    )

    return {
        "excluded_ids": excluded_ids,
        "viewed_ids": viewed_ids,
        "target_budget": target_budget,
        "target_area": target_area,
        "district_weights": dict(district_weights),
        "uni_weights": dict(uni_weights),
        "type_weights": dict(type_weights),
        "amenity_prefs": amenity_prefs,
        "user_vector": user_vector,
        "has_personalization": has_behavior or has_explicit_context,
        "has_behavior": has_behavior,
    }


def _score_behavioral_fit(
    item: Dict[str, Any],
    profile: Dict[str, Any],
    request: RecommendationContextRequest,
) -> Tuple[float, List[str]]:
    signals: List[float] = []
    reasons: List[str] = []

    target_budget = profile.get("target_budget")
    price = float(item.get("price") or 0)
    if target_budget and price > 0:
        if request.max_budget:
            if price <= request.max_budget:
                fit = 1.0 - max(0.0, (request.max_budget - price) / max(request.max_budget * 2.5, 1.0)) * 0.25
                signals.append(fit)
                reasons.append(f"Trong ngân sách ≤ {round(request.max_budget / 1_000_000, 1)}tr")
            else:
                over_ratio = (price - request.max_budget) / max(request.max_budget, 1.0)
                signals.append(max(0.0, 1.0 - over_ratio * 2.2))
        else:
            diff_ratio = abs(price - target_budget) / max(target_budget * 0.45, 800_000)
            fit = max(0.0, 1.0 - diff_ratio)
            signals.append(fit)
            if fit >= 0.72:
                reasons.append(f"Hợp ngân sách ~{round(target_budget / 1_000_000, 1)}tr bạn hay xem")

    target_area = profile.get("target_area")
    area = item.get("area")
    if target_area and area is not None:
        if request.min_area:
            signals.append(1.0 if float(area) >= request.min_area else max(0.0, float(area) / request.min_area))
        else:
            signals.append(max(0.0, 1.0 - abs(float(area) - target_area) / max(target_area * 0.5, 6.0)))

    district_weights = profile.get("district_weights") or {}
    item_district = _fold(item.get("district") or "")
    if district_weights:
        max_dw = max(district_weights.values())
        matched_dw = max(
            (w for d, w in district_weights.items() if d and (d in item_district or item_district in d)),
            default=0.0,
        )
        score = matched_dw / max_dw if max_dw > 0 else 0.0
        signals.append(score)
        if score >= 0.6 and item.get("district"):
            reasons.append(f"Thuộc khu vực {item['district']} bạn quan tâm")

    uni_weights = profile.get("uni_weights") or {}
    item_uni = _fold(item.get("nearest_university") or "")
    dist_uni = item.get("distance_to_university_km")
    if uni_weights:
        max_uw = max(uni_weights.values())
        matched_uw = max(
            (w for u, w in uni_weights.items() if u and (u in item_uni or item_uni in u)),
            default=0.0,
        )
        prox = max(0.0, 1.0 - float(dist_uni or 4.0) / 5.0) if matched_uw > 0 else 0.0
        uni_score = (matched_uw / max_uw) * (0.55 + 0.45 * prox) if max_uw > 0 else 0.0
        signals.append(uni_score)
        if matched_uw > 0 and item.get("nearest_university"):
            dist_txt = f" (~{dist_uni} km)" if dist_uni is not None else ""
            reasons.append(f"Gần {item['nearest_university']}{dist_txt}")
    elif request.priority == "near_university" and dist_uni is not None:
        prox = max(0.0, 1.0 - float(dist_uni) / 5.0)
        signals.append(prox)
        if prox >= 0.65 and item.get("nearest_university"):
            reasons.append(f"Gần {item['nearest_university']} (~{dist_uni} km)")

    type_weights = profile.get("type_weights") or {}
    if type_weights:
        max_tw = max(type_weights.values())
        tw = type_weights.get(item.get("type_code") or "", 0.0)
        signals.append(tw / max_tw if max_tw > 0 else 0.0)

    amenity_prefs = profile.get("amenity_prefs") or {}
    if amenity_prefs:
        total_ap = sum(amenity_prefs.values())
        matched_ap = sum(w for k, w in amenity_prefs.items() if item.get(k))
        signals.append(matched_ap / total_ap if total_ap > 0 else 0.0)
    elif request.priority == "full_amenities":
        count_am = sum(1 for k in AMENITY_FIELDS if item.get(k))
        am_score = min(1.0, count_am / 6.0)
        signals.append(am_score)
        if count_am >= 4:
            reasons.append(f"Đầy đủ {count_am} tiện nghi thiết yếu")

    if not signals:
        return 0.5, reasons
    return sum(signals) / len(signals), reasons


def _score_value_and_trust(
    item: Dict[str, Any],
    priority: str,
    report_count: int,
) -> Tuple[float, List[str]]:
    reasons: List[str] = []
    price_diff = float(item.get("price_diff_rate") or 0.0)
    # price_diff_rate = -15 means 15% cheaper than district average.
    deal_score = max(0.0, min(1.0, 0.5 - price_diff / 40.0))

    completeness = min(1.0, float(item.get("completeness_score") or 0.0) / 100.0)
    trust = min(1.0, float(item.get("landlord_trust_score") or 5.0) / 10.0)
    verified = 1.0 if item.get("is_verified_seller") else 0.0
    risk = min(100.0, float(item.get("risk_score") or 0.0))
    safety = max(0.0, 1.0 - risk / 100.0)
    report_penalty = min(0.45, report_count * 0.2)

    if priority == "best_value":
        score = max(0.0, deal_score * 0.55 + safety * 0.25 + completeness * 0.20 - report_penalty)
    elif priority == "low_risk":
        score = max(0.0, safety * 0.45 + trust * 0.25 + completeness * 0.20 + verified * 0.10 - report_penalty)
    else:
        score = max(0.0, deal_score * 0.30 + safety * 0.30 + completeness * 0.22 + trust * 0.13 + verified * 0.05 - report_penalty)

    if price_diff <= -5.0 and item.get("district"):
        reasons.append(f"Rẻ hơn {round(abs(price_diff))}% mặt bằng {item['district']}")
    if risk <= 15.0 and completeness >= 75.0 and report_count == 0:
        reasons.append("Thông tin đầy đủ · Rủi ro thấp")
    elif verified > 0 and trust >= 8.0 and report_count == 0:
        reasons.append("Người đăng uy tín đã xác thực")

    return score, reasons


def _score_text_context(item: Dict[str, Any], context_note: str) -> float:
    tokens = [t for t in _fold(context_note).split() if len(t) > 1]
    if not tokens:
        return 0.0
    haystack = _fold(
        f"{item.get('title', '')} {item.get('description', '')} {item.get('district', '')} "
        f"{item.get('ward', '')} {item.get('nearest_university', '')}"
    )
    matched = sum(1 for tok in tokens if tok in haystack)
    return matched / len(tokens)


def _apply_diversity(scored_items: List[Dict[str, Any]], limit: int) -> List[Dict[str, Any]]:
    selected: List[Dict[str, Any]] = []
    poster_counts: Dict[str, int] = defaultdict(int)
    bucket_counts: Dict[Tuple[str, int], int] = defaultdict(int)
    selected_ids: Set[str] = set()

    for item in scored_items:
        poster = _fold(item.get("poster_name") or "unknown")
        bucket = (_fold(item.get("district") or ""), int(float(item.get("price") or 0) // 500_000))
        if poster_counts[poster] >= 2 or bucket_counts[bucket] >= 2:
            continue
        selected.append(item)
        selected_ids.add(item["fact_id"])
        poster_counts[poster] += 1
        bucket_counts[bucket] += 1
        if len(selected) >= limit:
            return selected

    for item in scored_items:
        if item["fact_id"] not in selected_ids:
            selected.append(item)
            if len(selected) >= limit:
                break
    return selected


def get_smart_recommendations(
    db: Client,
    request: RecommendationContextRequest,
    user_id: Optional[str] = None,
    query_vector_override: Optional[List[float]] = None,
) -> SmartRecommendationResponse:
    """Proactive hybrid smart recommendations using behavior, pgvector, deal/trust, and diversity."""
    candidates, by_id, report_counts = _fetch_active_candidates(db)
    interactions, saved_ids, searches = _load_user_signals(db, request.session_id, user_id)
    profile = _build_user_profile(request, interactions, saved_ids, searches, by_id)

    excluded_ids = profile["excluded_ids"]
    viewed_ids = profile["viewed_ids"]
    pool = [item for item in candidates if item["fact_id"] not in excluded_ids]
    if not pool:
        pool = list(candidates)

    context_vector: Optional[List[float]] = None
    if query_vector_override is not None:
        context_vector = query_vector_override
    elif request.context_note and request.context_note.strip():
        context_vector = GeminiEmbeddingService().embed_query(request.context_note.strip())

    query_vector = _blend_vectors(context_vector, profile.get("user_vector"), weight_a=0.6)

    rpc_similarity: Dict[str, float] = {}
    if query_vector:
        try:
            rpc_rows = (
                db.rpc(
                    "match_listings",
                    {"query_embedding": query_vector, "match_threshold": 0.05, "match_count": 100},
                )
                .execute()
                .data
                or []
            )
            for row in rpc_rows:
                if row.get("fact_id") and row.get("similarity") is not None:
                    rpc_similarity[str(row["fact_id"])] = max(0.0, min(1.0, float(row["similarity"])))
        except Exception as exc:
            logger.debug("RPC match_listings không khả dụng, dùng cosine cục bộ: %s", exc)

    has_item_vectors = any(item.get("_vector") is not None for item in pool)
    vector_enabled = bool(query_vector and (rpc_similarity or has_item_vectors))

    w_behav, w_sem, w_val, w_unseen = PRIORITY_WEIGHTS.get(request.priority, PRIORITY_WEIGHTS["balanced"])
    has_text_ctx = bool(request.context_note and request.context_note.strip())
    if not vector_enabled and not has_text_ctx:
        if profile["has_personalization"]:
            w_behav += w_sem * 0.7
            w_val += w_sem * 0.3
        else:
            w_val += w_sem * 0.75
            w_unseen += w_sem * 0.25
        w_sem = 0.0

    scored: List[Dict[str, Any]] = []
    for item in pool:
        fid = item["fact_id"]
        behav_score, behav_reasons = _score_behavioral_fit(item, profile, request)
        val_score, val_reasons = _score_value_and_trust(item, request.priority, report_counts.get(fid, 0))

        sem_score = 0.0
        sem_reason: Optional[str] = None
        if vector_enabled and query_vector:
            if fid in rpc_similarity:
                sem_score = rpc_similarity[fid]
            elif item.get("_vector") is not None:
                sem_score = max(0.0, cosine_similarity(query_vector, item["_vector"]))
            if sem_score >= 0.55:
                sem_reason = (
                    "Khớp ngữ nghĩa mô tả nhu cầu của bạn"
                    if request.context_note
                    else "Tương đồng mô tả với các phòng bạn quan tâm"
                )
        elif has_text_ctx:
            sem_score = _score_text_context(item, request.context_note or "")
            if sem_score >= 0.45:
                sem_reason = "Khớp từ khóa mô tả nhu cầu của bạn"

        is_unseen = fid not in viewed_ids
        pop_norm = min(1.0, (int(item.get("view_count") or 0) + int(item.get("wishlist_count") or 0) * 3) / 40.0)
        unseen_score = (0.75 if is_unseen else 0.15) + 0.25 * pop_norm

        total = (behav_score * w_behav + sem_score * w_sem + val_score * w_val + unseen_score * w_unseen) * 100.0
        smart_score = round(min(100.0, max(0.0, total)), 1)

        reasons: List[str] = []
        for r in [*behav_reasons, *([sem_reason] if sem_reason else []), *val_reasons]:
            if r and r not in reasons:
                reasons.append(r)
        if profile["has_behavior"] and is_unseen and len(reasons) < 3:
            reasons.append("Phòng mới bạn chưa từng xem")
        if not reasons:
            reasons.append("Phù hợp mức độ tin cậy & giá thị trường")

        match_source = (
            "hybrid_vector"
            if vector_enabled
            else "behavior_profile"
            if profile["has_behavior"]
            else "context_cold_start"
            if profile["has_personalization"]
            else "value_trust"
        )

        enriched = {
            **item,
            "matching_score": smart_score,
            "smart_score": smart_score,
            "reasons": reasons[:3],
            "match_source": match_source,
        }
        enriched.pop("_vector", None)
        scored.append(enriched)

    scored.sort(key=lambda x: (x["smart_score"], x.get("completeness_score") or 0, x.get("created_at") or ""), reverse=True)
    diverse = _apply_diversity(scored, request.limit)

    strategy = (
        "hybrid_behavior_vector"
        if vector_enabled and profile["has_behavior"]
        else "vector_context"
        if vector_enabled
        else "behavior_profile"
        if profile["has_behavior"]
        else "context_profile"
        if profile["has_personalization"]
        else "cold_start_value_trust"
    )

    profile_summary = {
        "target_budget": round(profile["target_budget"]) if profile.get("target_budget") else None,
        "preferred_districts": [k for k, _ in sorted(profile["district_weights"].items(), key=lambda x: x[1], reverse=True)[:3]],
        "priority": request.priority,
        "interactions_used": len(interactions),
        "searches_used": len(searches),
    }

    return SmartRecommendationResponse(
        items=[SmartRecommendationItemDTO(**item) for item in diverse],
        strategy=strategy,
        profile_summary=profile_summary,
        has_personalization=profile["has_personalization"],
        vector_enabled=vector_enabled,
    )
