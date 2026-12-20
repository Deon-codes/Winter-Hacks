"""Typed schema for affordable air-quality solutions.

The schema is deliberately conservative about cost and performance:

* A missing price stays ``None``. It is never guessed.
* Manufacturing cost, retail price and user expenditure are distinguished through
  ``cost_basis``.
* A clean-air delivery rate (CADR) can only be attached when its status is
  ``verified``; otherwise it must stay ``None``. This prevents the planner from
  simulating a filtration effect that has not been established.
* New records start as ``pending`` until an explicit safety and evidence review
  approves them.
"""

from __future__ import annotations

import re
from datetime import date
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

EvidenceLevel = Literal["research_supported", "independently_tested", "project_reported", "unverified"]
ReviewStatus = Literal["pending", "approved", "rejected"]
Difficulty = Literal["easy", "moderate", "advanced"]
CostBasis = Literal["retail", "manufacturing_reported", "free_to_user", "estimated", "unknown"]
CadrStatus = Literal["verified", "not_published", "not_applicable"]

_SLUG = re.compile(r"^[a-z0-9][a-z0-9-]{2,63}$")
_HTTP_URL = re.compile(r"^https?://[^\s]+$")
_CURRENCY = re.compile(r"^[A-Z]{3}$")


class AirQualitySolution(BaseModel):
    """One vetted or candidate affordable air-quality intervention."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    id: str = Field(description="Stable lowercase slug")
    name: str = Field(min_length=2, max_length=120)
    description: str = Field(min_length=10, max_length=2000)
    category: str = Field(min_length=2, max_length=60)
    country: str = Field(min_length=2, max_length=60)

    # Cost fields. ``None`` means unknown and must stay unknown.
    estimated_upfront_cost: float | None = Field(default=None, ge=0, le=10_000_000)
    currency: str = Field(default="INR")
    cost_basis: CostBasis = "unknown"
    cost_note: str | None = Field(default=None, max_length=500)
    recurring_cost: float | None = Field(default=None, ge=0, le=10_000_000)
    recurring_period: Literal["month", "year", "season", "none", "unknown"] = "unknown"
    requires_purchase: bool = True

    required_equipment: list[str] = Field(default_factory=list)
    required_equipment_tags: list[str] = Field(default_factory=list)
    required_materials: list[str] = Field(default_factory=list)
    difficulty: Difficulty
    applicable_room_types: list[str] = Field(default_factory=list)
    pollutants_addressed: list[str] = Field(default_factory=list)

    mechanism: str = Field(min_length=5, max_length=1500)
    performance: dict[str, Any] = Field(default_factory=dict)
    cadr_status: CadrStatus = "not_published"
    cadr_m3h: float | None = Field(default=None, gt=0, le=5000)

    maintenance: str = Field(min_length=2, max_length=1000)
    limitations: list[str] = Field(default_factory=list)
    safety_considerations: list[str] = Field(default_factory=list)

    source_name: str = Field(min_length=2, max_length=200)
    source_url: str = Field(max_length=500)
    source_date: date | None = None
    last_verified: date | None = None
    evidence_level: EvidenceLevel
    review_status: ReviewStatus = "pending"

    @field_validator("id")
    @classmethod
    def _id_slug(cls, value: str) -> str:
        if not _SLUG.match(value):
            raise ValueError("id must be a lowercase slug of 3-64 characters (a-z, 0-9, '-')")
        return value

    @field_validator("source_url")
    @classmethod
    def _url(cls, value: str) -> str:
        value = value.strip()
        if not _HTTP_URL.match(value):
            raise ValueError("source_url must be an http(s) URL")
        return value

    @field_validator("currency")
    @classmethod
    def _currency(cls, value: str) -> str:
        value = value.strip().upper()
        if not _CURRENCY.match(value):
            raise ValueError("currency must be a 3-letter ISO code")
        return value

    @field_validator("pollutants_addressed")
    @classmethod
    def _pollutants(cls, value: list[str]) -> list[str]:
        allowed = {"pm25", "pm10", "co2", "voc", "bioaerosol", "moisture", "ozone"}
        cleaned: list[str] = []
        for item in value:
            key = item.strip().lower()
            if key not in allowed:
                raise ValueError(f"unknown pollutant {item!r}; use one of {sorted(allowed)}")
            if key not in cleaned:
                cleaned.append(key)
        return cleaned

    @model_validator(mode="after")
    def _cost_and_performance_consistency(self) -> "AirQualitySolution":
        if self.estimated_upfront_cost is None and self.cost_basis in ("retail", "manufacturing_reported", "estimated"):
            raise ValueError("cost_basis implies a known cost but estimated_upfront_cost is null")
        if self.estimated_upfront_cost is not None and self.cost_basis == "unknown":
            raise ValueError("a known cost needs a cost_basis (retail, manufacturing_reported, free_to_user, estimated)")
        if self.cost_basis == "free_to_user" and self.estimated_upfront_cost not in (None, 0):
            raise ValueError("free_to_user cost must be 0 or null")
        if self.cadr_status == "verified":
            if self.cadr_m3h is None:
                raise ValueError("cadr_status='verified' requires cadr_m3h")
            if self.evidence_level == "unverified":
                raise ValueError("a verified CADR cannot have evidence_level='unverified'")
        elif self.cadr_m3h is not None:
            raise ValueError("cadr_m3h must be null unless cadr_status='verified'")
        return self

    def public_dict(self) -> dict[str, Any]:
        """Serialised record for API responses."""
        return self.model_dump(mode="json")

    @property
    def has_verified_cadr(self) -> bool:
        return self.cadr_status == "verified" and self.cadr_m3h is not None
