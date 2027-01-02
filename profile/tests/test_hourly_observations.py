from __future__ import annotations

import copy
import unittest

from profile.sync import pr_stats
from profile.sync.unchanged_pr_observations import same_observations


def snapshot(at="2027-01-02T04:17:00Z"):
    return {
        "schema": 1, "generated_at": at, "own_scope": "all_public",
        "handle": "axisrow", "timezone": "Asia/Shanghai",
        "repos": ["axisrow/example"], "scope": {"own": [0], "upstream": []},
        "labels": [], "repo_labels": {"axisrow/example": []}, "not_counted": 0,
        "pulls": [[0, 0, 1, "axisrow", "2027-01-02T03:00:00Z", "m", []]],
    }


class HourlyObservationTests(unittest.TestCase):
    def test_empty_hour_advances_published_chart_but_not_tracked_observations(self):
        previous = snapshot()
        current = snapshot("2027-01-02T05:17:00Z")
        self.assertTrue(same_observations(previous, current))
        before, after = pr_stats.summarize(previous), pr_stats.summarize(current)
        self.assertEqual(before["all"]["merged"], after["all"]["merged"])
        self.assertNotEqual(before["hourly"]["as_of"], after["hourly"]["as_of"])
        self.assertEqual(sum(after["history"]["totals"]), 1)

    def test_new_merge_is_persisted_and_counted_once(self):
        previous = snapshot()
        current = snapshot("2027-01-02T05:17:00Z")
        row = [0, 0, 2, "axisrow", "2027-01-02T05:01:00Z", "m", []]
        current["pulls"].append(row)
        current["pulls"].append([0, 0, 3, "axisrow", "2027-01-02T05:03:00Z", "c", []])
        self.assertFalse(same_observations(previous, current))
        repeated = copy.deepcopy(current)
        repeated["generated_at"] = "2027-01-02T06:17:00Z"
        self.assertTrue(same_observations(current, repeated))
        duplicate = copy.deepcopy(repeated)
        duplicate["pulls"].append(row)
        view = pr_stats.summarize(duplicate)
        self.assertEqual(view["all"]["merged"], 2)
        self.assertEqual(view["all"]["unmerged"], 1)
        self.assertEqual(sum(view["history"]["totals"]), 2)
        self.assertEqual(sum(view["hourly"]["totals"]), 2)
        self.assertEqual(view["history"]["last"], "2027-01-02")

    def test_changes_to_public_scope_labels_or_rows_are_not_ignored(self):
        previous = snapshot()
        for key, value in (("repos", []), ("scope", {"own": [], "upstream": []}),
                           ("labels", ["bug"]), ("pulls", []), ("not_counted", 1)):
            modified = copy.deepcopy(previous)
            modified[key] = value
            with self.subTest(key=key):
                self.assertFalse(same_observations(previous, modified))

    def test_invalid_or_missing_snapshots_never_skip_persistence(self):
        valid = snapshot()
        for invalid in (None, {}, {"schema": 1, "pulls": []},
                        {"schema": 1, "generated_at": "", "pulls": []}):
            with self.subTest(invalid=invalid):
                self.assertFalse(same_observations(invalid, valid))
                self.assertFalse(same_observations(valid, invalid))


if __name__ == "__main__":
    unittest.main()
