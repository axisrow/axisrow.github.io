#!/usr/bin/env python3
"""Refresh the public pull-request dataset behind the portfolio PR counter.

One collector, one dataset (``profile/data/pr-stats.json``): generate.py derives
the counter, the period table, the label triage, the daily timeline and the hour
profile from that file, so the numbers shown on the page cannot disagree with
each other.

The scope is fixed before the first request and covers public repositories only:

* ``own`` — the portfolio cards (``projects`` in projects.json): every closed
  PR, any author. The page separates PRs opened by the handle's account from the
  rest, so team and bot work is never presented as the owner's own.
* ``upstream`` — repositories of the merged upstream registry: closed PRs by
  the handle. A registered merge counts only while GitHub still confirms it in
  a public repository; this step adds the merge time and the labels and finds
  PRs that were closed without merge. What cannot be confirmed is left out and
  reported as a number: the dataset is published, so it never carries the name
  of a repository that is not public.

Both halves read the same cursor-paginated list of a repository's closed PRs,
so no number depends on GitHub's search index, which files some merged PRs as
unmerged and repeats items across pages.

A PR counts as merged exactly when GitHub reports ``mergedAt``. A closed PR
without it is kept apart as "closed without merge" and never counted as
accepted. Every run rebuilds the whole file, so a repeated run can never count
a PR twice; rows are also keyed by GitHub's PR id, so a repository that was
renamed or transferred and is listed under two names still counts once.

Any failure keeps the committed snapshot (stale, but dated) and exits 0, like
the rest of the daily sync: the public page must never show a partial count.
"""
from __future__ import annotations

import argparse
import json
import math
import re
import sys
import urllib.parse
from collections import Counter
from datetime import UTC, date, datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

# This script is invoked directly by the CI workflow (`python3 profile/sync/...`), which
# puts its own directory on sys.path[0] instead of the repo root. Absolute
# ``from profile.sync import ...`` needs the repo root on the path, so add it.
_ROOT = str(Path(__file__).resolve().parents[2])
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from profile.sync import github  # noqa: E402  (path bootstrap must precede this import)

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT = ROOT / "data" / "pr-stats.json"

SCOPES = ("own", "upstream")
TIMEZONE = "Asia/Shanghai"
NIGHT_START, NIGHT_STOP = 2, 8  # fixed reporting interval 02:00–08:00 local, end exclusive
EDGE_DAYS = 90  # the timeline compares its first and its latest days
WINDOWS = (("day", 1), ("week", 7), ("month", 30))  # rolling, counted back from generated_at
CATEGORIES = ("feature", "bugfix", "regression", "other", "undefined")
REASONS = ("conflict", "insufficient_evidence", "no_matching_label", "label_not_applied")
# English inline defaults for the generated markup. They must equal the "en"
# values of the matching i18n.js keys (pr.row.*, pr.cat.*, pr.period.*) —
# tests/site-smoke.test.mjs pins that.
TEXT = {
    "period.day": "24 h", "period.week": "7 days", "period.month": "30 days", "period.all": "All time",
    "row.ownMerged": "Own repositories — merged",
    "row.ownClosed": "Own repositories — closed without merge",
    "row.upMerged": "Upstream — merged",
    "row.upClosed": "Upstream — closed without merge",
    "row.totalClosed": "Closed in total (merged + closed without merge)",
    "row.totalMerged": "Total, equal to merged",
    "cat.feature": "feature", "cat.bugfix": "bugfix", "cat.regression": "regression",
    "cat.other": "other", "cat.undefined": "undefined",
}
# ponytail: a repository that lost more closed PRs than this against the previous
# snapshot is treated as a partial API answer and nothing is written; re-run with
# --allow-shrink when the drop is real (deleted PRs).
SHRINK_TOLERANCE = 2

# Official GitHub labels are the only classification source. A label that is
# not listed here says nothing about the kind of a PR (priority, area, status).
LABEL_GROUPS = {
    "feature": ("enhancement", "feature", "feat", "feature request", "new feature", "kind/feature", "type:feature"),
    "bugfix": ("bug", "bugfix", "fix", "defect", "kind/bug", "type:bug"),
    "regression": ("regression", "kind/regression", "type:regression"),
    "other": ("documentation", "docs", "doc", "refactor", "refactoring", "test", "tests", "testing",
              "chore", "ci", "github_actions", "build", "dependencies", "dependency", "security", "performance",
              "tech-debt"),
}
LABEL_TYPES = {name: group for group, names in LABEL_GROUPS.items() for name in names}

PR_FIELDS = "databaseId number state mergedAt closedAt author { login } labels(first: 100) { totalCount nodes { name } }"
REPO_QUERY = """query($owner: String!, $name: String!) {
  repository(owner: $owner, name: $name) { isPrivate nameWithOwner owner { login } }
}"""
LABELS_QUERY = """query($owner: String!, $name: String!, $after: String) {
  repository(owner: $owner, name: $name) {
    labels(first: 100, after: $after) { totalCount pageInfo { hasNextPage endCursor } nodes { name } }
  }
}"""
# ponytail: every closed PR of every scoped repository is read once a day
# (~180 pages today). If a repository grows past a few tens of thousands of PRs,
# narrow the walk with created:<date> windows instead.
CLOSED_QUERY = f"""query($owner: String!, $name: String!, $after: String) {{
  repository(owner: $owner, name: $name) {{
    pullRequests(states: [MERGED, CLOSED], first: 100, after: $after, orderBy: {{field: CREATED_AT, direction: ASC}}) {{
      totalCount pageInfo {{ hasNextPage endCursor }} nodes {{ ... on PullRequest {{ {PR_FIELDS} }} }}
    }}
  }}
}}"""
PULL_QUERY = f"""query($owner: String!, $name: String!, $number: Int!) {{
  repository(owner: $owner, name: $name) {{ pullRequest(number: $number) {{ ... on PullRequest {{ {PR_FIELDS} }} }} }}
}}"""


def norm_label(name: str) -> str:
    """Case- and separator-insensitive label key: ``Type: Bug`` == ``type:bug``."""
    return " ".join(re.sub(r"\s*([:/])\s*", r"\1", name.casefold()).split())


def categorize(labels: list[str], repo_labels: list[str] | tuple[str, ...]) -> dict:
    """Triage one merged PR from its official labels only.

    Returns ``{"category", "label", "reason"}``. ``label`` is the official label
    the category rests on, kept verbatim so the page can show it. ``reason`` is
    set for ``undefined`` only and says why no category could be assigned.
    Nothing is inferred from titles: a regression needs a ``regression`` label.
    """
    found: dict[str, list[str]] = {}
    for name in labels:
        group = LABEL_TYPES.get(norm_label(name))
        if group:
            found.setdefault(group, []).append(name)
    primary = {"feature", "bugfix", "regression"} & found.keys()
    if "regression" in primary:
        primary.discard("bugfix")  # a regression is a bug: the explicit label is the more specific fact
    if len(primary) > 1:
        return {"category": "undefined", "label": None, "reason": "conflict"}
    for group in ("regression", "bugfix", "feature", "other"):
        if group in found:
            return {"category": group, "label": sorted(found[group])[0], "reason": None}
    if labels:
        return {"category": "undefined", "label": None, "reason": "insufficient_evidence"}
    typed = [name for name in repo_labels if LABEL_TYPES.get(norm_label(name))]
    return {"category": "undefined", "label": None,
            "reason": "label_not_applied" if typed else "no_matching_label"}


def when(at: str) -> datetime:
    """Parse a row timestamp (UTC, as GitHub reports it)."""
    return datetime.fromisoformat(at.replace("Z", "+00:00"))


def clock_zone(name: str) -> timezone | ZoneInfo:
    try:
        return ZoneInfo(name)
    except Exception:  # noqa: BLE001 - no tz database: Asia/Shanghai is a fixed UTC+8 since 1991
        return timezone(timedelta(hours=8))


def local_hour(at: str, zone: timezone | ZoneInfo) -> int:
    return when(at).astimezone(zone).hour


def is_night(hour: int) -> bool:
    return NIGHT_START <= hour < NIGHT_STOP


def period_counts(rows: list[dict], since: datetime | None) -> dict:
    """Merged / closed without merge / all closed for rows timestamped after ``since``.

    A merged row is placed by ``merged_at``, any other by ``closed_at``; each
    row carries exactly one of the two, so ``closed == merged + unmerged`` holds
    for every scope and period.
    """
    hit = [row for row in rows if since is None or row["when"] > since]
    merged = sum(row["merged"] for row in hit)
    return {"merged": merged, "unmerged": len(hit) - merged, "closed": len(hit)}


def _view(rows: list[dict], now: datetime) -> dict:
    merged = [row for row in rows if row["merged"]]
    periods = [dict(key=key, **period_counts(rows, now - timedelta(days=days))) for key, days in WINDOWS]
    periods.append(dict(key="all", **period_counts(rows, None)))
    return {
        "merged": len(merged),
        "unmerged": len(rows) - len(merged),
        "closed": len(rows),
        "periods": periods,
        "triage": {cat: sum(row["triage"]["category"] == cat for row in merged) for cat in CATEGORIES},
        "reasons": {reason: sum(row["triage"]["reason"] == reason for row in merged) for reason in REASONS},
        "labels": {cat: sorted({row["triage"]["label"] for row in merged if row["triage"]["category"] == cat})
                   for cat in CATEGORIES if cat != "undefined"},
    }


def hour_histogram(merged: list[dict], zone: timezone | ZoneInfo) -> dict:
    """Merged PRs by local hour of the merge timestamp."""
    counts = [0] * 24
    for row in merged:
        counts[row["when"].astimezone(zone).hour] += 1
    days = sorted(row["when"].astimezone(zone).date().isoformat() for row in merged)
    return {
        "counts": counts,
        "rows": [{"hour": f"{hour:02d}", "count": count, "night": is_night(hour)} for hour, count in enumerate(counts)],
        "night": sum(counts[NIGHT_START:NIGHT_STOP]),
        "first": days[0] if days else None,
        "last": days[-1] if days else None,
        "peak": max(range(24), key=counts.__getitem__) if any(counts) else None,
    }


def hour_chart(hours: dict) -> dict:
    """Columns for the 24-hour histogram, as percentages of a fixed-height plot.

    Plain HTML rather than a scaled SVG: the axis text keeps its CSS size on a
    phone. The night interval is one unbroken run of columns, and the y axis
    stops at a clean step above the tallest hour.
    """
    counts = hours["counts"]
    # The band behind the night columns.
    share = {"night_left": round(100 * NIGHT_START / 24, 2), "night_share": (NIGHT_STOP - NIGHT_START) / 24}
    if not max(counts):
        return dict(share, bars=[], ticks=[])
    raw = max(counts) / 3
    unit = 10 ** math.floor(math.log10(raw))
    step = max(1, next(multiple * unit for multiple in (1, 2, 5, 10) if raw <= multiple * unit))
    ceiling = math.ceil(max(counts) / step) * step
    return {
        **share,
        "ticks": [{"value": value, "top": round(100 - 100 * value / ceiling, 2)} for value in range(0, ceiling + 1, step)],
        "bars": [{"hour": hour, "count": count, "night": is_night(hour), "height": round(100 * count / ceiling, 2),
                  "tip": f"{hour:02d}:00–{(hour + 1) % 24:02d}:00 · {count}"} for hour, count in enumerate(counts)],
    }


def day_timeline(merged: list[dict], zone: timezone | ZoneInfo, now: datetime) -> dict | None:
    """Merged PRs by local calendar day, from the first merge to the snapshot day.

    Every calendar day has its place in the series, so a day without a merge is
    a zero, never a gap. ``night`` and ``upstream`` are subsets of ``total``:
    the rest of the day is ``total - night`` and own repositories are
    ``total - upstream``, for one day as for any run of days. The snapshot day
    is still running when the data is read, so its column is a partial one.

    Dates are ISO strings: the whole view stays JSON-serialisable. None when
    nothing was merged: there is no first day to start from.
    """
    if not merged:
        return None
    merges = [(row["when"].astimezone(zone), row["scope"] == "upstream") for row in merged]
    start = min(at.date() for at, _ in merges)
    end = max(now.astimezone(zone).date(), max(at.date() for at, _ in merges))
    days: list[date] = [start + timedelta(days=index) for index in range((end - start).days + 1)]
    total, night, upstream = [0] * len(days), [0] * len(days), [0] * len(days)
    for at, is_upstream in merges:
        index = (at.date() - start).days
        total[index] += 1
        night[index] += is_night(at.hour)
        upstream[index] += is_upstream

    def span(first: int, last: int) -> dict:
        """The days ``first``..``last``, both included."""
        count, nights, ups = (sum(series[first:last + 1]) for series in (total, night, upstream))
        return {"start": days[first].isoformat(), "end": days[last].isoformat(), "days": last - first + 1,
                "merged": count, "night": nights, "day": count - nights, "upstream": ups, "own": count - ups,
                "quiet": total[first:last + 1].count(0)}

    months, opened = [], 0
    for index, day in enumerate(days):
        if day.day == 1:
            opened = index
        if index == len(days) - 1 or days[index + 1].day == 1:
            months.append(dict(span(opened, index), month=day.isoformat()[:7]))
    edge = min(EDGE_DAYS, len(days))
    peak = max(range(len(days)), key=total.__getitem__)
    return {
        "series": {"total": total, "night": night, "upstream": upstream},
        "all": span(0, len(days) - 1),
        "first": span(0, edge - 1),
        "latest": span(len(days) - edge, len(days) - 1),
        "months": months,
        "peak": {"date": days[peak].isoformat(), "merged": total[peak]},
        "until": f"{now.astimezone(zone):%H:%M}",  # local time at which the last, partial day ends
    }


def search_url(query: str) -> str:
    return f"https://github.com/search?{urllib.parse.urlencode({'q': query, 'type': 'pullrequests'})}"


def summarize(snapshot: dict) -> dict:
    """Everything the page shows, derived from the dataset alone.

    The dataset's own ``scope`` is the allowlist of public repositories: a row
    of any other repository counts nowhere, and a pull request that is listed
    twice counts once. Both are reported as numbers, never by name.
    """
    now = when(snapshot["generated_at"])
    zone = clock_zone(snapshot.get("timezone", TIMEZONE))
    handle = str(snapshot["handle"]).casefold()
    names, repos = snapshot["labels"], snapshot["repos"]
    allowed = {index: set(snapshot["scope"][scope]) for index, scope in enumerate(SCOPES)}
    seen: set[tuple[str, int]] = set()
    outside = repeated = 0
    rows = []
    for scope, repo, number, author, at, state, tags in snapshot["pulls"]:
        if repo not in allowed[scope]:
            outside += 1
            continue
        if (key := (repos[repo].casefold(), number)) in seen:
            repeated += 1
            continue
        seen.add(key)
        labels = [names[index] for index in tags]
        merged = state == "m"
        rows.append({
            "scope": SCOPES[scope],
            "repo": repos[repo],
            "number": number,
            "author": author,
            "when": when(at),
            "merged": merged,
            "triage": categorize(labels, snapshot["repo_labels"].get(repos[repo], ())) if merged else None,
        })
    if outside or repeated:
        print(f"  WARNING: PR dataset: {outside} rows outside the public scope and {repeated} repeated rows not counted",
              file=sys.stderr)
    own = [row for row in rows if row["scope"] == "own"]
    upstream = [row for row in rows if row["scope"] == "upstream"]
    merged_rows = [row for row in rows if row["merged"]]
    hours = hour_histogram(merged_rows, zone)

    def by_handle(subset: list[dict]) -> int:
        return sum(bool(row["author"]) and row["author"].casefold() == handle
                   for row in subset if row["merged"])

    def scope_view(subset: list[dict]) -> dict:
        mine = by_handle(subset)
        return dict(_view(subset, now), by_handle=mine,
                    by_others=sum(row["merged"] for row in subset) - mine)

    scopes = {scope: [repos[index] for index in snapshot["scope"][scope]] for scope in SCOPES}
    own_view, upstream_view, all_view = scope_view(own), scope_view(upstream), _view(rows, now)
    return {
        "generated_at": snapshot["generated_at"],
        "generated_date": snapshot["generated_at"][:10],
        # The exact minute of the snapshot: the numbers move with every new pull
        # request, so a reader needs to know which moment they describe.
        "generated_time": f'{snapshot["generated_at"][:16].replace("T", " ")} UTC',
        "handle": snapshot["handle"],
        "timezone": snapshot.get("timezone", TIMEZONE),
        "scope": scopes,
        "own": own_view,
        "upstream": upstream_view,
        "all": all_view,
        # Table rows: labels are i18n keys under ``pr.row.`` / ``pr.cat.``; ``text`` is the English inline default.
        "text": TEXT,
        "period_rows": [
            {"key": "ownMerged", "cells": [p["merged"] for p in own_view["periods"]]},
            {"key": "ownClosed", "cells": [p["unmerged"] for p in own_view["periods"]]},
            {"key": "upMerged", "cells": [p["merged"] for p in upstream_view["periods"]]},
            {"key": "upClosed", "cells": [p["unmerged"] for p in upstream_view["periods"]]},
            {"key": "totalClosed", "total": True,
             "cells": [o["closed"] + u["closed"] for o, u in zip(own_view["periods"], upstream_view["periods"])]},
        ],
        "triage_rows": [{"key": cat, "text": TEXT["cat." + cat], "labels": all_view["labels"].get(cat, []),
                         "own": own_view["triage"][cat], "upstream": upstream_view["triage"][cat], "all": all_view["triage"][cat]}
                        for cat in CATEGORIES],
        # The one night interval of the page: the timeline, the hour profile and every text take it from here.
        "night": {"start": f"{NIGHT_START:02d}:00", "stop": f"{NIGHT_STOP:02d}:00"},
        "timeline": day_timeline(merged_rows, zone, now),
        "hours": hours,
        "hours_chart": hour_chart(hours),
        "triage": {f"{row['repo']}#{row['number']}": row["triage"] for row in merged_rows},
        # Registry keys (repo#number) GitHub confirmed as merged in a public
        # repository: a row exists only for an entry that passed that check.
        # The contribution list and the README render only these.
        "confirmed": sorted(f"{row['repo']}#{row['number']}" for row in upstream if row["merged"]),
        "not_counted": snapshot.get("not_counted", 0),
        # Independent of our walk: GitHub's own result for the same fixed scope.
        "verify": {scope: search_url("is:pr is:merged " + (f"author:{snapshot['handle']} " if scope == "upstream" else "")
                                       + " ".join(f"repo:{name}" for name in scopes[scope]))
                   for scope in SCOPES},
    }


def _fact(node: dict) -> dict:
    """The public fields the dataset keeps for one closed PR.

    Error messages quote nothing from the node: a node can be refused before
    anything is known about where it comes from, and its fields are not ours.
    """
    if not isinstance(node, dict) or type(node.get("databaseId")) is not int:
        raise github.SyncRefused("malformed pull request node")
    merged_at = node.get("mergedAt")
    if (node.get("state") == "MERGED") != (merged_at is not None):
        raise github.SyncRefused("a pull request node has state and mergedAt in disagreement")
    at = merged_at or node.get("closedAt")
    if not isinstance(at, str):
        raise github.SyncRefused("a pull request node is not a closed pull request")
    labels = node.get("labels") or {}
    names = [label["name"] for label in labels.get("nodes", [])]
    if labels.get("totalCount", 0) > len(names):
        raise github.SyncRefused("a pull request node carries more labels than were read")
    return {"id": node["databaseId"], "number": int(node["number"]), "at": at,
            "merged": merged_at is not None,
            "author": (node.get("author") or {}).get("login"), "labels": names}


def _lookup(owner: str, name: str, number: int) -> dict | None:
    """A registry entry the walk did not return (a co-authored PR: someone else opened it)."""
    try:
        node = github.graphql(PULL_QUERY, {"owner": owner, "name": name, "number": number})["repository"]["pullRequest"]
    except RuntimeError as error:
        if "NOT_FOUND" not in str(error):
            raise
        return None  # gone since the repository was opened: nothing to confirm, nothing to name
    return None if node is None else _fact(node)


def _walk(query: str, variables: dict, path: tuple[str, ...]) -> list[dict]:
    """Follow a cursor-paginated connection to its end; a skipped node fails.

    ``totalCount`` is read once, on the first page. A busy repository can gain
    closed PRs while it is being read, so reading more than that is fine (rows
    are keyed by PR id); reading fewer means a page went missing.
    """
    nodes: list[dict] = []
    total, after = None, None
    while True:
        data = github.graphql(query, {**variables, "after": after})
        for key in path:
            data = data[key]
        if total is None:
            total = data["totalCount"]
        nodes.extend(data["nodes"])
        if not data["pageInfo"]["hasNextPage"]:
            break
        after = data["pageInfo"]["endCursor"]
    if len(nodes) < total:
        raise github.SyncRefused(f"read {len(nodes)} of {total} nodes in one connection")
    return nodes


def scope_of(cfg: dict) -> tuple[str, list[str], list[str], list[dict]]:
    """The fixed public scope: the portfolio cards, and the repositories of the
    merged upstream registry."""
    handle = str(cfg["handle"])
    own = sorted({f"{handle}/{name}" for names in cfg["projects"].values() for name in names})
    registry = [entry for entry in cfg["contributions"] if entry.get("merged")]
    return handle, own, sorted({str(entry["repo"]) for entry in registry}), registry


def _guard_against_shrink(rows: list[dict], previous: dict | None, allow_shrink: bool, scope: dict) -> None:
    """Closed PRs do not disappear: a scoped repository with far fewer of them
    than yesterday means the API answered only partially."""
    if not previous or allow_shrink:
        return
    before = Counter(previous["repos"][repo] for _, repo, *_ in previous["pulls"])
    after = Counter(row["repo"] for row in rows)
    for repo, count in before.items():
        if repo in scope["own"] + scope["upstream"] and after[repo] < count - SHRINK_TOLERANCE:
            # No name: a repository can stop being public between two runs.
            raise github.SyncRefused(f"a scoped repository lists {after[repo]} closed PRs, previously {count}"
                               " (use --allow-shrink if real)")


def collect(cfg: dict, previous: dict | None = None, allow_shrink: bool = False) -> dict:
    handle, own, upstream, registry = scope_of(cfg)
    repos: dict[str, str] = {}  # slug -> canonical nameWithOwner, for public repositories only
    repo_labels: dict[str, set[str]] = {}
    rows: list[dict] = []
    ids: set[int] = set()

    def add(scope: str, repo: str, fact: dict) -> None:
        if fact["id"] in ids:  # the same repository listed under an old and a new name
            print(f"  WARNING: {repo}#{fact['number']}: duplicate PR id, counted once", file=sys.stderr)
            return
        ids.add(fact["id"])
        rows.append(dict(fact, scope=scope, repo=repo))

    def open_repo(slug: str, *, required: bool) -> bool:
        """Read a live public repository; refuse everything else."""
        owner, name = slug.split("/", 1)
        try:
            repo = github.graphql(REPO_QUERY, {"owner": owner, "name": name})["repository"]
        except RuntimeError as error:  # GitHub reports a missing repository through its errors list
            if required or "NOT_FOUND" not in str(error):
                raise
            repo = None
        if not repo or repo["isPrivate"] is not False:
            if required:
                raise github.SyncRefused("a portfolio card is not a public repository")
            return False  # an unconfirmed upstream repository: counted later, never named
        if required and str(repo["owner"]["login"]).casefold() != handle.casefold():
            raise github.SyncRefused("a portfolio card is owned by another account")
        names = [node["name"] for node in _walk(LABELS_QUERY, {"owner": owner, "name": name}, ("repository", "labels"))]
        repos[slug] = repo["nameWithOwner"]
        typed = {n for n in names if LABEL_TYPES.get(norm_label(n))}
        repo_labels[slug] = typed  # upstream rows carry the registry slug …
        repo_labels[repo["nameWithOwner"]] = typed  # … and own rows the canonical name
        return True

    for slug in own:
        open_repo(slug, required=True)  # a portfolio card that is not a public own repository fails the run
        owner, name = slug.split("/", 1)
        for node in _walk(CLOSED_QUERY, {"owner": owner, "name": name}, ("repository", "pullRequests")):
            add("own", repos[slug], _fact(node))

    not_counted = 0
    for slug in upstream:
        entries = [entry for entry in registry if entry["repo"] == slug]
        # Only a public repository that GitHub still confirms counts. A private
        # or missing one stays out of the dataset — the file is published — and
        # is reported as a number, never by name (the step log is public too).
        if not open_repo(slug, required=False):
            not_counted += len(entries)
            continue
        owner, name = slug.split("/", 1)
        found: dict[int, dict] = {}
        # Other people's PRs in an upstream repository are not this portfolio's work.
        for node in _walk(CLOSED_QUERY, {"owner": owner, "name": name}, ("repository", "pullRequests")):
            if str((node.get("author") or {}).get("login", "")).casefold() == handle.casefold():
                found[int(node["number"])] = _fact(node)
        for entry in entries:
            fact = found.pop(int(entry["pr_number"]), None)
            if fact is None and not entry.get("link_unavailable"):
                fact = _lookup(owner, name, int(entry["pr_number"]))
            if fact is None:
                not_counted += 1
                continue
            if not fact["merged"]:
                raise github.SyncRefused("a registry entry is not reported as merged by GitHub in a public repository")
            add("upstream", slug, fact)  # the registry slug, not the current name: see scope below
        for fact in found.values():  # by the handle, closed, never merged
            if fact["merged"]:
                # Merged after the last registry sweep. The registry is the source for
                # upstream merges, so this PR waits for discover_contributions.py.
                print(f"  WARNING: {repos[slug]}#{fact['number']}: merged, not in the registry yet", file=sys.stderr)
                continue
            add("upstream", slug, fact)

    merged_upstream = sum(row["scope"] == "upstream" and row["merged"] for row in rows)
    if merged_upstream + not_counted != len(registry):
        raise github.SyncRefused(f"the registry lists {len(registry)} merged PRs; {merged_upstream} confirmed, {not_counted} left out")
    if not_counted:
        print(f"  WARNING: {not_counted} registered upstream PRs are not confirmed in a public repository; left out",
              file=sys.stderr)

    # Upstream rows and scope use the registry's own slug, never GitHub's current
    # name: a renamed or transferred repository resolves under the new name, and
    # the contribution list matches its entries by the slug written in the registry.
    scope = {"own": [repos[slug] for slug in own],
             "upstream": sorted(slug for slug in upstream if slug in repos)}
    _guard_against_shrink(rows, previous, allow_shrink, scope)
    repo_names = sorted({row["repo"] for row in rows} | set(scope["own"]) | set(scope["upstream"]))
    label_names = sorted({name for row in rows for name in row["labels"]})
    return {
        "schema": 1,
        "generated_at": datetime.now(UTC).replace(microsecond=0).isoformat().replace("+00:00", "Z"),
        "handle": handle,
        "timezone": TIMEZONE,
        "columns": ["scope: 0 own, 1 upstream", "repo: index into repos", "number", "author login, null if deleted",
                    "merged_at for merged rows, closed_at otherwise (UTC)", "m merged, c closed without merge",
                    "labels: indexes into labels"],
        "repos": repo_names,
        "scope": {key: sorted({repo_names.index(name) for name in names}) for key, names in scope.items()},
        "labels": label_names,
        "repo_labels": {name: sorted(labels) for name, labels in sorted(repo_labels.items())},
        "not_counted": not_counted,
        "pulls": sorted(
            [[SCOPES.index(row["scope"]), repo_names.index(row["repo"]), row["number"], row["author"], row["at"],
              "m" if row["merged"] else "c", [label_names.index(name) for name in row["labels"]]]
             for row in rows]),
    }


def render_json(snapshot: dict) -> str:
    """Indent the header; keep one pull request per line so daily diffs stay readable."""
    head = json.dumps({key: value for key, value in snapshot.items() if key != "pulls"}, ensure_ascii=False, indent=2)
    lines = ",\n".join("    " + json.dumps(row, ensure_ascii=False, separators=(",", ":")) for row in snapshot["pulls"])
    return f'{head[:-1]},\n  "pulls": [\n{lines}\n  ]\n}}\n'


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Refresh the public pull-request dataset profile/data/pr-stats.json.")
    parser.add_argument("--out", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--allow-shrink", action="store_true", help="Accept a dataset that lost closed pull requests")
    args = parser.parse_args(argv)
    config = json.loads((ROOT / "projects.json").read_text())
    try:
        previous = json.loads(args.out.read_text()) if args.out.exists() else None
    except (OSError, ValueError):
        previous = None  # an unreadable old snapshot must not block a fresh one
    # The degrade contract, as in discover_contributions.py: nothing from the API
    # side may fail the daily publish — the committed dataset stays and the page
    # keeps showing it under its own date.
    try:
        snapshot = collect(config, previous, args.allow_shrink)
    except Exception as error:  # noqa: BLE001 - the whole point is the boundary
        print(f"  WARNING: PR dataset not updated ({github.describe(error)}): keeping the committed snapshot",
              file=sys.stderr)
        return 0
    args.out.write_text(render_json(snapshot))
    merged = sum(row[5] == "m" for row in snapshot["pulls"])
    print(f"wrote {args.out} ({merged} merged, {len(snapshot['pulls']) - merged} closed without merge)", file=sys.stderr)
    return 0


if __name__ == "__main__":
    try:
        status = main()
    except Exception as error:  # the log is public: no traceback, no identifier
        sys.exit(f"ERROR: PR dataset refresh failed ({github.describe(error)})")
    raise SystemExit(status)
