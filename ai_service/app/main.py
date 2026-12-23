"""
app/main.py
FastAPI application entry point.
"""
from __future__ import annotations

import logging
import httpx

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.config import settings
from app.routers import requirements as req_router
from app.routers import consultant as consult_router

# ── Logging ───────────────────────────────────────────────────────────────────
logging.basicConfig(
    level=logging.DEBUG if settings.debug else logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger(__name__)

# ── FastAPI App ───────────────────────────────────────────────────────────────
app = FastAPI(
    title="AI Consultant — AI Service",
    description="Python FastAPI microservice providing AI-powered requirements engineering capabilities via Groq LLaMA-3.3-70B.",
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# ── CORS ──────────────────────────────────────────────────────────────────────
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.origins_list,
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

@app.middleware("http")
async def validate_session(request, call_next):
    if request.url.path in ("/", "/ai/health"):
        return await call_next(request)
    authorization = request.headers.get("Authorization")
    if not authorization:
        return JSONResponse(status_code=401, content={"error": "Authentication required"})
    try:
        async with httpx.AsyncClient(timeout=10.0) as client:
            result = await client.get(f"{settings.backend_url}/api/v1/auth/me", headers={"Authorization": authorization})
        if result.status_code == 200 and result.json().get("mfa_required"):
            return JSONResponse(status_code=403, content={"error": "MFA enrollment required"})
        if result.status_code != 200:
            return JSONResponse(status_code=401, content={"error": "Invalid or expired session"})
    except httpx.HTTPError:
        return JSONResponse(status_code=503, content={"error": "Authentication service unavailable"})
    return await call_next(request)

# ── Routers ───────────────────────────────────────────────────────────────────
app.include_router(req_router.router)
app.include_router(consult_router.router)


# ── Root ──────────────────────────────────────────────────────────────────────
@app.get("/", include_in_schema=False)
async def root():
    return JSONResponse({
        "service": "AI Consultant — AI Service",
        "version": "1.0.0",
        "docs":    "/docs",
        "health":  "/ai/health",
    })


# ── Startup event ─────────────────────────────────────────────────────────────
@app.on_event("startup")
async def on_startup():
    logger.info("🐍  AI Service starting up")
    logger.info("   Model: %s", settings.groq_model)
    logger.info("   Backend: %s", settings.backend_url)
    logger.info("   CORS origins: %s", settings.origins_list)
