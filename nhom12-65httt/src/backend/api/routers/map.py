from typing import List, Optional
from fastapi import APIRouter, Depends, Query
from supabase import Client

from src.backend.api.dependencies import get_db
from src.backend.api.schemas.map import (
    AmenitiesResponse,
    GeocodeResponse,
    MapListingsResponse,
    RouteResponse,
    UniversityDTO,
)
from src.backend.api.services import map_service

router = APIRouter(prefix="/api/map", tags=["Map & Location Analysis"])


@router.get("/universities", response_model=List[UniversityDTO])
def list_universities():
    """Danh sách các trường đại học trọng điểm tại Hà Nội kèm tọa độ."""
    return map_service.get_universities()


@router.get("/geocode", response_model=GeocodeResponse)
def geocode_location(
    q: str = Query(..., min_length=2, description="Tên đường, địa điểm hoặc trường học tại Hà Nội"),
):
    """Chuyển đổi địa chỉ/địa điểm tùy chọn tại Hà Nội thành tọa độ GPS."""
    return map_service.geocode_location(q)


@router.get("/amenities", response_model=AmenitiesResponse)
def get_nearby_amenities(
    lat: float = Query(..., ge=20.0, le=22.0),
    lon: float = Query(..., ge=105.0, le=107.0),
    radius_m: int = Query(1000, ge=200, le=3000, description="Bán kính tìm tiện ích OSM (mét)"),
):
    """Lấy các tiện ích xung quanh (xe buýt, y tế, siêu thị, công viên) từ OpenStreetMap."""
    return map_service.get_nearby_amenities(lat=lat, lon=lon, radius_m=radius_m)


@router.get("/route", response_model=RouteResponse)
def calculate_route(
    from_lat: float = Query(..., ge=20.0, le=22.0),
    from_lon: float = Query(..., ge=105.0, le=107.0),
    to_lat: float = Query(..., ge=20.0, le=22.0),
    to_lon: float = Query(..., ge=105.0, le=107.0),
    profile: str = Query("driving", pattern="^(driving|cycling|foot)$"),
):
    """Tính khoảng cách, thời gian di chuyển và tuyến đường (OSRM / OpenRouteService)."""
    return map_service.get_route(
        from_lat=from_lat,
        from_lon=from_lon,
        to_lat=to_lat,
        to_lon=to_lon,
        profile=profile,
    )


@router.get("/listings", response_model=MapListingsResponse)
def get_map_listings(
    q: Optional[str] = Query(None),
    district: Optional[str] = Query(None),
    property_type: Optional[str] = Query(None),
    min_price: Optional[float] = Query(None, ge=0),
    max_price: Optional[float] = Query(None, ge=0),
    lat: Optional[float] = Query(None),
    lon: Optional[float] = Query(None),
    radius_km: Optional[float] = Query(None, gt=0, le=50),
    sort_by: str = Query(
        "distance_asc",
        pattern="^(newest|price_asc|price_desc|total_cost_asc|price_per_m2_asc|trust_desc|distance_asc)$",
    ),
    limit: int = Query(250, ge=1, le=500),
    db: Client = Depends(get_db),
):
    """Lấy danh sách tin đăng có tọa độ để hiển thị gom cụm và Heatmap giá thuê."""
    return map_service.get_map_listings(
        db=db,
        q=q,
        district=district,
        property_type=property_type,
        min_price=min_price,
        max_price=max_price,
        lat=lat,
        lon=lon,
        radius_km=radius_km,
        sort_by=sort_by,
        limit=limit,
    )
