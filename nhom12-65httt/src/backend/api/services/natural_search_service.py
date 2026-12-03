import json
import difflib
import logging
import re
import unicodedata
from typing import Any, Dict, List

from pydantic import BaseModel, Field

from src.backend.config.settings import settings

logger = logging.getLogger(__name__)


class NaturalSearchRequest(BaseModel):
    query: str = Field(min_length=3, max_length=500)


class NaturalSearchResponse(BaseModel):
    query: str
    filters: Dict[str, Any]
    explanation: str
    provider: str
    needs_clarification: bool = False


FILTER_KEYS = {
    "q", "district", "ward", "property_type", "min_price", "max_price",
    "min_area", "max_area", "amenities", "lat", "lon", "radius_km",
}
AI_FILTER_SCHEMA = {
    "type": "OBJECT",
    "properties": {
        "q": {"type": "STRING"}, "district": {"type": "STRING"},
        "ward": {"type": "STRING"}, "property_type": {"type": "STRING"},
        "min_price": {"type": "NUMBER"}, "max_price": {"type": "NUMBER"},
        "min_area": {"type": "NUMBER"}, "max_area": {"type": "NUMBER"},
        "amenities": {"type": "ARRAY", "items": {"type": "STRING"}},
    },
}
AMENITIES = {
    "air_conditioner": ["dieu hoa", "may lanh", "điều hòa", "máy lạnh"],
    "water_heater": ["nong lanh", "binh nong lanh", "nóng lạnh", "bình nóng lạnh"],
    "washing_machine": ["may giat", "máy giặt"],
    "private_bathroom": ["wc rieng", "ve sinh rieng", "khép kín", "wc riêng", "vệ sinh riêng"],
    "elevator": ["thang may", "thang máy"],
    "flexible_hours": ["gio tu do", "khong chung chu", "giờ tự do", "không chung chủ"],
}


def _fold(text: str) -> str:
    normalized = unicodedata.normalize("NFD", text.lower())
    folded = "".join(c for c in normalized if unicodedata.category(c) != "Mn").replace("\u0111", "d")
    return " ".join(folded.split())


def _fallback_parse(query: str) -> Dict[str, Any]:
    text = _fold(query)
    result: Dict[str, Any] = {}

    # Price patterns: 5 triệu, 5tr, 5000000; context terms identify bounds.
    amount = r"(?<![a-z0-9])(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|ngan|k)?"
    price_range = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:-|den|toi)\s*(\d+(?:[.,]\d+)?)\s*(trieu|tr|nghin|ngan|k)", text)
    if price_range:
        multiplier = 1_000_000 if price_range.group(3) in ("trieu", "tr") else 1_000
        result["min_price"] = int(float(price_range.group(1).replace(",", ".")) * multiplier)
        result["max_price"] = int(float(price_range.group(2).replace(",", ".")) * multiplier)
    for match in re.finditer(amount, text):
        if re.match(r"\s*(?:m2|met vuong)", text[match.end():]):
            continue
        value = float(match.group(1).replace(",", "."))
        unit = match.group(2) or ""
        price = value * (1_000_000 if unit in ("trieu", "tr") else 1_000 if unit in ("nghin", "ngan", "k") else 1)
        left = text[max(0, match.start() - 24):match.start()]
        right = text[match.end():match.end() + 20]
        if any(term in left for term in ("duoi", "toi da", "khong qua", "re hon", "nho hon")):
            result["max_price"] = int(price)
        elif any(term in left for term in ("tren", "tu", "toi thieu", "it nhat")):
            result["min_price"] = int(price)
        elif any(term in right for term in ("do", "thang")):
            result["max_price"] = int(price)
        elif not price_range and unit in ("trieu", "tr", "nghin", "ngan", "k"): 
            result["max_price"] = int(price)

    area_match = re.search(r"(\d+(?:[.,]\d+)?)\s*(?:m2|met vuong)", text)
    if area_match:
        area = float(area_match.group(1).replace(",", "."))
        left = text[max(0, area_match.start() - 24):area_match.start()]
        if any(term in left for term in ("tren", "tu", "toi thieu", "it nhat")):
            result["min_area"] = area
        else:
            result["min_area"] = area

    districts = ["Ba Đình", "Bắc Từ Liêm", "Cầu Giấy", "Đống Đa", "Hai Bà Trưng", "Hoàn Kiếm", "Hoàng Mai", "Long Biên", "Nam Từ Liêm", "Tây Hồ", "Thanh Xuân", "Hà Đông"]
    folded = _fold(query)
    district = next((name for name in districts if _fold(name) in folded), None)
    if not district:
        words = folded.split()
        phrases = [" ".join(words[i:j]) for i in range(len(words)) for j in range(i + 1, min(len(words), i + 4) + 1)]
        ranked = [(max([difflib.SequenceMatcher(None, _fold(name), phrase).ratio() for phrase in phrases] or [0]), name) for name in districts]
        score, candidate = max(ranked, default=(0, None))
        if score >= 0.78:
            district = candidate
    if district:
        result["district"] = district

    if any(term in text for term in ("chung cu mini", "can ho dich vu", "căn hộ dịch vụ")):
        result["property_type"] = "chung_cu_mini"
    elif any(term in text for term in ("nha nguyen can", "nguyen can")):
        result["property_type"] = "nha_nguyen_can"
    elif any(term in text for term in ("sleepbox", "ky tuc xa", "ktx")):
        result["property_type"] = "ktx_sleepbox"
    elif "can ho" in text:
        result["property_type"] = "can_ho"
    elif any(term in text for term in ("phong tro", "nha tro")):
        result["property_type"] = "phong_tro"

    amenities: List[str] = []
    for code, aliases in AMENITIES.items():
        if any(_fold(alias) in text for alias in aliases):
            amenities.append(code)
    if amenities:
        result["amenities"] = amenities

    # Keep descriptive text as a keyword only when it contains no parsed location/type.
    descriptive = query.strip()
    for district_name in ([district] if district else []):
        descriptive = re.sub(re.escape(district_name), "", descriptive, flags=re.IGNORECASE)
    if not any(key in result for key in ("district", "property_type", "min_price", "max_price", "min_area", "amenities")):
        result["q"] = query.strip()
    return result


def parse_natural_search(query: str) -> NaturalSearchResponse:
    # Gemini interprets criteria only. Actual listings are retrieved by the listing endpoint.
    filters = _fallback_parse(query)
    provider = "local"
    api_key = (settings.GEMINI_API_KEY or "").strip()
    if api_key and api_key != "your_gemini_api_key_here":
        try:
            from google import genai
            client = genai.Client(api_key=api_key)
            response = client.models.generate_content(
                model=settings.GEMINI_MODEL,
                contents=(
                    "Interpret the user's Vietnamese room-search request as JSON filters only. "
                    "Return only criteria explicitly stated or clearly implied; omit unknown values. "
                    "Never invent room listings, prices, addresses, or availability. "
                    "Allowed keys: q,district,ward,property_type,min_price,max_price,min_area,max_area,amenities. "
                    "Price values are VND per month; areas are square meters. "
                    "amenities codes: air_conditioner,water_heater,washing_machine,private_bathroom,elevator,flexible_hours. "
                    "property_type codes: phong_tro,chung_cu_mini,nha_nguyen_can,ktx_sleepbox,can_ho. Request: " + query
                ),
                config={
                    "response_mime_type": "application/json",
                    "response_json_schema": AI_FILTER_SCHEMA,
                    "temperature": 0.1,
                },
            )
            parsed = json.loads(response.text or "{}")
            if not isinstance(parsed, dict):
                raise ValueError("Gemini response must be a JSON object")
            ai_filters = {key: value for key, value in parsed.items() if key in {"q", "district", "ward", "property_type", "min_price", "max_price", "min_area", "max_area", "amenities"} and value not in (None, "", [])}
            if isinstance(ai_filters.get("amenities"), str):
                ai_filters["amenities"] = [item.strip() for item in ai_filters["amenities"].split(",") if item.strip()]
            valid_types = {"phong_tro", "chung_cu_mini", "nha_nguyen_can", "ktx_sleepbox", "can_ho"}
            district_names = ["Ba Đình", "Bắc Từ Liêm", "Cầu Giấy", "Đống Đa", "Hai Bà Trưng", "Hoàn Kiếm", "Hoàng Mai", "Long Biên", "Nam Từ Liêm", "Tây Hồ", "Thanh Xuân", "Hà Đông"]
            district = ai_filters.get("district")
            if district:
                candidate = _fold(str(district))
                words = _fold(query).split()
                phrases = [" ".join(words[i:j]) for i in range(len(words)) for j in range(i + 1, min(len(words), i + 4) + 1)]
                allowed = next((name for name in district_names if _fold(name) == candidate), None)
                # Allow common typos, but only map to a known district actually present in the query.
                if not allowed:
                    allowed = next((name for name in district_names if max([difflib.SequenceMatcher(None, _fold(name), phrase).ratio() for phrase in phrases] or [0]) >= 0.76), None)
                grounded = allowed and max([difflib.SequenceMatcher(None, _fold(allowed), phrase).ratio() for phrase in phrases] or [0]) >= 0.76
                if grounded:
                    ai_filters["district"] = allowed
                else:
                    ai_filters.pop("district", None)
            ward = ai_filters.get("ward")
            if ward and _fold(str(ward)) not in _fold(query):
                ai_filters.pop("ward", None)
            if ai_filters.get("property_type") not in valid_types:
                ai_filters.pop("property_type", None)
            ai_filters["amenities"] = [a for a in ai_filters.get("amenities", []) if a in AMENITIES]
            for key in ("min_price", "max_price", "min_area", "max_area"):
                value = ai_filters.get(key)
                if value is not None:
                    try:
                        value = float(value)
                        if value < 0 or value > 1_000_000_000_000:
                            raise ValueError
                        ai_filters[key] = int(value) if key.endswith("price") else value
                    except (TypeError, ValueError):
                        ai_filters.pop(key, None)
            # Gemini may interpret typos or incomplete phrasing, but must not add criteria
            # that have no evidence in the original request.
            query_text = _fold(query)
            local_filters = _fallback_parse(query)
            if ai_filters.get("property_type") and "property_type" not in local_filters:
                type_phrases = {
                    "phong_tro": ("phong tro", "nha tro"),
                    "chung_cu_mini": ("chung cu mini", "can ho dich vu"),
                    "nha_nguyen_can": ("nha nguyen can", "nguyen can"),
                    "ktx_sleepbox": ("sleepbox", "ky tuc xa", "ktx"),
                    "can_ho": ("can ho", "chung cu"),
                }
                if not any(term in query_text for term in type_phrases[ai_filters["property_type"]]):
                    ai_filters.pop("property_type", None)
            if "amenities" in ai_filters:
                locally_mentioned = set(local_filters.get("amenities", []))
                ai_filters["amenities"] = [code for code in ai_filters["amenities"] if code in locally_mentioned]
                if not ai_filters["amenities"]:
                    ai_filters.pop("amenities", None)
            for key in ("min_price", "max_price", "min_area", "max_area"):
                if key in ai_filters and key not in local_filters:
                    # Only accept AI numeric filters when the request contains a numeric
                    # amount and context that identifies price or area.
                    has_number = re.search(r"\d", query_text) is not None
                    is_price = "price" in key and any(x in query_text for x in ("trieu", "tr", "ngan", "nghin", "gia", "dong", "vnd", "k"))
                    is_area = "area" in key and any(x in query_text for x in ("m2", "met vuong", "dien tich"))
                    if not has_number or not (is_price or is_area):
                        ai_filters.pop(key, None)
            # Keep validated criteria, including values recovered from misspelled wording.
            if ai_filters.get("q") and not isinstance(ai_filters["q"], str):
                ai_filters.pop("q", None)
            if isinstance(ai_filters.get("q"), str):
                ai_filters["q"] = ai_filters["q"][:200]
            filters.update(ai_filters)
            provider = "gemini"
        except Exception:
            logger.exception("Natural language listing parse with Gemini failed; using local parser")
    if not any(key != "q" for key in filters):
        filters["q"] = query.strip()
    needs_clarification = not any(key != "q" for key in filters)
    explanation = (
        "Chưa nhận diện được tiêu chí cụ thể. Hãy bổ sung yêu cầu hoặc chỉnh bộ lọc bên dưới."
        if needs_clarification
        else "Đã chuyển yêu cầu thành bộ lọc; kết quả được truy vấn từ dữ liệu tin đăng hiện có."
    )
    return NaturalSearchResponse(query=query, filters=filters, explanation=explanation, provider=provider, needs_clarification=needs_clarification)
