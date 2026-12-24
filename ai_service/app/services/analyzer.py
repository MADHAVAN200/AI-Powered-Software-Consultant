"""
app/services/analyzer.py
AI orchestration layer — calls LLM service and returns typed Pydantic models.
This is the "brain" of the AI service.
"""
from __future__ import annotations

import logging
from typing import Any

from app.services.llm import chat_completion, json_completion
from app.services import prompts
from app.schemas.requirements import (
    OverviewIn, OverviewOut,
    GenerateRequirementsIn, GenerateRequirementsOut, RequirementItem,
    RequirementToStoriesIn, StoriesOut, StoryItem,
    AcceptanceIn, AcceptanceOut, AcceptanceCriterionItem,
    FullAnalysisIn, FullAnalysisOut,
    RefineIn, RefineOut,
    ExportDocIn, ExportDocOut,
)

logger = logging.getLogger(__name__)


# ── Generate Overview ─────────────────────────────────────────────────────────
async def generate_overview(body: OverviewIn) -> OverviewOut:
    result = await json_completion(
        messages=[
            {"role": "system", "content": prompts.OVERVIEW_SYSTEM},
            {"role": "user",   "content": body.brief},
        ],
        temperature=0.3,
    )
    return OverviewOut(
        project_id=body.project_id,
        client_name=result.get("client_name", ""),
        business_domain=result.get("business_domain", ""),
        industry=result.get("industry", ""),
        project_type=result.get("project_type", ""),
        expected_users=result.get("expected_users", ""),
        expected_traffic=result.get("expected_traffic", ""),
        tech_preference=result.get("tech_preference", ""),
        methodology=result.get("methodology", ""),
        timeline=result.get("timeline", ""),
        budget=result.get("budget", ""),
        risk_level=result.get("risk_level", "medium"),
        problem_statement=result.get("problem_statement", ""),
        current_challenges=result.get("current_challenges", ""),
        business_opportunity=result.get("business_opportunity", ""),
        expected_outcome=result.get("expected_outcome", ""),
        ai_consultant_summary=result.get("ai_consultant_summary", ""),
        priority=result.get("priority", "medium"),
    )


# ── Generate Requirements ─────────────────────────────────────────────────────
async def generate_requirements(body: GenerateRequirementsIn) -> GenerateRequirementsOut:
    system_prompt = prompts.GENERATE_REQUIREMENTS_SYSTEM.format(count=body.count)

    user_content = body.brief
    if body.existing_requirements:
        user_content += f"\n\nAlready existing requirements (avoid duplicates):\n" + \
                        "\n".join(f"- {r}" for r in body.existing_requirements)
    if body.category:
        user_content += f"\n\nFocus on category: {body.category}"

    result = await json_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.4,
        max_tokens=6000,
    )

    raw_reqs = result.get("requirements", [])
    requirements = []
    for r in raw_reqs:
        requirements.append(RequirementItem(
            title=r.get("title", ""),
            description=r.get("description", ""),
            priority=r.get("priority", "medium"),
            complexity=r.get("complexity", "medium"),
            business_value=r.get("business_value", "medium"),
            category=r.get("category", "functional"),
            module=r.get("module", ""),
            business_rule=r.get("business_rule", ""),
            inputs=r.get("inputs", ""),
            outputs=r.get("outputs", ""),
            validation=r.get("validation", ""),
            ai_estimated_effort=r.get("ai_estimated_effort", ""),
            ai_tags=r.get("ai_tags", []),
        ))

    return GenerateRequirementsOut(
        project_id=body.project_id,
        requirements=requirements,
    )


# ── Requirement → Stories ─────────────────────────────────────────────────────
async def requirement_to_stories(body: RequirementToStoriesIn) -> StoriesOut:
    user_content = (
        f"Title: {body.requirement_title or 'N/A'}\n\n"
        f"Description: {body.requirement_description or 'N/A'}"
    )

    result = await json_completion(
        messages=[
            {"role": "system", "content": prompts.REQUIREMENT_TO_STORIES_SYSTEM},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.4,
    )

    stories = []
    for s in result.get("stories", []):
        stories.append(StoryItem(
            as_role=s.get("as_role", "User"),
            i_want=s.get("i_want", ""),
            so_that=s.get("so_that", ""),
            story_points=max(1, int(s.get("story_points", 3))),
            priority=s.get("priority", "medium"),
            risk=s.get("risk"),
            epic=s.get("epic"),
        ))

    return StoriesOut(requirement_id=body.requirement_id, stories=stories)


# ── Acceptance Criteria ───────────────────────────────────────────────────────
async def generate_acceptance(body: AcceptanceIn) -> AcceptanceOut:
    user_content = body.story_text or f"Requirement ID: {body.requirement_id}"

    result = await json_completion(
        messages=[
            {"role": "system", "content": prompts.ACCEPTANCE_CRITERIA_SYSTEM},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.3,
    )

    criteria = []
    for c in result.get("criteria", []):
        criteria.append(AcceptanceCriterionItem(
            given_text=c.get("given_text", c.get("given", "")),
            when_text=c.get("when_text",  c.get("when",  "")),
            then_text=c.get("then_text",  c.get("then",  "")),
        ))

    return AcceptanceOut(requirement_id=body.requirement_id, criteria=criteria)


# ── Full Analysis ─────────────────────────────────────────────────────────────
async def full_analysis(
    body: FullAnalysisIn,
    context_data: dict[str, Any],
) -> FullAnalysisOut:
    """
    context_data expected: { overview, requirements, nfrs }
    These are fetched by the router from the Node backend (or passed by it).
    """
    overview = context_data.get("overview", {})
    reqs     = context_data.get("requirements", [])
    nfrs     = context_data.get("nfrs", [])

    req_lines = "\n".join(
        f"- [{r.get('code','?')}] ({r.get('priority','?')}/{r.get('category','?')}) "
        f"{r.get('title','')}: {r.get('description','')[:200]}"
        for r in reqs
    )
    nfr_lines = "\n".join(
        f"- {n.get('category','?')}: {n.get('metric','')} = {n.get('target_value','')}"
        for n in nfrs
    )

    user_content = (
        f"PROJECT OVERVIEW:\n{overview}\n\n"
        f"REQUIREMENTS ({len(reqs)}):\n{req_lines}\n\n"
        f"NON-FUNCTIONAL REQUIREMENTS:\n{nfr_lines}"
    )

    result = await json_completion(
        messages=[
            {"role": "system", "content": prompts.FULL_ANALYSIS_SYSTEM},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.2,
        max_tokens=5000,
    )

    return FullAnalysisOut(
        project_id=body.project_id,
        quality_score=int(result.get("quality_score", 0)),
        completeness_score=int(result.get("completeness_score", 0)),
        ambiguities=result.get("ambiguities", []),
        conflicts=result.get("conflicts", []),
        duplicates=result.get("duplicates", []),
        missing_items=result.get("missing_items", []),
        business_impact=result.get("business_impact", {}),
        effort_estimation=result.get("effort_estimation", {}),
        tech_suggestions=result.get("tech_suggestions", []),
        architecture_recommendation=result.get("architecture_recommendation", ""),
        risks=result.get("risks", []),
    )


# ── Refine Requirement ────────────────────────────────────────────────────────
async def refine_requirement(
    body: RefineIn,
    req_title: str,
    req_description: str,
) -> RefineOut:
    system_prompt = f"You are a senior Business Analyst. {prompts.REFINE_PROMPTS[body.action]}"
    user_content  = f"Title: {req_title}\n\nDescription: {req_description or ''}"

    text = await chat_completion(
        messages=[
            {"role": "system", "content": system_prompt},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.3,
        max_tokens=1500,
    )

    return RefineOut(requirement_id=body.requirement_id, action=body.action, text=text)


# ── Export Document ───────────────────────────────────────────────────────────
async def export_doc(
    body: ExportDocIn,
    context_data: dict[str, Any],
) -> ExportDocOut:
    """
    context_data: { overview, requirements, nfrs, stories, acceptance_criteria }
    """
    system = prompts.DOC_SYSTEM_MAP[body.kind]
    titles = {"srs": "Software Requirements Specification", "brd": "Business Requirements Document", "prd": "Product Requirements Document"}

    user_content = f"""PROJECT DATA:

OVERVIEW:
{context_data.get('overview', {})}

REQUIREMENTS ({len(context_data.get('requirements', []))} total):
{_format_requirements(context_data.get('requirements', []))}

NON-FUNCTIONAL REQUIREMENTS:
{_format_nfrs(context_data.get('nfrs', []))}

USER STORIES:
{_format_stories(context_data.get('stories', []))}

ACCEPTANCE CRITERIA:
{_format_ac(context_data.get('acceptance_criteria', []))}"""

    content_md = await chat_completion(
        messages=[
            {"role": "system", "content": system},
            {"role": "user",   "content": user_content},
        ],
        temperature=0.3,
        max_tokens=8000,
    )

    return ExportDocOut(
        project_id=body.project_id,
        kind=body.kind,
        title=titles[body.kind],
        content_md=content_md,
    )


# ── Formatting helpers ────────────────────────────────────────────────────────

def _format_requirements(reqs: list[dict]) -> str:
    lines = []
    for r in reqs:
        lines.append(
            f"[{r.get('code','?')}] {r.get('title','')} "
            f"(priority={r.get('priority','?')}, complexity={r.get('complexity','?')}, "
            f"module={r.get('module','?')})\n"
            f"  Description: {r.get('description','')[:300]}\n"
            f"  Business rule: {r.get('business_rule','')}"
        )
    return "\n\n".join(lines) if lines else "None"


def _format_nfrs(nfrs: list[dict]) -> str:
    return "\n".join(
        f"- {n.get('category','?')}: {n.get('metric','')} = {n.get('target_value','')}"
        for n in nfrs
    ) or "None"


def _format_stories(stories: list[dict]) -> str:
    return "\n".join(
        f"- [{s.get('code','?')}] As a {s.get('as_role','?')}, "
        f"I want {s.get('i_want','')}, so that {s.get('so_that','')}"
        for s in stories
    ) or "None"


def _format_ac(ac: list[dict]) -> str:
    return "\n".join(
        f"- Given {c.get('given_text','')}, When {c.get('when_text','')}, Then {c.get('then_text','')}"
        for c in ac
    ) or "None"
