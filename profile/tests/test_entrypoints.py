from __future__ import annotations

import subprocess
import sys
import unittest
from pathlib import Path

# The production workflow invokes the sync scripts directly, e.g.
# `python3 profile/sync/generate.py`, which puts the script's own directory on
# sys.path[0] instead of the repo root. An absolute ``from profile.sync import ...``
# then fails with ModuleNotFoundError before any work happens. These tests run
# the scripts exactly the way the workflow does (subprocess from repo root,
# argv[0] = profile/sync/<name>.py) so a regression in that mode is caught
# here, not in CI.

PROFILE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = PROFILE_ROOT.parent


def _run(script: str, *args: str) -> subprocess.CompletedProcess[str]:
    return subprocess.run(
        [sys.executable, str(PROFILE_ROOT / "sync" / script), *args],
        cwd=REPO_ROOT,
        capture_output=True,
        text=True,
        timeout=60,
    )


class DirectScriptInvocationTests(unittest.TestCase):
    def test_stars_history_help_runs_without_importerror(self) -> None:
        result = _run("stars_history.py", "--help")
        self.assertNotIn("ModuleNotFoundError", result.stderr + result.stdout)
        self.assertEqual(result.returncode, 0)

    def test_discover_contributions_help_runs_without_importerror(self) -> None:
        result = _run("discover_contributions.py", "--help")
        self.assertNotIn("ModuleNotFoundError", result.stderr + result.stdout)
        self.assertEqual(result.returncode, 0)

    def test_pr_stats_help_runs_without_importerror(self) -> None:
        result = _run("pr_stats.py", "--help")
        self.assertNotIn("ModuleNotFoundError", result.stderr + result.stdout)
        self.assertEqual(result.returncode, 0)

    def test_generate_module_import_resolves(self) -> None:
        # generate.py needs a valid projects.json to fully run, but we only care
        # that it gets past the `from profile.sync import github` line. --help is enough
        # to prove import resolution works; argparse exits 0.
        result = _run("generate.py", "--help")
        self.assertNotIn("ModuleNotFoundError", result.stderr + result.stdout)
        self.assertEqual(result.returncode, 0)


if __name__ == "__main__":
    unittest.main()
