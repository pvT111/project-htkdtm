import logging
import os
import re
import time
from typing import Any, Dict, List, Optional, Tuple
import requests
from supabase import Client

from src.backend.api.schemas.map import (
    AmenitiesResponse,
    GeocodeResponse,
    MapListingsResponse,
    OsmAmenityDTO,
    RouteResponse,
    UniversityDTO,
)
from src.backend.api.services.listing_service import (
    FACT_EMBEDDED_SELECT,
    _matches_filters,
    _sort_items,
    flatten_fact_row,
)
from src.backend.scraper.osm_service import HANOI_UNIVERSITIES, haversine_distance

logger = logging.getLogger(__name__)

# Cache ngắn hạn trong bộ nhớ để tránh gọi lặp lại Nominatim / Overpass / OSRM
_AMENITIES_CACHE: Dict[Tuple[float, float, int], Tuple[float, AmenitiesResponse]] = {}
_ROUTE_CACHE: Dict[Tuple[float, float, float, float, str], Tuple[float, RouteResponse]] = {}
_GEOCODE_TEXT_CACHE: Dict[str, GeocodeResponse] = {}
_CACHE_TTL_SECONDS = 600

# Tọa độ trung tâm các quận nội thành Hà Nội dùng làm fallback nhanh khi geocode
HANOI_DISTRICT_CENTROIDS: Dict[str, Tuple[float, float, str]] = {
    "đống đa": (21.0147, 105.8275, "Quận Đống Đa, Hà Nội"),
    "cầu giấy": (21.0362, 105.7906, "Quận Cầu Giấy, Hà Nội"),
    "thanh xuân": (20.9938, 105.8114, "Quận Thanh Xuân, Hà Nội"),
    "hai bà trưng": (21.0064, 105.8573, "Quận Hai Bà Trưng, Hà Nội"),
    "ba đình": (21.0341, 105.8142, "Quận Ba Đình, Hà Nội"),
    "hoàn kiếm": (21.0285, 105.8542, "Quận Hoàn Kiếm, Hà Nội"),
    "tây hồ": (21.0686, 105.8226, "Quận Tây Hồ, Hà Nội"),
    "hoàng mai": (20.9756, 105.8549, "Quận Hoàng Mai, Hà Nội"),
    "nam từ liêm": (21.0173, 105.7623, "Quận Nam Từ Liêm, Hà Nội"),
    "bắc từ liêm": (21.0642, 105.7445, "Quận Bắc Từ Liêm, Hà Nội"),
    "hà đông": (20.9712, 105.7788, "Quận Hà Đông, Hà Nội"),
    "long biên": (21.0450, 105.8878, "Quận Long Biên, Hà Nội"),
}

_CATEGORY_LABELS = {
    "bus_stop": "Trạm xe buýt",
    "healthcare": "Y tế / Nhà thuốc",
    "shopping": "Siêu thị / Cửa hàng",
    "education": "Trường học",
    "leisure": "Công viên / Thể thao",
}

_PROFILE_SPEED_KMH = {
    "driving": 24.0,
    "cycling": 14.0,
    "foot": 4.8,
}


def _slugify(text: str) -> str:
    slug = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    return slug or "uni"


def get_universities() -> List[UniversityDTO]:
    """Trả về danh sách các trường đại học trọng điểm tại Hà Nội."""
    return [
        UniversityDTO(
            id=_slugify(u["name"]),
            name=u["name"],
            lat=u["lat"],
            lon=u["lon"],
            address=u["address"],
        )
        for u in HANOI_UNIVERSITIES
    ]


def geocode_location(query: str) -> GeocodeResponse:
    """Tìm tọa độ địa điểm tại Hà Nội (ưu tiên khớp trường ĐH/quận, sau đó Nominatim)."""
    cleaned = (query or "").strip()
    if not cleaned:
        return GeocodeResponse(query=query, found=False, source="empty")

    key = cleaned.lower()
    if key in _GEOCODE_TEXT_CACHE:
        return _GEOCODE_TEXT_CACHE[key]

    # 1. Khớp nhanh danh sách trường đại học
    for uni in HANOI_UNIVERSITIES:
        if key in uni["name"].lower() or key in uni["address"].lower():
            res = GeocodeResponse(
                query=cleaned,
                lat=uni["lat"],
                lon=uni["lon"],
                display_name=f"{uni['name']} — {uni['address']}",
                source="university_preset",
                found=True,
            )
            _GEOCODE_TEXT_CACHE[key] = res
            return res

    # 2. Gọi Nominatim API giới hạn trong khu vực Hà Nội
    url = "https://nominatim.openstreetmap.org/search"
    headers = {"User-Agent": "Nhom12-65HTTT-SmartRental/1.0 (tlu-student-project)"}
    search_q = cleaned if "hà nội" in key or "ha noi" in key else f"{cleaned}, Hà Nội, Vietnam"
    params = {"q": search_q, "format": "json", "limit": 1, "countrycodes": "vn"}

    try:
        resp = requests.get(url, params=params, headers=headers, timeout=6)
        if resp.status_code == 200:
            items = resp.json()
            if items:
                lat = float(items[0]["lat"])
                lon = float(items[0]["lon"])
                if 20.5 <= lat <= 21.5 and 105.2 <= lon <= 106.2:
                    res = GeocodeResponse(
                        query=cleaned,
                        lat=lat,
                        lon=lon,
                        display_name=items[0].get("display_name") or cleaned,
                        source="nominatim",
                        found=True,
                    )
                    _GEOCODE_TEXT_CACHE[key] = res
                    return res
    except Exception as exc:
        logger.warning("Nominatim geocode lỗi cho '%s': %s", cleaned, exc)

    # 3. Fallback theo tên quận Hà Nội nếu Nominatim không tìm thấy
    for dist_key, (lat, lon, label) in HANOI_DISTRICT_CENTROIDS.items():
        if dist_key in key:
            res = GeocodeResponse(
                query=cleaned,
                lat=lat,
                lon=lon,
                display_name=label,
                source="district_fallback",
                found=True,
            )
            _GEOCODE_TEXT_CACHE[key] = res
            return res

    res = GeocodeResponse(query=cleaned, found=False, source="not_found")
    _GEOCODE_TEXT_CACHE[key] = res
    return res


def _classify_osm_element(tags: Dict[str, Any]) -> Tuple[str, str]:
    if tags.get("highway") == "bus_stop" or tags.get("public_transport") == "platform":
        return "bus_stop", tags.get("name") or "Trạm xe buýt"
    amenity = tags.get("amenity", "")
    if amenity in {"hospital", "clinic", "pharmacy"}:
        default_name = {"hospital": "Bệnh viện", "clinic": "Phòng khám", "pharmacy": "Nhà thuốc"}.get(amenity, "Cơ sở y tế")
        return "healthcare", tags.get("name") or default_name
    if amenity in {"school", "university", "college"}:
        return "education", tags.get("name") or "Trường học"
    shop = tags.get("shop", "")
    if shop in {"supermarket", "convenience", "mall"} or amenity == "marketplace":
        default_name = "Siêu thị" if shop == "supermarket" else "Cửa hàng tiện lợi"
        return "shopping", tags.get("name") or default_name
    if tags.get("leisure") in {"park", "fitness_centre"}:
        return "leisure", tags.get("name") or "Công viên / Thể thao"
    return "shopping", tags.get("name") or "Tiện ích"


def get_nearby_amenities(lat: float, lon: float, radius_m: int = 1000) -> AmenitiesResponse:
    """Truy vấn OSM Overpass API lấy danh sách tiện ích xung quanh tọa độ (có cache TTL)."""
    cache_key = (round(lat, 4), round(lon, 4), int(radius_m))
    now = time.time()
    cached = _AMENITIES_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return cached[1]

    overpass_url = "https://overpass-api.de/api/interpreter"
    query = f"""
    [out:json][timeout:10];
    (
      node["highway"="bus_stop"](around:{radius_m},{lat},{lon});
      node["amenity"~"hospital|clinic|pharmacy|marketplace"](around:{radius_m},{lat},{lon});
      node["shop"~"supermarket|convenience"](around:{radius_m},{lat},{lon});
      node["leisure"~"park|fitness_centre"](around:{radius_m},{lat},{lon});
    );
    out body 45;
    """

    items: List[OsmAmenityDTO] = []
    counts: Dict[str, int] = {k: 0 for k in _CATEGORY_LABELS}
    source = "overpass"

    try:
        resp = requests.post(overpass_url, data={"data": query}, timeout=8)
        if resp.status_code == 200:
            elements = resp.json().get("elements", [])
            seen_ids = set()
            for el in elements:
                el_lat = el.get("lat")
                el_lon = el.get("lon")
                if el_lat is None or el_lon is None:
                    continue
                el_id = str(el.get("id", ""))
                if el_id in seen_ids:
                    continue
                seen_ids.add(el_id)

                tags = el.get("tags") or {}
                category, name = _classify_osm_element(tags)
                dist = haversine_distance(lat, lon, float(el_lat), float(el_lon))
                counts[category] = counts.get(category, 0) + 1
                items.append(
                    OsmAmenityDTO(
                        id=el_id,
                        name=name,
                        category=category,
                        category_label=_CATEGORY_LABELS.get(category, "Tiện ích"),
                        lat=float(el_lat),
                        lon=float(el_lon),
                        distance_km=dist,
                    )
                )
            items.sort(key=lambda x: x.distance_km)
        else:
            source = "overpass_unavailable"
    except Exception as exc:
        logger.warning("Overpass API không phản hồi: %s", exc)
        source = "overpass_unavailable"

    result = AmenitiesResponse(
        center_lat=lat,
        center_lon=lon,
        radius_m=radius_m,
        total=len(items),
        counts=counts,
        items=items[:40],
        source=source,
    )
    _AMENITIES_CACHE[cache_key] = (now, result)
    return result


def get_route(
    from_lat: float,
    from_lon: float,
    to_lat: float,
    to_lon: float,
    profile: str = "driving",
) -> RouteResponse:
    """Tính khoảng cách, thời gian di chuyển và tuyến đường qua OSRM (hoặc ORS / Haversine fallback)."""
    normalized_profile = profile if profile in _PROFILE_SPEED_KMH else "driving"
    cache_key = (
        round(from_lat, 5),
        round(from_lon, 5),
        round(to_lat, 5),
        round(to_lon, 5),
        normalized_profile,
    )
    now = time.time()
    cached = _ROUTE_CACHE.get(cache_key)
    if cached and (now - cached[0]) < _CACHE_TTL_SECONDS:
        return cached[1]

    # 1. Thử OpenRouteService nếu người dùng cấu hình ORS_API_KEY
    ors_key = os.getenv("ORS_API_KEY", "").strip()
    if ors_key:
        ors_profile = {
            "driving": "driving-car",
            "cycling": "cycling-regular",
            "foot": "foot-walking",
        }[normalized_profile]
        try:
            ors_url = f"https://api.openrouteservice.org/v2/directions/{ors_profile}/geojson"
            resp = requests.post(
                ors_url,
                json={"coordinates": [[from_lon, from_lat], [to_lon, to_lat]]},
                headers={"Authorization": ors_key, "Content-Type": "application/json"},
                timeout=7,
            )
            if resp.status_code == 200:
                feat = (resp.json().get("features") or [{}])[0]
                summary = feat.get("properties", {}).get("summary", {})
                coords = feat.get("geometry", {}).get("coordinates", [])
                if summary and coords:
                    result = RouteResponse(
                        from_lat=from_lat,
                        from_lon=from_lon,
                        to_lat=to_lat,
                        to_lon=to_lon,
                        profile=normalized_profile,
                        distance_km=round(float(summary["distance"]) / 1000.0, 2),
                        duration_minutes=round(float(summary["duration"]) / 60.0, 1),
                        geometry=[[c[1], c[0]] for c in coords],
                        source="openrouteservice",
                    )
                    _ROUTE_CACHE[cache_key] = (now, result)
                    return result
        except Exception as exc:
            logger.debug("OpenRouteService fallback sang OSRM: %s", exc)

    # 2. Gọi OSRM public server
    osrm_profile = {"driving": "driving", "cycling": "bike", "foot": "foot"}[normalized_profile]
    osrm_url = (
        f"https://router.project-osrm.org/route/v1/{osrm_profile}/"
        f"{from_lon},{from_lat};{to_lon},{to_lat}"
    )
    try:
        resp = requests.get(
            osrm_url,
            params={"overview": "full", "geometries": "geojson"},
            timeout=6,
        )
        if resp.status_code == 200:
            data = resp.json()
            routes = data.get("routes") or []
            if routes:
                route = routes[0]
                coords = route.get("geometry", {}).get("coordinates") or []
                result = RouteResponse(
                    from_lat=from_lat,
                    from_lon=from_lon,
                    to_lat=to_lat,
                    to_lon=to_lon,
                    profile=normalized_profile,
                    distance_km=round(float(route["distance"]) / 1000.0, 2),
                    duration_minutes=round(float(route["duration"]) / 60.0, 1),
                    geometry=[[c[1], c[0]] for c in coords],
                    source="osrm",
                )
                _ROUTE_CACHE[cache_key] = (now, result)
                return result
    except Exception as exc:
        logger.warning("OSRM routing lỗi, dùng Haversine fallback: %s", exc)

    # 3. Fallback Haversine khi OSRM ngoại tuyến
    straight_km = haversine_distance(from_lat, from_lon, to_lat, to_lon)
    road_km = round(straight_km * 1.25, 2) if straight_km > 0 else 0.0
    speed = _PROFILE_SPEED_KMH[normalized_profile]
    duration_min = round((road_km / speed) * 60.0, 1) if road_km > 0 else 0.0

    result = RouteResponse(
        from_lat=from_lat,
        from_lon=from_lon,
        to_lat=to_lat,
        to_lon=to_lon,
        profile=normalized_profile,
        distance_km=road_km,
        duration_minutes=duration_min,
        geometry=[[from_lat, from_lon], [to_lat, to_lon]],
        source="haversine_fallback",
    )
    _ROUTE_CACHE[cache_key] = (now, result)
    return result


def get_map_listings(
    db: Client,
    q: Optional[str] = None,
    district: Optional[str] = None,
    property_type: Optional[str] = None,
    min_price: Optional[float] = None,
    max_price: Optional[float] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    radius_km: Optional[float] = None,
    sort_by: str = "distance_asc",
    limit: int = 250,
) -> MapListingsResponse:
    """Lấy toàn bộ tin đăng có tọa độ hợp lệ phục vụ bản đồ Leaflet, gom cụm & Heatmap giá."""
    query = (
        db.table("fact_rental_listings")
        .select(FACT_EMBEDDED_SELECT)
        .eq("is_active", True)
        .eq("is_duplicate", False)
    )
    if min_price is not None:
        query = query.gte("price", min_price)
    if max_price is not None:
        query = query.lte("price", max_price)

    rows: List[Dict[str, Any]] = []
    batch_size = 1000
    offset = 0
    while True:
        batch = query.range(offset, offset + batch_size - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < batch_size:
            break
        offset += batch_size

    filtered: List[Dict[str, Any]] = []
    for row in rows:
        flat = flatten_fact_row(row, include_detail=False)
        if flat["latitude"] is None or flat["longitude"] is None:
            continue
        if _matches_filters(flat, q, district, None, property_type, [], lat, lon, radius_km):
            if lat is not None and lon is not None and flat["distance_to_target_km"] is None:
                flat["distance_to_target_km"] = haversine_distance(lat, lon, flat["latitude"], flat["longitude"])
            filtered.append(flat)

    effective_sort = sort_by if (lat is not None and lon is not None) or sort_by != "distance_asc" else "newest"
    ordered = _sort_items(filtered, effective_sort)
    sliced = ordered[:limit]

    # Chuẩn hóa cường độ heatmap dựa theo đơn giá/m² hoặc giá thuê (0.2 -> 1.0)
    prices = [float(item.get("price_per_m2") or item["price"] or 0) for item in sliced]
    max_val = max(prices) if prices else 1.0
    min_val = min(prices) if prices else 0.0
    span = max(max_val - min_val, 1.0)

    heatmap_points: List[List[float]] = []
    for item in sliced:
        val = float(item.get("price_per_m2") or item["price"] or 0)
        intensity = round(0.25 + 0.75 * ((val - min_val) / span), 3)
        heatmap_points.append([item["latitude"], item["longitude"], intensity])

    return MapListingsResponse(
        items=sliced,
        total=len(filtered),
        heatmap_points=heatmap_points,
    )
