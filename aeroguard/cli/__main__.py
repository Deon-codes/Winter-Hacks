"""Allow ``python -m aeroguard.cli``."""

from __future__ import annotations

import sys

from aeroguard.cli.main import main

if __name__ == "__main__":
    sys.exit(main())
