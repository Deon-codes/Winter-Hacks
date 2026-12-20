"""Grounded, deterministic assistant responses.

Every number in the output is copied from the validated context. The responder
does not compute physics and does not invent prices, sensor readings or
measurements. It is also the fallback when an optional LLM provider is
unavailable or produces an ungrounded number.
"""

from __future__ import annotations

import re
from datetime import datetime, timezone
from typing import Any, Literal

from pydantic import BaseModel, ConfigDict, Field

from aeroguard.chat.context import ChatContext

Topic = Literal[
    "window",
    "co2",
    "pm",
    "temp",
    "energy",
    "plan",
    "confidence",
    "room",
    "affordable",
    "solutions",
    "outside",
    "do_nothing",
    "help",
]


class ChatAnswer(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    text: str
    topic: Topic
    suggested_questions: list[str] = Field(default_factory=list)


class Reference(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)

    title: str
    url: str


def _fmt(value: float | None, digits: int = 1) -> str:
    if value is None:
        return "unknown"
    return f"{value:.{digits}f}"


def _clock(value: datetime) -> str:
    return value.astimezone(timezone.utc).strftime("%H:%M")


def _next_action(context: ChatContext, now: datetime, kind: str | None = None) -> Any | None:
    candidates = [
        a
        for a in context.plan.actions
        if a.end > now and (kind is None or a.type == kind)
    ]
    return min(candidates, key=lambda a: a.start) if candidates else None


def _action_line(action: Any) -> str:
    if action.type == "window":
        label = f"a {action.level} window opening"
    elif action.type == "purifier":
        label = "the purifier"
    else:
        label = f"the heater at {_fmt(float(action.level), 0)} °C"
    return f"{label} from {_clock(action.start)} to {_clock(action.end)} UTC"


def _stale_prefix(context: ChatContext) -> str:
    env = context.environment
    if env is None:
        return "The outdoor forecast is missing, so I cannot ground this answer in current conditions. "
    if env.stale:
        reason = env.stale_reasons[0] if env.stale_reasons else "The forecast is stale."
        return f"Treat this as provisional: {reason} "
    return ""


def _plan_sentence(context: ChatContext) -> str:
    plan = context.plan
    if not plan.available or plan.metrics is None:
        return "There is no validated plan yet, so I cannot quote predicted values."
    m = plan.metrics
    return (
        f"The latest plan estimates {_fmt(m.hours_co2_above_1000)} hours above 1,000 ppm CO2, "
        f"{_fmt(m.mean_pm25_occupied)} ug/m3 mean occupied PM2.5 and a minimum of {_fmt(m.min_temp_c)} °C, "
        f"using {_fmt(m.energy_kwh, 2)} kWh."
    )


def _suggestions(context: ChatContext) -> list[str]:
    base = ["Why is this schedule recommended?", "Can I improve my air without buying anything?"]
    if context.solutions.recommendations:
        base.append("Is there an affordable alternative to a purifier?")
    base.append("How sure are you?")
    return base[:4]


def _affordable_answer(context: ChatContext) -> ChatAnswer:
    prefs = context.affordability
    solutions = context.solutions.recommendations
    parts: list[str] = []
    if not prefs.preferences_provided:
        return ChatAnswer(
            topic="affordable",
            text=(
                "I do not have your affordability answers yet, so I will not assume you can buy equipment. "
                "Open Affordable Solutions to say whether you own a fan or purifier, whether you want no extra spending, "
                "and what budget you would accept. Then I can compare a no-purchase plan with your current setup."
            ),
            suggested_questions=["What is the no-purchase option?", "Can I improve my air without buying anything?"],
        )
    parts.append(
        "You chose no additional spending." if prefs.zero_spend else "Your affordability preferences are recorded."
    )
    scenario = next((s for s in prefs.scenarios if s.key == "no_purchase"), None)
    if scenario and scenario.metrics:
        metrics = scenario.metrics
        parts.append(
            f"The no-purchase plan estimates {_fmt(metrics.hours_co2_above_1000)} hours above 1,000 ppm CO2, "
            f"{_fmt(metrics.mean_pm25_occupied)} ug/m3 mean occupied PM2.5, {_fmt(metrics.min_temp_c)} °C minimum "
            f"and {_fmt(metrics.energy_kwh, 2)} kWh. It uses no purifier."
        )
        if scenario.delta_vs_current:
            d = scenario.delta_vs_current
            parts.append(
                f"Compared with your current setup, CO2 above 1,000 ppm changes by {_fmt(d.get('hours_co2_above_1000'))} hours "
                f"and occupied PM2.5 by {_fmt(d.get('mean_pm25_occupied'))} ug/m3."
            )
    elif scenario:
        parts.append("A no-purchase plan could not be evaluated for this room: " + "; ".join(scenario.notes[:1]))
    else:
        parts.append("I do not have a no-purchase scenario for this room yet; open Affordable Solutions to compare it.")

    if solutions:
        parts.append(
            "Vetted low-cost options that fit your answers include: "
            + "; ".join(item.name for item in solutions[:2])
            + "."
        )
        item = solutions[0]
        if item.estimated_upfront_cost is not None:
            if item.cost_basis == "manufacturing_reported":
                parts.append(
                    f"The reported amount for {item.name} is {_fmt(item.estimated_upfront_cost, 0)} {item.currency} "
                    "as a manufacturing cost, not a confirmed retail price."
                )
            elif item.estimated_upfront_cost == 0:
                parts.append(f"{item.name} needs no purchase.")
        else:
            parts.append(f"I do not have a verified price for {item.name}, so I cannot judge whether it fits a budget.")
        if item.evidence_level == "project_reported":
            parts.append("Its performance is project-reported, not independently established.")
        parts.append("None of these filter CO2; ventilation remains separate.")
    else:
        parts.append(
            "No approved low-cost solution matches these constraints, and I will not invent one. "
            "Ventilation within the comfort floor is still available."
        )
    return ChatAnswer(topic="affordable", text=" ".join(parts), suggested_questions=_suggestions(context))


def respond(question: str, context: ChatContext, previous: Topic | None = None, now: datetime | None = None) -> ChatAnswer:
    """Answer a question using only validated context values."""
    q = question.lower().strip()
    at = now or context.built_at
    if not q:
        return ChatAnswer(topic="help", text="Ask about your room, the latest plan or low-cost options.", suggested_questions=_suggestions(context))

    asking_why = bool(re.search(r"\b(why|explain|how come|what does this mean)\b", q))
    affordability_words = re.search(
        r"afford|without buying|no.?(purchase|spend|cost)|budget|cheap|free|alternative|solution|low.cost|vayu|corsi|diy|fan",
        q,
    )
    if affordability_words and re.search(r"purifier|filter|air clean|alternative|solution|buy|purchase|budget|spend|free|cheap", q):
        return _affordable_answer(context)

    stale = _stale_prefix(context)
    env = context.environment
    plan = context.plan

    if re.match(r"^(hi|hello|hey|namaste)\b", q):
        room = context.room
        who = f"{room.occupants} occupants in {_fmt(room.volume_m3, 0)} m3" if room else "your room"
        return ChatAnswer(
            topic="help",
            text=(
                f"{stale}I can see {who} and the latest plan. "
                + _plan_sentence(context)
                + " Ask about opening a window, the purifier, no-purchase options or why the plan chose a time."
            ),
            suggested_questions=_suggestions(context),
        )

    if re.search(r"\b(stuffy|stale air|co2|co₂|carbon dioxide|headache|drowsy)\b", q) or (
        previous == "co2" and asking_why
    ):
        room = context.room
        if room is None:
            return ChatAnswer(topic="co2", text=stale + "I need your room profile to estimate CO2.", suggested_questions=_suggestions(context))
        parts = [
            f"{stale}Your {_fmt(room.volume_m3, 0)} m3 {room.id} has {room.occupants} occupants and {room.window_type} windows."
        ]
        if plan.available and plan.metrics:
            parts.append(
                f"The plan estimates {_fmt(plan.metrics.hours_co2_above_1000)} occupied hours above 1,000 ppm CO2 over 24 hours."
            )
            action = _next_action(context, at, "window")
            if action:
                parts.append(f"It schedules {_action_line(action)} to replace stale air.")
            else:
                parts.append("It does not schedule another window opening in the current plan.")
        else:
            parts.append("I do not have a validated plan, so I cannot quote a CO2 estimate.")
        parts.append(
            "CO2 builds up from breathing when air changes are low. A purifier does not remove CO2; only ventilation or source control does."
        )
        return ChatAnswer(topic="co2", text=" ".join(parts), suggested_questions=_suggestions(context))

    if re.search(r"\b(window|ventilat|air out|fresh air|airing|open)\b", q) or (
        previous == "window" and asking_why
    ):
        if not plan.available:
            return ChatAnswer(
                topic="window",
                text=stale + "I cannot recommend a window time without a current plan. Refresh the plan first.",
                suggested_questions=_suggestions(context),
            )
        action = _next_action(context, at, "window")
        outside = ""
        if env and env.outdoor_pm25_ugm3 is not None:
            outside = (
                f" Outdoor PM2.5 is about {_fmt(env.outdoor_pm25_ugm3)} ug/m3 and outdoor temperature {_fmt(env.outdoor_temp_c)} °C."
            )
        if action and action.start <= at:
            text = f"{stale}The plan is in a window opening now: {_action_line(action)}."
        elif action:
            text = f"{stale}The next planned opening is {_action_line(action)}; it is not now."
        else:
            text = f"{stale}The latest plan does not schedule a window opening in its 24-hour horizon."
        text += outside
        if plan.metrics:
            text += f" The plan balances this against a predicted minimum of {_fmt(plan.metrics.min_temp_c)} °C and {_fmt(plan.metrics.mean_pm25_occupied)} ug/m3 occupied PM2.5."
        return ChatAnswer(topic="window", text=text, suggested_questions=_suggestions(context))

    if re.search(r"\b(purifier|filter|air clean|run tonight)\b", q):
        room = context.room
        if room is None:
            return ChatAnswer(topic="pm", text=stale + "I need your room profile to discuss the purifier.", suggested_questions=_suggestions(context))
        if room.purifier_cadr_m3h is None:
            return ChatAnswer(
                topic="pm",
                text=(
                    f"{stale}Your room has no purifier configured, so the engine does not simulate one. "
                    "If you want a filter option, I can show approved low-cost solutions, but none removes CO2."
                ),
                suggested_questions=_suggestions(context),
            )
        action = _next_action(context, at, "purifier")
        text = f"{stale}Your purifier is rated {_fmt(room.purifier_cadr_m3h, 0)} m3/h. "
        if plan.available:
            text += (
                f"The plan { 'runs it: ' + _action_line(action) if action else 'does not schedule it in the next actions' }. "
                f"It estimates {_fmt(plan.metrics.mean_pm25_occupied) if plan.metrics else 'unknown'} ug/m3 occupied PM2.5."
            )
        else:
            text += "There is no current plan to show its effect."
        return ChatAnswer(topic="pm", text=text, suggested_questions=_suggestions(context))

    if re.search(r"\b(what if|don.t ventilate|do nothing|no ventilation|without (the )?plan)\b", q):
        if not plan.available or plan.metrics is None or plan.do_nothing_metrics is None:
            return ChatAnswer(topic="do_nothing", text=stale + "I need the latest plan and its do-nothing comparison.", suggested_questions=_suggestions(context))
        a, b = plan.metrics, plan.do_nothing_metrics
        return ChatAnswer(
            topic="do_nothing",
            text=(
                f"{stale}Doing nothing means windows stay closed and the purifier stays off. "
                f"The plan estimates {_fmt(a.hours_co2_above_1000)} CO2 hours above 1,000 ppm versus {_fmt(b.hours_co2_above_1000)} for do-nothing, "
                f"and {_fmt(a.mean_pm25_occupied)} versus {_fmt(b.mean_pm25_occupied)} ug/m3 occupied PM2.5. "
                f"Minimum temperature is {_fmt(a.min_temp_c)} versus {_fmt(b.min_temp_c)} °C."
            ),
            suggested_questions=_suggestions(context),
        )

    if re.search(r"\b(why|explain|recommend|plan|schedule|trade.?off|next)\b", q):
        parts = [stale + _plan_sentence(context)]
        if plan.actions:
            parts.append("The next scheduled actions are: " + "; ".join(_action_line(a) for a in plan.actions[:2]) + ".")
        if plan.confidence_level:
            reason = plan.confidence_reasons[0] if plan.confidence_reasons else "No specific reason was supplied."
            parts.append(f"Plan confidence is {plan.confidence_level}. {reason}")
        if plan.alternatives:
            parts.append(
                "Alternatives in the plan are "
                + ", ".join(a.key for a in plan.alternatives)
                + "; choosing one trades cost against CO2 and PM2.5 exposure."
            )
        return ChatAnswer(topic="plan", text=" ".join(parts), suggested_questions=_suggestions(context))

    if re.search(r"\b(confiden|sure|reliab|uncertain|trust|stale|accurate)\b", q):
        if not plan.available:
            return ChatAnswer(topic="confidence", text=stale + "There is no current plan to assess.", suggested_questions=_suggestions(context))
        reasons = plan.confidence_reasons or ["No specific reason was supplied."]
        return ChatAnswer(
            topic="confidence",
            text=(
                f"{stale}The plan confidence is {plan.confidence_level or 'unknown'}. " + " ".join(reasons[:2])
                + " Predictions are model estimates, not indoor sensor measurements."
            ),
            suggested_questions=_suggestions(context),
        )

    if re.search(r"\b(outside|outdoor|weather|forecast)\b", q):
        if env is None:
            return ChatAnswer(topic="outside", text="The outdoor forecast is missing.", suggested_questions=_suggestions(context))
        age = f"{_fmt(env.age_minutes, 0)} minutes old" if env.age_minutes is not None else "age unknown"
        return ChatAnswer(
            topic="outside",
            text=(
                f"{stale}Outdoor conditions near the forecast point: {_fmt(env.outdoor_temp_c)} °C and "
                f"PM2.5 {_fmt(env.outdoor_pm25_ugm3)} ug/m3. Source: {env.source}; forecast {age}."
            ),
            suggested_questions=_suggestions(context),
        )

    if re.search(r"\b(pm2|pm 2|particle|pollution|dust|temperature|cold|warm|heat)\b", q):
        if plan.available and plan.metrics:
            which = "PM2.5" if re.search(r"pm2|pm 2|particle|pollution|dust", q) else "temperature"
            value = plan.metrics.mean_pm25_occupied if which == "PM2.5" else plan.metrics.min_temp_c
            unit = "ug/m3" if which == "PM2.5" else "°C"
            return ChatAnswer(
                topic="pm" if which == "PM2.5" else "temp",
                text=(
                    f"{stale}The plan estimates {which}: {_fmt(value)} {unit}."
                    + (f" Outdoor PM2.5 is {_fmt(env.outdoor_pm25_ugm3)} ug/m3." if which == "PM2.5" and env else "")
                ),
                suggested_questions=_suggestions(context),
            )
        return ChatAnswer(topic="pm", text=stale + "There is no current plan to quote a PM2.5 estimate.", suggested_questions=_suggestions(context))

    if re.search(r"\b(room|profile|heater|occupant|volume|wake)\b", q):
        room = context.room
        if room is None:
            return ChatAnswer(topic="room", text="I do not have a room profile yet.", suggested_questions=_suggestions(context))
        return ChatAnswer(
            topic="room",
            text=(
                f"{room.id}: {_fmt(room.volume_m3, 0)} m3, {room.occupants} occupants, {room.insulation} insulation, "
                f"{room.heater_type} heater at {_fmt(room.heater_setpoint_c, 0)} °C, comfort floor {_fmt(room.comfort_floor_c, 0)} °C."
                + (f" Purifier {_fmt(room.purifier_cadr_m3h, 0)} m3/h." if room.purifier_cadr_m3h else " No purifier configured.")
            ),
            suggested_questions=_suggestions(context),
        )

    if re.search(r"\b(energy|electric|cost|bill|save|kwh)\b", q):
        if plan.available and plan.metrics:
            return ChatAnswer(
                topic="energy",
                text=(
                    f"{stale}The plan estimates {_fmt(plan.metrics.energy_kwh, 2)} kWh and {_fmt(plan.metrics.cost, 2)} in local tariff units. "
                    "This is model output, not a meter reading."
                ),
                suggested_questions=_suggestions(context),
            )
        return ChatAnswer(topic="energy", text=stale + "There is no current plan to quote energy use.", suggested_questions=_suggestions(context))

    return ChatAnswer(
        topic="help",
        text=(
            f"{stale}I can explain the latest plan, the next window opening, PM2.5, CO2, energy or your no-purchase options. "
            "I use only your room profile, the forecast and the validated plan."
        ),
        suggested_questions=_suggestions(context),
    )


def references_from_context(context: ChatContext) -> list[Reference]:
    """Source links for any external solution mentioned in the answer."""
    seen: set[str] = set()
    refs: list[Reference] = []
    for item in context.solutions.recommendations:
        if item.source_url in seen:
            continue
        seen.add(item.source_url)
        refs.append(Reference(title=f"{item.name} — {item.source_name}", url=item.source_url))
    return refs


# ---------------------------------------------------------------------------
# Numeric claim validation (used for optional LLM output)
# ---------------------------------------------------------------------------

_TIME = re.compile(r"\b\d{1,2}:\d{2}\b")
_ISO_DATE = re.compile(r"\b\d{4}-\d{2}-\d{2}(?:T[0-9:.+\-Z]+)?\b")
_NUMBER = re.compile(r"(?<![A-Za-z\d.])-?\d+(?:\.\d+)?")


def _collect_numbers(value: Any, out: set[float]) -> None:
    if isinstance(value, dict):
        for v in value.values():
            _collect_numbers(v, out)
    elif isinstance(value, (list, tuple)):
        for v in value:
            _collect_numbers(v, out)
    elif isinstance(value, bool):
        return
    elif isinstance(value, (int, float)):
        out.add(round(float(value), 4))
        out.add(round(abs(float(value)), 4))
    elif isinstance(value, datetime):
        out.add(float(value.hour))
        out.add(float(value.minute))


def allowed_numbers(context: ChatContext) -> set[str]:
    """Numbers that may appear in an answer, at 1 and 2 decimal places."""
    values: set[float] = {1000.0, 2.5, 24.0, 0.0}
    _collect_numbers(context.model_dump(mode="json"), values)
    allowed: set[str] = set()
    for v in values:
        allowed.add(f"{v:.0f}")
        allowed.add(f"{v:.1f}")
        allowed.add(f"{v:.2f}")
    return allowed


def validate_numeric_claims(text: str, context: ChatContext) -> list[str]:
    """Return numeric tokens in *text* that are not present in the context."""
    cleaned = _ISO_DATE.sub(" ", text)
    cleaned = _TIME.sub(" ", cleaned)
    allowed = allowed_numbers(context)
    bad: list[str] = []
    for token in _NUMBER.findall(cleaned):
        try:
            value = float(token)
        except ValueError:
            continue
        if not any(f"{value:.{digits}f}" in allowed for digits in (0, 1, 2)):
            bad.append(token)
    return bad
