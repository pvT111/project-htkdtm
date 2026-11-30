from typing import Dict, List, Optional
from pydantic import BaseModel, Field


class UniversityDTO(BaseModel):
    id: str
    name: str
    lat: float
    lon: float
    address: str


class GeocodeResponse(BaseModel):
    query: str
    lat: Optional[float] = None
    lon: Optional[float] = None
    display_name: Optional[str] = None
    source: str = "nominatim"
    found: bool = False


class OsmAmenityDTO(BaseModel):
    id: str
    name: str
    category: str  # bus_stop | healthcare | shopping | education | leisure
    category_label: str
    lat: float
    lon: float
    distance_km: float


class AmenitiesResponse(BaseModel):
    center_lat: float
    center_lon: float
    radius_m: int
    total: int
    counts: Dict[str, int] = Field(default_factory=dict)
    items: List[OsmAmenityDTO] = Field(default_factory=list)
    source: str = "overpass"


class RouteResponse(BaseModel):
    from_lat: float
    from_lon: float
    to_lat: float
    to_lon: float
    profile: str
    distance_km: float
    duration_minutes: float
    geometry: List[List[float]] = Field(default_factory=list)  # [[lat, lon], ...]
    source: str = "osrm"


class MapListingsResponse(BaseModel):
    items: List[dict]
    total: int
    heatmap_points: List[List[float]] = Field(default_factory=list)  # [[lat, lon, intensity], ...]
