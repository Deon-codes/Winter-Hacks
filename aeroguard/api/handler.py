"""AeroGuard API handlers.

Endpoints
---------
- ``POST /plan``: validated room + forecast -> shared-contract ``Plan``.
- ``POST /simulate``: room + forecast + action schedule -> simulation response.
- ``POST /validate``: run analytical benchmarks (+ optional sensitivity).
- ``POST /parse-validation``: not implemented in the scientific engine; the
  engine never calls an LLM.
- ``GET /health``: health check.

The handler supports API Gateway proxy events (REST and HTTP API v2) and direct
invocation (``{"route": "/plan", "body": {...}}``). It never calls AWS, LLMs,
notification providers or databases, and works locally without credentials.
"""

from __future__ import annotations

import json as json_module
import time
from datetime import datetime, timezone
from typing import Any

from pydantic import ValidationError

from aeroguard import __version__
from aeroguard.api.serialisation import (
    api_gateway_response,
    error_body,
    jsonable,
    normalise_path,
    parse_event,
)
from aeroguard.config import Settings, get_logger
from aeroguard.errors import AeroGuardError
from aeroguard.optimisation.planner import generate_plan, plan_from_request
from aeroguard.schemas.plan import (
    Plan,
    PlanMetrics,
    PlanRequest,
    SimulationRequest,
    SimulationResponse,
    ValidateRequest,
    ValidateResponse,
)
from aeroguard.simulation.engine import (
    prepare_forecast,
    run_nominal_simulation,
)
from aeroguard.simulation.schedules import (
    WINDOW_STATE_NAMES,
    TimeGrid,
    actions_to_schedules,
    build_occupancy,
)
from aeroguard.validation.benchmarks import run_analytical_benchmarks, summarise_benchmarks
from aeroguard.validation.sensitivity import run_sensitivity_analysis

logger = get_logger("api")


def _round_list(values: Any, digits: int = 5) -> list[float]:
    return [float(round(float(v), digits)) for v in values]


def health_check() -> dict[str, Any]:
    """Return engine health information."""
    return {
        "status": "ok",
        "engine": "aeroguard",
        "version": __version__,
        "time": datetime.now(timezone.utc).isoformat(),
        "aws_required": False,
    }


def _validation_details(exc: ValidationError) -> list[dict[str, Any]]:
    details: list[dict[str, Any]] = []
    for err in exc.errors():
        loc = ".".join(str(part) for part in err.get("loc", ()))
        details.append({"loc": loc, "msg": err.get("msg", ""), "type": err.get("type", "")})
    return details


def simulate_room(request: SimulationRequest, settings: Settings | None = None) -> SimulationResponse:
    """Run one deterministic simulation for a validated request."""
    started = time.perf_counter()
    now = request.reference_time or datetime.now(timezone.utc)
    base = settings or Settings()
    updates: dict[str, Any] = {}
    if request.timestep_minutes is not None:
        updates["timestep_minutes"] = request.timestep_minutes
    if request.horizon_hours is not None:
        updates["horizon_hours"] = request.horizon_hours
    if request.parameter_overrides:
        updates["parameter_overrides"] = {**base.parameter_overrides, **request.parameter_overrides}
    settings_used = base.model_copy(update=updates) if updates else base

    grid = TimeGrid.build(
        request.forecast.start_time,
        settings_used.horizon_hours,
        settings_used.timestep_minutes,
    )
    occupancy = build_occupancy(grid, request.room, request.occupancy)
    schedules = actions_to_schedules(
        grid,
        request.actions,
        default_heater_setpoint_c=float(request.room.heater.setpoint_c),
        has_purifier=request.room.purifier is not None,
    )
    sim = run_nominal_simulation(
        room=request.room,
        forecast=request.forecast,
        schedules=schedules,
        settings=settings_used,
        occupancy=occupancy,
        initial_state=request.initial_state,
        generated_at=now,
        include_comfort=request.include_comfort,
        grid=grid,
    )
    m = sim.metrics
    metrics = PlanMetrics(
        hours_co2_above_1000=float(m.hours_co2_above_1000[0]),
        mean_pm25_occupied=float(m.mean_pm25_occupied[0]),
        min_temp_c=float(m.min_temp_c[0]),
        energy_kwh=float(m.energy_kwh[0]),
        cost=float(m.cost[0]),
    )
    diagnostics = {name: float(arr[0]) for name, arr in m.as_dict().items()}

    comfort = sim.comfort
    pmv = comfort.pmv if comfort is not None else None
    ppd = comfort.ppd if comfort is not None else None
    comfort_note = comfort.note if comfort is not None else "Comfort evaluation was not requested."

    occ_array = (
        sim.occupancy.n_sleeping.astype(int) + sim.occupancy.n_awake.astype(int)
    ).tolist()
    duration_ms = (time.perf_counter() - started) * 1000.0
    return SimulationResponse(
        generated_at=now,
        horizon_h=float(grid.horizon_hours),
        timestep_minutes=grid.dt_minutes,
        timestamps=list(grid.timestamps),
        co2_ppm=_round_list(sim.co2_ppm, 3),
        pm25_ugm3=_round_list(sim.pm25_ugm3, 4),
        temp_air_c=_round_list(sim.temp_air_c, 4),
        temp_mass_c=_round_list(sim.temp_mass_c, 4),
        temp_operative_c=_round_list(sim.temp_operative_c, 4),
        pmv=pmv,
        ppd=ppd,
        comfort_note=comfort_note,
        window_state=[WINDOW_STATE_NAMES[int(s)] for s in sim.window_state],
        purifier_on=[bool(v) for v in sim.purifier_on],
        heater_power_w=_round_list(sim.heater_power_w, 3),
        heater_setpoint_c=_round_list(sim.heater_setpoint_c, 3),
        occupancy=[int(v) for v in occ_array],
        metrics=metrics,
        diagnostics={k: round(v, 5) for k, v in diagnostics.items()},
        comfort_violation_hours=float(m.comfort_violation_hours[0]),
        meta={
            "duration_ms": round(duration_ms, 2),
            "deterministic": True,
            "comfort_available": bool(comfort.available) if comfort is not None else None,
            "initial_state": {
                "co2_ppm": sim.initial_state.co2_ppm,
                "pm25_ugm3": sim.initial_state.pm25_ugm3,
                "temp_air_c": sim.initial_state.temp_air_c,
                "temp_mass_c": sim.initial_state.temp_mass_c,
            },
            "final_state": {
                "co2_ppm": sim.final_state.co2_ppm,
                "pm25_ugm3": sim.final_state.pm25_ugm3,
                "temp_air_c": sim.final_state.temp_air_c,
                "temp_mass_c": sim.final_state.temp_mass_c,
            },
        },
    )


def validate_engine(request: ValidateRequest, settings: Settings | None = None) -> ValidateResponse:
    """Run analytical benchmarks and optionally the sensitivity sweep."""
    started = time.perf_counter()
    base = settings or Settings()
    benchmark_results = run_analytical_benchmarks()
    summary = summarise_benchmarks(benchmark_results)
    payload: dict[str, Any] = {
        "status": "passed" if summary["all_passed"] else "failed",
        "benchmarks": summary["benchmarks"],
        "summary": {
            "total": summary["total"],
            "passed": summary["passed"],
            "failed": summary["failed"],
            "all_passed": summary["all_passed"],
        },
        "meta": {},
    }
    if request.include_sensitivity:
        payload["sensitivity"] = run_sensitivity_analysis(base)
    payload["meta"] = {"duration_ms": round((time.perf_counter() - started) * 1000.0, 2)}
    # ValidateResponse forbids extra keys; keep sensitivity inside summary when present.
    if request.include_sensitivity:
        payload["summary"]["sensitivity"] = payload.pop("sensitivity")
    return ValidateResponse.model_validate(payload)


def _request_path(event: Any) -> str:
    """Return the normalised full route plus query string for additive routes."""
    if not isinstance(event, dict):
        return ""
    raw = event.get("path") or event.get("rawPath") or event.get("route") or ""
    if not isinstance(raw, str):
        return ""
    base = normalise_path(raw)
    query = raw.partition("?")[2]
    params = event.get("queryStringParameters")
    if not query and isinstance(params, dict) and params:
        from urllib.parse import urlencode

        query = urlencode({k: v for k, v in params.items() if v is not None})
    return f"{base}?{query}" if query else base


def _dispatch(
    method: str,
    route: str,
    payload: Any,
    *,
    settings: Settings | None,
    full_path: str | None = None,
) -> tuple[int, Any, dict[str, str]]:
    # Additive intelligence routes (chat, solutions, preferences, affordability).
    # The dispatcher returns None for every route it does not own, so existing
    # behaviour below is unchanged.
    from aeroguard.api.intelligence import dispatch_intelligence

    handled = dispatch_intelligence(method, full_path or route, payload, settings=settings)
    if handled is not None:
        return handled

    if route == "health":
        if method not in ("GET", "POST"):
            return 405, error_body("method_not_allowed", f"Method {method} is not allowed for /health."), {}
        return 200, health_check(), {}

    if route not in ("plan", "simulate", "validate", "parse-validation"):
        return 404, error_body("not_found", f"Unknown route: {route}"), {}

    if method != "POST":
        return 405, error_body("method_not_allowed", f"Method {method} is not allowed for /{route}."), {}

    if route == "parse-validation":
        return (
            501,
            error_body(
                "not_implemented",
                "POST /parse-validation is not implemented in the scientific engine. "
                "The engine does not call an LLM; parse-validation belongs to the Bedrock explainer layer.",
            ),
            {},
        )

    if not isinstance(payload, dict):
        raise ValueError("request body must be a JSON object")

    if route == "plan":
        request = PlanRequest.model_validate(payload)
        base = settings or Settings()
        outcome = plan_from_request(request, base)
        plan = outcome.plan
        headers = {
            "x-aeroguard-duration-ms": f"{outcome.stats.runtime_ms:.2f}",
            "x-aeroguard-candidates": str(outcome.stats.candidates_generated),
            "x-aeroguard-mc-simulations": str(outcome.stats.mc_simulations),
        }
        logger.info(
            "api_plan",
            extra={
                "event": "api_plan",
                "duration_ms": round(outcome.stats.runtime_ms, 2),
                "candidates": outcome.stats.candidates_generated,
                "mc_simulations": outcome.stats.mc_simulations,
            },
        )
        return 200, jsonable(plan), headers

    if route == "simulate":
        request = SimulationRequest.model_validate(payload)
        response = simulate_room(request, settings)
        headers = {"x-aeroguard-duration-ms": str(response.meta.get("duration_ms", ""))}
        return 200, jsonable(response), headers

    if route == "validate":
        request = ValidateRequest.model_validate(payload)
        response = validate_engine(request, settings)
        headers = {"x-aeroguard-duration-ms": str(response.meta.get("duration_ms", ""))}
        return 200, jsonable(response), headers

    return 404, error_body("not_found", f"Unknown route: {route}"), {}


def lambda_handler(
    event: Any,
    context: Any = None,
    *,
    settings: Settings | None = None,
) -> Any:
    """AWS Lambda compatible entry point.

    API Gateway events return a proxy response with ``statusCode``, ``headers``
    and a JSON ``body``. Direct invocation events return the JSON-compatible
    body object directly. Execution time is reported in the
    ``x-aeroguard-duration-ms`` header and/or ``meta.duration_ms``.
    """
    started = time.perf_counter()
    is_proxy = isinstance(event, dict) and bool(
        event.get("httpMethod") or (isinstance(event.get("requestContext"), dict) and event.get("rawPath"))
    )
    try:
        method, route, payload, is_proxy = parse_event(event)
        status, body, headers = _dispatch(
            method,
            route,
            payload,
            settings=settings,
            full_path=_request_path(event),
        )
        duration_ms = (time.perf_counter() - started) * 1000.0
        headers = {**headers, "x-aeroguard-duration-ms": f"{duration_ms:.2f}"}
        if is_proxy:
            return api_gateway_response(body, status_code=status, headers=headers)
        if isinstance(body, dict) and status >= 400:
            body = {**body, "meta": {**body.get("meta", {}), "duration_ms": round(duration_ms, 2)}}
        return body
    except ValidationError as exc:
        duration_ms = (time.perf_counter() - started) * 1000.0
        body = error_body(
            "validation_error",
            "Request validation failed.",
            details=_validation_details(exc),
            duration_ms=duration_ms,
        )
        if is_proxy:
            return api_gateway_response(body, status_code=422)
        return body
    except AeroGuardError as exc:
        duration_ms = (time.perf_counter() - started) * 1000.0
        body = error_body(exc.code, str(exc), duration_ms=duration_ms)
        logger.warning("api_error", extra={"event": "api_error"})
        if is_proxy:
            return api_gateway_response(body, status_code=exc.http_status)
        return body
    except json_module.JSONDecodeError as exc:
        duration_ms = (time.perf_counter() - started) * 1000.0
        body = error_body("invalid_json", f"Request body is not valid JSON: {exc}", duration_ms=duration_ms)
        if is_proxy:
            return api_gateway_response(body, status_code=400)
        return body
    except (ValueError, KeyError) as exc:
        duration_ms = (time.perf_counter() - started) * 1000.0
        body = error_body("bad_request", str(exc), duration_ms=duration_ms)
        if is_proxy:
            return api_gateway_response(body, status_code=400)
        return body
    except Exception as exc:  # noqa: BLE001 - structured error response
        duration_ms = (time.perf_counter() - started) * 1000.0
        logger.exception("api_internal_error", extra={"event": "api_internal_error"})
        body = error_body(
            "internal_error",
            f"Unexpected engine error: {exc}",
            duration_ms=duration_ms,
        )
        if is_proxy:
            return api_gateway_response(body, status_code=500)
        return body


__all__ = [
    "generate_plan",
    "health_check",
    "lambda_handler",
    "simulate_room",
    "validate_engine",
]
