"""Positive public repository gate for literal GitHub links.

A PR number within a publicly verified repository is not a private-repository
identifier. This gate establishes repository visibility, not PR existence or
merge status. Extracted links are never API arguments.
"""
from __future__ import annotations

import json
import re
from pathlib import Path

from profile.sync import github, public_inventory
from profile.sync.privacy_boundary import canonical

RECEIPT = Path("profile/data/public-links.json")
# Independently documented vendored font license: https://vercel.com/font and
# https://github.com/vercel/geist-font/blob/main/OFL.txt. Revalidate visibility
# on every live refresh; no extracted URL ever becomes a request target.
_VENDORED_PUBLIC_SOURCES = {"vercel/geist-font": "vercel/geist-font"}
# Standard literal GitHub web/raw/REST paths; query/fragment values are not
# API inputs and are not interpreted as repository paths.
_URL = re.compile(r"(?<![a-z0-9_.-])(?:https?://|//)?"
                  r"(?P<host>(?:www\.)?github\.com|api\.github\.com|raw\.githubusercontent\.com)\.?(?::[0-9]+)?/"
                  r"(?P<path>[a-z0-9_.-]+(?:/[a-z0-9_.-]+)*)")
# GitHub product routes, not repository owners. No arbitrary unknown route
# is exempted. One-segment user/organization links have no repository identity.
_PRODUCT = frozenset(("orgs", "users", "topics", "features", "marketplace", "sponsors",
                      "security", "collections", "about", "search", "settings",
                      "apps", "trending", "explore", "enterprise", "copilot", "pricing"))


class PublicLinkRefused(ValueError):
    """Only a safe aggregate count, never an extracted repository identity."""
    def __init__(self, missing: int = 0):
        self.missing = missing
        super().__init__("public GitHub repository link verification refused")


def refuse(missing: int = 0) -> None:
    raise PublicLinkRefused(missing)


def text_links(text: str) -> set[str]:
    links = set()
    for match in _URL.finditer(canonical(text)):
        host, path = match.group("host"), match.group("path")
        parts = path.split("/")
        if host == "api.github.com":
            if parts[0] != "repos":
                continue  # non-repository API route
            parts = parts[1:]
        elif host != "raw.githubusercontent.com" and parts[0] in _PRODUCT:
            continue
        if len(parts) < 2:
            continue
        slug = "/".join(parts[:2])
        # Git clone URLs use the conventional .git suffix; a normal href
        # with a path remains exact and is not guessed or rewritten.
        if len(parts) == 2 and slug.endswith(".git"):
            slug = slug[:-4]
        if not public_inventory.valid_slug(slug):
            refuse()
        links.add(slug.casefold())
    return links


def collect(paths) -> set[str]:
    found = set()
    for path in paths:
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # fixed binary asset set does not derive from registry data
        found.update(text_links(text))
    return found


def generated_paths(directory: Path):
    # Existing generator outputs, not arbitrary build-folder contents.
    paths = [directory / "site" / name for name in ("projects.html", "stars.html", "contributions.html", "stats.json")]
    readme = directory / "axisrow/README.md"
    if readme.exists():
        paths.append(readme)
    return paths


def static_paths(root: Path, allowed, *, skip_index=False):
    return [root / name for name in allowed if name != "stars-history.json" and not (skip_index and name == "index.html")]


def verify_live(links: set[str], inventory: tuple[dict, dict], snapshot: dict) -> dict:
    """Only independent public response values may become API arguments."""
    owner_repos, public_hits = inventory
    # Owner inventory contains only public repos. Snapshot contains only
    # independently confirmed public GraphQL repos from this same refresh.
    owner = {f"{public_inventory.PUBLIC_HANDLE}/{name}".casefold(): f"{public_inventory.PUBLIC_HANDLE}/{name}"
             for name in owner_repos.values()}
    snapshot_repos = {name.casefold(): name for name in snapshot["repos"]}
    known = {hit[0].casefold(): hit[0] for hit in public_hits.values()} | owner | snapshot_repos | _VENDORED_PUBLIC_SOURCES
    if not links.issubset(known):
        refuse(len(links - known.keys()))  # no unknown static value is sent to any API
    public_now = owner.keys() | snapshot_repos.keys()
    for repo in sorted(links - public_now):
        public_slug = known[repo]  # independent response, never extracted link
        metadata, status = github.api_get(f"repos/{public_slug}", tolerate=(404,))
        if (status != 200 or not isinstance(metadata, dict) or metadata.get("private") is not False
                or metadata.get("visibility") != "public"):
            refuse(1)
    # Persist only positively verified public repositories linked or counted.
    # No PR number, other search hit or unmatched static value is retained.
    return {"schema": 1, "repos": sorted(links)}


def verify_receipt(links: set[str], receipt_path: Path) -> None:
    """Offline build/CI check, tied to the last live repository proof."""
    try:
        receipt = json.loads(receipt_path.read_text())
        if set(receipt) != {"schema", "repos"} or receipt["schema"] != 1:
            refuse()
        repos = receipt["repos"]
        if (not isinstance(repos, list)
                or any(not public_inventory.valid_slug(r) or r.casefold() != r for r in repos)
                or len(repos) != len(set(repos))):
            refuse()
        if not links.issubset(repos):
            refuse(len(links - set(repos)))
    except PublicLinkRefused:
        raise
    except Exception:
        refuse()
