"""Environmental parameter priors and evidence registry.

Every parameter records its name, unit, nominal value, bounds, distribution,
source/justification and evidence status:

- ``verified``: value or range supplied as a documented measured/specified value.
- ``assumption``: documented design default or agreed uncertain range.
- ``to_verify``: engineering estimate that still needs review against a source.

No value is presented as a measurement when it is an assumption. Parameters are
exposed as immutable copies so callers cannot mutate the registry by accident.
"""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

EvidenceStatus = Literal["verified", "assumption", "to_verify"]
DistributionType = Literal["fixed", "uniform", "triangular"]


class ParameterSpec(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False, frozen=True)

    name: str
    description: str
    unit: str
    nominal: float
    minimum: float
    maximum: float
    distribution: DistributionType
    source: str
    evidence: EvidenceStatus

    def to_dict(self) -> dict[str, object]:
        return self.model_dump()


def _spec(
    name: str,
    description: str,
    unit: str,
    nominal: float,
    minimum: float,
    maximum: float,
    distribution: DistributionType,
    source: str,
    evidence: EvidenceStatus,
) -> ParameterSpec:
    if not (minimum <= nominal <= maximum):
        raise ValueError(f"parameter {name}: nominal outside bounds")
    return ParameterSpec(
        name=name,
        description=description,
        unit=unit,
        nominal=nominal,
        minimum=minimum,
        maximum=maximum,
        distribution=distribution,
        source=source,
        evidence=evidence,
    )


_SPECS: tuple[ParameterSpec, ...] = (
    # --- Occupant CO2 generation ---
    _spec(
        "co2_generation_sleeping_lph",
        "CO2 generation rate of one sleeping person",
        "L/h/person",
        11.0,
        9.0,
        13.0,
        "uniform",
        "Supplied design default (11 L/h/person); range is an engineering assumption",
        "assumption",
    ),
    _spec(
        "co2_generation_awake_lph",
        "CO2 generation rate of one awake sedentary person",
        "L/h/person",
        17.0,
        14.0,
        20.0,
        "uniform",
        "Supplied design default (17 L/h/person); range is an engineering assumption",
        "assumption",
    ),
    # --- Outdoor CO2 ---
    _spec(
        "outdoor_co2_ppm",
        "Outdoor CO2 concentration used when the forecast does not supply it",
        "ppm",
        420.0,
        400.0,
        450.0,
        "uniform",
        "Supplied assumption (420 ppm)",
        "assumption",
    ),
    # --- Air exchange ---
    _spec(
        "air_exchange_closed_ach",
        "Closed-window air exchange rate (generic prior)",
        "1/h (ACH)",
        0.6,
        0.3,
        0.9,
        "uniform",
        "Supplied range 0.3-0.9 ACH; mapping from insulation class is an assumption",
        "assumption",
    ),
    _spec(
        "air_exchange_closed_measured_max_ach",
        "Upper end of the documented measured air-exchange range",
        "1/h (ACH)",
        1.41,
        0.30,
        1.41,
        "fixed",
        "Supplied measured range 0.30-1.41 ACH; use as a user override when a measurement exists",
        "verified",
    ),
    _spec(
        "air_exchange_open_cracked_ach",
        "Open-window air exchange rate, cracked window (before area scaling)",
        "1/h (ACH)",
        4.5,
        3.0,
        6.0,
        "uniform",
        "Supplied open-window range 3-12 ACH split into cracked/wide; split is an assumption",
        "assumption",
    ),
    _spec(
        "air_exchange_open_wide_ach",
        "Open-window air exchange rate, wide-open window (before area scaling)",
        "1/h (ACH)",
        9.0,
        6.0,
        12.0,
        "uniform",
        "Supplied open-window range 3-12 ACH split into cracked/wide; split is an assumption",
        "assumption",
    ),
    # --- Particles ---
    _spec(
        "pm25_penetration_factor",
        "Outdoor-to-indoor PM2.5 penetration factor",
        "-",
        0.765,
        0.69,
        0.84,
        "uniform",
        "Supplied parameter range 0.69-0.84",
        "verified",
    ),
    _spec(
        "pm25_deposition_rate_per_h",
        "Indoor PM2.5 deposition rate",
        "1/h",
        0.295,
        0.10,
        0.49,
        "uniform",
        "Supplied parameter range 0.10-0.49 /h",
        "verified",
    ),
    _spec(
        "purifier_effectiveness_factor",
        "Effective purifier CADR as a fraction of rated CADR",
        "-",
        0.8,
        0.6,
        1.0,
        "uniform",
        "Agreed uncertain parameter range: rated CADR x 0.6-1.0",
        "assumption",
    ),
    _spec(
        "purifier_electric_power_w",
        "Electrical power draw of the purifier when running",
        "W",
        40.0,
        20.0,
        60.0,
        "uniform",
        "Engineering assumption needed to price purifier electricity (not in room contract)",
        "to_verify",
    ),
    _spec(
        "particle_source_ug_h",
        "Internal PM2.5 source strength",
        "ug/h",
        0.0,
        0.0,
        0.0,
        "fixed",
        "Default 0; set through settings if an indoor source is known",
        "assumption",
    ),
    # --- Thermal envelope / mass ---
    _spec(
        "u_value_poor_w_m2k",
        "Envelope U-value for poor insulation",
        "W/(m2 K)",
        1.0,
        0.8,
        1.3,
        "uniform",
        "Engineering estimate for a poorly insulated room; needs source review",
        "to_verify",
    ),
    _spec(
        "u_value_average_w_m2k",
        "Envelope U-value for average insulation",
        "W/(m2 K)",
        0.5,
        0.35,
        0.7,
        "uniform",
        "Engineering estimate for an average insulated room; needs source review",
        "to_verify",
    ),
    _spec(
        "u_value_good_w_m2k",
        "Envelope U-value for good insulation",
        "W/(m2 K)",
        0.25,
        0.15,
        0.35,
        "uniform",
        "Engineering estimate for a well insulated room; needs source review",
        "to_verify",
    ),
    _spec(
        "h_air_mass_w_m2k",
        "Air-to-thermal-mass surface conductance per m2 of envelope",
        "W/(m2 K)",
        3.0,
        2.0,
        5.0,
        "uniform",
        "Engineering estimate of inner surface convective/radiative coupling",
        "to_verify",
    ),
    _spec(
        "thermal_mass_j_per_m3k",
        "Effective thermal mass (walls, floor, furniture) per m3 of room volume",
        "J/(m3 K)",
        150_000.0,
        80_000.0,
        250_000.0,
        "uniform",
        "Engineering estimate; controls how slowly surfaces cool after airing",
        "to_verify",
    ),
    _spec(
        "people_heat_sleeping_w",
        "Sensible + latent heat gain of one sleeping person",
        "W",
        80.0,
        65.0,
        95.0,
        "uniform",
        "Engineering estimate consistent with met ~0.7",
        "to_verify",
    ),
    _spec(
        "people_heat_awake_w",
        "Sensible + latent heat gain of one awake sedentary person",
        "W",
        120.0,
        100.0,
        145.0,
        "uniform",
        "Engineering estimate consistent with met ~1.1",
        "to_verify",
    ),
    # --- Comfort floors (policy defaults, not sampled) ---
    _spec(
        "comfort_floor_default_c",
        "Default comfort floor",
        "degC",
        18.0,
        18.0,
        18.0,
        "fixed",
        "Supplied default comfort floor 18 degC",
        "assumption",
    ),
    _spec(
        "comfort_floor_vulnerable_c",
        "Vulnerable-person comfort floor",
        "degC",
        20.0,
        20.0,
        20.0,
        "fixed",
        "Supplied vulnerable-person comfort floor 20 degC",
        "assumption",
    ),
)

_REGISTRY: dict[str, ParameterSpec] = {spec.name: spec for spec in _SPECS}

#: Parameters that are sampled in Monte Carlo uncertainty propagation.
MC_PARAMETERS: tuple[str, ...] = (
    "co2_generation_sleeping_lph",
    "co2_generation_awake_lph",
    "outdoor_co2_ppm",
    "air_exchange_closed_ach",
    "air_exchange_open_cracked_ach",
    "air_exchange_open_wide_ach",
    "pm25_penetration_factor",
    "pm25_deposition_rate_per_h",
    "purifier_effectiveness_factor",
    "purifier_electric_power_w",
    "u_value_poor_w_m2k",
    "u_value_average_w_m2k",
    "u_value_good_w_m2k",
    "h_air_mass_w_m2k",
    "thermal_mass_j_per_m3k",
    "people_heat_sleeping_w",
    "people_heat_awake_w",
)


def list_parameters() -> list[ParameterSpec]:
    """Return copies of all registered parameter specs."""
    return [spec.model_copy() for spec in _SPECS]


def get_parameter(name: str) -> ParameterSpec:
    if name not in _REGISTRY:
        raise KeyError(f"Unknown parameter: {name}")
    return _REGISTRY[name].model_copy()


def parameter_names() -> list[str]:
    return list(_REGISTRY.keys())


def validate_overrides(overrides: dict[str, float]) -> dict[str, float]:
    """Validate parameter overrides against registry bounds.

    An override fixes the parameter at the supplied value (it is no longer
    sampled). Raises ValueError for unknown names, non-finite values or values
    outside the documented bounds.
    """
    validated: dict[str, float] = {}
    for name, value in overrides.items():
        try:
            spec = get_parameter(name)
        except KeyError as exc:
            raise ValueError(f"Unknown parameter override: {name}") from exc
        numeric = float(value)
        if not (numeric == numeric) or numeric in (float("inf"), float("-inf")):
            raise ValueError(f"override {name} must be finite")
        # The measured closed-window ACH range extends the assumption prior when
        # the user explicitly overrides the closed ACH value.
        low, high = spec.minimum, spec.maximum
        if name == "air_exchange_closed_ach":
            high = max(high, get_parameter("air_exchange_closed_measured_max_ach").maximum)
            low = 0.0
        if numeric < low or numeric > high:
            raise ValueError(
                f"override {name}={numeric} is outside the documented bounds [{low}, {high}]"
            )
        validated[name] = numeric
    return validated


def default_effective_parameters() -> dict[str, float]:
    """Nominal values of every registered parameter."""
    return {name: spec.nominal for name, spec in _REGISTRY.items()}


# --- Room-class mapping helpers (documented assumptions) ---

INSULATION_ACH: dict[str, tuple[float, float, float]] = {
    # insulation -> (min, nominal, max) closed-window ACH within the 0.3-0.9 prior
    "poor": (0.50, 0.75, 0.90),
    "average": (0.35, 0.55, 0.75),
    "good": (0.30, 0.40, 0.50),
}

INSULATION_U_PARAM: dict[str, str] = {
    "poor": "u_value_poor_w_m2k",
    "average": "u_value_average_w_m2k",
    "good": "u_value_good_w_m2k",
}


def closed_ach_prior(insulation: str) -> tuple[float, float, float]:
    """Return (min, nominal, max) closed-window ACH for an insulation class."""
    if insulation not in INSULATION_ACH:
        raise ValueError(f"Unknown insulation class: {insulation}")
    return INSULATION_ACH[insulation]


def u_value_parameter_name(insulation: str) -> str:
    if insulation not in INSULATION_U_PARAM:
        raise ValueError(f"Unknown insulation class: {insulation}")
    return INSULATION_U_PARAM[insulation]


def window_area_ach_factor(area_m2: float) -> float:
    """Scale open-window ACH by window area relative to a 1.5 m2 reference.

    Uses a square-root scaling clipped to [0.5, 2.0]. This is an assumption
    because the supplied 3-12 ACH range does not specify a reference area.
    """
    from aeroguard.constants import (
        REFERENCE_WINDOW_AREA_M2,
        WINDOW_AREA_SCALE_MAX,
        WINDOW_AREA_SCALE_MIN,
    )

    if area_m2 <= 0:
        raise ValueError("window area must be positive")
    scale = (area_m2 / REFERENCE_WINDOW_AREA_M2) ** 0.5
    return float(min(WINDOW_AREA_SCALE_MAX, max(WINDOW_AREA_SCALE_MIN, scale)))
