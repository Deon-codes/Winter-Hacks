"""Curated seed library of affordable, low-cost air-quality solutions.

Every record keeps its source URL and evidence level. Reported costs are kept
in the basis given by the source. Project-reported performance is never
presented as independently established, and no record carries a CADR value
unless one has been verified. The list is intentionally small: a few reviewed
records are more useful than a large unverified collection.

Nothing here is scraped at runtime. New candidates must arrive through
``aeroguard.solutions.ingestion`` and stay pending until reviewed.
"""

from __future__ import annotations

from datetime import date

from aeroguard.solutions.schema import AirQualitySolution

_VERIFIED_ON = date(2026, 12, 20)

_SEED: tuple[AirQualitySolution, ...] = (
    AirQualitySolution(
        id="project-vayu-filter",
        name="Project Vayu fan-mounted filter",
        description=(
            "An electret filter cover that fits over an existing table or wall fan with an "
            "elastic edge. Airflow inflates the filter so a larger surface area filters the air. "
            "The project gives filters to Delhi schools free of charge."
        ),
        category="fan-mounted-filtration",
        country="India",
        estimated_upfront_cost=140.0,
        currency="INR",
        cost_basis="manufacturing_reported",
        cost_note=(
            "INR 140 is the manufacturing cost reported by the project (media, elastic lining, "
            "stitching and transport). It is not a retail price. The project supplies filters to "
            "schools free of charge, so ordinary household purchase price and availability are "
            "not established."
        ),
        recurring_cost=None,
        recurring_period="unknown",
        requires_purchase=False,
        required_equipment=["table or wall fan", "elastic filter cover"],
        required_equipment_tags=["fan"],
        required_materials=["electret filter media", "elastic lining"],
        difficulty="easy",
        applicable_room_types=["bedroom", "classroom", "living room"],
        pollutants_addressed=["pm25", "pm10"],
        mechanism=(
            "An existing fan pushes air through electrostatically charged filter media. The "
            "inflated shape increases filter area. It filters particles only."
        ),
        performance={
            "reported_pm25_reduction_pct": 90,
            "reported_conditions": (
                "Project-reported test in a closed room of roughly 200 square feet: PM2.5 fell "
                "from 158 to 11 ug/m3 within one hour. Reportedly 50-55% in the first hour in "
                "600-700 square feet classrooms."
            ),
            "independent_testing": False,
            "cadr_published": False,
        },
        cadr_status="not_published",
        cadr_m3h=None,
        maintenance=(
            "Replace the filter cover when it turns visibly black. Reports describe replacement "
            "every month to six weeks during the winter pollution season."
        ),
        limitations=[
            "No clean-air delivery rate (CADR) is published, so AeroGuard cannot simulate a quantitative PM2.5 reduction for this filter.",
            "Reported removal percentages come from the project's own tests and depend on room size, fan flow, open doors and filter loading.",
            "It filters particles, not CO2. It does not replace ventilation.",
            "It depends on an existing fan and on access to the filter cover.",
        ],
        safety_considerations=[
            "No tools or electrical changes are required. Do not modify the fan's wiring or housing.",
            "Check that the fan runs normally and does not overheat when covered.",
            "A fan-mounted filter is not a certified medical device and gives no guarantee of health protection.",
        ],
        source_name="Project Vayu (technology page) and NDTV report, 12 Nov 2026",
        source_url="https://www.projectvayu.com/technology.html",
        source_date=date(2026, 11, 12),
        last_verified=_VERIFIED_ON,
        evidence_level="project_reported",
        review_status="approved",
    ),
    AirQualitySolution(
        id="corsi-rosenthal-box",
        name="Corsi-Rosenthal box (DIY fan-filter box)",
        description=(
            "A do-it-yourself air cleaner built from a box fan, four or five MERV-13 or higher "
            "filters taped into a cube, and a cardboard base. It was designed by Richard Corsi "
            "and Jim Rosenthal as a low-cost, open-source alternative to commercial purifiers."
        ),
        category="diy-filtration",
        country="Global",
        estimated_upfront_cost=None,
        currency="INR",
        cost_basis="unknown",
        cost_note=(
            "AeroGuard does not store a price. Components are a box fan, MERV-13 filters, tape "
            "and cardboard; local prices vary. Record the price from a supplier in the user's "
            "currency before judging affordability."
        ),
        recurring_cost=None,
        recurring_period="unknown",
        requires_purchase=True,
        required_equipment=["20-inch box fan", "MERV-13 filters", "duct tape", "cardboard"],
        required_equipment_tags=["box_fan"],
        required_materials=["4-5 x MERV-13 filters (1-2 inch)", "duct tape", "cardboard base"],
        difficulty="moderate",
        applicable_room_types=["bedroom", "living room", "classroom", "office"],
        pollutants_addressed=["pm25", "pm10", "bioaerosol"],
        mechanism=(
            "The box fan pulls air through several filters in parallel. Multiple filters lower "
            "airflow resistance and increase clean-air delivery. It removes particles only."
        ),
        performance={
            "study_finding": (
                "A UC Davis study of a five-filter, 2-inch MERV-13 build reported effective "
                "clean-air delivery rates that rise with fan speed, about 1019-1444 m3/h "
                "(600-850 ft3/min). NIOSH/CDC tested DIY units in a chamber with respiratory "
                "aerosol simulators."
            ),
            "study_conditions": "Specific filter grades, fan models, fan speed and sealed test rooms; performance varies with build quality.",
            "cadr_range_reported_m3h": [1019, 1444],
            "cadr_published_for_simulation": False,
        },
        cadr_status="not_published",
        cadr_m3h=None,
        maintenance=(
            "Inspect filters monthly. Replace filters when discoloured or when airflow drops; "
            "typical guidance is every few months in heavy pollution or wildfire seasons."
        ),
        limitations=[
            "Noise is high compared with commercial purifiers.",
            "Quality depends on assembly and on sealing gaps. A single specific CADR is not published for simulation.",
            "It filters particles, not CO2, and adds no ventilation.",
            "Requires a box fan and filter supply; total cost varies by market and is not stored.",
        ],
        safety_considerations=[
            "Use a certified electrical box fan; do not modify electrical parts or use damaged cords.",
            "Do not block the fan intake or place it where children can pull it over.",
            "Do not add ozone generators, ionizers or UV lamps to the build.",
        ],
        source_name="UC Davis (Corsi-Rosenthal box), NIOSH/CDC Science Bulletin on DIY air filtration units",
        source_url="https://www.cdc.gov/niosh/bulletin/2023/diy-filtration.html",
        source_date=None,
        last_verified=_VERIFIED_ON,
        evidence_level="research_supported",
        review_status="approved",
    ),
    AirQualitySolution(
        id="window-cross-ventilation",
        name="Timed window cross-ventilation",
        description=(
            "A short, planned opening of an existing window, ideally with a second opening for "
            "cross-flow, to replace stale indoor air. AeroGuard's planner schedules this with "
            "the comfort floor as a hard constraint."
        ),
        category="ventilation",
        country="Global",
        estimated_upfront_cost=0.0,
        currency="INR",
        cost_basis="free_to_user",
        cost_note="Uses windows that already exist. No purchase is required.",
        recurring_cost=0.0,
        recurring_period="none",
        requires_purchase=False,
        required_equipment=["operable window"],
        required_equipment_tags=["window"],
        required_materials=[],
        difficulty="easy",
        applicable_room_types=["bedroom", "living room", "classroom", "office"],
        pollutants_addressed=["co2", "voc", "pm25"],
        mechanism=(
            "Outdoor air replaces indoor air. This lowers CO2 and dilutes indoor pollutants, "
            "but it also lets outdoor PM2.5 in and cools the room."
        ),
        performance={
            "model_basis": "AeroGuard planner air-exchange model; not a measured field result.",
        },
        cadr_status="not_applicable",
        cadr_m3h=None,
        maintenance="Keep window seals and hinges working so the opening performs as modelled.",
        limitations=[
            "Brings in outdoor PM2.5 when outdoor pollution is high.",
            "Cools the room; the comfort floor limits how long AeroGuard will recommend opening.",
            "Needs a window that opens safely, with no security or weather risk.",
        ],
        safety_considerations=[
            "Do not leave a window open where a child could climb out.",
            "Check that wind and rain will not damage the room.",
        ],
        source_name="US EPA — Improving Indoor Air Quality",
        source_url="https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality",
        source_date=None,
        last_verified=_VERIFIED_ON,
        evidence_level="research_supported",
        review_status="approved",
    ),
    AirQualitySolution(
        id="exhaust-fan-source-control",
        name="Existing exhaust fan use",
        description=(
            "Run an existing kitchen or bathroom exhaust fan while cooking and for a short time "
            "afterwards to remove particles, moisture and odours at the source."
        ),
        category="ventilation",
        country="Global",
        estimated_upfront_cost=0.0,
        currency="INR",
        cost_basis="free_to_user",
        cost_note="Assumes an exhaust fan is already installed.",
        recurring_cost=None,
        recurring_period="none",
        requires_purchase=False,
        required_equipment=["exhaust fan"],
        required_equipment_tags=["exhaust_fan"],
        required_materials=[],
        difficulty="easy",
        applicable_room_types=["kitchen", "bathroom"],
        pollutants_addressed=["pm25", "voc", "moisture"],
        mechanism="A local exhaust fan vents cooking and bathroom pollutants outdoors before they spread through the home.",
        performance={
            "evidence_note": (
                "Government indoor-air guidance recommends local exhaust ventilation at sources. "
                "AeroGuard does not model a quantitative removal rate for this action."
            ),
        },
        cadr_status="not_applicable",
        cadr_m3h=None,
        maintenance="Clean the fan grille and check that the vent flap opens and the fan sounds normal.",
        limitations=[
            "Depends on the fan's actual airflow and on venting to the outside.",
            "It does not remove CO2 across the rest of the home.",
        ],
        safety_considerations=[
            "Do not use a gas stove or other fuel-burning appliance as a heater.",
            "Keep exhaust vents clear and secure so they do not fall out.",
        ],
        source_name="US EPA — Improving Indoor Air Quality",
        source_url="https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality",
        source_date=None,
        last_verified=_VERIFIED_ON,
        evidence_level="research_supported",
        review_status="approved",
    ),
    AirQualitySolution(
        id="combustion-source-reduction",
        name="Remove or reduce indoor combustion sources",
        description=(
            "Reduce indoor particles and gases at their source: avoid second-hand smoke indoors, "
            "limit candles and incense, vent fuel-burning appliances, and use a HEPA vacuum."
        ),
        category="source-reduction",
        country="Global",
        estimated_upfront_cost=0.0,
        currency="INR",
        cost_basis="free_to_user",
        cost_note="No purchase needed for the behaviour changes. A HEPA vacuum is optional and not included in cost.",
        recurring_cost=0.0,
        recurring_period="none",
        requires_purchase=False,
        required_equipment=[],
        required_equipment_tags=[],
        required_materials=[],
        difficulty="easy",
        applicable_room_types=["bedroom", "living room", "kitchen", "classroom", "office"],
        pollutants_addressed=["pm25", "pm10", "voc"],
        mechanism="Lower emissions indoors mean less PM2.5 to remove and less exposure. This is a source-control measure, not a filtration device.",
        performance={
            "evidence_note": "US EPA identifies cooking, candles, smoking, fireplaces and unvented fuel heaters as indoor PM sources.",
        },
        cadr_status="not_applicable",
        cadr_m3h=None,
        maintenance="Daily or as needed when combustion activities happen.",
        limitations=[
            "Does not lower CO2 from breathing.",
            "Does not remove particles that enter from outdoors through leakage.",
        ],
        safety_considerations=[
            "Never use a fuel-burning appliance without proper venting.",
            "Do not rely on a single measure to prevent illness; follow local health advice.",
        ],
        source_name="US EPA — Sources of Indoor Particulate Matter",
        source_url="https://www.epa.gov/indoor-air-quality-iaq/sources-indoor-particulate-matter-pm",
        source_date=None,
        last_verified=_VERIFIED_ON,
        evidence_level="research_supported",
        review_status="approved",
    ),
)

SEED_SOLUTIONS: list[AirQualitySolution] = list(_SEED)


def seed_solutions() -> list[AirQualitySolution]:
    """Return copies of the curated seed records."""
    return [record.model_copy(deep=True) for record in _SEED]
