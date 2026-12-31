from __future__ import annotations

import json
import re
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from profile.sync.build_pages import (
    ALLOWED_ARTIFACT_FILES,
    CANONICAL_OUTPUT_NAME,
    CASE_ASSET_FILES,
    PUBLIC_FILES,
    SKIN_ASSET_FILES,
    VENDORED_DEMOSCENE_FILES,
    build_pages,
)
from profile.sync import build_pages as build_pages_module

REPO = Path(__file__).resolve().parents[2]

# Matches a same-origin <script src="name.js?v=..."> reference — deliberately
# excludes absolute/protocol-relative URLs (http:, https:, //) so a CDN script
# tag never gets mistaken for a local file the artifact must ship.
_LOCAL_SCRIPT_SRC_RE = re.compile(r'<script\s+src="([^":/][^"]*?)(?:\?[^"]*)?"')


def _seed_site_root(temp: Path) -> Path:
    """Make a temp directory behave as the real site root.

    The real public source files are copied in, a fake ``generated/site``
    fragment set and a fake ``profile/data/stars-history.json`` are written, and
    the canonical output materializes inside this temp root.
    """
    for relative in PUBLIC_FILES:
        source = REPO / relative
        if source.is_file():
            target = temp / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(source.read_bytes())
    for relative in VENDORED_DEMOSCENE_FILES:
        source = REPO / relative
        target = temp / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes(source.read_bytes())
    for relative in (*CASE_ASSET_FILES, *SKIN_ASSET_FILES):
        target = temp / relative
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_bytes((REPO / relative).read_bytes())
    # index.html must contain the markers/values apply_site_fragments expects.
    (temp / "index.html").write_text((REPO / "index.html").read_text())

    generated = temp / "generated"
    site = generated / "site"
    site.mkdir(parents=True)
    (site / "projects.html").write_text("<section>generated projects</section>\n")
    (site / "stars.html").write_text("<section>generated stars</section>\n")
    (site / "contributions.html").write_text("<details>generated contributions</details>\n")
    stats = {
        "stars_earned": 100,
        "merged_upstream_prs": 30,
        "starred_projects": 8,
    }
    (site / "stats.json").write_text(json.dumps(stats))

    data = temp / "profile" / "data"
    data.mkdir(parents=True)
    (data / "stars-history.json").write_text(json.dumps({"history": [1, 2, 3]}))
    (data / "public-links.json").write_bytes((REPO / "profile/data/public-links.json").read_bytes())
    return temp


class BuildPagesTests(unittest.TestCase):
    @staticmethod
    def artifact_files(canonical: Path) -> set[str]:
        return {
            path.relative_to(canonical).as_posix()
            for path in canonical.rglob("*")
            if path.is_file()
        }

    def test_every_local_script_index_html_references_is_in_public_files(self) -> None:
        # Regression guard for the bug this test was added alongside: index.html
        # gained a new <script src="i18n.js"> without PUBLIC_FILES being updated
        # to match, so the deployed Pages artifact silently omitted i18n.js —
        # production requested a nonexistent script. This asserts the inverse
        # direction (every referenced local script is shipped) so a future
        # <script> addition can't repeat that gap.
        html = (REPO / "index.html").read_text()
        referenced = {match.group(1) for match in _LOCAL_SCRIPT_SRC_RE.finditer(html)}
        self.assertTrue(referenced, "expected to find at least one local <script> tag")
        self.assertTrue(
            referenced.issubset(set(PUBLIC_FILES)),
            f"index.html references local scripts not in PUBLIC_FILES: {referenced - set(PUBLIC_FILES)}",
        )

    def test_artifact_is_allowlisted_and_source_is_unchanged(self) -> None:
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            source_index = (site_root / "index.html").read_text()

            build_pages(site_root, site_root / "generated")

            canonical = site_root / CANONICAL_OUTPUT_NAME
            # Source index.html is never modified by the builder.
            self.assertEqual((site_root / "index.html").read_text(), source_index)
            self.assertEqual(
                self.artifact_files(canonical),
                set(ALLOWED_ARTIFACT_FILES),
            )
            self.assertFalse((canonical / "profile").exists())
            self.assertIn(
                "generated projects", (canonical / "index.html").read_text()
            )
            self.assertIn("generated stars", (canonical / "index.html").read_text())
            self.assertTrue((canonical / "assets/demoscene/manifest.json").is_file())
            self.assertTrue((canonical / "assets/demoscene/demoscene.js").is_file())

    def test_ao_pages_ship_with_local_links_and_video(self) -> None:
        pages = [name for name in PUBLIC_FILES if name.startswith("ao/") and name.endswith(".html")]
        self.assertIn("ao/index.html", pages)
        for name in pages:
            html = (REPO / name).read_text()
            for ref in re.findall(r'(?:href|src|poster)="([^"]+)"', html):
                path = re.split(r"[?#]", ref)[0]
                if not path or path.startswith("https://"):
                    continue
                target = "index.html" if path == "./" else path
                self.assertIn(f"ao/{target}", PUBLIC_FILES, f"{name} links to {ref}")
        video = (REPO / "ao/overview.mp4").read_bytes()
        self.assertEqual(video[4:8], b"ftyp")
        self.assertLess(video.index(b"moov"), video.index(b"mdat"))

    def test_rejects_symlinked_site_root(self) -> None:
        with TemporaryDirectory() as tmp:
            temp = Path(tmp)
            real = temp / "real"
            real.mkdir()
            _seed_site_root(real)
            link = temp / "link"
            link.symlink_to(real, target_is_directory=True)
            with self.assertRaises(ValueError):
                build_pages(link, link / "generated")

    def test_rejects_canonical_output_symlink(self) -> None:
        # If the derived canonical path is a symlink, refuse to materialize.
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            canonical = site_root / CANONICAL_OUTPUT_NAME
            real = site_root / "real-dist"
            real.mkdir()
            canonical.symlink_to(real, target_is_directory=True)
            with self.assertRaises(ValueError):
                build_pages(site_root, site_root / "generated")

    def test_rejects_missing_site_root(self) -> None:
        with TemporaryDirectory() as tmp:
            with self.assertRaises(ValueError):
                build_pages(Path(tmp) / "does-not-exist", Path(tmp) / "generated")

    def test_no_recursive_deletion(self) -> None:
        # Accept gate: the builder module must not reference recursive deletion
        # at all, and a build run must never call shutil.rmtree on the canonical
        # path or any argument.
        import inspect

        source = inspect.getsource(build_pages_module)
        self.assertNotIn("rmtree", source)
        self.assertNotIn("shutil", source)

        import shutil
        from unittest import mock

        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            canonical = site_root / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            # A pre-existing allowlisted file is overwritten in place, not
            # removed recursively. Plant one to prove no rmtree happens.
            (canonical / "index.html").write_text("stale")

            with mock.patch.object(
                shutil, "rmtree", autospec=True
            ) as mock_rmtree:
                build_pages(site_root, site_root / "generated")
            mock_rmtree.assert_not_called()

    def test_validate_rejects_extra_file(self) -> None:
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            canonical = site_root / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            (canonical / "foreign.txt").write_text("boom")
            with self.assertRaises(ValueError):
                build_pages(site_root, site_root / "generated")
            # The foreign file is NOT deleted by the build.
            self.assertTrue((canonical / "foreign.txt").exists())

    def test_validate_rejects_symlink_entry(self) -> None:
        # _validate_artifact rejects a symlinked allowlisted entry. Write it
        # directly and call the validator (the build's write step would replace
        # allowlisted files, so the validator is exercised in isolation).
        from profile.sync.build_pages import _validate_artifact

        with TemporaryDirectory() as tmp:
            temp = Path(tmp)
            canonical = temp / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            target = temp / "outside"
            target.write_text("secret")
            (canonical / "styles.css").symlink_to(target)
            with self.assertRaises(ValueError):
                _validate_artifact(canonical)

    def test_validate_rejects_source_material_names(self) -> None:
        # _validate_artifact rejects entries whose names look like source
        # material (.py / *test* / .pem). These are not allowlisted, so they are
        # also caught by the allowlist check; exercise the validator directly to
        # pin the name-filter contract.
        from profile.sync.build_pages import _validate_artifact

        for bad in ("evil.py", "run_tests", "key.pem"):
            with self.subTest(name=bad):
                with TemporaryDirectory() as tmp:
                    temp = Path(tmp)
                    canonical = temp / CANONICAL_OUTPUT_NAME
                    canonical.mkdir()
                    (canonical / bad).write_text("x")
                    with self.assertRaises(ValueError):
                        _validate_artifact(canonical)

    def test_validate_rejects_missing_file(self) -> None:
        # The gate must assert the EXACT allowlist set: a missing allowlisted
        # file (e.g. left absent after a crashed os.replace) must fail closed,
        # not pass because only present entries are checked.
        from profile.sync.build_pages import _validate_artifact

        with TemporaryDirectory() as tmp:
            temp = Path(tmp)
            canonical = temp / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            # Present only a strict subset of the allowlist — all valid names,
            # all regular files, no symlinks, no extras. The old validator
            # accepted this; the fixed one must reject it.
            for name in ALLOWED_ARTIFACT_FILES:
                target = canonical / name
                target.parent.mkdir(parents=True, exist_ok=True)
                target.write_text("ok" if name != "stars-history.json" else "{}")
            # Remove one allowlisted file to make the set incomplete.
            (canonical / "index.html").unlink()
            with self.assertRaises(ValueError):
                _validate_artifact(canonical)

    def test_unknown_entry_fails_closed(self) -> None:
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            canonical = site_root / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            foreign = canonical / "leftover.dat"
            foreign.write_text("persist")
            with self.assertRaises(ValueError):
                build_pages(site_root, site_root / "generated")
            self.assertTrue(foreign.exists())

    def test_retire_stale_unlinks_known_only(self) -> None:
        # A stale allowlisted file is overwritten (the run re-produces it); a
        # foreign file causes a raise and is left untouched.
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            canonical = site_root / CANONICAL_OUTPUT_NAME
            canonical.mkdir()
            (canonical / "og.png").write_bytes(b"stale")
            (canonical / "foreign.bin").write_bytes(b"keep me")
            with self.assertRaises(ValueError):
                build_pages(site_root, site_root / "generated")
            # foreign entry was never deleted.
            self.assertTrue((canonical / "foreign.bin").exists())

    def test_idempotent(self) -> None:
        with TemporaryDirectory() as tmp:
            site_root = _seed_site_root(Path(tmp))
            build_pages(site_root, site_root / "generated")
            first = sorted(self.artifact_files(site_root / CANONICAL_OUTPUT_NAME))
            build_pages(site_root, site_root / "generated")
            second = sorted(self.artifact_files(site_root / CANONICAL_OUTPUT_NAME))
            self.assertEqual(first, second)
            self.assertEqual(set(first), set(ALLOWED_ARTIFACT_FILES))

    def test_allowlist_contract(self) -> None:
        self.assertEqual(
            set(ALLOWED_ARTIFACT_FILES),
            set(PUBLIC_FILES)
            | {"stars-history.json"}
            | set(VENDORED_DEMOSCENE_FILES)
            | set(CASE_ASSET_FILES)
            | set(SKIN_ASSET_FILES),
        )

    def test_skin_frames_are_allowlisted_webp_images(self) -> None:
        self.assertEqual(len(SKIN_ASSET_FILES), 28)
        for relative in SKIN_ASSET_FILES:
            header = (REPO / relative).read_bytes()[:12]
            self.assertEqual(header[:4], b"RIFF", relative)
            self.assertEqual(header[8:12], b"WEBP", relative)

    def test_case_assets_exist_and_are_referenced(self) -> None:
        # Every allowlisted case asset must exist at the site root (the builder
        # copies it unconditionally) and be referenced by a case in
        # projects.json — the template renders image srcs from that data, so
        # the allowlist and the case data must stay in lockstep.
        cases = json.loads((REPO / "profile" / "projects.json").read_text())["cases"]
        referenced = {c["image"]["src"] for c in cases}
        self.assertEqual(referenced, set(CASE_ASSET_FILES))
        for relative in CASE_ASSET_FILES:
            self.assertTrue((REPO / relative).is_file(), f"missing case asset: {relative}")


if __name__ == "__main__":
    unittest.main()
