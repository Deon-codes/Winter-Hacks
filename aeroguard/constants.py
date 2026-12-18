"""Physical constants and unit-conversion factors used across AeroGuard.

All models work with:
- time in hours for rate constants (ACH, deposition k, generation per hour);
- volume in cubic metres;
- CO2 concentration in ppm (1 ppm = 1e-6 m3/m3 = 1 mL/m3);
- PM2.5 concentration in ug/m3;
- temperature in degrees Celsius (differences in kelvin are identical);
- power in watts, energy in kWh.
"""

from __future__ import annotations

SECONDS_PER_MINUTE = 60.0
SECONDS_PER_HOUR = 3600.0
MINUTES_PER_HOUR = 60.0

#: 1 L/m3 = 0.001 m3/m3 = 1000 ppm. Multiplying L/m3 by this gives ppm.
CO2_PPM_PER_L_M3 = 1000.0

#: Volumetric heat capacity of air used by the thermal model (Wh / (m3 K)).
#: This is the conventional 0.34 factor used in EN/ASHRAE ventilation calculations.
AIR_HEAT_CAPACITY_WH_PER_M3_K = 0.34

AIR_DENSITY_KG_M3 = 1.2
AIR_SPECIFIC_HEAT_J_PER_KG_K = 1005.0

#: Joules in one kilowatt-hour.
J_PER_KWH = 3_600_000.0

#: Effective ceiling height used to estimate envelope area from room volume (m).
DEFAULT_ROOM_HEIGHT_M = 2.5

#: Reference window area for scaling open-window air exchange (m2).
REFERENCE_WINDOW_AREA_M2 = 1.5

#: Scaled open-window ACH is clipped to [MIN, MAX] times the prior nominal.
WINDOW_AREA_SCALE_MIN = 0.5
WINDOW_AREA_SCALE_MAX = 2.0

#: Default wake/sleep boundary assumptions used to build the occupancy schedule.
DEFAULT_BEDTIME = (23, 0)

#: CO2 threshold used by the exposure metric (ppm).
CO2_THRESHOLD_PPM = 1000.0

#: Default indoor relative humidity used only for PMV/PPD evaluation (%).
DEFAULT_RELATIVE_HUMIDITY_PCT = 50.0
