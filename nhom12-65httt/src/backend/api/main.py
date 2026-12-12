from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from src.backend.api.routers import admin_bi, auth, bi, chatbot, interactions, listings, map as map_router, recommendations, reports, stubs
from src.backend.config.settings import settings
from src.backend.database.supabase_client import get_supabase_client

app = FastAPI(
    title="Smart Rental Housing API",
    description="Backend API cho Hệ thống tìm kiếm nhà thuê thông minh (Hà Nội) - Nhóm 12 (65HTTT)",
    version="1.1.0",
)

cors_origins = [origin.strip() for origin in settings.CORS_ORIGINS.split(",") if origin.strip()]
if not cors_origins:
    cors_origins = ["http://localhost:5173", "http://127.0.0.1:5173"]

app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(listings.router)
app.include_router(map_router.router)
app.include_router(recommendations.router)
app.include_router(interactions.router)
app.include_router(reports.router)
app.include_router(admin_bi.router)
app.include_router(bi.router)
app.include_router(chatbot.router)
app.include_router(auth.router)
app.include_router(stubs.router)


@app.get("/")
def read_root():
    return {
        "project": "Hệ Thống Tìm Kiếm Nhà Thuê Thông Minh",
        "group": "Nhóm 12 - 65HTTT",
        "status": "online",
        "version": "1.1.0",
    }


@app.get("/health")
def health_check():
    """Kiểm tra trạng thái API, kết nối Supabase và cấu hình Gemini API."""
    supabase_connected = False
    supabase_error = None
    try:
        db = get_supabase_client()
        db.table("dim_property_type").select("property_type_id").limit(1).execute()
        supabase_connected = True
    except Exception as exc:
        supabase_error = str(exc)

    gemini_configured = bool((settings.GEMINI_API_KEY or "").strip())
    payload = {
        "status": "healthy" if supabase_connected else "degraded",
        "supabase_connected": supabase_connected,
        "gemini_configured": gemini_configured,
        "gemini_model": settings.GEMINI_MODEL,
    }
    if supabase_error:
        payload["supabase_error"] = supabase_error
    return payload
