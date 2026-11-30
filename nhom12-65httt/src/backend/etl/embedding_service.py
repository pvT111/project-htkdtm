import json
import logging
import math
import time
from typing import Any, Dict, List, Optional, Sequence

from src.backend.config.settings import settings

logger = logging.getLogger(__name__)

EMBEDDING_DIMENSIONS = 768

AMENITY_LABELS = (
    ("has_air_conditioner", "Điều hòa"),
    ("has_water_heater", "Nóng lạnh"),
    ("has_washing_machine", "Máy giặt"),
    ("has_refrigerator", "Tủ lạnh"),
    ("has_private_bathroom", "WC riêng khép kín"),
    ("has_kitchen", "Bếp nấu ăn"),
    ("has_balcony", "Ban công"),
    ("has_elevator", "Thang máy"),
    ("has_parking", "Chỗ để xe"),
    ("has_security", "An ninh bảo vệ"),
    ("has_flexible_hours", "Giờ giấc tự do không chung chủ"),
    ("has_mezzanine", "Gác lửng"),
)


def parse_pgvector(raw: Any) -> Optional[List[float]]:
    """Parse vector returned by Supabase/PostgREST (list or '[...]' string) into floats."""
    if raw is None:
        return None
    if isinstance(raw, (list, tuple)):
        try:
            vec = [float(x) for x in raw]
            return vec if len(vec) == EMBEDDING_DIMENSIONS else None
        except (TypeError, ValueError):
            return None
    if isinstance(raw, str):
        text = raw.strip()
        if not text:
            return None
        try:
            parsed = json.loads(text)
            if isinstance(parsed, list):
                vec = [float(x) for x in parsed]
                return vec if len(vec) == EMBEDDING_DIMENSIONS else None
        except (json.JSONDecodeError, TypeError, ValueError):
            return None
    return None


def cosine_similarity(vec_a: Sequence[float], vec_b: Sequence[float]) -> float:
    """Compute cosine similarity in [-1, 1] safely."""
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for a, b in zip(vec_a, vec_b):
        dot += a * b
        norm_a += a * a
        norm_b += b * b
    if norm_a <= 0.0 or norm_b <= 0.0:
        return 0.0
    return dot / (math.sqrt(norm_a) * math.sqrt(norm_b))


def build_listing_embedding_text(row: Dict[str, Any]) -> str:
    """Build concise Vietnamese semantic profile text for a rental listing."""
    loc = row.get("dim_location") or {}
    pt = row.get("dim_property_type") or {}
    am = row.get("dim_amenities") or {}

    district = row.get("district") or loc.get("district") or ""
    ward = row.get("ward") or loc.get("ward") or ""
    street = row.get("street") or loc.get("street") or ""
    nearest_uni = row.get("nearest_university") or loc.get("nearest_university") or ""
    dist_uni = row.get("distance_to_university_km")
    if dist_uni is None:
        dist_uni = loc.get("distance_to_university_km")

    type_name = row.get("type_name") or pt.get("type_name") or "Phòng trọ"
    price = float(row.get("price") or 0)
    area = row.get("area")

    amenities: List[str] = []
    for key, label in AMENITY_LABELS:
        if row.get(key) or am.get(key):
            amenities.append(label)

    parts = [
        f"Tiêu đề: {str(row.get('title') or '').strip()}",
        f"Loại hình: {type_name}",
        f"Khu vực: {', '.join(p for p in (street, ward, district) if p) or 'Hà Nội'}",
    ]
    if nearest_uni:
        dist_note = f" (cách {dist_uni} km)" if dist_uni is not None else ""
        parts.append(f"Gần trường: {nearest_uni}{dist_note}")
    if price > 0:
        parts.append(f"Giá thuê: {round(price / 1_000_000, 2)} triệu/tháng")
    if area:
        parts.append(f"Diện tích: {area} m2")
    if amenities:
        parts.append(f"Tiện nghi: {', '.join(amenities)}")
    description = str(row.get("description") or "").strip()
    if description:
        parts.append(f"Mô tả: {description[:1200]}")

    return "\n".join(parts)


class GeminiEmbeddingService:
    """Wrapper around Google GenAI Embedding API with graceful fallback."""

    def __init__(self):
        self.api_key = (settings.GEMINI_API_KEY or "").strip()
        self.model = settings.GEMINI_EMBEDDING_MODEL
        self._client = None
        if self.api_key and self.api_key != "your_gemini_api_key_here":
            try:
                from google import genai
                self._client = genai.Client(api_key=self.api_key)
            except Exception as exc:
                logger.warning("Không thể khởi tạo Gemini client cho embedding: %s", exc)

    @property
    def is_available(self) -> bool:
        return self._client is not None

    def embed_texts(
        self,
        texts: List[str],
        task_type: str = "RETRIEVAL_DOCUMENT",
    ) -> List[Optional[List[float]]]:
        """Generate 768-dim normalized embeddings for a batch of texts."""
        if not texts:
            return []
        if not self.is_available:
            return [None] * len(texts)
        for attempt in range(2):
            try:
                from google.genai import types

                response = self._client.models.embed_content(
                    model=self.model,
                    contents=texts,
                    config=types.EmbedContentConfig(
                        output_dimensionality=EMBEDDING_DIMENSIONS,
                        task_type=task_type,
                    ),
                )
                embeddings = getattr(response, "embeddings", None) or []
                results: List[Optional[List[float]]] = []
                for item in embeddings:
                    values = getattr(item, "values", None)
                    if values and len(values) == EMBEDDING_DIMENSIONS:
                        results.append([float(v) for v in values])
                    else:
                        results.append(None)
                while len(results) < len(texts):
                    results.append(None)
                return results
            except Exception as exc:
                msg = str(exc)
                if attempt == 0 and ("429" in msg or "RESOURCE_EXHAUSTED" in msg):
                    logger.info("Đạt giới hạn RPM của Gemini Embedding, chờ 62s để tiếp tục...")
                    time.sleep(62)
                    continue
                logger.warning("Lỗi gọi Gemini Embedding API: %s", exc)
                return [None] * len(texts)
        return [None] * len(texts)

    def embed_query(self, text: str) -> Optional[List[float]]:
        """Generate 768-dim embedding for a user query/context string."""
        clean = (text or "").strip()
        if not clean:
            return None
        res = self.embed_texts([clean], task_type="RETRIEVAL_QUERY")
        return res[0] if res else None


def backfill_listing_embeddings(
    db: Any,
    batch_size: int = 25,
    limit: Optional[int] = None,
    only_missing: bool = True,
) -> Dict[str, int]:
    """Populate embedding vector(768) for existing listings in Supabase."""
    service = GeminiEmbeddingService()
    if not service.is_available:
        return {"processed": 0, "updated": 0, "failed": 0, "skipped": 0}

    query = (
        db.table("fact_rental_listings")
        .select("fact_id, title, description, price, area, dim_location(*), dim_property_type(*), dim_amenities(*)")
        .eq("is_active", True)
        .eq("is_duplicate", False)
    )
    if only_missing:
        query = query.is_("embedding", "null")

    rows: List[Dict[str, Any]] = []
    offset = 0
    page_size = 500
    while True:
        batch = query.range(offset, offset + page_size - 1).execute().data or []
        rows.extend(batch)
        if len(batch) < page_size or (limit and len(rows) >= limit):
            break
        offset += page_size

    if limit:
        rows = rows[:limit]

    updated = 0
    failed = 0
    for idx in range(0, len(rows), batch_size):
        chunk = rows[idx : idx + batch_size]
        texts = [build_listing_embedding_text(r) for r in chunk]
        vectors = service.embed_texts(texts, task_type="RETRIEVAL_DOCUMENT")
        for row, vec in zip(chunk, vectors):
            if not vec:
                failed += 1
                continue
            try:
                db.table("fact_rental_listings").update({"embedding": vec}).eq("fact_id", row["fact_id"]).execute()
                updated += 1
            except Exception as exc:
                logger.warning("Không thể lưu embedding cho %s: %s", row["fact_id"], exc)
                failed += 1

    return {"processed": len(rows), "updated": updated, "failed": failed, "skipped": 0}
