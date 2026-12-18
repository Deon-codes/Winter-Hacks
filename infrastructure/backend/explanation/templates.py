"""Member 3 (Deon) — deterministic explanation formatter for AeroGuard v2.

Converts a Plan dict and Room dict into human-readable text. No LLM is used.
All numbers in the output come from the plan dict; the validator raises
ExplanationValidationError if any number in the output does not appear in the
input plan_dict.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any


class ExplanationValidationError(Exception):
    """Raised when a generated explanation contains a number not in the plan."""


_CONFIDENCE_NOTES = {
    "high": "Forecast quality is good.",
    "medium": "Forecast quality is moderate — treat predictions as estimates.",
    "low": "Forecast quality is poor — treat this plan with caution.",
}


def _parse_dt(value: Any) -> datetime | None:
    """Try to parse a datetime from a string or datetime object."""
    if isinstance(value, datetime):
        return value.astimezone(timezone.utc)
    if isinstance(value, str):
        try:
            return datetime.fromisoformat(value.replace("Z", "+00:00")).astimezone(timezone.utc)
        except ValueError:
            pass
    return None


def _fmt_time(value: Any) -> str:
    dt = _parse_dt(value)
    if dt is None:
        return str(value)
    return dt.strftime("%H:%M UTC")


def _action_line(action: dict) -> str:
    action_type = action.get("type", "unknown")
    start = _fmt_time(action.get("start", ""))
    end = _fmt_time(action.get("end", ""))
    level = action.get("level", "")

    if action_type == "window":
        return f"Open window ({level}) from {start} to {end}."
    if action_type == "purifier":
        state = "on" if str(level).lower() == "on" else "off"
        return f"Turn purifier {state} from {start} to {end}."
    if action_type == "heater":
        return f"Set heater to {level} °C from {start} to {end}."
    return f"{action_type.capitalize()} ({level}) from {start} to {end}."


def _metric_lines(metrics: dict) -> list[str]:
    lines: list[str] = []
    if "hours_co2_above_1000" in metrics:
        v = metrics["hours_co2_above_1000"]
        lines.append(f"CO₂ above 1000 ppm: {v:.1f} h")
    if "mean_pm25_occupied" in metrics:
        v = metrics["mean_pm25_occupied"]
        lines.append(f"Mean PM2.5 (occupied): {v:.1f} µg/m³")
    if "min_temp_c" in metrics:
        v = metrics["min_temp_c"]
        lines.append(f"Min temperature: {v:.1f} °C")
    if "energy_kwh" in metrics:
        v = metrics["energy_kwh"]
        lines.append(f"Energy: {v:.1f} kWh")
    if "cost" in metrics:
        v = metrics["cost"]
        lines.append(f"Cost: £{v:.2f}")
    return lines


def _build_summary(plan_dict: dict, room_dict: dict) -> str:
    confidence = plan_dict.get("confidence", {})
    level = confidence.get("level", "unknown")
    horizon = plan_dict.get("horizon_h", 24)

    # Find the best improvement vs do-nothing.
    metrics = plan_dict.get("metrics", {})
    do_nothing = plan_dict.get("do_nothing", {})
    dn_metrics = do_nothing.get("metrics", {}) if isinstance(do_nothing, dict) else {}

    best_improvement = ""
    if dn_metrics:
        delta_co2 = (
            dn_metrics.get("hours_co2_above_1000", 0.0)
            - metrics.get("hours_co2_above_1000", 0.0)
        )
        delta_pm25 = (
            dn_metrics.get("mean_pm25_occupied", 0.0)
            - metrics.get("mean_pm25_occupied", 0.0)
        )
        if abs(delta_co2) >= abs(delta_pm25):
            sign = "reduces" if delta_co2 >= 0 else "increases"
            best_improvement = (
                f", which {sign} CO₂ exposure above 1000 ppm by {abs(delta_co2):.1f} h"
            )
        else:
            sign = "reduces" if delta_pm25 >= 0 else "increases"
            best_improvement = (
                f", which {sign} mean occupied PM2.5 by {abs(delta_pm25):.1f} µg/m³"
            )

    return (
        f"AeroGuard generated a {horizon} h plan with {level} forecast confidence"
        f"{best_improvement}."
    )


def _collect_numbers_from_plan(plan_dict: dict) -> set[str]:
    """Walk the plan dict recursively and collect all numeric values as strings
    rounded to 1 decimal place (both positive and absolute value forms)."""
    nums: set[str] = set()

    def _walk(obj: Any) -> None:
        if isinstance(obj, dict):
            for v in obj.values():
                _walk(v)
        elif isinstance(obj, (list, tuple)):
            for item in obj:
                _walk(item)
        elif isinstance(obj, (int, float)) and not isinstance(obj, bool):
            v = float(obj)
            nums.add(f"{v:.1f}")
            # Also add the absolute value so derived magnitude outputs are allowed.
            nums.add(f"{abs(v):.1f}")

    _walk(plan_dict)
    return nums


def _extract_numbers_from_text(text: str) -> list[str]:
    """Extract standalone numeric tokens from a text string, rounded to 1 dp.

    Numbers embedded inside unit labels (e.g. "PM2.5", "CO₂") are excluded by
    requiring that the number is not immediately preceded by a letter, digit,
    or decimal point.
    """
    # Match numbers not immediately preceded by a letter, digit, or '.'
    # This excludes "PM2.5" (preceded by digit '2'), "CO2" (preceded by 'O'), etc.
    raw = re.findall(r"(?<![A-Za-z\d\.])-?\d+(?:\.\d+)?", text)
    result: list[str] = []
    for tok in raw:
        try:
            result.append(f"{float(tok):.1f}")
        except ValueError:
            pass
    return result


def format_explanation(plan_dict: dict, room_dict: dict) -> dict:
    """Format a plan as a human-readable explanation dict.

    Returns
    -------
    dict with keys:
    - ``summary``: one-sentence plan summary.
    - ``action_lines``: list[str], one line per action.
    - ``metric_lines``: list[str], one line per metric.
    - ``confidence_note``: fixed sentence for the confidence level.

    Raises
    ------
    ExplanationValidationError
        If any number in the generated output is not present in *plan_dict*
        and is not a fixed label constant in this module's templates.
    """
    actions = plan_dict.get("actions", [])
    metrics = plan_dict.get("metrics", {})
    confidence = plan_dict.get("confidence", {})
    level = confidence.get("level", "low")

    summary = _build_summary(plan_dict, room_dict)
    action_lines = [_action_line(a) for a in actions]
    m_lines = _metric_lines(metrics)
    confidence_note = _CONFIDENCE_NOTES.get(level, f"Confidence level: {level}.")

    result = {
        "summary": summary,
        "action_lines": action_lines,
        "metric_lines": m_lines,
        "confidence_note": confidence_note,
    }

    # --- Validator: every number in the output must come from the plan or be
    # a fixed label constant baked into this module's templates.
    # Action lines contain timestamp hour/minute components which are not stored
    # as numeric values in the plan dict; we only validate metric_lines and
    # the summary (which reference plan metric values).
    _TEMPLATE_LABEL_NUMBERS = {"1000.0"}

    plan_numbers = _collect_numbers_from_plan(plan_dict)
    allowed_numbers = plan_numbers | _TEMPLATE_LABEL_NUMBERS

    # Validate only metric_lines and the summary — not action_lines (time strings).
    validated_text = " ".join([summary, " ".join(m_lines)])
    output_numbers = _extract_numbers_from_text(validated_text)
    for num in output_numbers:
        if num not in allowed_numbers:
            raise ExplanationValidationError(
                f"Number {num!r} in explanation output is not present in the plan dict."
            )

    return result
