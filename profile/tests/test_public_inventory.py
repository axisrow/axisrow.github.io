"""Synthetic public-search pagination evidence; no API requests outside mock."""
from datetime import date
import unittest
from unittest import mock

from profile.sync import public_inventory as inv


def hit(n):
    return {"repository_url": "https://api.github.com/repos/public/repo", "number": n,
            "state": "closed", "pull_request": {}, "user": {"login": "axisrow"}}


class InventoryTests(unittest.TestCase):
    def test_valid_github_repo_leading_punctuation_in_both_public_inputs(self):
        names = [".github", "_fixture", "-fixture"]
        repos = [{"private": False, "visibility": "public", "owner": {"login": "axisrow"},
                  "name": name, "full_name": "axisrow/" + name} for name in names]
        with mock.patch.object(inv.github, "paged", return_value=repos):
            self.assertEqual(inv.public_owner_repositories(), {name: name for name in names})
        for i, name in enumerate(names, 1):
            item = hit(i) | {"repository_url": "https://api.github.com/repos/public/" + name}
            self.assertEqual(inv.parse_hit(item), ("public/" + name, i, True))

    def test_reject_dot_segments_and_traversal_before_any_identifier_use(self):
        for slug in ("public/.", "public/..", "./repo", "../repo", "public/../repo",
                     "public/%2e%2e", "public/a/b", "public/a\\b", "public/a?secret", "public/a#fragment"):
            with self.subTest(slug=slug):
                self.assertFalse(inv.valid_slug(slug))
                with self.assertRaises(RuntimeError):
                    inv.parse_hit(hit(1) | {"repository_url": "https://api.github.com/repos/" + slug})
        for slug in ("axisrow/.", "axisrow/.."):
            with mock.patch.object(inv.github, "paged", return_value=[
                {"private": False, "visibility": "public", "owner": {"login": "axisrow"},
                 "name": slug.split("/")[1], "full_name": slug}]):
                with self.assertRaises(RuntimeError):
                    inv.public_owner_repositories()

    def test_more_than_1000_split_into_nonoverlapping_date_windows(self):
        start, end = date(2026, 12, 1), date(2026, 12, 2)
        def page(qualifier, first, last, p):
            if first != last:
                return 1001, [hit(n) for n in range(1, 101)]
            total = 501 if first == start else 500
            offset = 0 if first == start else 501
            count = min(100, total - (p - 1) * 100)
            return total, [hit(offset + (p - 1) * 100 + i + 1) for i in range(count)]
        with mock.patch.object(inv, "search_page", side_effect=page) as seen:
            items = inv.search_window("author", start, end)
        self.assertEqual(len(items), 1001)
        self.assertEqual(seen.call_count, 12)

    def test_duplicate_pagination_or_count_change_fails_closed(self):
        day = date(2026, 12, 1)
        for second in ((101, [hit(1)]), (102, [hit(101), hit(102)])):
            with self.subTest(second=second), mock.patch.object(inv, "search_page", side_effect=[
                (101, [hit(n) for n in range(1, 101)]), second]):
                with self.assertRaises(RuntimeError):
                    inv.search_window("author", day, day)

    def test_single_day_over_search_limit_fails_closed(self):
        day = date(2026, 12, 1)
        with mock.patch.object(inv, "search_page", return_value=(1001, [hit(n) for n in range(1, 101)])):
            with self.assertRaises(RuntimeError):
                inv.search_window("author", day, day)
