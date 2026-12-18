"""AeroGuard V2 physics and planning engine.

Public entry points
-------------------
- :func:`aeroguard.api.handler.generate_plan` - pure planner function returning the
  shared-contract ``Plan`` object.
- :func:`aeroguard.api.handler.simulate_room` - deterministic simulation of a
  supplied room and action schedule.
- :func:`aeroguard.api.handler.lambda_handler` - AWS Lambda compatible handler.

The package never calls AWS services, LLMs, notification providers or databases.
"""

from __future__ import annotations

__all__ = ["__version__"]

__version__ = "2.0.0"
