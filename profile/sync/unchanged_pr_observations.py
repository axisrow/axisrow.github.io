#!/usr/bin/env python3
"""On scheduled refreshes, distinguish new PR facts from a fresh observation time."""
from __future__ import annotations

import json
import subprocess
from pathlib import Path


def same_observations(previous: object, current: object) -> bool:
    """Ignore only generated_at; never ignore changed PRs, scopes or labels."""
    if not isinstance(previous, dict) or not isinstance(current, dict):
        return False
    if any(not isinstance(item.get("generated_at"), str)
           or not item["generated_at"]
           or not isinstance(item.get("pulls"), list)
           or item.get("schema") != 1 for item in (previous, current)):
        return False
    return ({key: value for key, value in previous.items() if key != "generated_at"}
            == {key: value for key, value in current.items() if key != "generated_at"})


def main() -> int:
    path = "profile/data/pr-stats.json"
    try:
        previous = json.loads(subprocess.check_output(
            ["git", "show", f"HEAD:{path}"], stderr=subprocess.DEVNULL))
        current = json.loads(Path(path).read_text())
    except (OSError, ValueError, subprocess.CalledProcessError):
        return 1  # Never skip persistence when comparison cannot be established.
    return 0 if same_observations(previous, current) else 1


if __name__ == "__main__":
    raise SystemExit(main())
