import json
import logging
import re
import unicodedata
from typing import Any, Dict, List, Optional, Tuple
from fastapi import HTTPException, status
from supabase import Client

from src.backend.config.settings import settings
from src.backend.api.schemas.chatbot import ChatbotQueryResponse
from src.backend.api.services.sql_guard import validate_and_sanitize_sql

logger = logging.getLogger(__name__)

# Mô tả schema metadata đưa vào prompt cho Gemini
RENTER_VIEW_DOCS = """
Tên view: view_chatbot_renter_listings (Chỉ chứa tin đang hoạt động và không trùng lặp)
Cột:
- fact_id: UUID
- source: TEXT (ví dụ 'chotot', 'phongtro123')
- title: TEXT (Tiêu đề tin đăng)
- price: NUMERIC (Giá thuê VNĐ/tháng)
- area: NUMERIC (Diện tích m2)
- price_per_m2: NUMERIC (Đơn giá thuê VNĐ/m2/tháng)
- deposit_amount: NUMERIC (Tiền cọc VNĐ)
- electricity_cost: NUMERIC (Giá điện VNĐ)
- water_cost: NUMERIC (Giá nước VNĐ)
- service_cost: NUMERIC (Phí dịch vụ VNĐ/tháng)
- estimated_total_cost: NUMERIC (Tổng chi phí ước tính thực tế VNĐ/tháng)
- price_diff_rate: NUMERIC (% chênh lệch đơn giá so với mặt bằng khu vực)
- price_segment: VARCHAR (Phân khúc: 'binh_dan', 'trung_cap', 'cao_cap')
- completeness_score: NUMERIC (Điểm đầy đủ thông tin 0-100)
- room_status: VARCHAR ('con_trong', 'da_thue', 'het_han')
- created_at: TIMESTAMPTZ
- full_date: DATE, month: INT, month_name: VARCHAR, quarter: INT, year: INT, is_peak_student_season: BOOLEAN
- district: VARCHAR (Quận/huyện: 'Quận Đống Đa', 'Quận Cầu Giấy', 'Quận Thanh Xuân', v.v.)
- ward: VARCHAR, street: VARCHAR
- nearest_university: VARCHAR (Tên trường ĐH gần nhất)
- distance_to_university_km: NUMERIC (Khoảng cách tới ĐH tính bằng km)
- type_code: VARCHAR ('phong_tro', 'chung_cu_mini', 'nha_nguyen_can', 'ktx_sleepbox', 'can_ho')
- type_name: VARCHAR (Tên loại phòng dễ đọc)
- has_air_conditioner, has_water_heater, has_washing_machine, has_private_bathroom, has_kitchen, has_balcony, has_elevator, has_parking, has_security, has_flexible_hours: BOOLEAN
- poster_type: VARCHAR ('chinh_chu', 'moi_gioi', 'unknown')
"""

ADMIN_VIEW_DOCS = """
Tên view: view_chatbot_admin_analytics (Chứa toàn bộ tin gồm cả rủi ro, đã ẩn, báo cáo vi phạm)
Cột bổ sung so với renter:
- risk_score: NUMERIC (Điểm rủi ro tin ảo 0-100)
- is_active: BOOLEAN (Trạng thái hiển thị)
- is_duplicate: BOOLEAN (Trùng lặp đa nguồn)
- is_promoted: BOOLEAN (Tin đẩy quảng cáo)
- landlord_trust_score: NUMERIC (Điểm uy tín chủ trọ 0-10)
- days_on_market: NUMERIC (Số ngày tin lưu hành trên thị trường)
- report_count: INT (Tổng số lượt báo cáo vi phạm)
- pending_report_count: INT (Số lượt báo cáo đang chờ xử lý)
(Bao gồm toàn bộ các cột từ view_chatbot_renter_listings)
"""


KNOWN_UNIVERSITIES = [
    ("bach khoa", "Đại học Bách Khoa Hà Nội", ["%Bách Khoa%", "%HUST%"]),
    ("thuy loi", "Đại học Thủy Lợi (TLU)", ["%Thủy Lợi%", "%Thuỷ Lợi%", "%TLU%"]),
    ("kinh te quoc dan", "Đại học Kinh Tế Quốc Dân", ["%Kinh Tế Quốc Dân%", "%NEU%"]),
    ("ngoai thuong", "Đại học Ngoại Thương", ["%Ngoại Thương%", "%FTU%"]),
    ("giao thong van tai", "Đại học Giao Thông Vận Tải", ["%Giao Thông Vận Tải%", "%UTC%"]),
    ("cong nghiep", "Đại học Công Nghiệp Hà Nội", ["%Công Nghiệp%", "%HaUI%"]),
    ("buu chinh", "Học viện Bưu Chính Viễn Thông", ["%Bưu Chính%", "%PTIT%"]),
    ("y ha noi", "Đại học Y Hà Nội", ["%Y Hà Nội%", "%HMU%"]),
    ("quoc gia", "Đại học Quốc Gia Hà Nội", ["%Quốc Gia%", "%VNU%"]),
    ("su pham", "Đại học Sư Phạm Hà Nội", ["%Sư Phạm%", "%HNUE%"]),
    ("thuong mai", "Đại học Thương Mại", ["%Thương Mại%", "%TMU%"]),
    ("kien truc", "Đại học Kiến Trúc Hà Nội", ["%Kiến Trúc%", "%HAU%"]),
    ("xay dung", "Đại học Xây Dựng", ["%Xây Dựng%", "%HUCE%"]),
    ("mo dia chat", "Đại học Mỏ - Địa Chất", ["%Mỏ%", "%HUMG%"]),
    ("hoc vien tai chinh", "Học viện Tài Chính", ["%Tài Chính%", "%AOF%"]),
    ("ngan hang", "Học viện Ngân Hàng", ["%Ngân Hàng%", "%HVNH%"]),
]

KNOWN_DISTRICTS = [
    ("cau giay", "Cầu Giấy"),
    ("dong da", "Đống Đa"),
    ("hai ba trung", "Hai Bà Trưng"),
    ("thanh xuan", "Thanh Xuân"),
    ("ba dinh", "Ba Đình"),
    ("hoan kiem", "Hoàn Kiếm"),
    ("hoang mai", "Hoàng Mai"),
    ("ha dong", "Hà Đông"),
    ("nam tu liem", "Nam Từ Liêm"),
    ("bac tu liem", "Bắc Từ Liêm"),
    ("tay ho", "Tây Hồ"),
    ("long bien", "Long Biên"),
    ("gia lam", "Gia Lâm"),
    ("thanh tri", "Thanh Trì"),
    ("dong anh", "Đông Anh"),
]

DETAIL_LISTING_COLUMNS = (
    "fact_id, title, district, ward, street, nearest_university, distance_to_university_km, "
    "price, area, price_per_m2, estimated_total_cost, type_name, poster_type, "
    "has_air_conditioner, has_water_heater, has_washing_machine, has_elevator, has_private_bathroom"
)


def _strip_accents(text: str) -> str:
    """Chuẩn hóa chữ thường không dấu (tránh lỗi khác kiểu gõ dấu như 'thuỷ' vs 'thủy')."""
    normalized = unicodedata.normalize("NFD", (text or "").lower())
    no_marks = "".join(ch for ch in normalized if unicodedata.category(ch) != "Mn")
    return no_marks.replace("đ", "d")


def _extract_max_price_vnd(q_ascii: str) -> Optional[int]:
    """Trích xuất ngưỡng giá tối đa từ câu hỏi tiếng Việt (vd: 'dưới 3 triệu', 'dưới 3.5tr')."""
    match = re.search(r"(?:duoi|<=|khong qua|toi da|nho hon)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)\b", q_ascii)
    if match:
        val = float(match.group(1).replace(",", "."))
        return int(val * 1_000_000)
    return None


def _extract_price_range_vnd(q_ascii: str) -> Optional[Tuple[int, int]]:
    """Trích xuất khoảng giá (vd: 'trong khoảng 5 triệu', 'tầm 4 triệu', 'từ 3 đến 5 triệu')."""
    between = re.search(r"tu\s*(\d+(?:[.,]\d+)?)\s*(?:den|toi|-)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)\b", q_ascii)
    if between:
        low = int(float(between.group(1).replace(",", ".")) * 1_000_000)
        high = int(float(between.group(2).replace(",", ".")) * 1_000_000)
        return (min(low, high), max(low, high))

    approx = re.search(r"(?:khoang|tam|quanh|xung quanh)\s*(\d+(?:[.,]\d+)?)\s*(?:trieu|tr|m)\b", q_ascii)
    if approx:
        center = int(float(approx.group(1).replace(",", ".")) * 1_000_000)
        delta = 500_000
        return (max(0, center - delta), center + delta)

    return None


def _extract_top_limit(q_ascii: str, default_limit: int = 10) -> int:
    match = re.search(r"top\s*(\d+)", q_ascii)
    if match:
        return max(1, min(int(match.group(1)), 50))
    return default_limit


def _build_uni_ilike_clause(patterns: List[str]) -> str:
    parts = [f"nearest_university ILIKE '{p}'" for p in patterns]
    return "(" + " OR ".join(parts) + ")"


def _generate_fallback_sql_and_insight(query: str, role: str) -> Tuple[str, str, str]:
    """Tạo câu truy vấn dự phòng thông minh theo ngữ cảnh & bộ lọc cụ thể từ câu hỏi."""
    q = (query or "").lower()
    q_ascii = _strip_accents(q)
    tbl = "view_chatbot_admin_analytics" if role == "admin" else "view_chatbot_renter_listings"
    active_filter = "is_active = true AND COALESCE(is_duplicate, false) = false" if role == "admin" else "1 = 1"

    is_chart_request = any(
        k in q_ascii for k in ["bieu do", "ve bieu do", "tao bieu do", "chart", "truc quan"]
    )
    is_search_intent = any(
        k in q_ascii
        for k in [
            "tim",
            "goi y",
            "danh sach",
            "cho toi",
            "co phong",
            "phong nao",
            "thue phong",
            "liet ke",
            "gan nhat",
            "re nhat",
            "rong nhat",
            "dat nhat",
        ]
    )
    is_stat_intent = is_chart_request or any(
        k in q_ascii
        for k in [
            "thong ke",
            "so sanh",
            "trung binh",
            "mat bang",
            "tong so",
            "co cau",
            "ty le",
            "xu huong",
            "bien dong",
            "nguon cung",
        ]
    )
    is_single_superlative = (
        any(k in q_ascii for k in ["phong nao", "gan nhat", "re nhat", "rong nhat", "dat nhat", "thap nhat", "cao nhat"])
        and not any(k in q_ascii for k in ["top ", "nhung phong", "cac phong", "danh sach"])
    )

    matched_uni = next(((label, patterns) for kw, label, patterns in KNOWN_UNIVERSITIES if kw in q_ascii), None)
    matched_district = next((label for kw, label in KNOWN_DISTRICTS if kw in q_ascii), None)
    max_price = _extract_max_price_vnd(q_ascii)
    price_range = _extract_price_range_vnd(q_ascii)

    if any(k in q_ascii for k in ["rui ro", "tin ao", "lua dao", "bao cao"]) and role == "admin":
        sql = f"""
        SELECT title, district, price, risk_score, report_count
        FROM {tbl}
        WHERE risk_score >= 30 OR report_count > 0
        ORDER BY risk_score DESC, report_count DESC
        LIMIT 20
        """
        chart_type = "table"
        insight = "Thống kê danh sách các tin đăng có chỉ số rủi ro cao hoặc bị báo cáo vi phạm nhiều nhất."
    elif is_chart_request and (matched_district or matched_uni or price_range or max_price):
        conditions = [active_filter]
        scope_parts = []
        if matched_district:
            conditions.append(f"district ILIKE '%{matched_district}%'")
            scope_parts.append(f"quận {matched_district}")
        if matched_uni:
            uni_label, uni_patterns = matched_uni
            conditions.append(_build_uni_ilike_clause(uni_patterns))
            scope_parts.append(f"gần {uni_label}")
        if price_range:
            conditions.append(f"price BETWEEN {price_range[0]} AND {price_range[1]}")
            scope_parts.append(f"giá từ {price_range[0] / 1_000_000:g}–{price_range[1] / 1_000_000:g} triệu")
        elif max_price:
            conditions.append(f"price <= {max_price}")
            scope_parts.append(f"giá dưới {max_price / 1_000_000:g} triệu")
        limit_val = _extract_top_limit(q_ascii, default_limit=10)
        where_clause = " AND ".join(conditions)
        sql = f"""
        SELECT LEFT(title, 35) AS room_name, price, area
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY price ASC
        LIMIT {limit_val}
        """
        chart_type = "bar"
        scope_text = ", ".join(scope_parts) if scope_parts else "Hà Nội"
        insight = f"Biểu đồ so sánh giá thuê của top {limit_val} phòng tại {scope_text}."
    elif matched_uni and not is_stat_intent and (is_search_intent or True):
        uni_label, uni_patterns = matched_uni
        conditions = [active_filter, _build_uni_ilike_clause(uni_patterns)]
        if price_range:
            conditions.append(f"price BETWEEN {price_range[0]} AND {price_range[1]}")
        elif max_price:
            conditions.append(f"price <= {max_price}")
        where_clause = " AND ".join(conditions)
        order_clause = "price ASC, distance_to_university_km ASC NULLS LAST" if "re nhat" in q_ascii else "distance_to_university_km ASC NULLS LAST, price ASC"
        limit_val = 1 if is_single_superlative else 5
        sql = f"""
        SELECT {DETAIL_LISTING_COLUMNS}
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY {order_clause}
        LIMIT {limit_val}
        """
        chart_type = "listing"
        price_note = f" với giá dưới {max_price / 1_000_000:g} triệu/tháng" if max_price else ""
        if limit_val == 1:
            insight = f"Dưới đây là thông tin chi tiết phòng phù hợp nhất gần {uni_label}{price_note}:"
        else:
            insight = f"Danh sách {limit_val} phòng trọ chi tiết gần {uni_label}{price_note}, sắp xếp theo khoảng cách gần nhất:"
    elif matched_district and not is_stat_intent:
        conditions = [active_filter, f"district ILIKE '%{matched_district}%'"]
        if price_range:
            conditions.append(f"price BETWEEN {price_range[0]} AND {price_range[1]}")
        elif max_price:
            conditions.append(f"price <= {max_price}")
        where_clause = " AND ".join(conditions)
        if "rong nhat" in q_ascii:
            order_clause = "area DESC NULLS LAST, price ASC"
        elif "dat nhat" in q_ascii or "cao nhat" in q_ascii:
            order_clause = "price DESC"
        else:
            order_clause = "price ASC"
        limit_val = 1 if is_single_superlative else 5
        sql = f"""
        SELECT {DETAIL_LISTING_COLUMNS}
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY {order_clause}
        LIMIT {limit_val}
        """
        chart_type = "listing"
        price_note = f" giá dưới {max_price / 1_000_000:g} triệu/tháng" if max_price else ""
        if limit_val == 1:
            insight = f"Dưới đây là thông tin chi tiết phòng nổi bật nhất tại khu vực {matched_district}{price_note}:"
        else:
            insight = f"Danh sách {limit_val} phòng cho thuê chi tiết tại khu vực {matched_district}{price_note}:"
    elif is_search_intent and not is_stat_intent and (max_price or is_single_superlative):
        conditions = [active_filter]
        if max_price:
            conditions.append(f"price <= {max_price}")
        where_clause = " AND ".join(conditions)
        order_clause = "area DESC NULLS LAST" if "rong nhat" in q_ascii else ("price DESC" if "dat nhat" in q_ascii else "price ASC")
        limit_val = 1 if is_single_superlative else 5
        sql = f"""
        SELECT {DETAIL_LISTING_COLUMNS}
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY {order_clause}
        LIMIT {limit_val}
        """
        chart_type = "listing"
        insight = "Thông tin chi tiết phòng cho thuê phù hợp nhất theo tiêu chí bạn yêu cầu:"
    elif any(k in q_ascii for k in ["dai hoc", "thuy loi", "bach khoa", "kinh te", "quoc gia", "sinh vien", "gan truong"]):
        sql = f"""
        SELECT nearest_university, COUNT(*) AS total_listings, ROUND(AVG(price)) AS avg_price, ROUND(AVG(price_per_m2)) AS avg_price_per_m2
        FROM {tbl}
        WHERE {active_filter} AND nearest_university IS NOT NULL AND distance_to_university_km <= 3
        GROUP BY nearest_university
        ORDER BY total_listings DESC
        LIMIT 12
        """
        chart_type = "bar"
        insight = "Thống kê số lượng phòng và mặt bằng giá thuê trong bán kính 3km quanh các trường đại học."
    elif any(k in q for k in ["chính chủ", "môi giới", "người đăng", "poster"]):
        sql = f"""
        SELECT poster_type, COUNT(*) AS total_listings, ROUND(AVG(price)) AS avg_price
        FROM {tbl}
        GROUP BY poster_type
        ORDER BY total_listings DESC
        LIMIT 10
        """
        chart_type = "pie"
        insight = "Cơ cấu nguồn cung và giá thuê trung bình giữa chính chủ, môi giới và nhóm chưa xác định."
    elif any(k in q for k in ["tiện ích", "điều hòa", "thang máy", "máy giặt", "nóng lạnh", "bếp", "ban công"]):
        sql = f"""
        SELECT
            COUNT(*) AS total_listings,
            SUM(CASE WHEN has_air_conditioner THEN 1 ELSE 0 END) AS co_dieu_hoa,
            SUM(CASE WHEN has_water_heater THEN 1 ELSE 0 END) AS co_nong_lanh,
            SUM(CASE WHEN has_washing_machine THEN 1 ELSE 0 END) AS co_may_giat,
            SUM(CASE WHEN has_elevator THEN 1 ELSE 0 END) AS co_thang_may,
            SUM(CASE WHEN has_kitchen THEN 1 ELSE 0 END) AS co_bep,
            SUM(CASE WHEN has_balcony THEN 1 ELSE 0 END) AS co_ban_cong
        FROM {tbl}
        LIMIT 1
        """
        chart_type = "table"
        insight = "Thống kê mức độ phổ biến của các tiện ích thiết yếu trên toàn bộ tin đăng hợp lệ."
    elif any(k in q for k in ["phân khúc", "bình dân", "trung cấp", "cao cấp"]):
        sql = f"""
        SELECT price_segment, COUNT(*) AS total_listings, ROUND(AVG(price)) AS avg_price
        FROM {tbl}
        GROUP BY price_segment
        ORDER BY total_listings DESC
        LIMIT 10
        """
        chart_type = "pie"
        insight = "Phân bổ nguồn cung nhà thuê theo từng phân khúc giá (bình dân, trung cấp, cao cấp)."
    elif any(k in q for k in ["xu hướng", "theo tháng", "biến động", "thời gian"]):
        sql = f"""
        SELECT year, month, ROUND(AVG(price_per_m2)) AS avg_price_per_m2, COUNT(*) AS total_listings
        FROM {tbl}
        WHERE year IS NOT NULL AND month IS NOT NULL AND price_per_m2 > 0
        GROUP BY year, month
        ORDER BY year ASC, month ASC
        LIMIT 24
        """
        chart_type = "line"
        insight = "Biến động đơn giá thuê/m² và số lượng tin đăng qua các tháng."
    elif any(k in q for k in ["mặt bằng", "trung bình", "đơn giá", "m2", "giá"]):
        sql = f"""
        SELECT district, ROUND(AVG(price_per_m2)) AS avg_price_per_m2, COUNT(*) AS total_listings
        FROM {tbl}
        WHERE price_per_m2 IS NOT NULL AND price_per_m2 > 0
        GROUP BY district
        ORDER BY avg_price_per_m2 DESC
        LIMIT 15
        """
        chart_type = "bar"
        insight = "So sánh mặt bằng đơn giá thuê trung bình trên mỗi mét vuông giữa các quận tại Hà Nội."
    elif any(k in q for k in ["nguồn cung", "số lượng", "khu vực", "nhiều nhất"]):
        sql = f"""
        SELECT district, COUNT(*) AS total_listings
        FROM {tbl}
        GROUP BY district
        ORDER BY total_listings DESC
        LIMIT 10
        """
        chart_type = "pie"
        insight = "Cơ cấu nguồn cung phòng trọ phân bổ theo các quận/huyện tại Hà Nội."
    elif any(k in q for k in ["loại hình", "chung cư", "mini", "ktx"]):
        sql = f"""
        SELECT type_name, COUNT(*) AS count, ROUND(AVG(price)) AS avg_price
        FROM {tbl}
        GROUP BY type_name
        ORDER BY count DESC
        LIMIT 10
        """
        chart_type = "bar"
        insight = "Phân tích số lượng phòng trọ và mức giá trung bình theo từng loại hình chỗ ở."
    else:
        sql = f"""
        SELECT district, COUNT(*) AS total, ROUND(AVG(price)) AS avg_price
        FROM {tbl}
        GROUP BY district
        ORDER BY total DESC
        LIMIT 10
        """
        chart_type = "bar"
        insight = "Thống kê tổng quan số lượng phòng và mức giá thuê trung bình theo từng quận."

    return sql.strip(), chart_type, insight


TIME_COLUMN_NAMES = {"full_date", "date", "month", "month_name", "quarter", "year", "period"}


def _resolve_chart_type(
    user_query: str,
    columns: List[str],
    rows: List[Dict[str, Any]],
    suggested: str,
) -> str:
    """Chuẩn hóa loại biểu đồ phù hợp nhất theo ngữ cảnh câu hỏi và cấu trúc dữ liệu trả về."""
    q = (user_query or "").lower()
    q_ascii = _strip_accents(q)
    cols_lower = {c.lower() for c in columns}
    valid_types = ("bar", "line", "pie", "table", "listing")
    chart = suggested if suggested in valid_types else "table"

    if not rows:
        return "table"

    # Ưu tiên 1: Người dùng chủ động yêu cầu vẽ/tạo biểu đồ hoặc hiển thị dạng bảng
    if any(k in q_ascii for k in ["bieu do tron", "pie chart", "dang tron"]):
        return "pie"
    if any(k in q_ascii for k in ["bieu do duong", "line chart", "dang duong"]):
        return "line"
    if any(k in q_ascii for k in ["bieu do cot", "bar chart", "dang cot"]):
        return "bar"
    if any(k in q_ascii for k in ["dang bang", "hien thi bang"]):
        return "table"
    if any(k in q_ascii for k in ["bieu do", "ve bieu do", "tao bieu do", "chart"]):
        if cols_lower & TIME_COLUMN_NAMES:
            return "line"
        if any(k in q_ascii for k in ["ty le", "co cau", "phan tram", "phan khuc"]) and len(rows) <= 10:
            return "pie"
        return chart if chart in ("bar", "line", "pie") else "bar"

    # Ưu tiên 2: Kết quả trả về phòng trọ cụ thể (có fact_id + title và không phải bảng rủi ro admin) -> thẻ chi tiết phòng
    if "fact_id" in cols_lower and "title" in cols_lower and "risk_score" not in cols_lower:
        return "listing"

    # Danh sách tin đăng chi tiết (có tiêu đề phòng hoặc link) -> không vẽ biểu đồ
    if "title" in cols_lower or "original_url" in cols_lower:
        return "listing" if "risk_score" not in cols_lower and "report_count" not in cols_lower else "table"

    if len(rows) == 1:
        return "table"

    # Dữ liệu chuỗi thời gian hoặc hỏi xu hướng/biến động -> biểu đồ đường (line)
    if any(k in q_ascii for k in ["xu huong", "bien dong", "theo thang", "theo ngay", "theo quy", "theo thoi gian"]) or (
        cols_lower & TIME_COLUMN_NAMES
    ):
        return "line"

    # Hỏi cơ cấu / tỷ lệ / phân bổ / phân khúc / chính chủ vs môi giới với ít danh mục -> biểu đồ tròn (pie)
    if (
        any(k in q_ascii for k in ["ty le", "co cau", "phan tram", "phan bo", "phan khuc", "chinh chu", "moi gioi"])
        and len(rows) <= 10
    ):
        return "pie"

    return chart


ADMIN_ONLY_QUERY_KEYWORDS = [
    "rui ro",
    "risk_score",
    "tin ao",
    "lua dao",
    "bao cao vi pham",
    "bi bao cao",
    "report_count",
    "pending_report",
    "listing_reports",
    "tin da an",
    "user_profiles",
    "mat khau",
    "password",
    "password_hash",
]


def _check_rbac_query_intent(user_query: str, role: str) -> None:
    """Chặn sớm các câu hỏi truy vấn dữ liệu quản trị/nhạy cảm nếu người dùng không phải Admin."""
    if role == "admin":
        return
    q_ascii = _strip_accents(user_query)
    if any(kw in q_ascii for kw in ADMIN_ONLY_QUERY_KEYWORDS):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail=(
                "Từ chối truy cập (RBAC): Câu hỏi này liên quan đến dữ liệu quản trị rủi ro, "
                "báo cáo vi phạm hoặc thông tin nội bộ chỉ dành cho Quản trị viên (Admin). "
                "Vui lòng đăng nhập tài khoản Admin để truy vấn."
            ),
        )


class ChatbotService:
    def __init__(self):
        self.api_key = (settings.GEMINI_API_KEY or "").strip()
        self.model = settings.GEMINI_MODEL
        self._genai_client = None
        if self.api_key and self.api_key != "your_gemini_api_key_here":
            try:
                from google import genai
                self._genai_client = genai.Client(api_key=self.api_key)
            except Exception as e:
                logger.warning("Không thể khởi tạo Google GenAI Client: %s", e)

    @property
    def is_ai_available(self) -> bool:
        return self._genai_client is not None

    def _call_gemini_text_to_sql(self, query: str, role: str) -> Tuple[str, str, str]:
        """Gọi Gemini Flash để chuyển câu hỏi tiếng Việt thành SQL + loại biểu đồ + Insight."""
        table_desc = f"{RENTER_VIEW_DOCS}\n{ADMIN_VIEW_DOCS}" if role == "admin" else RENTER_VIEW_DOCS
        target_view = "view_chatbot_admin_analytics" if role == "admin" else "view_chatbot_renter_listings"

        system_instruction = (
            "Bạn là Chuyên gia Dữ liệu BI (Business Intelligence) và SQL PostgreSQL cho Hệ thống Tìm kiếm Nhà thuê Hà Nội.\n"
            f"Vai trò người truy vấn: '{role}'.\n"
            f"Bảng/view DUY NHẤT được phép truy vấn là: '{target_view}'. Tuyệt đối không query bảng khác.\n"
            "Nhiệm vụ:\n"
            "1. Viết đúng 1 câu lệnh SELECT PostgreSQL hợp lệ, trả lời ĐÚNG TRỌNG TÂM câu hỏi người dùng.\n"
            "2. CHỈ SỬ DỤNG chính xác tên cột có trong Schema bên dưới (tuyệt đối không tự bịa cột như address, room_type, listing_id, landlord_phone).\n"
            "3. Phân biệt rõ 3 loại câu hỏi:\n"
            "   - LOẠI 1 — NGƯỜI DÙNG CHỦ ĐỘNG YÊU CẦU TẠO / VẼ BIỂU ĐỒ (có từ khóa 'biểu đồ', 'vẽ', 'chart', ví dụ: 'tạo biểu đồ top 10 phòng giá khoảng 5 triệu ở quận Đống Đa'):\n"
            "     + BẮT BUỘC trả về dạng biểu đồ ('bar', 'line' hoặc 'pie'), TUYỆT ĐỐI KHÔNG dùng 'listing'.\n"
            "     + Chỉ SELECT 2-3 cột gọn để vẽ biểu đồ đẹp (ví dụ: LEFT(title, 35) AS room_name, price, area) và tuân thủ đúng số lượng (top 10 -> LIMIT 10) và khoảng giá ('khoảng 5 triệu' -> price BETWEEN 4500000 AND 5500000).\n"
            "   - LOẠI 2 — TÌM PHÒNG CỤ THỂ / CHI TIẾT (KHÔNG có từ khóa 'biểu đồ', ví dụ: 'phòng nào gần đại học thủy lợi nhất', 'tìm phòng trọ gần Đại học Bách Khoa', 'phòng rẻ nhất quận Cầu Giấy dưới 3 triệu'):\n"
            "     + Bắt buộc lọc WHERE đúng trường/quận/giá/tiện ích được hỏi (dùng ILIKE '%...%' cho nearest_university, district; chú ý 'Thủy Lợi' cần viết (nearest_university ILIKE '%Thủy Lợi%' OR nearest_university ILIKE '%Thuỷ Lợi%' OR nearest_university ILIKE '%TLU%')).\n"
            "     + Với role 'admin', thêm điều kiện is_active = true AND COALESCE(is_duplicate, false) = false khi tìm phòng cho thuê.\n"
            f"     + Bắt buộc SELECT đầy đủ các cột chi tiết phòng: {DETAIL_LISTING_COLUMNS}.\n"
            "     + Nếu hỏi 1 phòng duy nhất ('phòng nào ... nhất', 'gần ... nhất', 'rẻ nhất', 'rộng nhất') dùng LIMIT 1; nếu tìm danh sách gợi ý dùng LIMIT 5.\n"
            "     + Bắt buộc đặt chart_type = 'listing' (KHÔNG GROUP BY thống kê chung, KHÔNG vẽ biểu đồ).\n"
            "   - LOẠI 3 — THỐNG KÊ / SO SÁNH / TỔNG QUAN / XU HƯỚNG: dùng GROUP BY, AVG, COUNT và chọn 'bar', 'line', 'pie' hoặc 'table'.\n"
            "4. Luôn đặt alias rõ ràng bằng tiếng Anh không dấu (ví dụ: avg_price, total_listings, district).\n"
            "5. Chọn ĐÚNG loại biểu đồ trực quan ('listing', 'bar', 'line', 'pie', 'table') — KHÔNG mặc định chọn 'bar' cho mọi câu hỏi:\n"
            "   - 'listing': BẮT BUỘC dùng cho câu hỏi tìm phòng cụ thể / chi tiết phòng.\n"
            "   - 'pie': BẮT BUỘC dùng khi hỏi về tỷ lệ, cơ cấu, phần trăm, phân bổ nguồn cung, phân khúc giá (price_segment), chính chủ vs môi giới (poster_type), loại hình phòng (<= 8 danh mục).\n"
            "   - 'line': BẮT BUỘC dùng khi hỏi xu hướng, biến động giá/nguồn cung theo thời gian (full_date, month, quarter, year). Khi GROUP BY theo thời gian, hãy tạo 1 cột nhãn thời gian duy nhất (ví dụ: TO_CHAR(full_date, 'YYYY-MM') AS month_label).\n"
            "   - 'table': Dùng cho danh sách tin rủi ro cao/báo cáo vi phạm hoặc bảng tổng hợp nhiều cột.\n"
            "   - 'bar': Dùng khi so sánh giá trị giữa các quận, các trường đại học hoặc top danh mục.\n"
            "6. Đưa ra 1-2 câu nhận định ngắn gọn (Insight) giải thích ý nghĩa dữ liệu bằng tiếng Việt.\n"
            "7. Phản hồi ĐÚNG định dạng JSON sau:\n"
            '{\n  "sql": "SELECT ...",\n  "chart_type": "listing|bar|line|pie|table",\n  "insight": "..."\n}'
        )

        user_prompt = f"Schema:\n{table_desc}\n\nCâu hỏi của người dùng: {query}"

        try:
            response = self._genai_client.models.generate_content(
                model=self.model,
                contents=user_prompt,
                config={
                    "system_instruction": system_instruction,
                    "response_mime_type": "application/json",
                    "temperature": 0.1,
                }
            )
            raw_text = response.text or ""
            # Bỏ markdown fences nếu có
            cleaned_text = re.sub(r'^```json\s*|\s*```$', '', raw_text.strip(), flags=re.MULTILINE)
            data = json.loads(cleaned_text)
            sql = data.get("sql", "").strip()
            chart_type = data.get("chart_type", "table")
            insight = data.get("insight", "")
            if sql:
                return sql, chart_type, insight
        except Exception as e:
            logger.warning("Gọi Gemini Text-to-SQL thất bại: %s. Chuyển sang fallback.", e)

        return _generate_fallback_sql_and_insight(query, role)

    def execute_bi_query(self, db: Client, sql: str, raise_on_error: bool = False) -> List[Dict[str, Any]]:
        """Thực thi câu SQL chỉ đọc qua hàm RPC an toàn trên Supabase."""
        try:
            rpc_res = db.rpc("execute_readonly_bi_query", {"sql_query": sql}).execute()
            if rpc_res.data is not None:
                if isinstance(rpc_res.data, list):
                    return rpc_res.data
                if isinstance(rpc_res.data, str):
                    try:
                        return json.loads(rpc_res.data)
                    except Exception:
                        pass
        except Exception as rpc_err:
            logger.warning("Không thể gọi RPC execute_readonly_bi_query (%s).", rpc_err)
            if raise_on_error:
                raise

        return []

    def process_query(self, db: Client, user_query: str, role: str = "renter") -> ChatbotQueryResponse:
        """Quy trình toàn diện: Kiểm tra RBAC -> Chuyển ngôn ngữ tự nhiên -> SQL -> AST Guard -> Thực thi DB -> Trả kết quả."""
        _check_rbac_query_intent(user_query, role)

        used_ai = False
        if self.is_ai_available:
            raw_sql, chart_type, insight = self._call_gemini_text_to_sql(user_query, role)
            used_ai = True
        else:
            raw_sql, chart_type, insight = _generate_fallback_sql_and_insight(user_query, role)

        # Kiểm duyệt bảo mật AST qua sqlglot
        sanitized_sql = validate_and_sanitize_sql(raw_sql, role=role)

        # Thực thi câu SQL; nếu SQL do AI sinh ra bị lỗi thực thi trên DB thì tự động fallback
        try:
            rows = self.execute_bi_query(db, sanitized_sql, raise_on_error=used_ai)
        except Exception:
            fb_sql, chart_type, insight = _generate_fallback_sql_and_insight(user_query, role)
            sanitized_sql = validate_and_sanitize_sql(fb_sql, role=role)
            rows = self.execute_bi_query(db, sanitized_sql, raise_on_error=False)

        # Trích xuất danh sách cột từ hàng dữ liệu đầu tiên
        columns = list(rows[0].keys()) if rows else []

        if not rows and not insight:
            insight = "Không tìm thấy dữ liệu phù hợp với điều kiện truy vấn."

        resolved_chart_type = _resolve_chart_type(user_query, columns, rows, chart_type)

        return ChatbotQueryResponse(
            query=user_query,
            sql=sanitized_sql,
            chart_type=resolved_chart_type,
            columns=columns,
            rows=rows,
            total_rows=len(rows),
            insight=insight,
            role=role,
        )


chatbot_service = ChatbotService()
