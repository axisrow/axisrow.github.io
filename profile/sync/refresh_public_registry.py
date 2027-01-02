#!/usr/bin/env python3
"""Verify, stage, and persist the public-only portfolio; never archive excluded records."""
from __future__ import annotations

import argparse
import contextlib
import io
import json
import sys
import tempfile
from datetime import date
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[2]
if str(REPO_ROOT) not in sys.path:
    sys.path.insert(0, str(REPO_ROOT))

from profile.sync import build_pages, discover_contributions as discovery, generate, github, pr_stats, public_inventory, public_links, stars_history
from profile.sync.apply_site_fragments import apply_site_fragments
from profile.sync.privacy_boundary import artifact_leaks, canonical, readings
from profile.sync.unchanged_pr_observations import same_observations

def refuse():
    raise ValueError("public verification refused")


def read_json(path: Path):
    return json.loads(path.read_text())


def confirmed_keys(snapshot: dict) -> set[tuple[str, int]]:
    return {(snapshot["repos"][row[1]], row[2]) for row in snapshot["pulls"] if row[0] == 1 and row[5] == "m"}


def check_projection(cfg: dict, snapshot: dict, own_inventory: dict[str, str] | None = None) -> None:
    """Offline CI gate: the *tracked* registry must itself contain only confirmed entries."""
    rows = cfg["contributions"]
    keys = [(row["repo"], row["pr_number"]) for row in rows]
    if any(row.get("merged") is not True for row in rows) or len(keys) != len(set(keys)) or set(keys) != confirmed_keys(snapshot):
        refuse()
    own = {f'{cfg["handle"]}/{name}'.casefold() for names in cfg["projects"].values() for name in names}
    scoped = {snapshot["repos"][index].casefold() for index in snapshot["scope"]["own"]}
    mode = snapshot.get("own_scope", "portfolio")
    if mode == "portfolio":
        if own != scoped or own_inventory is not None:
            refuse()
    elif mode == "all_public":
        if not own.issubset(scoped) or any(not slug.startswith(f'{cfg["handle"].casefold()}/') for slug in scoped):
            refuse()
        allowed = {0: set(snapshot["scope"]["own"]), 1: set(snapshot["scope"]["upstream"])}
        if (allowed[0] | allowed[1] != set(range(len(snapshot["repos"])))
                or any(row[1] not in allowed[row[0]] for row in snapshot["pulls"])):
            refuse()
        if own_inventory is not None and scoped != {f'{cfg["handle"]}/{name}'.casefold() for name in own_inventory.values()}:
            refuse()
    else:
        refuse()
    names = {name for group in cfg["projects"].values() for name in group}
    if not set(cfg["descriptions"]).issubset(names) or any(row["project"] not in names for row in cfg.get("cases", [])):
        refuse()
    if not set(cfg["stats"].get("project_stars", {})).issubset(names):
        refuse()
    if isinstance(cfg.get("stars"), dict) and not set(cfg["stars"]).issubset(names):
        refuse()
    repos = {row["repo"] for row in rows} | {f'{cfg["handle"]}/{name}' for name in names}
    if not set(cfg["stats"].get("contribution_stars", {})).issubset(repos):
        refuse()


def project(cfg: dict, previous: dict, inventory: tuple[dict, dict]) -> tuple[dict, dict, set[str]]:
    """Join locally; every outbound target comes from the independently public response."""
    own_inventory, hits = inventory
    handle = public_inventory.PUBLIC_HANDLE
    if cfg.get("handle") != handle:
        refuse()
    visibility = {}
    hidden = set()
    hidden_titles = set()
    public_names = {}
    public_repos = set()

    def visible(public_slug: str) -> bool:
        # This function is called only with a slug supplied by a public hit.
        if public_slug not in visibility:
            data, status = github.api_get(f"repos/{public_slug}", tolerate=(404,))
            if status == 404 and data is None:
                visibility[public_slug] = False
            elif (status != 200 or not isinstance(data, dict) or type(data.get("private")) is not bool
                  or data.get("visibility") not in ("public", "private", "internal")):
                refuse()
            else:
                visibility[public_slug] = data["private"] is False and data["visibility"] == "public"
        return visibility[public_slug]

    groups = {}
    for group, names in cfg["projects"].items():
        keep = []
        for raw_name in names:
            if not isinstance(raw_name, str):
                refuse()
            api_name = own_inventory.get(raw_name.casefold())
            if api_name is not None:
                keep.append(api_name)  # value originates from public user inventory
                public_names[raw_name] = api_name
                public_repos.add(f"{handle}/{api_name}")
            else:
                hidden.update((f"{handle}/{raw_name}", raw_name))
                desc = cfg["descriptions"].get(raw_name)
                if isinstance(desc, str):
                    hidden_titles.add(desc)
                for case in cfg.get("cases", []):
                    if case.get("project") == raw_name:
                        hidden_titles.update(value for field, value in case.items()
                                             if field in ("task", "built", "result", "image_alt", "demo_url")
                                             and isinstance(value, str))
        if keep:
            groups[group] = keep
    projection = {**cfg, "handle": handle, "projects": groups}
    projection["descriptions"] = {public_names[name]: value for name, value in cfg["descriptions"].items() if name in public_names}
    projection["cases"] = [{**row, "project": public_names[row["project"]]}
                           for row in cfg.get("cases", []) if row["project"] in public_names]
    if isinstance(cfg.get("stars"), dict):
        projection["stars"] = {public_names[name]: value for name, value in cfg["stars"].items() if name in public_names}
    stats = dict(cfg["stats"])
    stats["project_stars"] = {public_names[name]: value for name, value in stats.get("project_stars", {}).items()
                              if name in public_names}
    projection["stats"] = stats

    candidates = []
    seen = set()

    def omit(row, slug, number, *, unverified_repo=False):
        if unverified_repo:
            hidden.add(slug)
        hidden.update((f"{slug}#{number}", f"{slug}/pull/{number}"))
        for field in ("title", "desc"):
            if isinstance(row.get(field), str):
                hidden_titles.add(row[field])

    public_hit_repos = {hit[0].casefold() for hit in hits.values()}
    for row in cfg["contributions"]:
        raw_slug, raw_number = row["repo"], row["pr_number"]
        if not public_inventory.valid_slug(raw_slug) or type(raw_number) is not int or raw_number < 1:
            refuse()
        identity = public_inventory.key(raw_slug, raw_number)
        if identity in seen:
            refuse()
        seen.add(identity)
        hit = hits.get(identity)
        if hit is None:
            # Unknown is not a classification of private. No local identity
            # is sent to GitHub, even to determine why it was not returned.
            omit(row, raw_slug, raw_number, unverified_repo=raw_slug.casefold() not in public_hit_repos)
            continue
        slug, number, _author = hit  # outward values come only from the public response
        if not visible(slug):
            omit(row, raw_slug, raw_number, unverified_repo=True)
            continue
        fact = discovery.merged_pull(slug, number, strict=True)
        if fact is None or row.get("merged") is not True:
            omit(row, raw_slug, raw_number)
            continue
        title, merged_at = fact
        if row.get("role") not in ("author", "coauthor"):
            refuse()
        projected = {"repo": slug, "pr_number": number, "title": title, "merged": True,
                     "merged_at": merged_at, "role": row["role"], "featured": row.get("featured") is True}
        if isinstance(row.get("desc"), str):
            projected["desc"] = row["desc"]
        if row.get("link_unavailable") is True:
            projected["link_unavailable"] = True
        candidates.append(projected)
        public_repos.add(slug)

    # New automatic entries must actually have the publicly returned author.
    # Involvement/review alone never becomes a claim of authorship.
    for identity, (slug, number, author) in hits.items():
        if identity in seen or not author or not visible(slug):
            continue
        fact = discovery.merged_pull(slug, number, strict=True)
        if fact is not None:
            title, merged_at = fact
            candidates.append({"repo": slug, "pr_number": number, "title": title, "merged": True,
                               "merged_at": merged_at, "role": "author", "featured": False})
            public_repos.add(slug)
    projection["contributions"] = candidates
    snapshot = pr_stats.collect(projection, previous, public_own=own_inventory)
    check_projection(projection, snapshot, own_inventory)  # independent fresh GraphQL confirmation
    stats.pop("merged_upstream_prs", None)  # Derived by generate.py at render time.
    if "contribution_stars" in stats:
        stats["contribution_stars"] = {name: value for name, value in stats["contribution_stars"].items()
                                       if name in public_repos}
    public_text = [row.get(field, "") for row in candidates for field in ("title", "desc")]
    public_text.extend(projection["descriptions"].values())
    hidden.update(text for text in hidden_titles if text.strip() and not any(text in kept for kept in public_text))
    return projection, snapshot, hidden


def scan_text(name: str, text: str, needles: list[str]) -> None:
    normalized = [canonical(needle) for needle in needles]
    if any(needle in reading for reading in readings(name, text) for needle in normalized):
        refuse()


def scan_file(path: Path, needles: list[str]) -> None:
    if any(canonical(needle) in canonical(path.name) for needle in needles):
        refuse()
    try:
        text = path.read_bytes().decode("utf-8")
    except UnicodeDecodeError:
        return  # binary assets are fixed allowlist inputs; no registry data written to them
    scan_text(path.name, text, needles)


def stage_refresh(root: Path, stage: Path):
    # Complete independent public inventory before opening any local registry.
    inventory = public_inventory.fetch()
    profile = root / "profile"
    cfg = read_json(profile / "projects.json")
    previous = read_json(profile / "data/pr-stats.json")
    projection, snapshot, hidden = project(cfg, previous, inventory)
    needles = sorted(hidden)
    source_text = json.dumps(projection, ensure_ascii=False, indent=2) + "\n"
    dataset_text = pr_stats.render_json(snapshot)
    # Reject any hidden references surviving in public metadata before even
    # writing the temporary projected registry or dataset.
    scan_text("projects.json", source_text, needles)
    scan_text("pr-stats.json", dataset_text, needles)
    staged_profile = stage / "profile"
    (staged_profile / "data").mkdir(parents=True)
    (staged_profile / "projects.json").write_text(source_text)
    (staged_profile / "data/pr-stats.json").write_text(dataset_text)

    # Use the existing historical baseline, recording only current public sources.
    existing = read_json(profile / "data/stars-history.json")
    stats = projection["stats"]
    history = stars_history.build_history(projection["handle"], date.fromisoformat(stats["star_history_start"]),
                                          int(stats["star_history_initial_total"]), existing, strict=True)
    (staged_profile / "data/stars-history.json").write_text(json.dumps(history, ensure_ascii=False, indent=2) + "\n")
    out = stage / ".build/profile"
    compare_dir = stage / "comparison"
    comparison = (previous, compare_dir) if same_observations(previous, snapshot) else None
    if generate.main(["--profile-dir", str(staged_profile), "--out-dir", str(out), "--update-snapshot", "--strict-refresh"],
                     comparison=comparison):
        refuse()
    fragments = out / "site"
    original_index = (root / "index.html").read_text()
    projects_fragment = (fragments / "projects.html").read_text()
    fresh_stats = read_json(fragments / "stats.json")
    index = apply_site_fragments(original_index, projects_fragment, (fragments / "stars.html").read_text(),
                                 fresh_stats, (fragments / "contributions.html").read_text())
    # If old time + all fresh render inputs does not reproduce the old index
    # exactly, there is a meaningful index change to persist (e.g. a badge).
    timestamp_only = comparison is not None and apply_site_fragments(
        original_index, projects_fragment, (compare_dir / "stars.html").read_text(),
        fresh_stats, (compare_dir / "contributions.html").read_text()) == original_index
    (stage / "index.html").write_text(index)
    # Scan exactly the final files the existing builder publishes, not the
    # obsolete generated sections of the original index. Raw values stay in RAM.
    needles = sorted(hidden)
    if artifact_leaks(out, needles):
        refuse()
    for relative in ("profile/projects.json", "profile/data/pr-stats.json", "profile/data/stars-history.json", "index.html"):
        scan_file(stage / relative, needles)
    for relative in build_pages.ALLOWED_ARTIFACT_FILES:
        if relative not in ("index.html", "stars-history.json"):
            scan_file(root / relative, needles)
    # Positive proof of every literal GitHub repo/PR link, independent of
    # the excluded-record needles (which can be empty on a clean registry).
    paths = public_links.static_paths(root, build_pages.ALLOWED_ARTIFACT_FILES, skip_index=True)
    links = public_links.collect([*paths, stage / "index.html", *public_links.generated_paths(out),
                                  staged_profile / "projects.json", staged_profile / "data/pr-stats.json"])
    # Verify every scoped repository even if the public plot has no literal link to it.
    links.update(name.casefold() for name in snapshot["repos"])
    receipt = public_links.verify_live(links, inventory, snapshot)
    (stage / public_links.RECEIPT).write_text(json.dumps(receipt, ensure_ascii=False, indent=2) + "\n")
    # Final projected metadata/dataset parity before promotion.
    check_projection(read_json(staged_profile / "projects.json"), snapshot, inventory[0])
    public = confirmed_keys(snapshot)
    public_folded = {public_inventory.key(slug, number) for slug, number in public}
    excluded = sum(public_inventory.key(row["repo"], row["pr_number"]) not in public_folded for row in cfg["contributions"])
    cards = sum(len(names) for names in projection["projects"].values())
    excluded_cards = sum(len(names) for names in cfg["projects"].values()) - cards
    unindexed = [row for row in cfg["contributions"]
                 if public_inventory.key(row["repo"], row["pr_number"]) not in inventory[1]]
    unindexed_coauthors = sum(row.get("role") == "coauthor" for row in unindexed)
    return cards, len(public), excluded_cards, excluded, len(unindexed), unindexed_coauthors, timestamp_only


def promote(root: Path, stage: Path):
    # All API calls, rendering and exclusion checks completed successfully.
    # Only public bytes are promoted; exact fixed paths, never the source history.
    files = ("profile/projects.json", "profile/data/pr-stats.json", "profile/data/stars-history.json", "index.html", public_links.RECEIPT.as_posix())
    paths = (*files, *(p.relative_to(stage).as_posix() for p in (stage / ".build/profile").rglob("*") if p.is_file()))
    for relative in paths:
        target = root / relative
        if not target.resolve().is_relative_to(root.resolve()) or any(
                parent.is_symlink() for parent in (target, *target.parents) if parent.is_relative_to(root)):
            refuse()
        sibling = target.with_name(target.name + ".tmp")
        if sibling.is_symlink() or (sibling.exists() and not sibling.is_file()):
            refuse()
    for relative in paths:
        build_pages._atomic_copy(stage / relative, root / relative)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="Offline check of the committed public projection")
    parser.add_argument("--github-output", type=Path, help="Write the verified timestamp-only comparison result for Actions")
    args = parser.parse_args(argv)
    counts = None
    try:
        # Never forward API response text, names, old registry content, tracebacks,
        # or intermediate generator diagnostics into the public Actions log.
        with contextlib.redirect_stdout(io.StringIO()), contextlib.redirect_stderr(io.StringIO()):
            if args.check:
                snapshot = read_json(REPO_ROOT / "profile/data/pr-stats.json")
                check_projection(read_json(REPO_ROOT / "profile/projects.json"), snapshot)
                paths = public_links.static_paths(REPO_ROOT, build_pages.ALLOWED_ARTIFACT_FILES)
                links = public_links.collect([*paths, REPO_ROOT / "profile/projects.json",
                                              REPO_ROOT / "profile/data/pr-stats.json"])
                if snapshot.get("own_scope") == "all_public":
                    links.update(name.casefold() for name in snapshot["repos"])
                public_links.verify_receipt(links, REPO_ROOT / public_links.RECEIPT)
            else:
                with tempfile.TemporaryDirectory(prefix="portfolio-public-") as tmp:
                    stage = Path(tmp)
                    counts = stage_refresh(REPO_ROOT, stage)
                    promote(REPO_ROOT, stage)
    except public_links.PublicLinkRefused as error:
        print(f"ERROR: public repository link verification refused ({error.missing} unverified distinct repositories); "
              "no publication is permitted", file=sys.stderr)
        return 1
    except Exception:
        print("ERROR: public portfolio verification failed; no publication is permitted", file=sys.stderr)
        return 1
    if counts is None:
        print("Public portfolio verification passed.")
    else:
        cards, merges, excluded_cards, excluded, unindexed, unindexed_coauthors, timestamp_only = counts
        if args.github_output is not None:
            with args.github_output.open("a") as output:
                output.write(f"timestamp_only={str(timestamp_only).lower()}\n")
        print(f"Public portfolio verification passed: {cards} public cards, {merges} public merges; "
              f"excluded {excluded_cards} unconfirmed cards and {excluded} unconfirmed source entries; "
              f"{unindexed} source entries absent from public search (including {unindexed_coauthors} curated coauthors).")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
