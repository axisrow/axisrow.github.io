"""Independent public-only GitHub inventory. No local registry input is accepted."""
from __future__ import annotations

import re
from datetime import UTC, date, datetime, timedelta
from urllib.parse import quote

from profile.sync import github

PUBLIC_HANDLE = "axisrow"
SLUG = re.compile(r"[A-Za-z0-9][A-Za-z0-9_.-]*/[A-Za-z0-9_.-]+")
START = date(2008, 1, 1)
PAGE_SIZE = 100
SEARCH_LIMIT = 1000
REPO_URL_PREFIX = "https://api.github.com/repos/"


def refuse():
    raise github.SyncRefused("public inventory incomplete or malformed")


def valid_slug(slug: object) -> bool:
    # GitHub permits a leading dot, underscore or hyphen in repository names.
    # Reject dot path segments explicitly; values must never escape a repo URL.
    return (isinstance(slug, str) and SLUG.fullmatch(slug) is not None
            and all(segment not in (".", "..") for segment in slug.split("/")))


def key(slug: str, number: int) -> tuple[str, int]:
    return slug.casefold(), number


def public_owner_repositories() -> dict[str, str]:
    """Mapping from case-folded name to exact public API response name."""
    repos = github.paged(f"users/{PUBLIC_HANDLE}/repos?type=owner")
    public = {}
    seen = set()
    for repo in repos:
        if not isinstance(repo, dict) or type(repo.get("private")) is not bool:
            refuse()
        if repo["private"] or repo.get("visibility") in ("private", "internal"):
            continue  # never use any identifier on a nonpublic record
        if repo.get("visibility") != "public":
            refuse()
        name, slug = repo.get("name"), repo.get("full_name")
        if (not isinstance(name, str) or not valid_slug(slug)
                or slug.casefold() != f"{PUBLIC_HANDLE}/{name}".casefold()
                or (repo.get("owner") or {}).get("login", "").casefold() != PUBLIC_HANDLE.casefold()):
            refuse()
        if name.casefold() in seen:
            refuse()  # inconsistent paging
        seen.add(name.casefold())
        public[name.casefold()] = name
    if not public:
        refuse()
    return public


def search_page(qualifier: str, first: date, last: date, page: int) -> tuple[int, list[dict]]:
    # All fields are fixed public account/qualifier, date bounds and page number.
    # No repository name, number, title or other local registry value enters q.
    if qualifier not in ("author", "involves", "reviewed-by"):
        refuse()
    query = quote(f"type:pr is:public is:closed -user:{PUBLIC_HANDLE} {qualifier}:{PUBLIC_HANDLE} "
                  f"created:{first.isoformat()}..{last.isoformat()}")
    result, status = github.api_get(
        f"search/issues?q={query}&sort=created&order=asc&per_page={PAGE_SIZE}&page={page}")
    if (status != 200 or not isinstance(result, dict) or result.get("incomplete_results") is not False
            or type(result.get("total_count")) is not int or result["total_count"] < 0
            or not isinstance(result.get("items"), list)):
        refuse()
    return result["total_count"], result["items"]


def parse_hit(hit: dict) -> tuple[str, int, bool]:
    if not isinstance(hit, dict):
        refuse()
    repo_url, number = hit.get("repository_url"), hit.get("number")
    if (not isinstance(repo_url, str) or not repo_url.startswith(REPO_URL_PREFIX)
            or type(number) is not int or number < 1 or hit.get("state") != "closed"
            or not isinstance(hit.get("pull_request"), dict)):
        refuse()
    slug = repo_url.removeprefix(REPO_URL_PREFIX)
    if not valid_slug(slug):
        refuse()
    # Author involvement is the only automatically attributed new contribution.
    author = (hit.get("user") or {}).get("login")
    if author is not None and not isinstance(author, str):
        refuse()
    return slug, number, isinstance(author, str) and author.casefold() == PUBLIC_HANDLE.casefold()


def search_window(qualifier: str, first: date, last: date) -> dict[tuple[str, int], tuple[str, int, bool]]:
    total, rows = search_page(qualifier, first, last, 1)
    if total > SEARCH_LIMIT:
        if first == last:
            refuse()  # never silently clip the search cap
        mid = first + timedelta(days=(last - first).days // 2)
        left = search_window(qualifier, first, mid)
        right = search_window(qualifier, mid + timedelta(days=1), last)
        if left.keys() & right.keys():
            refuse()  # dates should be disjoint
        return left | right
    seen = {}
    page = 1
    while True:
        expected = min(PAGE_SIZE, total - (page - 1) * PAGE_SIZE)
        if len(rows) != expected:
            refuse()
        for hit in rows:
            slug, number, author = parse_hit(hit)
            identity = key(slug, number)
            if identity in seen:
                refuse()  # pagination must not repeat/omit a row
            seen[identity] = slug, number, author
        if len(seen) == total:
            return seen
        page += 1
        again, rows = search_page(qualifier, first, last, page)
        if again != total:
            refuse()  # shifting index: preserve old outputs rather than guess


def public_pr_candidates() -> dict[tuple[str, int], tuple[str, int, bool]]:
    """Independent keys only. Public involvement can surface curated coauthors."""
    last = datetime.now(UTC).date()
    result = {}
    for qualifier in ("author", "involves", "reviewed-by"):
        for identity, hit in search_window(qualifier, START, last).items():
            old = result.get(identity)
            # Same independent public key may appear in multiple searches.
            result[identity] = (hit[0], hit[1], hit[2] or (old is not None and old[2]))
    return result


def fetch() -> tuple[dict[str, str], dict[tuple[str, int], tuple[str, int, bool]]]:
    return public_owner_repositories(), public_pr_candidates()
