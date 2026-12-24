"""
app/schemas/requirements.py
Pydantic v2 models for all AI service I/O.
Every endpoint has a clear Input model and typed Output model.
"""
from __future__ import annotations

from typing import Any, Optional
from pydantic import BaseModel, Field


# ── Shared types ──────────────────────────────────────────────────────────────

class RiskItem(BaseModel):
    area:        str
    severity:    str  # "critical" | "high" | "medium" | "low"
    description: str
    mitigation:  str


class BusinessImpact(BaseModel):
    business_value:   str
    risk:             str
    development_cost: str
    timeline:         str
    priority:         str


class EffortEstimation(BaseModel):
    frontend:      str
    backend:       str
    database:      str
    devops:        str
    qa:            str
    documentation: str


# ── Generate Overview ─────────────────────────────────────────────────────────

class OverviewIn(BaseModel):
    project_id:   str
    brief:        str = Field(..., min_length=20, max_length=6000)
    project_name: Optional[str] = None
    industry:     Optional[str] = None


class OverviewOut(BaseModel):
    project_id:            str
    client_name:           str
    business_domain:       str
    industry:              str
    project_type:          str
    expected_users:        str
    expected_traffic:      str
    tech_preference:       str
    methodology:           str
    timeline:              str
    budget:                str
    risk_level:            str
    problem_statement:     str
    current_challenges:    str
    business_opportunity:  str
    expected_outcome:      str
    ai_consultant_summary: str
    priority:              str


# ── Generate Requirements ─────────────────────────────────────────────────────

class GenerateRequirementsIn(BaseModel):
    project_id:            str
    brief:                 str = Field(..., min_length=20, max_length=6000)
    count:                 int = Field(default=10, ge=3, le=25)
    category:              Optional[str] = None
    existing_requirements: list[str] = []


class RequirementItem(BaseModel):
    title:               str
    description:         str
    priority:            str   # critical | high | medium | low
    complexity:          str   # easy | medium | hard
    business_value:      str   # high | medium | low
    category:            str   # functional | non_functional | business
    module:              str
    business_rule:       str
    inputs:              str
    outputs:             str
    validation:          str
    ai_estimated_effort: str
    ai_tags:             list[str] = []


class GenerateRequirementsOut(BaseModel):
    project_id:   str
    requirements: list[RequirementItem]


# ── Requirement → Stories ─────────────────────────────────────────────────────

class RequirementToStoriesIn(BaseModel):
    project_id:              str
    requirement_id:          str
    requirement_title:       Optional[str] = None
    requirement_description: Optional[str] = None


class StoryItem(BaseModel):
    as_role:      str
    i_want:       str
    so_that:      str
    story_points: int = Field(ge=1, le=100)
    priority:     str
    risk:         Optional[str] = None
    epic:         Optional[str] = None


class StoriesOut(BaseModel):
    requirement_id: str
    stories:        list[StoryItem]


# ── Acceptance Criteria ───────────────────────────────────────────────────────

class AcceptanceIn(BaseModel):
    project_id:     str
    requirement_id: str
    story_text:     Optional[str] = None


class AcceptanceCriterionItem(BaseModel):
    given_text: str
    when_text:  str
    then_text:  str


class AcceptanceOut(BaseModel):
    requirement_id: str
    criteria:       list[AcceptanceCriterionItem]


# ── Full Analysis ─────────────────────────────────────────────────────────────

class FullAnalysisIn(BaseModel):
    project_id: str


class AmbiguityItem(BaseModel):
    code:           Optional[str] = None
    text:           str
    recommendation: str


class ConflictItem(BaseModel):
    a:      str
    b:      str
    reason: str


class DuplicateItem(BaseModel):
    codes:  list[str]
    reason: str


class FullAnalysisOut(BaseModel):
    project_id:                str
    quality_score:             int = Field(ge=0, le=100)
    completeness_score:        int = Field(ge=0, le=100)
    ambiguities:               list[AmbiguityItem]
    conflicts:                 list[ConflictItem]
    duplicates:                list[DuplicateItem]
    missing_items:             list[str]
    business_impact:           dict[str, Any]
    effort_estimation:         dict[str, Any]
    tech_suggestions:          list[str]
    architecture_recommendation: str
    risks:                     list[dict[str, Any]]


# ── Refine Requirement ────────────────────────────────────────────────────────

class RefineAction(str):
    pass


class RefineIn(BaseModel):
    requirement_id: str
    action: str = Field(..., pattern="^(improve|simplify|rewrite|explain|estimate|detect_missing)$")


class RefineOut(BaseModel):
    requirement_id: str
    action:         str
    text:           str


# ── Export Doc ────────────────────────────────────────────────────────────────

class ExportDocIn(BaseModel):
    project_id: str
    kind:       str = Field(..., pattern="^(srs|brd|prd)$")


class ExportDocOut(BaseModel):
    project_id: str
    kind:       str
    title:      str
    content_md: str
