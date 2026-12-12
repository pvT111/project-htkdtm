import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import MagicMock

if "supabase" not in sys.modules:
    _supabase_stub = ModuleType("supabase")
    _supabase_stub.Client = object
    _supabase_stub.create_client = MagicMock()
    sys.modules["supabase"] = _supabase_stub

from fastapi.testclient import TestClient

from src.backend.api.dependencies import get_db
from src.backend.api.main import app
from src.backend.api.schemas.recommendation import RecommendationContextRequest
from src.backend.api.services import recommendation_service


def _make_listing(
    fact_id: str,
    title: str,
    price: float,
    district: str,
    *,
    area: float = 25.0,
    price_diff_rate: float = 0.0,
    completeness_score: float = 80.0,
    risk_score: float = 5.0,
    landlord_trust_score: float = 8.0,
    is_verified_seller: bool = True,
    nearest_university: str = "Đại học Quốc gia Hà Nội",
    distance_to_university_km: float = 1.2,
    type_code: str = "phong_tro",
    type_name: str = "Phòng trọ / Nhà trọ",
    poster_name: str = "Anh Minh",
    has_air_conditioner: bool = True,
    has_water_heater: bool = True,
    has_private_bathroom: bool = True,
    has_washing_machine: bool = False,
    has_elevator: bool = False,
    has_flexible_hours: bool = False,
    is_active: bool = True,
    is_duplicate: bool = False,
    room_status: str = "con_trong",
    view_count: int = 10,
    wishlist_count: int = 2,
    embedding=None,
):
    return {
        "fact_id": fact_id,
        "source": "chotot",
        "external_id": fact_id[:8],
        "title": title,
        "description": title,
        "price": price,
        "area": area,
        "price_per_m2": round(price / area, 0),
        "estimated_total_cost": price + 300_000,
        "price_diff_rate": price_diff_rate,
        "price_segment": "trung_cap",
        "risk_score": risk_score,
        "completeness_score": completeness_score,
        "is_active": is_active,
        "is_duplicate": is_duplicate,
        "room_status": room_status,
        "view_count": view_count,
        "wishlist_count": wishlist_count,
        "embedding": embedding,
        "created_at": "2026-11-25T10:00:00+00:00",
        "dim_location": {
            "district": district,
            "ward": "Phường Dịch Vọng",
            "street": "Xuân Thủy",
            "latitude": 21.036,
            "longitude": 105.782,
            "nearest_university": nearest_university,
            "distance_to_university_km": distance_to_university_km,
        },
        "dim_property_type": {"type_code": type_code, "type_name": type_name},
        "dim_amenities": {
            "has_air_conditioner": has_air_conditioner,
            "has_water_heater": has_water_heater,
            "has_private_bathroom": has_private_bathroom,
            "has_washing_machine": has_washing_machine,
            "has_elevator": has_elevator,
            "has_flexible_hours": has_flexible_hours,
        },
        "dim_landlord": {
            "poster_name": poster_name,
            "poster_type": "chinh_chu",
            "trust_score": landlord_trust_score,
            "is_verified_seller": is_verified_seller,
        },
    }


class FakeTableQuery:
    def __init__(self, rows):
        self._rows = list(rows)
        self._filters = []
        self._limit = None
        self._range = None
        self._order_desc = False
        self._order_key = None

    def select(self, *_args, **_kwargs):
        return self

    def eq(self, key, value):
        self._filters.append(("eq", key, value))
        return self

    def in_(self, key, values):
        self._filters.append(("in", key, set(values)))
        return self

    def order(self, key, desc=False):
        self._order_key = key
        self._order_desc = desc
        return self

    def limit(self, n):
        self._limit = n
        return self

    def range(self, start, end):
        self._range = (start, end)
        return self

    def execute(self):
        rows = list(self._rows)
        for kind, key, value in self._filters:
            if kind == "eq":
                rows = [r for r in rows if r.get(key) == value]
            elif kind == "in":
                rows = [r for r in rows if r.get(key) in value]
        if self._order_key:
            rows = sorted(rows, key=lambda r: r.get(self._order_key) or "", reverse=self._order_desc)
        if self._range is not None:
            start, end = self._range
            rows = rows[start : end + 1]
        elif self._limit is not None:
            rows = rows[: self._limit]
        return SimpleNamespace(data=rows)


class FakeSupabase:
    def __init__(self, tables, rpc_rows=None):
        self.tables = tables
        self.rpc_rows = rpc_rows or []

    def table(self, name):
        return FakeTableQuery(self.tables.get(name, []))

    def rpc(self, fn_name, params=None):
        return SimpleNamespace(execute=lambda: SimpleNamespace(data=self.rpc_rows if fn_name == "match_listings" else []))


def test_cold_start_prioritizes_deal_and_low_risk():
    listings = [
        _make_listing(
            "11111111-1111-1111-1111-111111111111",
            "Phòng mồi giá ảo rủi ro cao",
            2_000_000,
            "Quận Đống Đa",
            price_diff_rate=-25.0,
            completeness_score=30.0,
            risk_score=78.0,
            landlord_trust_score=2.0,
            is_verified_seller=False,
            poster_name="Môi giới A",
        ),
        _make_listing(
            "22222222-2222-2222-2222-222222222222",
            "Phòng trọ chính chủ giá hời Cầu Giấy",
            3_800_000,
            "Quận Cầu Giấy",
            price_diff_rate=-14.0,
            completeness_score=95.0,
            risk_score=3.0,
            landlord_trust_score=9.2,
            poster_name="Cô Lan",
        ),
        _make_listing(
            "33333333-3333-3333-3333-333333333333",
            "Phòng đã thuê cần bị loại",
            3_600_000,
            "Quận Cầu Giấy",
            room_status="da_thue",
            poster_name="Anh Hùng",
        ),
    ]
    db = FakeSupabase({"fact_rental_listings": listings})
    res = recommendation_service.get_smart_recommendations(
        db,
        RecommendationContextRequest(session_id="sess_cold_1", limit=5),
    )

    assert res.has_personalization is False
    assert res.strategy == "cold_start_value_trust"
    returned_ids = [item.fact_id for item in res.items]
    assert "33333333-3333-3333-3333-333333333333" not in returned_ids
    assert returned_ids[0] == "22222222-2222-2222-2222-222222222222"
    assert res.items[0].smart_score > res.items[1].smart_score
    assert any("Rẻ hơn" in r or "Rủi ro thấp" in r for r in res.items[0].reasons)


def test_behavior_profile_learns_preferences_and_excludes_saved_and_unwishlisted():
    liked_id = "aaaa1111-1111-1111-1111-111111111111"
    unwishlisted_id = "bbbb2222-2222-2222-2222-222222222222"
    viewed_id = "cccc3333-3333-3333-3333-333333333333"
    best_unseen_id = "dddd4444-4444-4444-4444-444444444444"
    mismatch_id = "eeee5555-5555-5555-5555-555555555555"

    listings = [
        _make_listing(liked_id, "Phòng đã lưu Cầu Giấy", 4_000_000, "Quận Cầu Giấy", poster_name="Chủ A"),
        _make_listing(unwishlisted_id, "Phòng đã bỏ lưu", 4_100_000, "Quận Cầu Giấy", poster_name="Chủ B"),
        _make_listing(viewed_id, "Phòng vừa xem gần đây", 4_000_000, "Quận Cầu Giấy", poster_name="Chủ C"),
        _make_listing(
            best_unseen_id,
            "Phòng chưa xem cực hợp Cầu Giấy",
            3_900_000,
            "Quận Cầu Giấy",
            price_diff_rate=-10.0,
            poster_name="Chủ D",
        ),
        _make_listing(
            mismatch_id,
            "Căn hộ cao cấp Hoàn Kiếm",
            12_000_000,
            "Quận Hoàn Kiếm",
            area=65.0,
            type_code="can_ho",
            type_name="Căn hộ chung cư",
            poster_name="Chủ E",
        ),
    ]
    interactions = [
        {
            "session_id": "sess_user_1",
            "fact_id": liked_id,
            "fact_id_snapshot": liked_id,
            "action_type": "wishlist",
            "created_at": "2026-11-29T10:00:00+00:00",
        },
        {
            "session_id": "sess_user_1",
            "fact_id": unwishlisted_id,
            "fact_id_snapshot": unwishlisted_id,
            "action_type": "unwishlist",
            "created_at": "2026-11-29T11:00:00+00:00",
        },
        {
            "session_id": "sess_user_1",
            "fact_id": viewed_id,
            "fact_id_snapshot": viewed_id,
            "action_type": "view",
            "created_at": "2026-11-29T12:00:00+00:00",
        },
    ]
    search_history = [
        {
            "session_id": "sess_user_1",
            "raw_query": "Phòng Cầu Giấy dưới 4.5tr",
            "parsed_filters": {"district": "Cầu Giấy", "max_price": 4_500_000},
            "created_at": "2026-11-29T09:00:00+00:00",
        }
    ]
    db = FakeSupabase(
        {
            "fact_rental_listings": listings,
            "fact_user_interactions": interactions,
            "search_history": search_history,
        }
    )

    res = recommendation_service.get_smart_recommendations(
        db,
        RecommendationContextRequest(session_id="sess_user_1", limit=5),
    )

    returned_ids = [item.fact_id for item in res.items]
    assert res.has_personalization is True
    assert liked_id not in returned_ids
    assert unwishlisted_id not in returned_ids
    assert returned_ids[0] == best_unseen_id
    assert returned_ids.index(best_unseen_id) < returned_ids.index(viewed_id)
    assert returned_ids.index(best_unseen_id) < returned_ids.index(mismatch_id)
    assert any("ngân sách" in r.lower() or "cầu giấy" in r.lower() or "chưa xem" in r.lower() for r in res.items[0].reasons)


def test_context_university_priority_and_vector_boost():
    vec_target = [1.0] + [0.0] * 767
    vec_other = [0.0, 1.0] + [0.0] * 766

    near_tlu = _make_listing(
        "10000000-0000-0000-0000-000000000001",
        "Phòng yên tĩnh gần ĐH Thủy Lợi có ban công",
        3_700_000,
        "Quận Đống Đa",
        nearest_university="Đại học Thủy Lợi",
        distance_to_university_km=0.6,
        price_diff_rate=-8.0,
        embedding=vec_target,
        poster_name="Chủ TLU",
    )
    far_other = _make_listing(
        "20000000-0000-0000-0000-000000000002",
        "Phòng mặt phố Long Biên",
        3_700_000,
        "Quận Long Biên",
        nearest_university="Đại học Kinh tế Quốc dân",
        distance_to_university_km=5.5,
        price_diff_rate=5.0,
        embedding=vec_other,
        poster_name="Chủ LB",
    )

    db = FakeSupabase({"fact_rental_listings": [far_other, near_tlu]})
    res = recommendation_service.get_smart_recommendations(
        db,
        RecommendationContextRequest(
            session_id="sess_ctx_1",
            target_university="Thủy Lợi",
            max_budget=4_000_000,
            priority="near_university",
            context_note="yên tĩnh gần Thủy Lợi có ban công",
            limit=4,
        ),
        query_vector_override=vec_target,
    )

    assert res.vector_enabled is True
    assert res.items[0].fact_id == near_tlu["fact_id"]
    assert any("Thủy Lợi" in r for r in res.items[0].reasons)


def test_diversity_limits_repeated_landlord_listings():
    listings = [
        _make_listing(f"00000000-0000-0000-0000-00000000000{i}", f"Phòng trọ spam {i}", 3_500_000, "Quận Đống Đa", price_diff_rate=-15.0, poster_name="Chủ Spam")
        for i in range(1, 5)
    ] + [
        _make_listing("00000000-0000-0000-0000-000000000009", "Phòng trọ chủ khác", 3_600_000, "Quận Cầu Giấy", price_diff_rate=-12.0, poster_name="Chủ Khác"),
    ]
    db = FakeSupabase({"fact_rental_listings": listings})
    res = recommendation_service.get_smart_recommendations(
        db,
        RecommendationContextRequest(session_id="sess_div_1", limit=3),
    )

    posters = [item.poster_name for item in res.items]
    assert posters.count("Chủ Spam") <= 2
    assert "Chủ Khác" in posters


def test_recommendation_routes_registered_and_replace_501_stub():
    paths = set(app.openapi()["paths"].keys())
    assert "/api/recommendations" in paths
    assert "/api/recommendations/for-you" in paths

    client = TestClient(app)
    app.dependency_overrides[get_db] = lambda: FakeSupabase(
        {"fact_rental_listings": [_make_listing("11111111-1111-1111-1111-111111111111", "Phòng test", 3_500_000, "Quận Cầu Giấy")]}
    )
    try:
        resp = client.post("/api/recommendations", json={"session_id": "sess_api_1", "limit": 3})
        assert resp.status_code == 200
        body = resp.json()
        assert len(body["items"]) == 1
        assert "smart_score" in body["items"][0]
    finally:
        app.dependency_overrides.clear()
