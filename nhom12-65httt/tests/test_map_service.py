import sys
from types import ModuleType, SimpleNamespace
from unittest.mock import MagicMock, patch

if "supabase" not in sys.modules:
    _supabase_stub = ModuleType("supabase")
    _supabase_stub.Client = object
    _supabase_stub.create_client = MagicMock()
    sys.modules["supabase"] = _supabase_stub

from src.backend.api.main import app
from src.backend.api.services import map_service


def test_map_routes_registered():
    paths = {route.path for route in app.routes}
    assert "/api/map/universities" in paths
    assert "/api/map/geocode" in paths
    assert "/api/map/amenities" in paths
    assert "/api/map/route" in paths
    assert "/api/map/listings" in paths


def test_get_universities_includes_tlu():
    unis = map_service.get_universities()
    assert len(unis) >= 10
    assert any("Thủy Lợi" in u.name for u in unis)


def test_geocode_location_university_preset_and_district_fallback():
    map_service._GEOCODE_TEXT_CACHE.clear()
    uni_res = map_service.geocode_location("Thủy Lợi")
    assert uni_res.found is True
    assert uni_res.source == "university_preset"
    assert abs(uni_res.lat - 21.0076) < 0.01

    with patch("src.backend.api.services.map_service.requests.get", side_effect=RuntimeError("offline")):
        dist_res = map_service.geocode_location("Quận Cầu Giấy")
    assert dist_res.found is True
    assert dist_res.source == "district_fallback"


def test_get_route_osrm_and_haversine_fallback():
    map_service._ROUTE_CACHE.clear()
    fake_osrm = MagicMock(
        status_code=200,
        json=lambda: {
            "routes": [
                {
                    "distance": 2450.0,
                    "duration": 420.0,
                    "geometry": {"coordinates": [[105.820, 21.005], [105.8247, 21.0076]]},
                }
            ]
        },
    )
    with patch("src.backend.api.services.map_service.requests.get", return_value=fake_osrm):
        res = map_service.get_route(21.005, 105.820, 21.0076, 105.8247, profile="driving")

    assert res.source == "osrm"
    assert res.distance_km == 2.45
    assert res.duration_minutes == 7.0
    assert res.geometry == [[21.005, 105.820], [21.0076, 105.8247]]

    map_service._ROUTE_CACHE.clear()
    with patch("src.backend.api.services.map_service.requests.get", side_effect=RuntimeError("timeout")):
        fallback = map_service.get_route(21.005, 105.820, 21.015, 105.830, profile="foot")

    assert fallback.source == "haversine_fallback"
    assert fallback.distance_km > 0
    assert fallback.duration_minutes > 0


def test_get_nearby_amenities_classifies_osm_elements():
    map_service._AMENITIES_CACHE.clear()
    fake_overpass = MagicMock(
        status_code=200,
        json=lambda: {
            "elements": [
                {"id": 1, "lat": 21.008, "lon": 105.825, "tags": {"highway": "bus_stop", "name": "Bến xe buýt Tây Sơn"}},
                {"id": 2, "lat": 21.009, "lon": 105.826, "tags": {"shop": "supermarket", "name": "WinMart+"}},
                {"id": 3, "lat": 21.007, "lon": 105.823, "tags": {"amenity": "pharmacy", "name": "Nhà thuốc Long Châu"}},
            ]
        },
    )
    with patch("src.backend.api.services.map_service.requests.post", return_value=fake_overpass):
        res = map_service.get_nearby_amenities(21.0076, 105.8247, radius_m=1000)

    assert res.total == 3
    assert res.counts["bus_stop"] == 1
    assert res.counts["shopping"] == 1
    assert res.counts["healthcare"] == 1


def test_get_map_listings_filters_radius_and_builds_heatmap():
    mock_rows = [
        {
            "fact_id": "11111111-1111-1111-1111-111111111111",
            "source": "chotot",
            "external_id": "1",
            "title": "Phòng gần ĐH Thủy Lợi",
            "price": 3_500_000,
            "area": 25,
            "price_per_m2": 140_000,
            "is_active": True,
            "dim_location": {"district": "Đống Đa", "ward": "Trung Liệt", "latitude": 21.008, "longitude": 105.825},
            "dim_property_type": {"type_code": "phong_tro", "type_name": "Phòng trọ"},
            "dim_amenities": {},
            "dim_landlord": {},
        },
        {
            "fact_id": "22222222-2222-2222-2222-222222222222",
            "source": "chotot",
            "external_id": "2",
            "title": "Phòng ở Gia Lâm xa",
            "price": 2_500_000,
            "area": 20,
            "price_per_m2": 125_000,
            "is_active": True,
            "dim_location": {"district": "Gia Lâm", "ward": "Trâu Quỳ", "latitude": 21.015, "longitude": 105.935},
            "dim_property_type": {"type_code": "phong_tro", "type_name": "Phòng trọ"},
            "dim_amenities": {},
            "dim_landlord": {},
        },
    ]

    mock_db = MagicMock()
    mock_db.table.return_value.select.return_value.eq.return_value.eq.return_value.range.return_value.execute.return_value = (
        SimpleNamespace(data=mock_rows)
    )

    res = map_service.get_map_listings(
        db=mock_db,
        lat=21.0076,
        lon=105.8247,
        radius_km=3.0,
    )
    assert res.total == 1
    assert res.items[0]["fact_id"] == "11111111-1111-1111-1111-111111111111"
    assert len(res.heatmap_points) == 1
