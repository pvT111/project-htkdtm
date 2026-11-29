import json
import logging
import re
from typing import Any, Dict, List, Optional, Tuple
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
    ("bách khoa", "Bách Khoa"),
    ("thủy lợi", "Thủy Lợi"),
    ("kinh tế quốc dân", "Kinh Tế Quốc Dân"),
    ("ngoại thương", "Ngoại Thương"),
    ("giao thông vận tải", "Giao Thông Vận Tải"),
    ("công nghiệp", "Công Nghiệp"),
    ("bưu chính", "Bưu Chính"),
    ("y hà nội", "Y Hà Nội"),
    ("quốc gia", "Quốc Gia"),
    ("sư phạm", "Sư Phạm"),
    ("thương mại", "Thương Mại"),
    ("kiến trúc", "Kiến Trúc"),
    ("xây dựng", "Xây Dựng"),
    ("mỏ địa chất", "Mỏ"),
    ("học viện tài chính", "Tài Chính"),
    ("ngân hàng", "Ngân Hàng"),
]

KNOWN_DISTRICTS = [
    "cầu giấy",
    "đống đa",
    "hai bà trưng",
    "thanh xuân",
    "ba đình",
    "hoàn kiếm",
    "hoàng mai",
    "hà đông",
    "nam từ liêm",
    "bắc từ liêm",
    "tây hồ",
    "long biên",
    "gia lâm",
    "thanh trì",
    "đông anh",
]


def _extract_max_price_vnd(q: str) -> Optional[int]:
    """Trích xuất ngưỡng giá tối đa từ câu hỏi tiếng Việt (vd: 'dưới 3 triệu', 'dưới 3.5tr')."""
    match = re.search(r"(?:dưới|<=|không quá|tối đa|nhỏ hơn)\s*(\d+(?:[.,]\d+)?)\s*(?:triệu|tr|m)\b", q)
    if match:
        val = float(match.group(1).replace(",", "."))
        return int(val * 1_000_000)
    return None


def _generate_fallback_sql_and_insight(query: str, role: str) -> Tuple[str, str, str]:
    """Tạo câu truy vấn dự phòng thông minh theo ngữ cảnh & bộ lọc cụ thể từ câu hỏi."""
    q = (query or "").lower()
    tbl = "view_chatbot_admin_analytics" if role == "admin" else "view_chatbot_renter_listings"
    active_filter = "is_active = true AND COALESCE(is_duplicate, false) = false" if role == "admin" else "1 = 1"

    is_search_intent = any(
        k in q for k in ["tìm", "gợi ý", "danh sách", "cho tôi", "có phòng", "phòng nào", "thuê phòng", "liệt kê"]
    )
    is_stat_intent = any(
        k in q for k in ["thống kê", "so sánh", "trung bình", "mặt bằng", "tổng số", "cơ cấu", "tỷ lệ", "xu hướng", "biến động"]
    )

    matched_uni = next((label for kw, label in KNOWN_UNIVERSITIES if kw in q), None)
    matched_district = next((d for d in KNOWN_DISTRICTS if d in q), None)
    max_price = _extract_max_price_vnd(q)

    if any(k in q for k in ["rủi ro", "tin ảo", "lừa đảo", "báo cáo"]) and role == "admin":
        sql = f"""
        SELECT title, district, price, risk_score, report_count
        FROM {tbl}
        WHERE risk_score >= 30 OR report_count > 0
        ORDER BY risk_score DESC, report_count DESC
        LIMIT 20
        """
        chart_type = "table"
        insight = "Thống kê danh sách các tin đăng có chỉ số rủi ro cao hoặc bị báo cáo vi phạm nhiều nhất."
    elif matched_uni and (is_search_intent or not is_stat_intent):
        conditions = [active_filter, f"nearest_university ILIKE '%{matched_uni}%'"]
        if max_price:
            conditions.append(f"price <= {max_price}")
        where_clause = " AND ".join(conditions)
        sql = f"""
        SELECT title, district, nearest_university, distance_to_university_km, price, area, type_name
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY distance_to_university_km ASC NULLS LAST, price ASC
        LIMIT 15
        """
        chart_type = "table"
        price_note = f" với giá dưới {max_price // 1_000_000:,} triệu/tháng" if max_price else ""
        insight = f"Danh sách phòng trọ gần khu vực Đại học {matched_uni}{price_note}, sắp xếp theo khoảng cách gần nhất và giá tăng dần."
    elif matched_district and (is_search_intent or max_price or not is_stat_intent):
        conditions = [active_filter, f"district ILIKE '%{matched_district}%'"]
        if max_price:
            conditions.append(f"price <= {max_price}")
        where_clause = " AND ".join(conditions)
        sql = f"""
        SELECT title, district, ward, price, area, price_per_m2, type_name
        FROM {tbl}
        WHERE {where_clause}
        ORDER BY price ASC
        LIMIT 15
        """
        chart_type = "table"
        price_note = f" giá dưới {max_price // 1_000_000:,} triệu/tháng" if max_price else ""
        insight = f"Danh sách phòng cho thuê tại khu vực {matched_district.title()}{price_note}, sắp xếp theo giá thuê tăng dần."
    elif any(k in q for k in ["đại học", "thủy lợi", "bách khoa", "kinh tế", "quốc gia", "sinh viên", "gần trường"]):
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
    cols_lower = {c.lower() for c in columns}
    valid_types = ("bar", "line", "pie", "table")
    chart = suggested if suggested in valid_types else "table"

    if not rows:
        return "table"

    # Nếu người dùng yêu cầu đích danh loại biểu đồ
    if any(k in q for k in ["biểu đồ tròn", "pie chart", "dạng tròn"]):
        return "pie"
    if any(k in q for k in ["biểu đồ đường", "line chart", "dạng đường"]):
        return "line"
    if any(k in q for k in ["biểu đồ cột", "bar chart", "dạng cột"]):
        return "bar"
    if any(k in q for k in ["dạng bảng", "hiển thị bảng"]):
        return "table"

    # Danh sách tin đăng chi tiết (có tiêu đề phòng hoặc link) -> luôn hiển thị bảng
    if "title" in cols_lower or "original_url" in cols_lower or len(rows) == 1:
        return "table"

    # Dữ liệu chuỗi thời gian hoặc hỏi xu hướng/biến động -> biểu đồ đường (line)
    if any(k in q for k in ["xu hướng", "biến động", "theo tháng", "theo ngày", "theo quý", "theo thời gian"]) or (
        cols_lower & TIME_COLUMN_NAMES
    ):
        return "line"

    # Hỏi cơ cấu / tỷ lệ / phân bổ / phân khúc / chính chủ vs môi giới với ít danh mục -> biểu đồ tròn (pie)
    if (
        any(k in q for k in ["tỷ lệ", "cơ cấu", "phần trăm", "phân bổ", "phân khúc", "chính chủ", "môi giới"])
        and len(rows) <= 10
    ):
        return "pie"

    return chart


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
            "3. Phân biệt rõ 2 loại câu hỏi:\n"
            "   - Nếu người dùng muốn TÌM PHÒNG / GỢI Ý PHÒNG cụ thể (ví dụ: 'tìm phòng trọ gần Đại học Bách Khoa', 'phòng quận Cầu Giấy dưới 3 triệu'):\n"
            "     + Bắt buộc lọc WHERE theo đúng trường/quận/giá/tiện ích được hỏi (dùng ILIKE '%...%' cho nearest_university, district, title).\n"
            "     + Với role 'admin', thêm điều kiện is_active = true AND COALESCE(is_duplicate, false) = false khi tìm phòng cho thuê.\n"
            "     + Trả về danh sách phòng cụ thể (SELECT title, district, nearest_university, distance_to_university_km, price, area, type_name...) với chart_type = 'table', KHÔNG GROUP BY thống kê chung chung.\n"
            "   - Nếu người dùng hỏi THỐNG KÊ / SO SÁNH / TỔNG QUAN / XU HƯỚNG: dùng GROUP BY, AVG, COUNT phù hợp.\n"
            "4. Luôn đặt alias rõ ràng bằng tiếng Anh không dấu (ví dụ: avg_price, total_listings, district).\n"
            "5. Chọn ĐÚNG loại biểu đồ trực quan ('bar', 'line', 'pie', 'table') — KHÔNG mặc định chọn 'bar' cho mọi câu hỏi:\n"
            "   - 'pie': BẮT BUỘC dùng khi hỏi về tỷ lệ, cơ cấu, phần trăm, phân bổ nguồn cung, phân khúc giá (price_segment), chính chủ vs môi giới (poster_type), loại hình phòng (<= 8 danh mục).\n"
            "   - 'line': BẮT BUỘC dùng khi hỏi xu hướng, biến động giá/nguồn cung theo thời gian (full_date, month, quarter, year). Khi GROUP BY theo thời gian, hãy tạo 1 cột nhãn thời gian duy nhất (ví dụ: TO_CHAR(full_date, 'YYYY-MM') AS month_label).\n"
            "   - 'table': Dùng cho danh sách phòng cụ thể, tin rủi ro cao, hoặc bảng nhiều cột chi tiết.\n"
            "   - 'bar': Dùng khi so sánh giá trị giữa các quận, các trường đại học hoặc top danh mục.\n"
            "6. Đưa ra 1-2 câu nhận định ngắn gọn (Insight) giải thích ý nghĩa dữ liệu bằng tiếng Việt.\n"
            "7. Phản hồi ĐÚNG định dạng JSON sau:\n"
            '{\n  "sql": "SELECT ...",\n  "chart_type": "bar|line|pie|table",\n  "insight": "..."\n}'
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
        """Quy trình toàn diện: Chuyển ngôn ngữ tự nhiên -> SQL -> AST Guard -> Thực thi DB -> Trả kết quả."""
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
