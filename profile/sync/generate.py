#!/usr/bin/env python3
"""Render README.md (for axisrow/axisrow) and a site Projects-fragment (for
axisrow.github.io) from projects.json, enriching per-repo star counts from the
GitHub API.

Env:
  GH_TOKEN  — token authorized to read public repos (installation token in CI,
              `gh auth token` locally). Falls back to unauthenticated requests
              (rate-limited) if unset.
  HANDLE    — override the handle from projects.json (rarely needed).

Outputs (under --out-dir, defaulting to .build/profile):
  axisrow/README.md
  site/{projects,stars,contributions}.html
  site/stats.json
"""
from __future__ import annotations

import argparse
import json
import os
import re
import sys
from collections.abc import Callable
from datetime import date, timedelta
from pathlib import Path
from urllib.parse import quote

# This script is invoked directly by the CI workflow (`python3 profile/sync/...`), which
# puts its own directory on sys.path[0] instead of the repo root. Absolute
# ``from profile.sync import ...`` needs the repo root on the path, so add it.
_ROOT = str(Path(__file__).resolve().parents[2])
if _ROOT not in sys.path:
    sys.path.insert(0, _ROOT)

from profile.sync import github, pr_stats  # noqa: E402  (path bootstrap must precede this import)

try:
    from jinja2 import Environment, FileSystemLoader
except ImportError:
    sys.exit("jinja2 is required: pip install jinja2")

ROOT = Path(__file__).resolve().parent
TEMPLATES = ROOT / "templates"
DEFAULT_OUT = Path(".build/profile")


def chart_frame(maximum: int) -> tuple[dict, Callable[[int], float]]:
    """Frame and y scale shared by the two charts of the stars card.

    Geometry — single source of truth shared with stars.html.j2 so the
    grid/labels stay aligned when width/height/margins change.
    """
    width, height = 960, 340
    left, right, top, bottom = 54, 24, 22, 42
    plot_height = height - top - bottom
    ceiling = max(10, ((maximum + 9) // 10) * 10)

    def y(value: int) -> float:
        return top + plot_height * (1 - value / ceiling)

    return {
        "ticks": [{"value": tick, "y": f"{y(tick):.1f}"} for tick in (0, ceiling // 2, ceiling)],
        "width": width,
        "height": height,
        "left": left,
        "right": right,
        "top": top,
        "bottom": bottom,
        "plot_top_y": f"{top:.1f}",
        "plot_bottom_y": f"{top + plot_height:.1f}",
    }, y


def chart_data(history: dict) -> dict:
    """Plot recorded non-fork star gains without adding today's fork count."""
    entries = history["entries"]
    totals = [entry["total"] for entry in entries]
    frame, y = chart_frame(max(totals))
    left, plot_width = frame["left"], frame["width"] - frame["left"] - frame["right"]

    def x(index: int) -> float:
        return left + plot_width * index / max(1, len(entries) - 1)

    points = " ".join(f"{x(i):.1f},{y(total):.1f}" for i, total in enumerate(totals))
    # Raw totals, shared with main.js's adaptive re-layout (ResizeObserver):
    # the static polyline below is drawn in the 960x340 viewBox and would
    # shrink to ~4px text on phones, so the client rebuilds the geometry in
    # CSS pixels from this series. One source of truth for the data.
    series = " ".join(str(total) for total in totals)
    month_labels = []
    for index, entry in enumerate(entries):
        current = date.fromisoformat(entry["date"])
        if current.day == 1 or index == 0:
            month_labels.append({"x": f"{x(index):.1f}", "label": current.strftime("%b")})
    return {
        "points": points,
        "series": series,
        "end_x": f"{x(len(entries) - 1):.1f}",
        "end_y": f"{y(totals[-1]):.1f}",
        "latest_total": totals[-1],
        "latest_date": entries[-1]["date"],
        "months": month_labels,
        **frame,
    }


def timeline_chart(timeline: dict) -> dict:
    """Plot merged PRs per day in the star chart's frame: night at the baseline, the rest on top.

    main.js redraws the same series in CSS pixels with zoom and scrolling;
    without it this drawing already has a column for every day.
    """
    total, night = timeline["series"]["total"], timeline["series"]["night"]
    frame, y = chart_frame(max(total))
    left, step = frame["left"], (frame["width"] - frame["left"] - frame["right"]) / len(total)

    def columns(low: list[int], high: list[int]) -> str:
        """One stroke per day, as wide as the day itself."""
        return "".join(f"M{left + step * (i + 0.5):.1f} {y(a):.1f}V{y(b):.1f}" for i, (a, b) in enumerate(zip(low, high)) if b > a)

    def labels(text: Callable[[date], str], opens: Callable[[date], bool]) -> list[dict]:
        """A label where a period opens. The cut-off first one gives way when the next is too close."""
        start, found = date.fromisoformat(timeline["all"]["start"]), []
        for index in range(len(total)):
            day = start + timedelta(days=index)
            if index and not opens(day):
                continue
            if found and step * index - found[-1][0] < 34:
                found.pop()
            found.append((step * index, text(day)))
        return [{"x": f"{left + offset:.1f}", "label": label} for offset, label in found]

    return {
        "night": columns([0] * len(total), night),
        "day": columns(night, total),
        "step": f"{step:.2f}",
        "series": {name: " ".join(map(str, values)) for name, values in timeline["series"].items()},
        "months": labels(lambda day: day.strftime("%b"), lambda day: day.day == 1),
        "years": labels(lambda day: str(day.year), lambda day: (day.month, day.day) == (1, 1)),
        **frame,
    }


def public_snapshot(handle: str, selected: list[str], *, strict: bool = False) -> dict:
    """Use one complete public inventory for the hero, cards and profile README."""
    repos = github.paged(f"users/{quote(handle, safe='')}/repos?type=owner")
    counts = {}
    originals = set()
    for repo in repos:
        if repo["private"] or repo["owner"]["login"].casefold() != handle.casefold():
            continue
        name, stars = repo["name"], repo["stargazers_count"]
        if type(stars) is not int or stars < 0 or type(repo["fork"]) is not bool:
            raise github.SyncRefused("a public repository in the inventory has invalid metadata")
        counts[name] = stars
        if stars and not repo["fork"]:
            originals.add(name)
    if not counts:
        raise github.SyncRefused("Empty public repository inventory")
    if strict and not set(selected).issubset(counts):
        raise github.SyncRefused("portfolio card disappeared from the public inventory")
    return {
        "stars_earned": sum(counts.values()),
        "starred_projects": len(originals),
        "project_stars": {name: counts.get(name, 0) for name in selected},
    }


def refresh_snapshot(cfg: dict, handle: str, *, strict: bool = False) -> bool:
    selected = [name for group in cfg["projects"].values() for name in group]
    try:
        snapshot = public_snapshot(handle, selected, strict=True) if strict else public_snapshot(handle, selected)
    except (OSError, RuntimeError, ValueError, KeyError, TypeError, AttributeError) as error:
        if strict:
            raise
        print(f"WARNING: keeping previous public star snapshot ({github.describe(error)})", file=sys.stderr)
        return False
    cfg["stats"].update(snapshot)
    return True


def get_contribution_stars(repos: list[str], *, strict: bool = False) -> dict[str, int]:
    """Return live star counts for external repositories used in contributions.

    Failed requests are omitted so the site sync can retain the last committed
    badge instead of replacing a known value with a misleading zero.
    """
    stars: dict[str, int] = {}
    for repo in repos:
        try:
            data, _ = github.api_get(f"repos/{repo}")
            if strict and (not isinstance(data, dict) or data.get("private") is not False):
                raise github.SyncRefused("contribution repository public visibility changed")
            if not isinstance(data, dict) or not isinstance(data.get("stargazers_count"), int):
                raise github.SyncRefused("missing integer stargazers_count")
            stars[repo] = int(data["stargazers_count"])
            print(f"  {repo}: {stars[repo]}★", file=sys.stderr)
        except Exception as e:
            if strict:
                raise
            print(f"  WARNING: could not fetch stars for a contribution repository ({github.describe(e)})",
                  file=sys.stderr)
    return stars


def make_env(templates_dir: Path, *, autoescape: bool) -> Environment:
    """Build a Jinja2 Environment sharing the project's common loader/options."""
    return Environment(
        loader=FileSystemLoader(str(templates_dir)),
        keep_trailing_newline=True,
        trim_blocks=True,
        lstrip_blocks=True,
        autoescape=autoescape,
    )


def write_output(path: Path, content: str) -> Path:
    """Create parent dirs, write `content` to `path`, and log the byte count."""
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(content)
    print(f"wrote {path} ({len(content)} bytes)", file=sys.stderr)
    return path


def confirmed_entries(pr_stats: dict | None) -> set[tuple[str, int]]:
    """Registry keys GitHub confirmed as merged in a public repository.

    ``pr_stats.py`` writes a dataset row only for an entry that passed its
    public-repository check and that GitHub still reports as merged, so the
    confirmed set is derived from the committed dataset and needs no request.
    Without a dataset nothing is confirmed.
    """
    return {(repo, int(number)) for repo, number in
            (key.rsplit("#", 1) for key in (pr_stats or {}).get("confirmed", []))}


def contributions_registry(cfg: dict, confirmed: set[tuple[str, int]] | None = None) -> dict:
    """Validate the contributions registry and derive its public aggregates.

    The registry in projects.json is the single source of truth for merged
    upstream PRs: every entry carries a unique ``repo + pr_number`` key, a
    confirmed ``merged`` flag with its ``merged_at`` date and the
    contributor's ``role``. The counter is derived from the same set the site
    renders, so they can never disagree. Raises on duplicate keys instead of
    silently double counting.

    Only an entry in ``confirmed`` is rendered: name, number and title of every
    other entry stay in the registry file and reach the page as a count alone.
    The entry may have been real when it was added, but the site is public and
    GitHub no longer confirms it in a public repository.

    Deliberately offline: merge status is verified data committed to the
    registry and the dataset, not re-fetched here, so a transient GitHub API
    failure can never replace the confirmed list/counter with a partial result.
    """
    contributions = cfg["contributions"]
    seen: set[tuple[str, int]] = set()
    for position, entry in enumerate(contributions):
        key = (str(entry["repo"]), int(entry["pr_number"]))
        # An invalid registry is rejected, but never by naming the entry: it
        # may be one GitHub does not confirm in a public repository.
        if key in seen:
            raise github.SyncRefused(f"duplicate contribution key: registry entry {position}")
        seen.add(key)
        if entry.get("merged") and entry.get("role") not in ("author", "coauthor"):
            raise github.SyncRefused(f"registry entry {position}: unknown role")
        if entry.get("merged") and not re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(entry.get("merged_at"))):
            raise github.SyncRefused(f"registry entry {position}: missing or malformed merged_at")
    # The discovery gate calls this with no dataset at all: nothing is confirmed
    # there, which is not a finding about the registry.
    with_dataset = confirmed is not None or cfg.get("pr_stats") is not None
    if confirmed is None:
        confirmed = confirmed_entries(cfg.get("pr_stats"))

    def is_confirmed(entry: dict) -> bool:
        return (str(entry["repo"]), int(entry["pr_number"])) in confirmed

    registered = [entry for entry in contributions if entry.get("merged")]
    merged = [entry for entry in registered if is_confirmed(entry)]
    hidden_featured = sum(1 for entry in registered if entry.get("featured") and not is_confirmed(entry))
    if hidden_featured and with_dataset:
        # A proof row is hand-maintained markup outside the generated block.
        print(f"  WARNING: {hidden_featured} featured proof rows point at entries GitHub does not"
              " confirm in a public repository; remove them by hand", file=sys.stderr)
    # The registry reads as a changelog: newest merge first.
    merged.sort(key=lambda entry: entry["merged_at"], reverse=True)
    featured = [entry for entry in merged if entry.get("featured")]
    groups = {}
    for entry in merged:
        groups.setdefault(entry["repo"], []).append(entry)
    return {
        "groups": groups,
        "merged": merged,
        "featured": featured,
        "merged_count": len(merged),
        "hidden_count": len(registered) - len(merged),
    }


def load_history(profile_dir: Path | None = None) -> dict | None:
    """The historical series and current public counters have different scopes."""
    path = (profile_dir or ROOT.parent) / "data" / "stars-history.json"
    if not path.exists():
        return None
    history = json.loads(path.read_text())
    return {**history, "chart": chart_data(history)}


def load_pr_stats(profile_dir: Path | None = None) -> dict | None:
    """The public PR dataset behind the counter block (profile/data/pr-stats.json).

    Deliberately offline, like the star history: the committed snapshot is what
    the page shows, under its own date. None — rendered as unknown — when the
    dataset was never collected or cannot be read; never a guessed zero.
    """
    path = (profile_dir or ROOT.parent) / "data" / "pr-stats.json"
    if not path.exists():
        return None
    try:
        view = pr_stats.summarize(json.loads(path.read_text()))
        if view["timeline"]:
            view["timeline_chart"] = timeline_chart(view["timeline"])
        return view
    except (OSError, ValueError, KeyError, TypeError, IndexError) as error:
        print(f"WARNING: PR dataset unreadable ({github.describe(error)}): the counter shows unknown", file=sys.stderr)
        return None


def main(argv: list[str] | None = None) -> int:
    try:
        return _main(argv)
    except Exception as error:  # the publish log is public: no traceback, no identifier
        print(f"ERROR: profile sync failed ({github.describe(error)})", file=sys.stderr)
        return 1


def _main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT)
    parser.add_argument("--profile-dir", type=Path, default=ROOT.parent)
    parser.add_argument("--strict-refresh", action="store_true")
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--update-snapshot", action="store_true", help="Save current public counts for offline builds")
    mode.add_argument("--offline", action="store_true", help="Use the last successful sync without contacting GitHub")
    args = parser.parse_args(argv)
    profile = args.profile_dir / "projects.json"
    cfg = json.loads(profile.read_text())
    handle = os.environ.get("HANDLE") or str(cfg["handle"])

    if args.update_snapshot and handle != cfg["handle"]:
        parser.error("Cannot persist statistics for a different handle")
    if not args.offline:
        refreshed = refresh_snapshot(cfg, handle, strict=args.strict_refresh) if args.strict_refresh else refresh_snapshot(cfg, handle)
        if refreshed and args.update_snapshot:
            profile.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n")

    cfg["cases_by_project"] = {c["project"]: c for c in cfg.get("cases", [])}

    # Counter, period table, label triage, daily timeline and hour profile: one
    # view of the same committed dataset, so none of them can disagree with
    # another. It also says which registry entries GitHub confirms in a public
    # repository.
    cfg["pr_stats"] = load_pr_stats(args.profile_dir)

    # Counter first: it must come from the same confirmed registry the site
    # and README render, never from a hand-maintained number in projects.json.
    registry = contributions_registry(cfg)
    cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=registry["merged_count"])
    cfg["contributions_registry"] = registry

    cfg["stars"] = cfg["stats"]["project_stars"]
    contribution_repos = [str(c["repo"]) for c in registry["featured"]]
    if not args.offline:
        cfg["stats"]["contribution_stars"] = get_contribution_stars(contribution_repos, strict=True) if args.strict_refresh else get_contribution_stars(contribution_repos)

    history = load_history(args.profile_dir)
    if history is not None:
        cfg["star_history"] = history

    # README — plain text/markdown, no autoescaping. Canonical README style has
    # no trailing periods in descriptions; the site uses them. Strip in-template.
    md_env = make_env(TEMPLATES, autoescape=False)
    md_env.filters["no_period"] = lambda s: s[:-1] if s.endswith(".") else s
    readme = md_env.get_template("README.md.j2").render(**cfg)
    write_output(args.out_dir / "axisrow" / "README.md", readme)

    # HTML fragment — autoescape on (& → &amp;) so group names render safely.
    html_env = make_env(TEMPLATES, autoescape=True)
    html = html_env.get_template("projects.html.j2").render(**cfg)
    write_output(args.out_dir / "site" / "projects.html", html)

    # Full merged-PR registry, rendered from the same verified set the
    # counter is derived from (apply_site_fragments splices it into the
    # PROFILE:CONTRIBUTIONS markers on the Open Source section).
    contributions_html = html_env.get_template("contributions.html.j2").render(**cfg)
    write_output(args.out_dir / "site" / "contributions.html", contributions_html)

    if history is not None:
        stars_html = html_env.get_template("stars.html.j2").render(**cfg)
        write_output(args.out_dir / "site" / "stars.html", stars_html)

    # The rest of the site is maintained in axisrow.github.io, but these
    # profile-wide snapshot stats appear in its hero, metadata and timeline.
    # Keep them generated from the same source of truth as the project cards.
    out_stats = args.out_dir / "site" / "stats.json"
    write_output(out_stats, json.dumps(cfg["stats"], ensure_ascii=False) + "\n")

    return 0


if __name__ == "__main__":
    sys.exit(main())
