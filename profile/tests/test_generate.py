from __future__ import annotations

import json
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

from jinja2 import Environment

import profile.sync.generate as generate
from profile.sync.generate import chart_data, load_history, make_env, write_output


class MakeEnvTests(unittest.TestCase):
    def test_shares_common_options(self) -> None:
        env = make_env(
            Path(__file__).resolve().parent.parent / "sync" / "templates",
            autoescape=False,
        )
        self.assertIsInstance(env, Environment)
        self.assertTrue(env.keep_trailing_newline)
        self.assertTrue(env.trim_blocks)
        self.assertTrue(env.lstrip_blocks)

    def test_autoescape_off_by_default(self) -> None:
        env = make_env(Path("."), autoescape=False)
        self.assertFalse(env.autoescape)

    def test_autoescape_on(self) -> None:
        env = make_env(Path("."), autoescape=True)
        self.assertTrue(env.autoescape)


class ContributionStarsTests(unittest.TestCase):
    def test_fetches_external_repo_stars_and_omits_failed_requests(self) -> None:
        def api_get(path: str):
            if path == "repos/foo/bar":
                return {"stargazers_count": 42}, 200
            raise RuntimeError("temporary failure")

        with mock.patch.object(generate.github, "api_get", side_effect=api_get):
            stars = generate.get_contribution_stars(["foo/bar", "missing/repo"])

        self.assertEqual(stars, {"foo/bar": 42})


class WriteOutputTests(unittest.TestCase):
    def test_creates_nested_parent_dirs(self) -> None:
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "deep" / "nested" / "out.md"
            result = write_output(path, "hello\n")
            self.assertEqual(result, path)
            self.assertEqual(path.read_text(), "hello\n")

    def test_overwrites_existing_file(self) -> None:
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / "out.md"
            path.write_text("old")
            write_output(path, "new")
            self.assertEqual(path.read_text(), "new")


class ChartDataTests(unittest.TestCase):
    def _history(self, entries: list[dict]) -> dict:
        return {
            "scope": "test",
            "start_date": "2026-03-01",
            "opening_balance": 0,
            "entries": entries,
        }

    def test_points_string_one_point_per_entry(self) -> None:
        entries = [
            {"date": "2026-03-01", "gained": 0, "total": 0},
            {"date": "2026-03-02", "gained": 5, "total": 5},
            {"date": "2026-03-03", "gained": 3, "total": 8},
        ]
        chart = chart_data(self._history(entries))
        self.assertEqual(len(chart["points"].split()), 3)

    def test_ticks_include_zero_and_ceiling(self) -> None:
        entries = [
            {"date": "2026-03-01", "gained": 0, "total": 0},
            {"date": "2026-03-02", "gained": 12, "total": 12},
        ]
        chart = chart_data(self._history(entries))
        values = [tick["value"] for tick in chart["ticks"]]
        self.assertEqual(values[0], 0)
        # ceiling rounds the max (12) up to the next multiple of 10 → 20.
        self.assertEqual(values[-1], 20)
        self.assertEqual(values[1], 10)

    def test_months_label_on_first_day_of_month(self) -> None:
        entries = [
            {"date": "2026-03-01", "gained": 0, "total": 0},
            {"date": "2026-03-15", "gained": 2, "total": 2},
            {"date": "2026-04-01", "gained": 1, "total": 3},
        ]
        chart = chart_data(self._history(entries))
        labels = [m["label"] for m in chart["months"]]
        # 2026-03-01 (first index) + 2026-04-01; mid-month 03-15 is skipped.
        self.assertEqual(labels, ["Mar", "Apr"])

    def test_latest_total_and_end_point_match_last_entry(self) -> None:
        entries = [
            {"date": "2026-03-01", "gained": 0, "total": 0},
            {"date": "2026-03-02", "gained": 7, "total": 7},
        ]
        chart = chart_data(self._history(entries))
        self.assertEqual(chart["latest_total"], 7)
        self.assertEqual(chart["latest_date"], "2026-03-02")
        # end_x is the x-projection of the last index: left + plot_width.
        self.assertEqual(chart["end_x"], "936.0")

    def test_series_exposes_one_total_per_entry_for_the_adaptive_layout(self) -> None:
        # data-series feeds main.js's ResizeObserver re-layout (labels >=12
        # CSS px on phones). Only the original-repository totals belong here.
        entries = [
            {"date": "2026-03-01", "gained": 0, "total": 0},
            {"date": "2026-03-02", "gained": 5, "total": 5},
            {"date": "2026-03-03", "gained": 3, "total": 8},
        ]
        self.assertEqual(
            chart_data(self._history(entries))["series"].split(), ["0", "5", "8"]
        )


class PublicSnapshotTests(unittest.TestCase):
    def repo(self, name, stars, *, fork=False, private=False, owner="AxisRow"):
        return {"name": name, "stargazers_count": stars, "fork": fork,
                "owner": {"login": owner}, "private": private}

    def test_current_public_inventory_includes_fork_stars_but_only_counts_originals(self):
        repos = [
            self.repo("selected", 3), self.repo("empty", 0),
            self.repo("other", 7), self.repo("fork", 5, fork=True),
            self.repo("private", 10, private=True), self.repo("team", 40, owner="other"),
        ]
        with mock.patch.object(generate.github, "paged", return_value=repos) as pages:
            snapshot = generate.public_snapshot("axisrow", ["selected", "fork", "empty"])
        pages.assert_called_once_with("users/axisrow/repos?type=owner")
        self.assertEqual(snapshot, {
            "stars_earned": 15, "starred_projects": 2,
            "project_stars": {"selected": 3, "fork": 5, "empty": 0},
        })

    def test_incomplete_inventory_does_not_replace_last_successful_snapshot(self):
        for bad in [[], [self.repo("a", 2), {}], [self.repo("a", -1)], [self.repo("a", True)], OSError("offline")]:
            with self.subTest(bad=bad), mock.patch.object(generate.github, "paged", side_effect=[bad]):
                cfg = {"projects": {"A": ["a"]}, "stats": {"stars_earned": 9, "starred_projects": 1}}
                self.assertFalse(generate.refresh_snapshot(cfg, "axisrow"))
                self.assertEqual(cfg["stats"], {"stars_earned": 9, "starred_projects": 1})

    def test_removing_stars_updates_snapshot_independently_of_history(self):
        cfg = {"projects": {"A": ["a"]}, "stats": {"stars_earned": 9, "starred_projects": 1}}
        with mock.patch.object(generate.github, "paged", return_value=[self.repo("a", 0)]):
            self.assertTrue(generate.refresh_snapshot(cfg, "axisrow"))
        self.assertEqual(cfg["stats"]["stars_earned"], 0)
        self.assertEqual(cfg["stats"]["starred_projects"], 0)


class LoadHistoryTests(unittest.TestCase):
    def test_current_fork_count_is_not_applied_to_the_historical_series(self):
        with TemporaryDirectory() as tmp, mock.patch.object(generate, "ROOT", Path(tmp) / "sync"):
            self.assertIsNone(load_history())
            data_dir = Path(tmp) / "data"
            data_dir.mkdir()
            entries = [{"date": "2026-03-01", "gained": 0, "total": 99}]
            (data_dir / "stars-history.json").write_text(json.dumps({"entries": entries}))
            history = load_history()
            self.assertEqual(history["entries"], entries)
            self.assertEqual(history["chart"]["latest_total"], 99)


if __name__ == "__main__":
    unittest.main()
