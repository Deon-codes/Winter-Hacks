"""Controlled ingestion and source screening for solution records.

This module does not crawl or scrape the web. It defines:

* an allowlist of approved source domains and a ``screen_source`` helper that
  checks a URL against it;
* a ``safety_flags`` screen that rejects unsafe or unsupported interventions;
* ``ingest_solution``, which validates raw records, rejects duplicates and
  safety problems, and stores every accepted record as ``pending``;
* ``approve_solution`` / ``reject_solution``, which make the human review step
  explicit.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import Any, Iterable
from urllib.parse import urlsplit

from pydantic import ValidationError

from aeroguard.solutions.schema import AirQualitySolution

#: Domains that may be used as sources for solution records. New domains should
#: be added only after checking the site's terms of use and attribution rules.
APPROVED_SOURCE_DOMAINS: frozenset[str] = frozenset(
    {
        "projectvayu.com",
        "cdc.gov",
        "epa.gov",
        "ucdavis.edu",
        "corsirosenthalfoundation.org",
        "who.int",
        "niosh.cdc.gov",
        "cleanaircrew.org",
    }
)

#: Terms that indicate an unsafe intervention. Any match blocks approval.
_UNSAFE_PATTERNS: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("ozone generation", re.compile(r"\bozone\s+(generator|generation|machine|producer)\b|\badd\s+ozone\b", re.I)),
    ("ionizer or ozone-emitting device", re.compile(r"\bionizer\b|\bnegative\s+ion\s+generator\b", re.I)),
    ("ultraviolet lamp in occupied space", re.compile(r"\buv[- ]?c\b|\bultraviolet\s+lamp\b|\bgermicidal\s+lamp\b", re.I)),
    ("unsafe electrical modification", re.compile(r"\brewire\b|\bre-?wire\b|\bbypass\s+(the\s+)?(fuse|breaker|safety)\b|\bmains\s+voltage\b|\bunsafe\s+electrical\b|\bremove\s+(the\s+)?fuse\b", re.I)),
    ("harmful chemical treatment", re.compile(r"\bbleach\s+(spray|mist|fog)\b|\bchlorine\s+dioxide\b|\bformaldehyde\s+generator\b", re.I)),
    ("unprotected improvised mains device", re.compile(r"\bexposed\s+wires?\b|\bimprovised\s+mains\b|\btamper(ing)?\s+with\s+the\s+heater\b", re.I)),
)


def safety_flags(raw: dict[str, Any] | AirQualitySolution) -> list[str]:
    """Return human-readable safety concerns found in a record."""
    data = raw.model_dump() if isinstance(raw, AirQualitySolution) else dict(raw)
    text = " ".join(
        str(data.get(key) or "")
        for key in ("name", "description", "mechanism", "maintenance")
    )
    # Safety warnings and limitations are excluded here: they commonly say
    # "do not add ozone generators" and must not be read as the intervention
    # itself recommending that device.
    for key in ("required_equipment", "required_materials"):
        values = data.get(key) or []
        if isinstance(values, list):
            text += " " + " ".join(str(v) for v in values)
    text += " " + " ".join(f"{k}={v}" for k, v in (data.get("performance") or {}).items())
    flags = [name for name, pattern in _UNSAFE_PATTERNS if pattern.search(text)]
    return flags


def screen_source(url: str) -> tuple[bool, str]:
    """Check whether a source URL is on the approved domain allowlist."""
    try:
        parts = urlsplit(url)
    except ValueError:
        return False, "invalid URL"
    if parts.scheme not in ("http", "https") or not parts.hostname:
        return False, "URL must use http(s)"
    host = parts.hostname.lower()
    for domain in APPROVED_SOURCE_DOMAINS:
        if host == domain or host.endswith("." + domain):
            return True, f"approved source domain: {domain}"
    return False, "domain is not on the approved source list; review it before adding it"


@dataclass
class RejectedRecord:
    index: int
    reason: str
    errors: list[dict[str, Any]] = field(default_factory=list)


@dataclass
class IngestResult:
    accepted: list[AirQualitySolution]
    rejected: list[RejectedRecord]


def _norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", " ", text.lower()).strip()


def find_duplicate(candidate: AirQualitySolution, existing: Iterable[AirQualitySolution]) -> AirQualitySolution | None:
    """Return an existing record that duplicates *candidate*, if any."""
    for record in existing:
        if record.id == candidate.id:
            return record
        if _norm(record.name) == _norm(candidate.name):
            return record
        if record.source_url.rstrip("/").lower() == candidate.source_url.rstrip("/").lower() and _norm(record.name) == _norm(candidate.name):
            return record
    return None


def ingest_solutions(raw_records: Iterable[dict[str, Any]], existing: Iterable[AirQualitySolution] | None = None) -> IngestResult:
    """Validate and stage candidate records. Accepted records are always pending."""
    pool = list(existing) if existing is not None else []
    accepted: list[AirQualitySolution] = []
    rejected: list[RejectedRecord] = []
    for index, raw in enumerate(raw_records):
        try:
            data = dict(raw)
            # New submissions can never self-approve and cannot declare a CADR
            # without an explicit verified status.
            data["review_status"] = "pending"
            record = AirQualitySolution.model_validate(data)
        except ValidationError as exc:
            rejected.append(
                RejectedRecord(
                    index=index,
                    reason="schema_validation_failed",
                    errors=[{"loc": ".".join(str(p) for p in e.get("loc", ())), "msg": e.get("msg", "")} for e in exc.errors()],
                )
            )
            continue
        except (TypeError, ValueError) as exc:
            rejected.append(RejectedRecord(index=index, reason=f"invalid_record: {exc}"))
            continue

        flags = safety_flags(record)
        if flags:
            rejected.append(RejectedRecord(index=index, reason="unsafe: " + "; ".join(flags)))
            continue
        duplicate = find_duplicate(record, [*pool, *accepted])
        if duplicate is not None:
            rejected.append(RejectedRecord(index=index, reason=f"duplicate of {duplicate.id!r}"))
            continue
        source_ok, source_note = screen_source(record.source_url)
        if not source_ok:
            rejected.append(RejectedRecord(index=index, reason=f"source not approved: {source_note}"))
            continue
        accepted.append(record)
    return IngestResult(accepted=accepted, rejected=rejected)


def approve_solution(record: AirQualitySolution, reviewer: str) -> AirQualitySolution:
    """Approve a pending record after human review. Blocks unsafe records."""
    if not reviewer.strip():
        raise ValueError("a reviewer name is required to approve a solution")
    flags = safety_flags(record)
    if flags:
        raise ValueError("cannot approve unsafe record: " + "; ".join(flags))
    if record.cadr_status == "verified" and record.evidence_level == "unverified":
        raise ValueError("cannot approve a verified CADR with unverified evidence")
    return record.model_copy(update={"review_status": "approved"})


def reject_solution(record: AirQualitySolution, reason: str) -> AirQualitySolution:
    if not reason.strip():
        raise ValueError("a rejection reason is required")
    return record.model_copy(update={"review_status": "rejected"})
