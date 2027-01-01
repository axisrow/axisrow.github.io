from __future__ import annotations

import json
import unittest
from datetime import UTC, datetime, timedelta
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

from profile.sync import pr_stats
from profile.sync.generate import contributions_registry  # noqa: E402
from profile.sync.pr_stats import SCOPES, categorize, collect, is_night, local_hour, main, summarize

NOW = datetime(2026, 12, 30, 12, 0, tzinfo=UTC)
PAGE = {"hasNextPage": False, "endCursor": None}


def node(number, *, merged=True, author="axisrow", labels=(), at="2026-12-01T10:00:00Z", state=None):
    """A PullRequest node as GitHub returns it."""
    at = at if isinstance(at, str) else at.isoformat()
    return {"databaseId": 1000 + number, "number": number,
            "state": state or ("MERGED" if merged else "CLOSED"),
            "mergedAt": at if merged else None, "closedAt": None if state == "OPEN" else at,
            "author": {"login": author},
            "labels": {"totalCount": len(labels), "nodes": [{"name": name} for name in labels]}}


class FakeGitHub:
    """Answers the collector's four queries from small in-memory tables."""

    def __init__(self, *, repos, pulls=None, labels=None, aliases=None, total=None):
        self.repos, self.pulls = repos, pulls or {}
        self.labels, self.aliases, self.total = labels or {}, aliases or {}, total or {}
        self.asked: list[tuple[str, str]] = []

    def slug(self, variables):
        return f"{variables['owner']}/{variables['name']}"

    def __call__(self, query, variables):
        if "isPrivate" in query:
            slug = self.slug(variables)
            self.asked.append(("repo", slug))
            repo = self.repos.get(self.aliases.get(slug, slug))
            if repo is None:
                raise RuntimeError("GraphQL request failed: [{'type': 'NOT_FOUND'}]")
            return {"repository": {"isPrivate": repo["private"], "nameWithOwner": repo["name"],
                                   "owner": {"login": repo["owner"]}}}
        if "pullRequests(" in query:
            nodes = self.pulls.get(self.slug(variables), [])
            return {"repository": {"pullRequests": {"totalCount": self.total.get("pulls", len(nodes)),
                                                    "pageInfo": PAGE, "nodes": nodes}}}
        if "pullRequest(number" in query:
            mine = self.pulls.get(self.slug(variables), [])
            return {"repository": {"pullRequest": next((n for n in mine if n["number"] == variables["number"]), None)}}
        names = self.labels.get(self.slug(variables), [])
        self.asked.append(("labels", self.slug(variables)))
        return {"repository": {"labels": {"totalCount": self.total.get("labels", len(names)), "pageInfo": PAGE,
                                           "nodes": [{"name": name} for name in names]}}}


def public(owner, name):
    return {"private": False, "owner": owner, "name": f"{owner}/{name}"}


ALPHA = public("axisrow", "alpha")
UP = public("acme", "up")


def config(cards=("alpha",), contributions=()):
    return {"handle": "axisrow", "projects": {"Tools": list(cards)}, "contributions": list(contributions)}


def entry(repo, number, **extra):
    return {"repo": repo, "pr_number": number, "title": "t", "merged": True, "merged_at": "2026-06-01",
            "role": "author", "featured": False, **extra}


def collected(fake, cfg, previous=None, allow_shrink=False, public_own=None):
    if public_own is None:
        public_own = {name.casefold(): name for names in cfg["projects"].values() for name in names}
    with mock.patch.object(pr_stats.github, "graphql", fake):
        return collect(cfg, previous, allow_shrink, public_own=public_own)


def dataset(specs, generated_at="2026-12-30T12:00:00Z"):
    """A snapshot from ``(scope, number, at, merged, author, labels)`` rows."""
    labels = ["bug", "enhancement", "p2", "docs", "regression"]
    return {
        "schema": 1, "generated_at": generated_at, "handle": "axisrow", "timezone": "Asia/Shanghai",
        "repos": ["acme/up", "axisrow/alpha"], "scope": {"own": [1], "upstream": [0]}, "labels": labels,
        "repo_labels": {"axisrow/alpha": ["bug", "enhancement", "p2", "docs", "regression"], "acme/up": []},
        "unavailable": [],
        "pulls": [[SCOPES.index(scope), 0 if scope == "upstream" else 1, number, author, at,
                   "m" if merged else "c", [labels.index(tag) for tag in tags]]
                  for scope, number, at, merged, author, tags in specs],
    }


def at(**offset):
    return (NOW - timedelta(**offset)).isoformat()


class CollectTests(unittest.TestCase):
    def test_closed_without_merge_stays_apart_from_merged(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [
            node(1), node(2, merged=False, at="2026-12-02T10:00:00Z"), node(3)]})
        view = summarize(collected(fake, config()))
        self.assertEqual((view["all"]["merged"], view["all"]["unmerged"], view["all"]["closed"]), (2, 1, 3))
        self.assertEqual(view["scope"], {"own": ["axisrow/alpha"], "upstream": []})

    def test_all_public_owned_repositories_counted_separately_from_cards(self):
        other = public("axisrow", "other")
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA, "axisrow/other": other,
                               "axisrow/private-fixture": dict(ALPHA, private=True)},
                          pulls={"axisrow/alpha": [node(1, at="2026-12-30T16:00:00Z")],
                                 "axisrow/other": [node(9, at="2026-12-30T18:00:00Z", author="bot")],
                                 "axisrow/private-fixture": [node(10)]})
        cfg = config()
        snapshot = collected(fake, cfg, public_own={"alpha": "alpha", "other": "other"})
        self.assertEqual(fake.asked, [("repo", "axisrow/alpha"), ("labels", "axisrow/alpha"),
                                      ("repo", "axisrow/other"), ("labels", "axisrow/other")])
        self.assertEqual(snapshot["own_scope"], "all_public")
        self.assertEqual(snapshot["repos"], ["axisrow/alpha", "axisrow/other"])
        self.assertEqual(cfg["projects"], {"Tools": ["alpha"]})
        self.assertEqual([row[2] for row in snapshot["pulls"]], [1, 9])
        snapshot["generated_at"] = "2026-12-31T02:04:45Z"
        view = summarize(snapshot)
        self.assertEqual(view["all"]["merged"], 2)
        self.assertEqual(sum(view["hourly"]["totals"]), 2)
        self.assertEqual(sum(view["hourly"]["nights"]), 1)
        self.assertEqual(sum(view["hourly"]["upstream"]), 0)
        self.assertIn("is%3Apublic", view["verify"]["own"])
        self.assertIn("user%3Aaxisrow", view["verify"]["own"])

    def test_public_inventory_race_refuses_before_reading_newly_private_rows(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA,
                                "axisrow/other": dict(public("axisrow", "other"), private=True)},
                          pulls={"axisrow/other": [node(9)]})
        with self.assertRaisesRegex(RuntimeError, "not a public repository"):
            collected(fake, config(), public_own={"alpha": "alpha", "other": "other"})
        self.assertNotIn(("labels", "axisrow/other"), fake.asked)

    def test_registry_drives_upstream_merged_and_the_walk_adds_the_unmerged(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA, "acme/up": UP},
                          pulls={"acme/up": [node(7, author="someone-else"), node(8), node(11),
                                             node(9, merged=False, at="2026-12-20T00:00:00Z"),
                                             node(50, merged=False, author="stranger")]})
        view = summarize(collected(fake, config(contributions=[entry("acme/up", 7), entry("acme/up", 8)])))
        upstream = view["upstream"]
        self.assertEqual((upstream["merged"], upstream["unmerged"], upstream["by_handle"]), (2, 1, 1))
        self.assertIn("acme/up#7", view["triage"])  # opened by someone else: read directly, counted through the registry
        self.assertNotIn("acme/up#11", view["triage"])  # merged after the last registry sweep: waits for it
        # #50 belongs to a stranger: other people's PRs in a scoped repository are not counted.
        self.assertIn("acme/up#7", view["triage"])  # looked up directly: the author search cannot see it

    def test_open_pr_is_never_counted_as_closed(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1, merged=False, state="OPEN")]})
        with self.assertRaisesRegex(RuntimeError, "not a closed pull request"):
            collected(fake, config())

    def test_a_renamed_upstream_repository_keeps_its_entries_confirmed(self):
        # GitHub resolves the registry's old slug to the new name. Upstream rows keep
        # the slug, so the renderer still matches them entry by entry.
        fake = FakeGitHub(repos={"acme/old": dict(UP, name="acme/new")}, pulls={"acme/old": [node(7), node(8, merged=False)]})
        cfg = config(cards=(), contributions=[entry("acme/old", 7)])
        snapshot = collected(fake, cfg)
        self.assertEqual([row[2] for row in snapshot["pulls"] if row[0] == 1], [7, 8])
        self.assertEqual({snapshot["repos"][row[1]] for row in snapshot["pulls"]}, {"acme/old"})
        view = summarize(snapshot)
        self.assertEqual((view["confirmed"], view["scope"]["upstream"]), (["acme/old#7"], ["acme/old"]))
        cfg["pr_stats"] = view
        registry = contributions_registry(cfg)
        self.assertEqual((registry["merged_count"], registry["hidden_count"]), (1, 0))

    def test_registry_that_github_no_longer_confirms_fails_instead_of_guessing(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA, "acme/up": UP}, pulls={"acme/up": [node(7, merged=False)]})
        with self.assertRaisesRegex(RuntimeError, "not reported as merged by GitHub"):
            collected(fake, config(contributions=[entry("acme/up", 7)]))

    def test_registered_merge_without_public_confirmation_is_left_out_and_counted(self):
        # The dataset is published: what GitHub no longer confirms in a public
        # repository is reported as a number and never written, not even its name.
        cfg = config(contributions=[entry("acme/gone", 7),                      # repository not found
                                    entry("acme/up", 5, link_unavailable=True),  # flagged: not looked up
                                    entry("acme/up", 6)])                         # PR vanished from a public repo
        snapshot = collected(FakeGitHub(repos={"axisrow/alpha": ALPHA, "acme/up": UP}), cfg)
        self.assertEqual(snapshot["not_counted"], 3)
        self.assertNotIn("acme/gone", snapshot["repos"])
        self.assertEqual([row for row in snapshot["pulls"] if row[0] == 1], [])
        view = summarize(snapshot)
        self.assertEqual((view["upstream"]["merged"], view["not_counted"]), (0, 3))

    def test_private_repository_is_refused_and_never_read(self):
        private = dict(ALPHA, private=True)
        with self.assertRaisesRegex(RuntimeError, "not a public repository"):
            collected(FakeGitHub(repos={"axisrow/alpha": private}), config())
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA, "acme/up": dict(UP, private=True)}, pulls={"acme/up": [node(7)]})
        snapshot = collected(fake, config(contributions=[entry("acme/up", 7)]))
        self.assertEqual([slug for slug in fake.asked if slug[1] == "acme/up"], [("repo", "acme/up")])  # metadata only
        self.assertEqual((snapshot["not_counted"], snapshot["repos"]), (1, ["axisrow/alpha"]))  # no name, no row
        with self.assertRaisesRegex(RuntimeError, "owned by another account"):
            collected(FakeGitHub(repos={"axisrow/alpha": UP}), config())

    def test_repeated_runs_and_a_renamed_repository_count_each_pr_once(self):
        repos = {"axisrow/old": dict(ALPHA, name="axisrow/new"), "axisrow/new": dict(ALPHA, name="axisrow/new")}
        fake = FakeGitHub(repos=repos, pulls={"axisrow/old": [node(1), node(2)], "axisrow/new": [node(1), node(2)]})
        snapshot = collected(fake, config(cards=("old", "new")))
        self.assertEqual([row[2] for row in snapshot["pulls"]], [1, 2])
        again = collected(FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1), node(2)]}), config())
        once = collected(FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1), node(2)]}), config())
        self.assertEqual(again["pulls"], once["pulls"])

    def test_partial_answer_is_never_written(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1)]}, total={"labels": 4})
        with self.assertRaisesRegex(RuntimeError, "of 4 nodes"):
            collected(fake, config())
        ten = dataset([("own", number, at(days=40), True, "axisrow", []) for number in range(10)])
        three = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1), node(2), node(3)]})
        with self.assertRaisesRegex(RuntimeError, "previously 10"):
            collected(three, config(), previous=ten)
        self.assertEqual(len(collected(three, config(), previous=ten, allow_shrink=True)["pulls"]), 3)

    def test_a_repository_that_gained_prs_during_the_walk_is_accepted(self):
        # totalCount is read on the first page; a busy repository keeps closing PRs meanwhile.
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1), node(2)]}, total={"pulls": 1})
        self.assertEqual(len(collected(fake, config())["pulls"]), 2)

    def test_api_failure_keeps_the_committed_snapshot(self):
        committed = json.dumps(dataset([("own", 1, "2026-12-01T10:00:00Z", True, "axisrow", [])]))
        fresh = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1), node(2)]})
        with TemporaryDirectory() as tmp:
            out = Path(tmp) / "pr-stats.json"
            cfg = Path(tmp) / "projects.json"
            cfg.write_text(json.dumps(config()))
            out.write_text(committed)
            with (mock.patch.object(pr_stats, "ROOT", Path(tmp)),
                  mock.patch.object(pr_stats.public_inventory, "public_owner_repositories", return_value={"alpha": "alpha"})):
                with mock.patch.object(pr_stats.github, "graphql", side_effect=OSError("offline")):
                    self.assertEqual(main(["--out", str(out)]), 0)
                self.assertEqual(out.read_text(), committed)  # stale, but still the last verified data
                out.write_text("corrupt")  # an unreadable old file must not block a fresh one
                with mock.patch.object(pr_stats.github, "graphql", fresh):
                    self.assertEqual(main(["--out", str(out)]), 0)
            self.assertEqual(len(json.loads(out.read_text())["pulls"]), 2)

    def test_snapshot_json_round_trips(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1, labels=["bug"])]})
        snapshot = collected(fake, config())
        self.assertEqual(json.loads(pr_stats.render_json(snapshot)), snapshot)
        self.assertEqual(snapshot["columns"][0], "scope: 0 own, 1 upstream")


class CountingTests(unittest.TestCase):
    def test_period_boundaries_are_exclusive_at_the_start(self):
        rows = [("own", 1, at(hours=24), True, "axisrow", []),        # exactly 24 h old: out
                ("own", 2, at(hours=24, seconds=-1), True, "axisrow", []),  # 1 s inside the day
                ("own", 3, at(days=7), True, "axisrow", []),          # exactly 7 days old: out of the week
                ("own", 4, at(days=30), True, "axisrow", []),         # exactly 30 days old: out of the month
                ("own", 5, at(days=400), True, "axisrow", [])]
        periods = {period["key"]: period for period in summarize(dataset(rows))["all"]["periods"]}
        self.assertEqual([periods[key]["merged"] for key in ("day", "week", "month", "all")], [1, 2, 3, 5])

    def test_closed_without_merge_is_dated_by_its_own_close_time(self):
        rows = [("own", 1, at(hours=1), True, "axisrow", []), ("own", 2, at(hours=2), False, "axisrow", [])]
        day = summarize(dataset(rows))["own"]["periods"][0]
        self.assertEqual(day, {"key": "day", "merged": 1, "unmerged": 1, "closed": 2})

    def test_closed_equals_merged_plus_unmerged_in_every_scope_and_period(self):
        rows = [("own", 1, at(hours=1), True, "axisrow", []), ("own", 2, at(hours=2), False, "axisrow", []),
                ("own", 3, at(days=20), True, "bot[bot]", []), ("own", 4, at(days=50), False, "axisrow", []),
                ("upstream", 5, at(days=3), True, "axisrow", []), ("upstream", 6, at(days=300), False, "axisrow", [])]
        view = summarize(dataset(rows))
        for scope in ("own", "upstream", "all"):
            counts = view[scope]
            self.assertEqual(counts["closed"], counts["merged"] + counts["unmerged"])
            for period in counts["periods"]:
                self.assertEqual(period["closed"], period["merged"] + period["unmerged"], period)
        self.assertEqual((view["all"]["closed"], view["own"]["by_handle"]), (6, 1))

    def test_team_prs_are_not_attributed_to_the_handle(self):
        view = summarize(dataset([("own", 1, at(hours=1), True, "axisrow", []), ("own", 2, at(hours=1), True, "teammate", []),
                                  ("own", 3, at(hours=1), True, None, [])]))
        self.assertEqual((view["own"]["merged"], view["own"]["by_handle"]), (3, 1))

    def test_categories_sum_to_the_merged_count(self):
        rows = [("own", 1, at(days=1), True, "axisrow", ["enhancement"]), ("own", 2, at(days=1), True, "axisrow", ["bug"]),
                ("own", 3, at(days=1), True, "axisrow", []), ("own", 4, at(days=1), True, "axisrow", ["docs"]),
                ("own", 5, at(days=1), False, "axisrow", ["bug"]), ("upstream", 6, at(days=1), True, "axisrow", [])]
        view = summarize(dataset(rows))
        for scope in ("own", "upstream", "all"):
            self.assertEqual(sum(view[scope]["triage"].values()), view[scope]["merged"])
        self.assertEqual(view["own"]["labels"], {"feature": ["enhancement"], "bugfix": ["bug"], "regression": [], "other": ["docs"]})

    def test_the_night_interval_is_02_to_08_shanghai_end_exclusive(self):
        zone = pr_stats.clock_zone("Asia/Shanghai")
        for stamp, hour, night in [("2026-12-29T17:59:59Z", 1, False), ("2026-12-29T18:00:00Z", 2, True),
                                   ("2026-12-29T23:59:59Z", 7, True), ("2026-12-30T00:00:00Z", 8, False)]:
            self.assertEqual((local_hour(stamp, zone), is_night(local_hour(stamp, zone))), (hour, night), stamp)
        stamps = ["2026-12-29T17:59:59Z", "2026-12-29T18:00:00Z", "2026-12-29T23:59:59Z", "2026-12-30T00:00:00Z"]
        rows = [("own", number + 1, stamp, True, "axisrow", []) for number, stamp in enumerate(stamps)]
        rows += [("own", 91, stamps[1], False, "axisrow", [])]  # closed without merge: not counted
        view = summarize(dataset(rows))
        self.assertEqual({row["hour"]: row["count"] for row in view["hours"]["rows"] if row["count"]},
                         {"01": 1, "02": 1, "07": 1, "08": 1})
        self.assertEqual((view["hours"]["night"], view["history"]["night"], view["history"]["day"]), (2, 2, 2))


class DailyHistoryTests(unittest.TestCase):
    def test_days_break_at_shanghai_midnight_and_zero_days_are_kept(self):
        view = summarize(dataset([
            ("own", 1, "2026-12-26T15:59:59Z", True, "axisrow", []),       # 23:59:59 on the 26th
            ("upstream", 2, "2026-12-26T16:00:00Z", True, "axisrow", []),  # 00:00:00 on the 27th
            ("own", 3, "2026-12-26T19:00:00Z", True, "teammate", []),      # 03:00 on the 27th
            ("own", 4, "2026-12-20T10:00:00Z", False, "axisrow", []),      # not merged: does not open the series
        ], generated_at="2026-12-29T16:30:00Z"))["history"]                # the 30th in Shanghai
        self.assertEqual((view["first"], view["last"]), ("2026-12-26", "2026-12-30"))
        self.assertEqual((view["totals"], view["nights"], view["upstream"]),
                         ([1, 2, 0, 0, 0], [0, 1, 0, 0, 0], [0, 1, 0, 0, 0]))
        self.assertEqual((view["active_days"], view["peak"]), (2, {"date": "2026-12-27", "count": 2}))

    def test_months_cover_the_series_across_a_year_boundary(self):
        view = summarize(dataset([("own", 1, "2025-11-30T10:00:00Z", True, "axisrow", []),
                                  ("own", 2, "2026-02-01T20:00:00Z", True, "axisrow", [])],
                                 generated_at="2026-02-03T00:00:00Z"))["history"]
        self.assertEqual([(m["month"], m["merged"], m["night"]) for m in view["months"]],
                         [("2025-11", 1, 0), ("2025-12", 0, 0), ("2026-01", 0, 0), ("2026-02", 1, 1)])
        self.assertEqual(len(view["totals"]), 66)

    def test_a_pr_listed_twice_counts_once_everywhere(self):
        row = ("own", 1, "2026-12-29T10:00:00Z", True, "axisrow", [])
        view = summarize(dataset([row, row, ("upstream", 1, "2026-12-29T10:00:00Z", True, "axisrow", [])]))
        self.assertEqual((view["all"]["merged"], view["history"]["merged"], sum(view["history"]["totals"])), (2, 2, 2))

    def test_nothing_merged_gives_no_series_instead_of_a_zero_chart(self):
        self.assertIsNone(summarize(dataset([("own", 1, "2026-12-29T10:00:00Z", False, "axisrow", [])]))["history"])

    def test_the_series_carries_dates_and_numbers_only(self):
        history = summarize(dataset([("upstream", 7, "2026-12-29T10:00:00Z", True, "somebody", ["bug"])]))["history"]
        text = json.dumps(history)
        for name in ("acme", "alpha", "somebody", "bug", "axisrow"):
            self.assertNotIn(name, text)


class HourlyHistoryTests(unittest.TestCase):
    def test_exact_168_observed_hours_across_new_year_and_night_boundaries(self):
        rows = [
            ("own", 1, "2026-12-25T09:59:59Z", True, "axisrow", []),  # before first hour
            ("own", 9, "2026-12-25T10:00:00Z", True, "axisrow", []),  # first included hour
            ("own", 2, "2026-12-31T17:59:59Z", True, "axisrow", []),
            ("own", 3, "2026-12-31T18:00:00Z", True, "axisrow", []),
            ("upstream", 4, "2026-12-31T23:59:59Z", True, "axisrow", []),
            ("own", 5, "2027-01-01T00:00:00Z", True, "axisrow", []),
            ("own", 6, "2027-01-01T09:15:00Z", True, "axisrow", []),
            ("own", 7, "2027-01-01T09:16:00Z", True, "axisrow", []),  # after snapshot
            ("own", 8, "2027-01-01T09:10:00Z", False, "axisrow", []),
        ]
        rows.append(rows[3])  # replay duplicates cannot raise the chart count
        view = summarize(dataset(rows, generated_at="2027-01-01T09:15:00Z"))["hourly"]
        self.assertEqual(len(view["buckets"]), 168)
        self.assertEqual((view["first"], view["as_of"]), ("2026-12-25T18:00:00", "2027-01-01 17:15:00"))
        self.assertEqual((sum(view["totals"]), sum(view["nights"]), sum(view["upstream"])), (6, 2, 1))
        self.assertEqual(view["totals"][-1], 1)
        self.assertEqual(sum(b["night"] for b in view["buckets"]), 42)
        self.assertEqual([b["hour"] for b in view["buckets"] if b["total"]],
                         ["2026-12-25 18:00", "2027-01-01 01:00", "2027-01-01 02:00", "2027-01-01 07:00", "2027-01-01 08:00", "2027-01-01 17:00"])
        self.assertTrue(any(b["night"] and b["total"] == 0 for b in view["buckets"]))
        self.assertNotIn("2027-01-01 18:00", [b["hour"] for b in view["buckets"]])

    def test_empty_hours_are_explicit_and_never_advanced_to_wall_clock(self):
        view = summarize(dataset([], generated_at="2026-01-02T00:00:00Z"))["hourly"]
        self.assertEqual(view["totals"], [0] * 168)
        self.assertEqual(view["buckets"][-1]["hour"], "2026-01-02 08:00")
        self.assertEqual(view["as_of"], "2026-01-02 08:00:00")
        for name in ("acme", "alpha", "axisrow"):
            self.assertNotIn(name, json.dumps(view))


class CategorizeTests(unittest.TestCase):
    def test_official_labels_decide(self):
        typed = ["bug", "enhancement", "documentation"]
        for labels, expected in [
            (["enhancement"], "feature"), (["Feat"], "feature"), (["Type: Feature", "P2"], "feature"),
            (["bug"], "bugfix"), (["fix"], "bugfix"), (["regression"], "regression"),
            (["bug", "regression"], "regression"),  # the explicit label is the more specific fact
            (["bug", "documentation"], "bugfix"), (["docs"], "other"), (["CI"], "other"),
        ]:
            with self.subTest(labels=labels):
                self.assertEqual(categorize(labels, typed)["category"], expected)
        self.assertEqual(categorize(["Bug"], typed)["label"], "Bug")  # the official label is kept verbatim

    def test_undefined_keeps_its_reason(self):
        for labels, repo_labels, reason in [
            (["bug", "enhancement"], [], "conflict"),                    # two kinds at once
            (["regression", "enhancement"], [], "conflict"),
            (["P2", "needs-review"], ["bug"], "insufficient_evidence"),  # labels, but none names a kind
            ([], ["bug", "priority/high"], "label_not_applied"),         # the repo has kind labels, this PR has none
            ([], ["priority/high", "cli"], "no_matching_label"),         # the repo defines no kind label at all
        ]:
            with self.subTest(labels=labels, repo_labels=repo_labels):
                self.assertEqual(categorize(labels, repo_labels), {"category": "undefined", "label": None, "reason": reason})

    def test_a_fix_in_the_title_is_not_a_regression(self):
        # Titles are not an input: only a "regression" label makes a regression.
        self.assertEqual(categorize(["bug"], ["bug", "regression"])["category"], "bugfix")


if __name__ == "__main__":
    unittest.main()
