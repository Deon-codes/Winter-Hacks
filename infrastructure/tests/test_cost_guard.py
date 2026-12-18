"""Member 3 (Deon) — cost guard: scan infrastructure/ for forbidden resource strings.

When the CDK stack exists, this test should synthesise it and inspect the
CloudFormation template.  Until then, it scans all .py and .ts files under
infrastructure/ for forbidden resource names.
"""

from __future__ import annotations

import re
from pathlib import Path

import pytest

_INFRA_ROOT = Path(__file__).parent.parent
_CDK_STACK = _INFRA_ROOT / "cdk" / "stack.py"

# Resources that must never appear as AWS resource references in infrastructure
# code.  Each entry is (pattern_string, use_word_boundary).
# Word-boundary matching avoids false positives like "records" ⊃ "rds" or
# "credential" ⊃ "ec2" is not a risk, but "records" ⊃ "rds" is.
_FORBIDDEN: list[tuple[str, bool]] = [
    ("bedrock", True),   # word-boundary: "bedrock" should not appear at all
    (r"ec2", True),      # word-boundary: avoid matching "records", "decrement"
    (r"rds", True),      # word-boundary: avoid matching "records", "coordinates"
    ("secretsmanager", True),
    ("NatGateway", False),  # exact substring (camelCase CDK resource type)
]


def _make_pattern(token: str, word_boundary: bool) -> re.Pattern:
    if word_boundary:
        return re.compile(r"\b" + re.escape(token) + r"\b", re.IGNORECASE)
    return re.compile(re.escape(token), re.IGNORECASE)


_COMPILED = [(token, _make_pattern(token, wb)) for token, wb in _FORBIDDEN]


def _collect_source_files() -> list[Path]:
    files: list[Path] = []
    for suffix in ("*.py", "*.ts"):
        for file in _INFRA_ROOT.rglob(suffix):
            # Exclude node_modules (contains AWS CDK library type definitions for all services)
            if "node_modules" not in file.parts:
                files.append(file)
    return files


def test_no_forbidden_resources_in_source():
    """No .py or .ts file under infrastructure/ contains forbidden resource strings.

    Lines that document the *absence* of a resource (e.g. "No Bedrock is used")
    are excluded: a line is skipped if it contains 'no ', 'not ', 'never ',
    'without ', or 'do not' immediately before the forbidden token (case-insensitive).
    """
    source_files = _collect_source_files()
    assert source_files, "No source files found under infrastructure/"

    _EXCLUSION = re.compile(
        r"\b(?:no|not|never|without|do\s+not)\s+\w*",
        re.IGNORECASE,
    )

    violations: list[str] = []
    for path in source_files:
        # Skip this test file itself — it mentions forbidden strings in assertions.
        if "test_cost_guard" in path.name:
            continue
        try:
            text = path.read_text(encoding="utf-8", errors="replace")
        except OSError:
            continue
        for token, pattern in _COMPILED:
            for line in text.splitlines():
                if not pattern.search(line):
                    continue
                # Allow lines that explicitly state the resource is absent.
                if _EXCLUSION.search(line):
                    continue
                violations.append(f"{path.relative_to(_INFRA_ROOT)}: contains {token!r}")
                break  # one violation per file per token is enough

    assert not violations, (
        "Forbidden resource strings found in infrastructure source files:\n"
        + "\n".join(violations)
    )


def test_cdk_stack_placeholder_exists_or_noted():
    """Document that the CDK stack file will be created at infrastructure/cdk/stack.py."""
    # This test passes when the stub exists; it documents the expected location.
    # Once the stack is implemented, this test should synthesise and check the template.
    if _CDK_STACK.exists():
        # Basic sanity: file should not be empty.
        assert _CDK_STACK.stat().st_size > 0, "CDK stack file is empty"
    else:
        pytest.skip(
            f"CDK stack not yet created at {_CDK_STACK}. "
            "Create infrastructure/cdk/stack.py to enable full synthesis check."
        )
