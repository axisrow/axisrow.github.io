from __future__ import annotations

import contextlib
import io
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


def collected(fake, cfg, previous=None, allow_shrink=False):
    with mock.patch.object(pr_stats.github, "graphql", fake):
        return collect(cfg, previous, allow_shrink)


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

    def test_only_the_scoped_repositories_are_asked_and_counted(self):
        fake = FakeGitHub(repos={"axisrow/alpha": ALPHA}, pulls={"axisrow/alpha": [node(1)], "axisrow/other": [node(9)]})
        snapshot = collected(fake, config())
        self.assertEqual(fake.asked, [("repo", "axisrow/alpha"), ("labels", "axisrow/alpha")])
        self.assertEqual([row[2] for row in snapshot["pulls"]], [1])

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
            with mock.patch.object(pr_stats, "ROOT", Path(tmp)):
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

    def test_hour_histogram_marks_the_night_interval(self):
        zone = pr_stats.clock_zone("Asia/Shanghai")
        for stamp, hour, night in [("2026-12-30T16:00:00Z", 0, False), ("2026-12-30T17:59:59Z", 1, False),
                                   ("2026-12-30T18:00:00Z", 2, True), ("2026-12-30T23:59:59Z", 7, True),
                                   ("2026-12-31T00:00:00Z", 8, False), ("2026-12-31T15:59:59Z", 23, False)]:
            self.assertEqual((local_hour(stamp, zone), is_night(local_hour(stamp, zone))), (hour, night), stamp)
        # The UTC evening is the Shanghai night: 01:59, 02:00, 07:59 and 08:00 local.
        stamps = ["2026-12-29T17:59:59Z", "2026-12-29T18:00:00Z", "2026-12-30T18:30:00Z",
                  "2026-12-29T23:59:59Z", "2026-12-30T00:00:00Z"]  # local hours 1, 2, 2, 7, 8
        rows = [("own", number + 1, stamp, True, "axisrow", []) for number, stamp in enumerate(stamps)]
        rows += [("own", 91, stamps[1], False, "axisrow", [])]  # closed without merge: not in the histogram
        view = summarize(dataset(rows))
        hours = view["hours"]
        self.assertEqual([hours["counts"][hour] for hour in (1, 2, 7, 8)], [1, 2, 1, 1])
        self.assertEqual((hours["night"], hours["first"], hours["last"], hours["peak"]),
                         (3, "2026-12-30", "2026-12-31", 2))
        self.assertEqual(view["night"], {"start": "02:00", "stop": "08:00"})  # what every text on the page says


class TimelineTests(unittest.TestCase):
    """Merged PRs per UTC+8 calendar day, from the same rows as every other number."""

    def timeline(self, *stamps, **extra):
        rows = [("own", number + 1, stamp, True, "axisrow", []) for number, stamp in enumerate(stamps)]
        return summarize(dataset(rows, **extra))["timeline"]

    def test_a_day_runs_from_midnight_to_midnight_in_utc_plus_8(self):
        # 23:59:59 on the 28th, 00:00 and 23:59:59 on the 29th, 00:00 on the 30th in Shanghai.
        timeline = self.timeline("2026-12-28T15:59:59Z", "2026-12-28T16:00:00Z", "2026-12-29T15:59:59Z", "2026-12-29T16:00:00Z")
        self.assertEqual((timeline["all"]["start"], timeline["all"]["end"]), ("2026-12-28", "2026-12-30"))
        self.assertEqual(timeline["series"]["total"], [1, 2, 1])

    def test_night_is_the_part_of_its_own_day_from_02_to_08(self):
        # 01:59:59, 02:00, 07:59:59 and 08:00 on 30 December in Shanghai.
        timeline = self.timeline("2026-12-29T17:59:59Z", "2026-12-29T18:00:00Z", "2026-12-29T23:59:59Z", "2026-12-30T00:00:00Z")
        self.assertEqual(timeline["series"], {"total": [4], "night": [2], "upstream": [0]})
        self.assertEqual((timeline["all"]["night"], timeline["all"]["day"]), (2, 2))

    def test_a_day_without_merges_is_a_zero_and_the_snapshot_day_closes_the_series(self):
        timeline = self.timeline("2026-12-25T04:00:00Z", "2026-12-28T04:00:00Z")
        self.assertEqual(timeline["series"]["total"], [1, 0, 0, 1, 0, 0])  # 25 to 30 December
        self.assertEqual((timeline["all"]["days"], timeline["all"]["quiet"], timeline["until"]), (6, 4, "20:00"))
        # 17:00 UTC is already the next day in Shanghai: it is there, still empty.
        late = self.timeline("2026-12-30T04:00:00Z", generated_at="2026-12-30T17:00:00Z")
        self.assertEqual((late["series"]["total"], late["all"]["end"], late["until"]), ([1, 0], "2026-12-31", "01:00"))

    def test_a_closed_pr_without_merge_is_not_on_the_timeline(self):
        rows = [("own", 1, at(days=2), False, "axisrow", []), ("own", 2, at(days=1), True, "axisrow", [])]
        self.assertEqual(summarize(dataset(rows))["timeline"]["series"]["total"], [1, 0])
        self.assertIsNone(summarize(dataset(rows[:1]))["timeline"])  # nothing merged: no first day to start from

    def test_repeated_rows_and_repositories_outside_the_scope_count_nowhere(self):
        """The dataset's scope is the allowlist of public repositories. Whatever
        else a row says, it changes no number, and the public log gets counts
        alone."""
        snapshot = dataset([("own", 1, "2026-12-29T04:00:00Z", True, "axisrow", []),
                            ("upstream", 2, "2026-12-28T18:30:00Z", True, "axisrow", [])])
        clean = summarize(snapshot)
        self.assertEqual(clean["timeline"]["series"], {"total": [2, 0], "night": [1, 0], "upstream": [1, 0]})
        snapshot["repos"] += ["acme/secret", "Axisrow/Alpha"]
        snapshot["scope"]["own"].append(3)  # the same repository under another spelling
        snapshot["pulls"] += [
            list(snapshot["pulls"][0]),                                     # the same row again
            [0, 3, 1, "axisrow", "2026-12-29T04:00:00Z", "m", []],          # the same pull request, other spelling
            [1, 2, 4242, "axisrow", "2026-12-28T18:31:00Z", "m", []],       # a repository outside the scope
            [0, 0, 77, "axisrow", "2026-12-28T18:32:00Z", "m", []],         # upstream, filed as an own repository
        ]
        log = io.StringIO()
        with contextlib.redirect_stderr(log):
            view = summarize(snapshot)
        for key in clean.keys() - {"scope", "verify"}:  # the scope itself, and the search links built from it
            self.assertEqual(view[key], clean[key], key)
        self.assertIn("2 rows outside the public scope and 2 repeated rows not counted", log.getvalue())
        for hidden in ("acme/secret", "4242"):
            self.assertNotIn(hidden, log.getvalue())
            self.assertNotIn(hidden, json.dumps(view))

    def test_first_and_latest_days_compare_equally_long_periods(self):
        timeline = self.timeline("2026-06-01T04:00:00Z", "2026-12-29T04:00:00Z", "2026-12-30T04:00:00Z")
        first, latest = timeline["first"], timeline["latest"]
        self.assertEqual((first["days"], latest["days"]), (pr_stats.EDGE_DAYS, pr_stats.EDGE_DAYS))
        self.assertEqual((first["start"], first["merged"], latest["end"], latest["merged"]), ("2026-06-01", 1, "2026-12-30", 2))
        short = self.timeline("2026-12-29T04:00:00Z")
        self.assertEqual((short["first"]["days"], short["latest"]["days"], short["all"]["days"]), (2, 2, 2))

    def test_the_committed_timeline_agrees_with_every_other_number_of_the_page(self):
        path = Path(pr_stats.__file__).resolve().parents[1] / "data" / "pr-stats.json"
        view = summarize(json.loads(path.read_text(encoding="utf-8")))
        timeline = view["timeline"]
        everything, series = timeline["all"], timeline["series"]
        self.assertEqual({len(values) for values in series.values()}, {everything["days"]})
        self.assertEqual((everything["merged"], everything["own"], everything["upstream"], everything["night"]),
                         (view["all"]["merged"], view["own"]["merged"], view["upstream"]["merged"], view["hours"]["night"]))
        for key in ("days", "merged", "night", "day", "upstream", "own", "quiet"):
            self.assertEqual(sum(month[key] for month in timeline["months"]), everything[key], key)
        for total, night, upstream in zip(series["total"], series["night"], series["upstream"]):
            self.assertLessEqual(max(night, upstream), total)
        # The snapshot moment is told once in UTC and once on the timeline's own clock.
        self.assertRegex(view["generated_time"], r"^\d{4}-\d\d-\d\d \d\d:\d\d UTC$")
        self.assertRegex(timeline["until"], r"^\d\d:\d\d$")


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
