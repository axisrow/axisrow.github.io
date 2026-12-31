#!/usr/bin/env python3
"""Build the minimal GitHub Pages artifact without modifying site sources.

The artifact is a fixed flat set of known files (see ``ALLOWED_ARTIFACT_FILES``).
The builder only ever writes/atomically-replaces those known files and removes
explicitly-retired allowlisted files via a non-recursive ``os.unlink`` — it never
performs a recursive directory deletion. The output location is canonical
(derived from the site root) and never caller-selected, and a mandatory
self-validation gate runs before the artifact is considered complete. This
removes the arbitrary-path-deletion failure class structurally: there is no
blacklist to bypass, and a stale/foreign file fails the build closed rather than
being silently wiped.
"""
from __future__ import annotations

import argparse
import json
import os
import sys
from pathlib import Path

_REPO_ROOT = str(Path(__file__).resolve().parents[2])
if _REPO_ROOT not in sys.path:
    sys.path.insert(0, _REPO_ROOT)

from profile.sync.apply_site_fragments import apply_site_fragments
from profile.sync import public_links

PUBLIC_FILES = (
    "index.html",
    "styles.css",
    "skins.css",
    "site-skins.js",
    "main.js",
    "i18n.js",
    "effect-skins.js",
    "favicon.svg",
    "og.png",
    "mandelbrot-proof-fallback.jpg",
    "ao/index.html",
    "ao/overview.css",
    "ao/overview.js",
    "ao/mark.svg",
    "ao/overview.mp4",
    "ao/overview.jpg",
    "ao/geist-latin.woff2",
    "ao/geist-cyrillic.woff2",
    "ao/OFL.txt",
    "ao/roadmap.html",
    "ao/backlog.html",
    "ao/comparison.html",
    "ao/audit.html",
)

VENDORED_DEMOSCENE_FILES = (
    "assets/demoscene/manifest.json",
    "assets/demoscene/demoscene.js",
)

# Public case-study figures referenced by the Projects section (rendered from
# profile/sync/templates/projects.html.j2). Each must exist at the site root or
# the build fails closed, like the vendored Demoscene files.
CASE_ASSET_FILES = (
    "assets/cases/tg-content-factory-pipeline.svg",
    "assets/cases/yandex-direct-mcp-diagram.svg",
)

# Static versions of the WebGL scenes and the three covers. Keep this list
# independent of the working tree so unpublished experiments stay private.
SKIN_ASSET_FILES = tuple(
    f"assets/skins/{skin}-{scene}-{theme}.webp"
    for skin, scenes in (
        ("vector", ("hero", "stars", "projects", "opensource", "experience", "about", "contact")),
        ("chrome", ("hero", "projects", "opensource", "experience", "about", "contact")),
        ("raster", ("hero",)),
    )
    for scene in scenes
    for theme in ("light", "dark")
)

# The single generated file that is not a public site source. Together with the
# public sources and the explicitly vendored Demoscene runtime this is the
# complete fixed set of files the artifact may hold.
CANONICAL_OUTPUT_NAME = ".pages-dist"

ALLOWED_ARTIFACT_FILES = (
    *PUBLIC_FILES,
    "stars-history.json",
    *VENDORED_DEMOSCENE_FILES,
    *CASE_ASSET_FILES,
    *SKIN_ASSET_FILES,
)
ALLOWED_ARTIFACT_DIRS = ("ao", "assets", "assets/demoscene", "assets/cases", "assets/skins")


def _resolve_canonical(site_root: Path) -> Path:
    """Return the canonical artifact path derived from the site root.

    The artifact is always ``site_root / CANONICAL_OUTPUT_NAME`` and is never a
    caller-selected path. The site root itself must not be a symlink, so the
    derived artifact path can never escape to an unexpected location. This
    routine never recurses into anything.
    """
    if site_root.is_symlink():
        raise ValueError("site root must not be a symlink")
    site_root = site_root.resolve()
    if not site_root.is_dir():
        raise ValueError(f"site root is not a directory: {site_root}")
    canonical = site_root / CANONICAL_OUTPUT_NAME
    if canonical.is_symlink():
        raise ValueError(
            f"canonical output path must not be a symlink: {canonical}"
        )
    return canonical


def _write_artifact_files(
    site_root: Path, generated_dir: Path, canonical: Path
) -> None:
    """Write only the known regular files into ``canonical``.

    Each file is written to a temp sibling and ``os.replace``-d into place
    (per-file atomic, no directory-wide recursive deletion). The source
    ``index.html`` is never modified — ``apply_site_fragments`` operates on the
    staging copy.
    """
    canonical.mkdir(parents=True, exist_ok=True)

    for relative in PUBLIC_FILES:
        if relative == "index.html":
            continue  # the final composed index is written once below
        source = site_root / relative
        if not source.is_file():
            raise FileNotFoundError(f"missing public source file: {relative}")
        _atomic_copy(source, canonical / relative)

    for relative in VENDORED_DEMOSCENE_FILES:
        source = site_root / relative
        if not source.is_file():
            raise FileNotFoundError(f"missing vendored Demoscene file: {relative}")
        _atomic_copy(source, canonical / relative)

    for relative in CASE_ASSET_FILES:
        source = site_root / relative
        if not source.is_file():
            raise FileNotFoundError(f"missing case-study asset: {relative}")
        _atomic_copy(source, canonical / relative)

    for relative in SKIN_ASSET_FILES:
        source = site_root / relative
        if not source.is_file():
            raise FileNotFoundError(f"missing skin frame: {relative}")
        _atomic_copy(source, canonical / relative)

    index_html = _render_index(site_root, generated_dir)
    _atomic_write(canonical / "index.html", index_html)

    stars_history = site_root / "profile" / "data" / "stars-history.json"
    if not stars_history.is_file():
        raise FileNotFoundError("missing profile/data/stars-history.json")
    _atomic_copy(stars_history, canonical / "stars-history.json")


def _render_index(site_root: Path, generated_dir: Path) -> str:
    generated_site = generated_dir / "site"
    return apply_site_fragments(
        (site_root / "index.html").read_text(),
        (generated_site / "projects.html").read_text(),
        (generated_site / "stars.html").read_text(),
        json.loads((generated_site / "stats.json").read_text()),
        (generated_site / "contributions.html").read_text(),
    )


def _atomic_write(target: Path, data: str) -> None:
    """Write text to ``target`` via a temp sibling + ``os.replace``."""
    tmp = target.with_name(target.name + ".tmp")
    tmp.write_text(data)
    os.replace(tmp, target)


def _atomic_copy(source: Path, target: Path) -> None:
    """Copy ``source`` to ``target`` via a temp sibling + ``os.replace``.

    Preserves bytes for binary assets (favicons, images) and never leaves a
    half-written file at the canonical target.
    """
    target.parent.mkdir(parents=True, exist_ok=True)
    tmp = target.with_name(target.name + ".tmp")
    tmp.write_bytes(source.read_bytes())
    os.replace(tmp, target)


def _walk_artifact(directory: Path, relative: Path = Path("")) -> set[str]:
    """Validate the fixed artifact tree and return its regular-file paths."""
    seen: set[str] = set()
    with os.scandir(directory) as entries:
        for entry in entries:
            entry_relative = relative / entry.name
            normalized = entry_relative.as_posix()
            if entry.is_symlink():
                raise ValueError(f"artifact entry must not be a symlink: {normalized}")
            if entry.is_dir():
                if normalized not in ALLOWED_ARTIFACT_DIRS:
                    raise ValueError(f"artifact contains unexpected directory: {normalized}")
                seen.update(_walk_artifact(Path(entry.path), entry_relative))
                continue
            if not entry.is_file():
                raise ValueError(f"artifact entry must be a regular file: {normalized}")
            if normalized not in ALLOWED_ARTIFACT_FILES:
                raise ValueError(f"artifact contains unexpected entry: {normalized}")
            if normalized.endswith(".py") or "test" in normalized or normalized.endswith(".pem"):
                raise ValueError(f"artifact entry must not be source material: {normalized}")
            seen.add(normalized)
    return seen


def _validate_artifact(canonical: Path) -> None:
    """Mandatory self-validation gate for the exact allowlisted artifact tree.

    Any deviation — an extra/foreign entry, a symlink, an unapproved directory,
    a missing allowlisted file, or malformed ``stars-history.json`` — raises and
    fails the build closed. The foreign or dangerous state is never deleted by
    this builder.
    """
    if not canonical.is_dir():
        raise ValueError(f"artifact directory missing: {canonical}")

    seen = _walk_artifact(canonical)

    missing = set(ALLOWED_ARTIFACT_FILES) - seen
    if missing:
        raise ValueError(f"artifact is missing allowlisted entries: {sorted(missing)}")

    # stars-history.json is part of the allowlist, so it is present on a valid
    # artifact; parse it unconditionally to confirm it is well-formed.
    json.loads((canonical / "stars-history.json").read_text())


def _retire_stale(canonical: Path, relative: Path = Path("")) -> None:
    """Clean stale ``.tmp`` siblings and fail closed on any foreign entry.

    Unlinks leftover ``<name>.tmp`` files from a previously interrupted atomic
    write, and raises on any entry that is not in the allowlist (a foreign file
    must be resolved deliberately, never deleted by this builder). It does NOT
    unlink allowlisted files — ``_write_artifact_files`` re-creates every one
    each run, so known files are never stale. Runs before
    ``_write_artifact_files``.
    """
    if not canonical.is_dir():
        return
    with os.scandir(canonical) as entries:
        for entry in entries:
            entry_relative = relative / entry.name
            normalized = entry_relative.as_posix()
            if entry.name.endswith(".tmp"):
                if entry.is_dir() or entry.is_symlink():
                    raise ValueError(f"refusing to remove non-file temp entry: {normalized}")
                os.unlink(entry.path)
                continue
            if entry.is_symlink():
                raise ValueError(f"artifact entry must not be a symlink: {normalized}")
            if entry.is_dir():
                if normalized not in ALLOWED_ARTIFACT_DIRS:
                    raise ValueError(
                        f"refusing to delete foreign artifact entry: {normalized}"
                    )
                _retire_stale(Path(entry.path), entry_relative)
                continue
            if normalized not in ALLOWED_ARTIFACT_FILES:
                raise ValueError(
                    f"refusing to delete foreign artifact entry: {normalized}"
                )


def build_pages(site_root: Path, generated_dir: Path) -> None:
    """Build the canonical Pages artifact at ``site_root / .pages-dist``."""
    canonical = _resolve_canonical(site_root)
    # Check every final literal GitHub link against the last live public proof
    # before any Pages output is created or overwritten.
    paths = public_links.static_paths(site_root, ALLOWED_ARTIFACT_FILES, skip_index=True)
    links = public_links.collect([*paths, *public_links.generated_paths(generated_dir)])
    links.update(public_links.text_links(_render_index(site_root, generated_dir)))
    public_links.verify_receipt(links, site_root / public_links.RECEIPT)
    _retire_stale(canonical)
    _write_artifact_files(site_root, generated_dir, canonical)
    _validate_artifact(canonical)
    public_links.verify_receipt(public_links.collect(canonical / name for name in ALLOWED_ARTIFACT_FILES),
                                site_root / public_links.RECEIPT)


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--site-root", type=Path, default=Path("."))
    parser.add_argument(
        "--generated-dir", type=Path, default=Path(".build/profile")
    )
    args = parser.parse_args()
    build_pages(args.site_root, args.generated_dir)
    canonical = args.site_root.resolve() / CANONICAL_OUTPUT_NAME
    print(f"built {canonical}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
