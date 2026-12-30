"""One synthetic sentinel entry that GitHub does not confirm in a public
repository must reach no output and no log: not the page, the README, the
stats, the PR dataset, nor the stderr of any sync script. Every name here is
invented; no real repository is read."""
from __future__ import annotations

import contextlib
import io
import json
import sys
import unittest
import urllib.error
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from profile.sync import discover_contributions, pr_stats  # noqa: E402
from profile.sync.apply_site_fragments import apply_site_fragments  # noqa: E402
from profile.sync.generate import contributions_registry, make_env  # noqa: E402

TEMPLATES = PROJECT_ROOT / "profile" / "sync" / "templates"
SENTINEL = "SENTINEL-7f3a"
PUBLIC_REPO = f"{SENTINEL}/public"        # confirmed in a public repository
PRIVATE_REPO = f"{SENTINEL}/not-public"   # private: a broad token sees it, the public cannot
UNKNOWN_REPO = f"{SENTINEL}/unknown"      # GitHub does not know it any more
VANISHED_REPO = f"{SENTINEL}/vanished"    # the pull request cannot be read
UNTITLED_REPO = f"{SENTINEL}/untitled"    # merged, but the payload carries no title
RENAMED_REPO = f"{SENTINEL}/renamed"      # already registered under another slug
PRIVATE_NUMBER = 424242
PRIVATE_TITLE = f"{SENTINEL}-private-title"
NEEDLES = (PRIVATE_REPO, UNKNOWN_REPO, VANISHED_REPO, UNTITLED_REPO, RENAMED_REPO, str(PRIVATE_NUMBER), PRIVATE_TITLE)
PAGE = {"hasNextPage": False, "endCursor": None}

PAGE_SHELL = """<head>
<meta content="1 merged upstream PRs · 2 stars · 3 starred projects.">
</head>
<body>
<!-- PROFILE:PROJECTS:START -->
<!-- PROFILE:PROJECTS:END -->
<span data-profile-value="stars_earned" data-target="2">2</span>
<span data-profile-value="merged_upstream_prs" data-target="1">1</span>
<span data-profile-value="starred_projects" data-target="3">3</span>
<!-- PROFILE:STARS:START -->
<!-- PROFILE:STARS:END -->
<!-- PROFILE:CONTRIBUTIONS:START -->
<!-- PROFILE:CONTRIBUTIONS:END -->
</body>
"""


def entry(repo: str, number: int, title: str = "public title", **extra) -> dict:
    return {"repo": repo, "pr_number": number, "title": title, "merged": True, "merged_at": "2026-10-01",
            "role": "author", "featured": False, **extra}


def registry_config() -> dict:
    return {
        "handle": "axisrow", "tagline": "tagline", "portfolio_url": "https://example.invalid",
        "projects": {}, "descriptions": {}, "tech_stack": [], "cases": [], "stars": {},
        "stats": {"project_stars": {}, "stars_earned": 2, "starred_projects": 3},
        "contributions": [
            entry(PUBLIC_REPO, 1, featured=True),
            entry(PUBLIC_REPO, 5, f"{SENTINEL}-flagged-title", link_unavailable=True),  # flagged: not confirmed
            entry(PRIVATE_REPO, PRIVATE_NUMBER, PRIVATE_TITLE),
            entry(UNKNOWN_REPO, 7, f"{SENTINEL}-unknown-title"),
            entry(UNKNOWN_REPO, 9, f"{SENTINEL}-featured-title", featured=True),  # and wrongly made a proof row
        ],
    }


SNAPSHOT = {
    "schema": 1, "generated_at": "2026-12-30T12:00:00Z", "handle": "axisrow", "timezone": "Asia/Shanghai",
    "repos": [PUBLIC_REPO], "scope": {"own": [], "upstream": [0]}, "labels": [], "repo_labels": {},
    "not_counted": 4, "pulls": [[1, 0, 1, "axisrow", "2026-10-01T10:00:00Z", "m", []]],
}


def assert_no_needle(test: unittest.TestCase, text: str, where: str) -> None:
    for needle in NEEDLES:
        test.assertNotIn(needle, text, f"{where} carries {needle!r}")


class RendererSentinelTests(unittest.TestCase):
    def test_page_readme_stats_and_logs_carry_no_unconfirmed_entry(self) -> None:
        cfg = registry_config()
        cfg["pr_stats"] = pr_stats.summarize(SNAPSHOT)
        log = io.StringIO()
        with contextlib.redirect_stderr(log):
            registry = contributions_registry(cfg)
            cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=registry["merged_count"],
                               contribution_stars={c["repo"]: 1 for c in registry["featured"]})
            cfg["contributions_registry"] = registry
            html_env = make_env(TEMPLATES, autoescape=True)
            contributions = html_env.get_template("contributions.html.j2").render(**cfg)
            page = apply_site_fragments(PAGE_SHELL, "<section id='projects'></section>",
                                        "<section id='stars'></section>", cfg["stats"], contributions)
            md_env = make_env(TEMPLATES, autoescape=False)
            md_env.filters["no_period"] = lambda s: s[:-1] if s.endswith(".") else s
            readme = md_env.get_template("README.md.j2").render(**cfg)
        assert_no_needle(self, page, "index.html")
        assert_no_needle(self, readme, "README.md")
        assert_no_needle(self, json.dumps(cfg["stats"]), "stats.json")
        assert_no_needle(self, log.getvalue(), "renderer stderr")
        # The confirmed entry is there in full; the four others are one number.
        self.assertIn(f"https://github.com/{PUBLIC_REPO}/pull/1", page)
        self.assertNotIn(f"https://github.com/{PUBLIC_REPO}/pull/5", page)
        self.assertIn('"n":"4"', page)
        self.assertIn('"count":"1"', page)
        self.assertIn("1 merged upstream PRs · 2 stars · 3 starred projects.", page)
        self.assertIn("1 merged upstream PRs", readme)
        self.assertIn("featured proof rows point at entries GitHub does not confirm", log.getvalue())


class CollectorSentinelTests(unittest.TestCase):
    def test_dataset_and_logs_carry_no_unconfirmed_entry(self) -> None:
        seen: list[str] = []

        def graphql(query: str, variables: dict) -> dict:
            if "isPrivate" in query:
                slug = f"{variables['owner']}/{variables['name']}"
                seen.append(slug)
                if slug in (PUBLIC_REPO, PRIVATE_REPO):
                    return {"repository": {"isPrivate": slug == PRIVATE_REPO, "nameWithOwner": slug,
                                           "owner": {"login": SENTINEL}}}
                raise RuntimeError(f"GraphQL request failed: [{{'type': 'NOT_FOUND',"
                                   f" 'message': \"Could not resolve to a Repository with the name '{slug}'.\"}}]")
            if "pullRequests(" in query:  # before the labels branch: the walk selects labels too
                node = {"databaseId": 1, "number": 1, "state": "MERGED", "mergedAt": "2026-10-01T10:00:00Z",
                        "closedAt": "2026-10-01T10:00:00Z", "author": {"login": "axisrow"}, "labels": {"totalCount": 0, "nodes": []}}
                return {"repository": {"pullRequests": {"totalCount": 1, "pageInfo": PAGE, "nodes": [node]}}}
            if "labels(first" in query:
                return {"repository": {"labels": {"totalCount": 0, "pageInfo": PAGE, "nodes": []}}}
            raise AssertionError("unexpected query")

        cfg = {"handle": "axisrow", "projects": {}, "contributions": [
            entry(PUBLIC_REPO, 1), entry(PRIVATE_REPO, PRIVATE_NUMBER, PRIVATE_TITLE),
            entry(UNKNOWN_REPO, 7, f"{SENTINEL}-unknown-title")]}
        out = io.StringIO()
        err = io.StringIO()
        with TemporaryDirectory() as tmp, mock.patch.object(pr_stats, "ROOT", Path(tmp)), \
                mock.patch.object(pr_stats.github, "graphql", graphql), contextlib.redirect_stdout(out), \
                contextlib.redirect_stderr(err):
            (Path(tmp) / "projects.json").write_text(json.dumps(cfg))
            target = Path(tmp) / "pr-stats.json"
            self.assertEqual(pr_stats.main(["--out", str(target)]), 0)
            self.assertTrue(target.exists(), err.getvalue())
            written = target.read_text()
            view = json.dumps(pr_stats.summarize(json.loads(written)))
        assert_no_needle(self, written, "pr-stats.json")
        assert_no_needle(self, view, "view model")
        assert_no_needle(self, err.getvalue(), "collector stderr")
        assert_no_needle(self, out.getvalue(), "collector stdout")
        self.assertEqual(seen, [PRIVATE_REPO, PUBLIC_REPO, UNKNOWN_REPO])  # a visibility probe each, nothing deeper
        self.assertEqual(json.loads(written)["not_counted"], 2)
        self.assertIn("2 registered upstream PRs are not confirmed in a public repository", err.getvalue())

    def test_repository_gone_between_probe_and_lookup_is_not_confirmed(self) -> None:
        def graphql(query: str, variables: dict) -> dict:
            if "isPrivate" in query:
                return {"repository": {"isPrivate": False, "nameWithOwner": PUBLIC_REPO, "owner": {"login": SENTINEL}}}
            if "pullRequest(number" in query:
                raise RuntimeError("GraphQL request failed: [{'type': 'NOT_FOUND', 'message': 'gone'}]")
            return {"repository": {"labels": {"totalCount": 0, "pageInfo": PAGE, "nodes": []},
                                   "pullRequests": {"totalCount": 0, "pageInfo": PAGE, "nodes": []}}}

        cfg = {"handle": "axisrow", "projects": {}, "contributions": [entry(PUBLIC_REPO, 1)]}
        with mock.patch.object(pr_stats.github, "graphql", graphql), contextlib.redirect_stderr(io.StringIO()):
            snapshot = pr_stats.collect(cfg)
        self.assertEqual((snapshot["not_counted"], snapshot["pulls"]), (1, []))


class DiscoverySentinelTests(unittest.TestCase):
    def test_registry_and_logs_carry_no_unconfirmed_candidate(self) -> None:
        candidates = [(PRIVATE_REPO, PRIVATE_NUMBER), (UNKNOWN_REPO, 7), (VANISHED_REPO, 9),
                      (UNTITLED_REPO, 11), (RENAMED_REPO, 13), (PUBLIC_REPO, 1)]

        def api_get(path: str, accept=None, *, timeout=30, tolerate=()):
            if path.startswith("search/issues"):
                items = [{"repository_url": f"https://api.github.com/repos/{repo}", "number": number}
                         for repo, number in candidates]
                return {"total_count": len(items), "items": items}, 200
            fetched: dict[str, object] = {
                f"repos/{PRIVATE_REPO}/pulls/{PRIVATE_NUMBER}": {"merged": True, "merged_at": "2026-10-01T10:00:00Z",
                                                                 "title": PRIVATE_TITLE, "base": {"repo": {"private": True}}},
                f"repos/{VANISHED_REPO}/pulls/9": None,
                f"repos/{UNTITLED_REPO}/pulls/11": {"merged": True, "merged_at": "2026-10-01T10:00:00Z",
                                                    "base": {"repo": {"private": False}}},
                f"repos/{PUBLIC_REPO}/pulls/1": {"merged": True, "merged_at": "2026-10-01T10:00:00Z",
                                                 "title": "public title", "base": {"repo": {"private": False}}},
            }
            if path == f"repos/{UNKNOWN_REPO}/pulls/7":
                raise urllib.error.HTTPError(f"https://api.github.com/{path}", 403, "Forbidden", None, None)
            return fetched[path], 200

        base = {"handle": "axisrow", "contributions": [entry("someone-else/renamed", 13)]}
        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "projects.json"
            target.write_text(json.dumps(base))
            out, err = io.StringIO(), io.StringIO()
            with mock.patch.object(discover_contributions.github, "api_get", api_get), \
                    contextlib.redirect_stdout(out), contextlib.redirect_stderr(err):
                code = discover_contributions.main(["--registry", str(target)])
            written = target.read_text()
        self.assertEqual(code, 0)
        assert_no_needle(self, written, "projects.json")
        assert_no_needle(self, err.getvalue(), "discovery stderr")
        assert_no_needle(self, out.getvalue(), "discovery stdout")
        registered = json.loads(written)["contributions"]
        self.assertEqual([(c["repo"], c["pr_number"]) for c in registered[1:]], [(PUBLIC_REPO, 1)])
        log = err.getvalue()
        for phrase in ("not in a public repository, skipped", "cannot be read", "no title",
                       "could not confirm merge", "repo renamed"):  # every skip path was exercised
            self.assertIn(phrase, log)


if __name__ == "__main__":
    unittest.main()
