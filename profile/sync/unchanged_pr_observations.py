#!/usr/bin/env python3
"""On scheduled refreshes, distinguish new PR facts from a fresh observation time."""
from __future__ import annotations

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

