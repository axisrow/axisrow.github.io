"""Shared GitHub REST client used by the sync tools.

Both ``generate.public_snapshot`` and ``stars_history.api_get`` used to carry their
own copy of the same request plumbing (headers, ``GH_TOKEN`` auth, JSON
parsing) with *diverging* error handling. This module is the single source of
truth for that network step.

Callers decide how lenient to be via ``tolerate``: HTTP codes listed there are
returned as ``(data, status)`` instead of raising ``urllib.error.HTTPError``,
so a transient 403/404 on a stargazers feed or a private repo can be handled
locally without swallowing genuine failures.
"""
from __future__ import annotations

import json
import os
import urllib.error
import urllib.request

BASE_URL = "https://api.github.com"
USER_AGENT = "axisrow-profile-sync"
DEFAULT_ACCEPT = "application/vnd.github+json"


def describe(error: BaseException) -> str:
    """A log-safe name for an error: its type and, for HTTP, the status code.

    Never the message. GitHub's error text names repositories and pull
    requests, and so do the sync's own messages for anything it had to refuse;
    the publish log is public.
    """
    code = getattr(error, "code", None)
    return f"{type(error).__name__} {code}" if type(code) is int else type(error).__name__


def _headers(accept: str | None) -> dict[str, str]:
    headers = {"Accept": accept or DEFAULT_ACCEPT, "User-Agent": USER_AGENT}
    if token := os.environ.get("GH_TOKEN"):
        headers["Authorization"] = f"Bearer {token}"
    return headers


def api_get(
    path: str,
    accept: str | None = None,
    *,
    timeout: float = 30,
    tolerate: tuple[int, ...] = (),
) -> tuple[list | dict | None, int]:
    """GET ``path`` from the GitHub API and parse the JSON body.

    ``path`` may be a bare path (``"repos/foo/bar"``) or a full URL. Returns
    ``(parsed_body, status)``. HTTP errors whose code is in ``tolerate`` are
    returned as ``(None, code)`` instead of raised, so callers can degrade
    gracefully; any other ``HTTPError`` (and non-HTTP errors) propagate.
    """
    url = path if path.startswith("http") else f"{BASE_URL}/{path}"
    request = urllib.request.Request(url, headers=_headers(accept))
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            raw = response.read().decode()
            data = json.loads(raw) if raw else None
            return data, response.status
    except urllib.error.HTTPError as error:
        if error.code in tolerate:
            return None, error.code
        raise


def paged(path: str, accept: str | None = None) -> list[dict]:
    """Walk ``per_page=100`` pagination over ``path`` and concatenate rows."""
    rows: list[dict] = []
    page = 1
    while True:
        separator = "&" if "?" in path else "?"
        batch, _ = api_get(f"{path}{separator}per_page=100&page={page}", accept)
        if not isinstance(batch, list):
            raise RuntimeError(f"Expected a list from {path}")
        rows.extend(batch)
        if len(batch) < 100:
            return rows
        page += 1


def graphql(query: str, variables: dict | None = None) -> dict:
    """POST one GraphQL query and return its ``data``; raise on any ``errors``.

    GraphQL is how the PR dataset reads thousands of pull requests with only the
    fields it keeps: the REST ``pulls`` pages carry the whole PR body and both
    repositories, about a megabyte per hundred rows.
    """
    request = urllib.request.Request(
        f"{BASE_URL}/graphql",
        data=json.dumps({"query": query, "variables": variables or {}}).encode(),
        headers={**_headers(None), "Content-Type": "application/json"},
        method="POST",
    )
    with urllib.request.urlopen(request, timeout=30) as response:
        payload = json.loads(response.read().decode())
    if not isinstance(payload, dict) or payload.get("errors") or not isinstance(payload.get("data"), dict):
        errors = payload.get("errors") if isinstance(payload, dict) else payload
        raise RuntimeError(f"GraphQL request failed: {errors}")
    return payload["data"]
