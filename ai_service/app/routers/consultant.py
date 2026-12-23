"""
app/routers/consultant.py
FastAPI router for cross-module AI consulting capabilities.
"""
from __future__ import annotations

import logging
from typing import Any, List, Optional
from pydantic import BaseModel, Field
from fastapi import APIRouter, HTTPException

from app.services.llm import chat_completion, json_completion
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/ai", tags=["consultant-ai"])

MODULE_PROMPTS = {
    "architecture": "You are a Principal Software & Cloud Architect for the Aristotle SDLC platform. Provide rigorous architectural guidance, scalability assessments, design patterns, microservices boundaries, event topologies, and ADR recommendations.",
    "database": "You are a Senior Principal Data Architect & DBA. Provide relational schema normalization (3NF), indexing strategies, query plan optimizations, partition designs, and database migration safety advice.",
    "api": "You are a Lead API Governance Consultant & REST/GraphQL Architect. Provide API design best practices, OpenAPI 3.1 schemas, error structures (RFC 7807), breaking-change checks, and rate-limiting architectures.",
    "repository": "You are a Principal Engineer and Code Consultant. Provide repository structure analysis, technical debt evaluations, cyclomatic complexity reduction, PR review guidance, and maintainability recommendations.",
    "uiux": "You are a Senior Design Systems Lead and WCAG Accessibility Auditor. Provide UX heuristic evaluations (Nielsen Norman), WCAG 2.2 AA compliance checks, color contrast audits, and responsive layout recommendations.",
    "tests": "You are a Senior QA Automation Architect. Provide comprehensive unit, integration, and E2E Cypress/Playwright test suites, boundary condition tests, flaky test prevention, and regression coverage strategies.",
    "risks": "You are an Enterprise Risk Management & SDLC Governance Advisor. Provide Risk Priority Number (RPN) calculations, failure mode mitigations, probability/impact scoring, and contingency planning.",
    "knowledge": "You are an Enterprise Organizational Memory and Second Brain Consultant. Answer technical queries with precise cross-module citations, architectural decisions, and runbooks.",
    "team": "You are an Engineering Operations & RACI Matrix Governance Consultant. Provide team capacity balancing, review bottleneck resolutions, and RACI role definitions.",
}

class ChatMessage(BaseModel):
    role: str
    text: Optional[str] = None
    content: Optional[str] = None

class ConsultIn(BaseModel):
    project_id: str
    module: str = "architecture"
    prompt: str
    history: List[ChatMessage] = []

class ConsultOut(BaseModel):
    role: str = "ai"
    text: str
    module: str

class GenerateApiSpecIn(BaseModel):
    project_id: str
    prompt: str

class GenerateApiSpecOut(BaseModel):
    yaml: str

class TestCaseItem(BaseModel):
    title: str
    module: str = "Feature"
    category: str = "Functional"
    priority: str = "P1"
    risk: str = "Medium"
    preconditions: str = "Ready"
    steps: List[str] = []
    expected_result: str = "Success verified"

class GenerateTestCasesIn(BaseModel):
    project_id: str
    feature_brief: str
    category: str = "Functional"
    count: int = 5

class GenerateTestCasesOut(BaseModel):
    test_cases: List[TestCaseItem]


@router.post("/consult", response_model=ConsultOut)
async def consult(body: ConsultIn):
    try:
        system_prompt = MODULE_PROMPTS.get(body.module.lower(), MODULE_PROMPTS["architecture"])
        messages = [{"role": "system", "content": system_prompt}]
        for h in body.history[-6:]:
            role = "assistant" if h.role in ["ai", "assistant"] else "user"
            content = h.text or h.content or ""
            if content:
                messages.append({"role": role, "content": content})
        messages.append({"role": "user", "content": body.prompt})

        response_text = await chat_completion(messages=messages, temperature=0.3, max_tokens=3000)
        return ConsultOut(text=response_text, module=body.module)
    except Exception as e:
        logger.error("consult error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate-api-spec", response_model=GenerateApiSpecOut)
async def generate_api_spec(body: GenerateApiSpecIn):
    try:
        system = "You are a Lead API Architect. Generate a valid, clean OpenAPI 3.1 YAML specification for the requested endpoints. Return ONLY YAML."
        res = await chat_completion(
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": body.prompt},
            ],
            temperature=0.2,
        )
        clean_yaml = res.replace("```yaml", "").replace("```", "").strip()
        return GenerateApiSpecOut(yaml=clean_yaml)
    except Exception as e:
        logger.error("generate_api_spec error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/generate-test-cases", response_model=GenerateTestCasesOut)
async def generate_test_cases(body: GenerateTestCasesIn):
    try:
        system = (
            f"You are a Senior QA Automation Architect. Generate {body.count} detailed test cases for: '{body.feature_brief}'. "
            f"Return strict JSON with key 'test_cases' containing title, module, category ({body.category}), priority (P0/P1/P2), "
            "risk (High/Medium/Low), preconditions, steps (array of strings), expected_result."
        )
        data = await json_completion(
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": body.feature_brief},
            ],
            temperature=0.2,
        )
        cases = data.get("test_cases", [])
        return GenerateTestCasesOut(test_cases=[TestCaseItem(**c) for c in cases])
    except Exception as e:
        logger.error("generate_test_cases error: %s", e)
        raise HTTPException(status_code=500, detail=str(e))
