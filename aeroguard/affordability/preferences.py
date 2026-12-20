"""User affordability preferences and planning modes.

Preferences are optional. A skipped question stays ``None``; it is never treated
as an answer. The derived mode never assumes that the user can buy equipment.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

from aeroguard.schemas.room import Room

PlanningMode = Literal["current_equipment", "no_purchase", "affordable_alternatives"]


class AffordabilityPreferences(BaseModel):
    """Optional affordability answers from onboarding or settings."""

    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    planning_mode: PlanningMode = "current_equipment"
    owns_purifier: bool | None = None
    has_table_fan: bool | None = None
    has_exhaust_fan: bool | None = None
    willing_to_purchase: bool | None = None
    budget: float | None = Field(default=None, ge=0, le=10_000_000)
    currency: str = "INR"
    prefer_no_cost: bool = False

    @field_validator("currency")
    @classmethod
    def _currency(cls, value: str) -> str:
        value = value.strip().upper()
        if len(value) != 3 or not value.isalpha():
            raise ValueError("currency must be a 3-letter ISO code")
        return value

    @model_validator(mode="after")
    def _consistent(self) -> "AffordabilityPreferences":
        if self.budget == 0 and self.planning_mode == "affordable_alternatives":
            raise ValueError("a zero budget cannot be used with affordable_alternatives; use no_purchase")
        return self

    # ------------------------------------------------------------------
    # Derived behaviour
    # ------------------------------------------------------------------
    @property
    def zero_spend(self) -> bool:
        """True when no purchase may be recommended."""
        return (
            self.prefer_no_cost
            or self.budget == 0
            or self.willing_to_purchase is False
            or self.planning_mode == "no_purchase"
        )

    @property
    def effective_mode(self) -> PlanningMode:
        if self.zero_spend:
            return "no_purchase"
        if self.planning_mode == "affordable_alternatives" and self.willing_to_purchase is not False:
            return "affordable_alternatives"
        return "current_equipment"

    def equipment_tags(self, room: Room | None = None) -> list[str]:
        """Equipment tags for solution compatibility, from known answers only."""
        tags: list[str] = []
        owns_purifier = self.owns_purifier
        if owns_purifier is None and room is not None:
            owns_purifier = room.purifier is not None
        if owns_purifier:
            tags.append("purifier")
        if self.has_table_fan:
            tags.append("fan")
        if self.has_exhaust_fan:
            tags.append("exhaust_fan")
        if room is not None:
            tags.append("window")
        return tags

    def unknown_answers(self) -> list[str]:
        """Return questions that were skipped (used to avoid pretending they were answered)."""
        unknown: list[str] = []
        if self.owns_purifier is None:
            unknown.append("purifier ownership")
        if self.has_table_fan is None:
            unknown.append("table or ceiling fan")
        if self.has_exhaust_fan is None:
            unknown.append("exhaust fan")
        if self.willing_to_purchase is None:
            unknown.append("willingness to purchase")
        if self.budget is None and not self.zero_spend:
            unknown.append("budget")
        return unknown


DEFAULT_PREFERENCES = AffordabilityPreferences()
