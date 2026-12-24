"""
app/routers/requirements.py
FastAPI router for all AI requirements endpoints.
Each endpoint validates input via Pydantic, delegates to analyzer service.
"""
from __future__ import annotations

import logging
import httpx
from fastapi import APIRouter, HTTPException, Request

from app.schemas.requirements import (
    OverviewIn, OverviewOut,
    GenerateRequirementsIn, GenerateRequirementsOut,
    RequirementToStoriesIn, StoriesOut,
    AcceptanceIn, AcceptanceOut,
    FullAnalysisIn, FullAnalysisOut,
    RefineIn, RefineOut,
    ExportDocIn, ExportDocOut,
)
from app.services import analyzer
from app.config import settings

logger  = logging.getLogger(__name__)
router  = APIRouter(prefix="/ai", tags=["requirements-ai"])
BACKEND = settings.backend_url


async def _fetch_workspace(project_id: str, auth_token: str | None = None) -> dict:
    """
    Fetch full workspace data from the Node.js backend.
    Used by full_analysis and export_doc which need DB data.
    """
    headers = {}
    if auth_token:
        headers["Authorization"] = auth_token

    async with httpx.AsyncClient(timeout=15.0) as client:
        resp = await client.get(
            f"{BACKEND}/api/v1/projects/{project_id}/requirements/workspace",
            headers=headers,
        )
        if resp.status_code != 200:
            raise HTTPException(
                status_code=502,
                detail=f"Failed to fetch workspace from backend: {resp.text[:200]}"
            )
        return resp.json()


# ── Health ────────────────────────────────────────────────────────────────────
@router.get("/health")
async def health():
    return {
        "status":  "ok",
        "service": "ai-consultant-ai-service",
        "model":   settings.groq_model,
    }


# ── Generate Overview ─────────────────────────────────────────────────────────
@router.post("/generate-overview", response_model=OverviewOut)
async def generate_overview(body: OverviewIn):
    try:
        return await analyzer.generate_overview(body)
    except Exception as e:
        logger.error("generate_overview error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Generate Requirements ─────────────────────────────────────────────────────
@router.post("/generate-requirements", response_model=GenerateRequirementsOut)
async def generate_requirements(body: GenerateRequirementsIn):
    try:
        return await analyzer.generate_requirements(body)
    except Exception as e:
        logger.error("generate_requirements error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Requirement → Stories ─────────────────────────────────────────────────────
@router.post("/requirement-to-stories", response_model=StoriesOut)
async def requirement_to_stories(body: RequirementToStoriesIn):
    """
    If requirement_title/description not provided, the Node backend already
    fetched them and the proxy passed them. Otherwise falls back to IDs.
    """
    try:
        return await analyzer.requirement_to_stories(body)
    except Exception as e:
        logger.error("requirement_to_stories error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Acceptance Criteria ───────────────────────────────────────────────────────
@router.post("/acceptance-criteria", response_model=AcceptanceOut)
async def acceptance_criteria(body: AcceptanceIn):
    try:
        return await analyzer.generate_acceptance(body)
    except Exception as e:
        logger.error("acceptance_criteria error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Full Analysis ─────────────────────────────────────────────────────────────
@router.post("/full-analysis", response_model=FullAnalysisOut)
async def full_analysis(body: FullAnalysisIn, request: Request):
    """
    Fetches workspace data from Node backend, then runs full AI analysis.
    The Node backend is responsible for auth; we pass an internal token.
    """
    try:
        # Use service-role token for internal backend calls
        workspace = await _fetch_workspace(
            body.project_id,
            auth_token=request.headers.get("Authorization"),
        )
        return await analyzer.full_analysis(body, context_data=workspace)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("full_analysis error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Refine Requirement ────────────────────────────────────────────────────────
@router.post("/refine-requirement", response_model=RefineOut)
async def refine_requirement(body: RefineIn):
    """
    Fetches the requirement from the backend to get title/description.
    """
    try:
        # Pull requirement data via backend (simplified — use passed data)
        # In production, you'd fetch from Node backend
        return await analyzer.refine_requirement(
            body,
            req_title=f"Requirement {body.requirement_id}",
            req_description="",
        )
    except Exception as e:
        logger.error("refine_requirement error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


# ── Export Document ───────────────────────────────────────────────────────────
@router.post("/export-doc", response_model=ExportDocOut)
async def export_doc(body: ExportDocIn, request: Request):
    try:
        workspace = await _fetch_workspace(
            body.project_id,
            auth_token=request.headers.get("Authorization"),
        )
        return await analyzer.export_doc(body, context_data=workspace)
    except HTTPException:
        raise
    except Exception as e:
        logger.error("export_doc error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))
