"""Tests for the affordable solutions library, ranking and ingestion."""

from __future__ import annotations

import pytest
from pydantic import ValidationError

from aeroguard.solutions import (
    AirQualitySolution,
    SolutionQuery,
    approve_solution,
    find_duplicate,
    get_solution,
    ingest_solutions,
    rank_solutions,
    safety_flags,
    screen_source,
    seed_solutions,
)


def _record(**overrides) -> AirQualitySolution:
    base = {
        "id": "test-filter",
        "name": "Test fan filter",
        "description": "A test record for an existing fan filter.",
        "category": "fan-mounted-filtration",
        "country": "India",
        "estimated_upfront_cost": None,
        "currency": "INR",
        "cost_basis": "unknown",
        "cost_note": "Price not verified.",
        "requires_purchase": False,
        "required_equipment": ["table fan"],
        "required_equipment_tags": ["fan"],
        "required_materials": [],
        "difficulty": "easy",
        "applicable_room_types": ["bedroom"],
        "pollutants_addressed": ["pm25"],
        "mechanism": "A fan pushes air through filter media.",
        "performance": {},
        "cadr_status": "not_published",
        "maintenance": "Replace the filter when dirty.",
        "limitations": ["No CADR published."],
        "safety_considerations": ["Do not modify the fan wiring."],
        "source_name": "Example project page",
        "source_url": "https://www.projectvayu.com/technology.html",
        "evidence_level": "project_reported",
        "review_status": "pending",
    }
    base.update(overrides)
    return AirQualitySolution.model_validate(base)


def test_seed_catalog_is_valid_approved_and_safe():
    records = seed_solutions()
    assert len(records) >= 4
    for record in records:
        assert record.review_status == "approved"
        assert record.source_url.startswith("https://")
        assert safety_flags(record) == []
        assert record.cadr_m3h is None or record.cadr_status == "verified"


def test_missing_price_stays_unknown():
    record = _record()
    assert record.estimated_upfront_cost is None
    assert record.cost_basis == "unknown"
    with pytest.raises(ValidationError):
        _record(estimated_upfront_cost=140.0, cost_basis="unknown")


def test_manufacturing_cost_is_not_retail():
    vayu = next(r for r in seed_solutions() if r.id == "project-vayu-filter")
    assert vayu.estimated_upfront_cost == 140.0
    assert vayu.cost_basis == "manufacturing_reported"
    assert "manufacturing cost" in (vayu.cost_note or "").lower()


def test_cadr_cannot_be_fabricated():
    with pytest.raises(ValidationError):
        _record(cadr_m3h=250.0, cadr_status="not_published")
    with pytest.raises(ValidationError):
        _record(cadr_status="verified", cadr_m3h=None)
    with pytest.raises(ValidationError):
        _record(cadr_status="verified", cadr_m3h=250.0, evidence_level="unverified")
    verified = _record(cadr_status="verified", cadr_m3h=250.0, evidence_level="independently_tested")
    assert verified.has_verified_cadr


def test_unsafe_record_is_rejected_on_ingest():
    unsafe = _record(
        id="ozone-device",
        name="Ozone generator air cleaner",
        description="An ozone generator that emits ozone into the room.",
        mechanism="Generates ozone to oxidise pollutants.",
    ).model_dump(mode="json")
    result = ingest_solutions([unsafe])
    assert result.accepted == []
    assert result.rejected and "unsafe" in result.rejected[0].reason


def test_new_records_are_pending_and_duplicates_detected():
    candidate = _record(review_status="approved").model_dump(mode="json")
    accepted = ingest_solutions([candidate])
    assert len(accepted.accepted) == 1
    assert accepted.accepted[0].review_status == "pending"
    duplicate = ingest_solutions([candidate], existing=accepted.accepted)
    assert duplicate.accepted == []
    assert "duplicate" in duplicate.rejected[0].reason
    assert find_duplicate(accepted.accepted[0], accepted.accepted) is not None


def test_unapproved_source_is_rejected():
    assert screen_source("https://example.com/filter")[0] is False
    assert screen_source("https://www.epa.gov/indoor-air-quality-iaq")[0] is True
    raw = _record().model_dump(mode="json")
    raw["source_url"] = "https://example.com/unverified"
    result = ingest_solutions([raw])
    assert result.accepted == []
    assert "source" in result.rejected[0].reason


def test_approval_requires_reviewer_and_blocks_unsafe():
    record = _record()
    with pytest.raises(ValueError):
        approve_solution(record, "   ")
    approved = approve_solution(record, "reviewer")
    assert approved.review_status == "approved"
    unsafe = _record(
        id="ionizer",
        name="Ionizer",
        description="An ionizer for the room.",
        mechanism="Releases ions to clump particles.",
    )
    with pytest.raises(ValueError):
        approve_solution(unsafe, "reviewer")


def test_ranking_only_returns_approved_records():
    approved = _record(id="approved-filter", name="Approved filter", review_status="approved")
    pending = _record(id="pending-filter", name="Pending filter", review_status="pending")
    result = rank_solutions(
        SolutionQuery(available_equipment=["fan"], limit=10),
        records=[approved, pending],
    )
    ids = [r.solution.id for r in result.recommendations]
    assert "approved-filter" in ids
    assert "pending-filter" not in ids
    assert get_solution("pending-filter", [approved, pending]) is None


def test_zero_spending_excludes_purchases():
    result = rank_solutions(SolutionQuery(zero_spend=True, budget=0, available_equipment=["window"]))
    assert result.recommendations
    for item in result.recommendations:
        assert item.solution.requires_purchase is False
    assert result.excluded_summary["cost_or_purchase"] >= 1


def test_budget_and_equipment_are_honoured():
    without_fan = rank_solutions(SolutionQuery(budget=500, available_equipment=["window"]))
    assert all("project-vayu-filter" != r.solution.id for r in without_fan.recommendations)
    small_budget = rank_solutions(
        SolutionQuery(budget=100, available_equipment=["fan", "window"]),
        records=[
            _record(
                id="pricey-filter",
                name="Pricey filter",
                estimated_upfront_cost=400.0,
                cost_basis="retail",
                requires_purchase=True,
                review_status="approved",
            )
        ],
    )
    assert small_budget.recommendations == []
    assert small_budget.excluded_summary["cost_or_purchase"] == 1


def test_ranking_preserves_evidence_and_explains_cost_basis():
    result = rank_solutions(SolutionQuery(budget=500, available_equipment=["fan", "window"]))
    vayu = next(r for r in result.recommendations if r.solution.id == "project-vayu-filter")
    assert vayu.solution.evidence_level == "project_reported"
    assert any("manufacturing cost" in w.lower() for w in vayu.warnings)
    assert any("project-reported" in reason.lower() for reason in vayu.reasons)


def test_unknown_price_is_not_a_cheap_price():
    result = rank_solutions(
        SolutionQuery(available_equipment=["box_fan"], budget=1000),
        records=[_record(id="unknown-cost", name="Unknown cost", required_equipment_tags=["box_fan"], review_status="approved")],
    )
    assert result.recommendations
    assert any("unknown" in w.lower() for w in result.recommendations[0].warnings)
    assert result.recommendations[0].solution.estimated_upfront_cost is None


def test_no_match_returns_empty_without_inventing():
    result = rank_solutions(SolutionQuery(available_equipment=[], pollutant="co2", budget=0))
    assert result.recommendations == []
    assert "does not invent" in result.note
