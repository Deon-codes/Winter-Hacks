"""Engine exceptions mapped to structured API errors."""

from __future__ import annotations


class AeroGuardError(Exception):
    """Base class for all engine errors."""

    code = "aeroguard_error"
    http_status = 500


class InfeasiblePlanError(AeroGuardError):
    """No candidate plan satisfies the hard comfort-floor constraint."""

    code = "infeasible_comfort_floor"
    http_status = 422


class DuplicateRequestError(AeroGuardError):
    code = "bad_request"
    http_status = 400
