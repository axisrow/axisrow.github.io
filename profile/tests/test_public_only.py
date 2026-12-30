"""One synthetic sentinel entry that GitHub does not confirm in a public
repository must reach no output and no log: not the page, the README, the
stats, the PR dataset, nor the stderr of any sync script. Every name here is
invented; no real repository is read."""
from __future__ import annotations

import contextlib
import html as html_module
import io
import json
import re
import runpy
import shutil
import sys
import unittest
import unicodedata
import urllib.error
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock
from urllib.parse import unquote

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from profile.sync import build_pages, discover_contributions, generate, github, pr_stats  # noqa: E402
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


def http_error(status: int) -> urllib.error.HTTPError:
    """An HTTP error whose URL and message both carry the sentinel."""
    return urllib.error.HTTPError(f"https://api.github.com/repos/{PRIVATE_REPO}/pulls/{PRIVATE_NUMBER}",
                                  status, PRIVATE_TITLE, None, None)


class FailurePathSentinelTests(unittest.TestCase):
    """Failure paths. An exception may carry any identifier in its own message —
    GitHub's error text does — but nothing that reaches stderr may."""

    def test_describe_names_the_type_and_never_the_message(self) -> None:
        self.assertEqual(github.describe(http_error(403)), "HTTPError 403")
        self.assertEqual(github.describe(RuntimeError(PRIVATE_REPO)), "RuntimeError")
        self.assertEqual(github.describe(KeyError(PRIVATE_NUMBER)), "KeyError")

    def test_the_syncs_own_refusals_reach_the_log_with_their_text(self) -> None:
        """A refusal written by the sync is safe by construction and is the only
        thing that tells the owner which refusal happened, so the log quotes it.
        Anything raised by GitHub or the standard library is still reduced to
        its type."""
        refusal = github.SyncRefused("a portfolio card is not a public repository")
        self.assertEqual(github.describe(refusal), "a portfolio card is not a public repository")
        self.assertIsInstance(refusal, (RuntimeError, ValueError))
        seen = {"repository": {"isPrivate": True, "nameWithOwner": PRIVATE_REPO, "owner": {"login": SENTINEL}}}
        public_and_empty = {"repository": {"isPrivate": False, "nameWithOwner": PRIVATE_REPO, "owner": {"login": SENTINEL},
                                           "labels": {"totalCount": 0, "pageInfo": PAGE, "nodes": []},
                                           "pullRequests": {"totalCount": 0, "pageInfo": PAGE, "nodes": []}}}
        cases = [  # previous snapshot, what GitHub answers, what the owner must read
            (None, seen, "a portfolio card is not a public repository"),
            ({"repos": [PRIVATE_REPO], "pulls": [[0, 0, number, SENTINEL, "2026-10-01T10:00:00Z", "c", []]
                                                 for number in range(10)]},
             public_and_empty, "a scoped repository lists 0 closed PRs, previously 10 (use --allow-shrink if real)"),
        ]
        for previous, answer, expected in cases:
            with self.subTest(expected=expected), TemporaryDirectory() as tmp:
                err = io.StringIO()
                target = Path(tmp) / "pr-stats.json"
                target.write_text(json.dumps(previous or {}))
                (Path(tmp) / "projects.json").write_text(json.dumps(
                    {"handle": SENTINEL, "projects": {"Tools": ["not-public"]}, "contributions": []}))
                with mock.patch.object(pr_stats, "ROOT", Path(tmp)), \
                        mock.patch.object(pr_stats.github, "graphql", mock.Mock(return_value=answer)), \
                        contextlib.redirect_stderr(err):
                    self.assertEqual(pr_stats.main(["--out", str(target)]), 0)
                self.assertIn(f"PR dataset not updated ({expected})", err.getvalue())
                assert_no_needle(self, err.getvalue(), "collector stderr")

    def test_collector_logs_no_identifier_on_failure(self) -> None:
        not_found = RuntimeError(f"GraphQL request failed: [{{'type': 'NOT_FOUND',"
                                 f" 'message': \"Could not resolve to a Repository with the name '{PRIVATE_REPO}'.\"}}]")
        cases = [  # own cards, registry entries, what GitHub answers, what the log may name
            (["not-public"], [], mock.Mock(side_effect=not_found), "RuntimeError"),
            ([], [entry(PUBLIC_REPO, 1)], mock.Mock(side_effect=http_error(503)), "HTTPError 503"),
            ([], [entry(PUBLIC_REPO, 1)], mock.Mock(side_effect=KeyError(PRIVATE_REPO)), "KeyError"),
        ]
        for cards, contributions, api, named in cases:
            with self.subTest(named=named), TemporaryDirectory() as tmp:
                err = io.StringIO()
                target = Path(tmp) / "pr-stats.json"
                target.write_text("committed")
                (Path(tmp) / "projects.json").write_text(json.dumps(
                    {"handle": SENTINEL, "projects": {"Tools": cards}, "contributions": contributions}))
                with mock.patch.object(pr_stats, "ROOT", Path(tmp)), \
                        mock.patch.object(pr_stats.github, "graphql", api), contextlib.redirect_stderr(err):
                    self.assertEqual(pr_stats.main(["--out", str(target)]), 0)
                self.assertEqual(target.read_text(), "committed")  # stale, still the last verified data
                assert_no_needle(self, err.getvalue(), "collector stderr")
                self.assertIn(f"PR dataset not updated ({named})", err.getvalue())

    def test_collector_refusals_do_not_name_what_they_refuse(self) -> None:
        def answering(repo: dict | None, pulls: tuple[dict, ...] = (), labels_total: int = 0):
            def graphql(query: str, variables: dict) -> dict:
                if "isPrivate" in query:
                    if repo is None:
                        raise RuntimeError("GraphQL request failed: [{'type': 'FORBIDDEN'}]")
                    return {"repository": repo}
                if "pullRequests(" in query:
                    return {"repository": {"pullRequests": {"totalCount": len(pulls), "pageInfo": PAGE, "nodes": list(pulls)}}}
                return {"repository": {"labels": {"totalCount": labels_total, "pageInfo": PAGE, "nodes": []}}}
            return graphql

        node = {"databaseId": 1, "number": 1, "state": "CLOSED", "mergedAt": None, "closedAt": "2026-10-01T10:00:00Z",
                "author": {"login": SENTINEL}, "labels": {"totalCount": 0, "nodes": []}}
        private_card = {"isPrivate": True, "nameWithOwner": PRIVATE_REPO, "owner": {"login": SENTINEL}}
        foreign_card = {"isPrivate": False, "nameWithOwner": PRIVATE_REPO, "owner": {"login": "someone-else"}}
        def refused(**cfg) -> dict:
            return {"handle": SENTINEL, "projects": {}, "contributions": [], **cfg}

        cases = [
            ("not a public repository", refused(projects={"Tools": ["not-public"]}), answering(private_card), None),
            ("owned by another account", refused(projects={"Tools": ["not-public"]}), answering(foreign_card), None),
            ("read 0 of 4 nodes", refused(projects={"Tools": ["not-public"]}),
             answering(private_card | {"isPrivate": False}, labels_total=4), None),
            ("not reported as merged by GitHub", refused(contributions=[entry(PRIVATE_REPO, 1)]),
             answering(private_card | {"isPrivate": False}, (node,)), None),
            ("malformed pull request node", refused(projects={"Tools": ["not-public"]}),
             answering(private_card | {"isPrivate": False}, ({"number": 1, "title": PRIVATE_TITLE},)), None),
            ("previously 10", refused(projects={"Tools": ["not-public"]}),
             answering(private_card | {"isPrivate": False}),
             {"repos": [PRIVATE_REPO], "pulls": [[0, 0, number, SENTINEL, "2026-10-01T10:00:00Z", "c", []]
                                                 for number in range(10)]}),
        ]
        for phrase, cfg, api, previous in cases:
            with self.subTest(phrase=phrase), contextlib.redirect_stderr(io.StringIO()):
                with mock.patch.object(pr_stats.github, "graphql", api), self.assertRaises(RuntimeError) as raised:
                    pr_stats.collect(cfg, previous)
            self.assertIn(phrase, str(raised.exception))
            assert_no_needle(self, str(raised.exception), "collector refusal")

    def test_discovery_logs_no_identifier_on_failure(self) -> None:
        item = {"repository_url": f"https://api.github.com/repos/{PRIVATE_REPO}", "number": PRIVATE_NUMBER}

        def search_down(path: str, accept=None, *, timeout=30, tolerate=()):
            raise RuntimeError(f"Expected a search response, got a body mentioning {PRIVATE_TITLE}")

        def candidate_down(path: str, accept=None, *, timeout=30, tolerate=()):
            if path.startswith("search/issues"):
                return {"total_count": 1, "items": [item]}, 200
            raise http_error(403)

        cases = [
            (mock.Mock(side_effect=search_down), None, "contributions discovery failed (RuntimeError)"),
            (candidate_down, None, "could not confirm merge for a candidate (HTTPError 403)"),
            (mock.Mock(), mock.Mock(side_effect=AttributeError(PRIVATE_TITLE)),
             "contributions discovery failed (AttributeError)"),
        ]
        for api_get, broken_discover, expected in cases:
            with self.subTest(expected=expected), TemporaryDirectory() as tmp:
                target = Path(tmp) / "projects.json"
                original = json.dumps({"handle": SENTINEL, "contributions": []})
                target.write_text(original)
                out, err = io.StringIO(), io.StringIO()
                patches = [mock.patch.object(github, "api_get", api_get), contextlib.redirect_stdout(out),
                           contextlib.redirect_stderr(err)]
                if broken_discover is not None:
                    patches.append(mock.patch.object(discover_contributions, "discover", broken_discover))
                with contextlib.ExitStack() as stack:
                    for patch in patches:
                        stack.enter_context(patch)
                    self.assertEqual(discover_contributions.main(["--registry", str(target)]), 0)
                self.assertEqual(target.read_text(), original)
                assert_no_needle(self, err.getvalue(), "discovery stderr")
                assert_no_needle(self, out.getvalue(), "discovery stdout")
                self.assertIn(expected, err.getvalue())

    def test_invalid_registry_is_rejected_without_naming_the_entry(self) -> None:
        duplicated = dict(entry(UNKNOWN_REPO, 7, PRIVATE_TITLE))
        variants = {
            "duplicate contribution key": [entry(UNKNOWN_REPO, 7, PRIVATE_TITLE), duplicated],
            "unknown role": [entry(UNKNOWN_REPO, 7, PRIVATE_TITLE, role="ghost")],
            "malformed merged_at": [entry(UNKNOWN_REPO, 7, PRIVATE_TITLE, merged_at="yesterday")],
        }
        for phrase, contributions in variants.items():
            with self.subTest(phrase=phrase), self.assertRaises(ValueError) as raised:
                contributions_registry({"contributions": contributions})
            self.assertIn(phrase, str(raised.exception))
            assert_no_needle(self, str(raised.exception), "registry rejection")

    def test_invalid_registry_fails_the_renderer_without_a_traceback(self) -> None:
        invalid = [entry(UNKNOWN_REPO, 7, PRIVATE_TITLE), dict(entry(UNKNOWN_REPO, 7, PRIVATE_TITLE))]
        with TemporaryDirectory() as tmp:
            (Path(tmp) / "projects.json").write_text(json.dumps(
                {"handle": SENTINEL, "projects": {}, "stats": {}, "contributions": invalid}))
            err = io.StringIO()
            with mock.patch.object(generate, "ROOT", Path(tmp) / "sync"), contextlib.redirect_stderr(err):
                status = generate.main(["--offline", "--out-dir", str(Path(tmp) / "out")])
            self.assertEqual(status, 1)
            # The owner learns which entry is broken by position, never by name.
            self.assertIn("profile sync failed (duplicate contribution key: registry entry 1)", err.getvalue())
            self.assertNotIn("Traceback", err.getvalue())
            assert_no_needle(self, err.getvalue(), "renderer stderr")

    def test_discovery_process_rejects_an_invalid_registry_without_a_traceback(self) -> None:
        pull = {"merged": True, "merged_at": "2026-10-01T10:00:00Z", "title": "public title",
                "base": {"repo": {"private": False}}}
        items = [{"repository_url": f"https://api.github.com/repos/{PUBLIC_REPO}", "number": 1}]

        def api_get(path: str, accept=None, *, timeout=30, tolerate=()):
            return ({"total_count": len(items), "items": items}, 200) if path.startswith("search/issues") else (pull, 200)

        with TemporaryDirectory() as tmp:
            target = Path(tmp) / "projects.json"
            original = json.dumps({"handle": SENTINEL, "contributions": [
                entry(UNKNOWN_REPO, 7, PRIVATE_TITLE), dict(entry(UNKNOWN_REPO, 7, PRIVATE_TITLE))]})
            target.write_text(original)
            out, err = io.StringIO(), io.StringIO()
            script = str(PROJECT_ROOT / "profile" / "sync" / "discover_contributions.py")
            with mock.patch.object(sys, "argv", ["discover_contributions.py", "--registry", str(target)]), \
                    mock.patch.object(github, "api_get", api_get), contextlib.redirect_stdout(out), \
                    contextlib.redirect_stderr(err):
                with self.assertRaises(SystemExit) as stopped:
                    runpy.run_path(script, run_name="__main__")
            self.assertEqual(stopped.exception.code,
                             "ERROR: contributions discovery failed (duplicate contribution key: registry entry 1)")
            self.assertEqual(target.read_text(), original)
            assert_no_needle(self, err.getvalue(), "discovery stderr")
            assert_no_needle(self, out.getvalue(), "discovery stdout")


_JS_ESCAPE = re.compile(r"\\(?:u\{([0-9a-fA-F]{1,6})\}|u([0-9a-fA-F]{4})|x([0-9a-fA-F]{2})|/)")
_TAG = re.compile(r"<[^>]*>")
_ATTRIBUTE = re.compile(
    r"""(?:href|src|srcset|poster|alt|title|content|value|aria-[\w-]+|data-[\w-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))""",
    re.IGNORECASE,
)
_INVISIBLE = re.compile(r"[\u00ad\u061c\u180e\u200b-\u200f\u2060-\u2064\u206a-\u206f\ufeff]")


def canonical(text: str) -> str:
    """Everything a browser may turn into visible or navigable text, in one form.

    Escapes come off in the order a stack unwinds them: JavaScript and percent
    escapes first, then HTML entities as many times as they were encoded. What
    is left is normalised to one Unicode form, lower-cased and stripped of
    invisible characters, so an identifier cannot hide behind a look-alike.
    """
    def unescape(match: re.Match[str]) -> str:
        if match.group(0) == "\\/":
            return "/"
        return chr(min(int(next(group for group in match.groups() if group), 16), 0x10FFFF))

    text = unquote(_JS_ESCAPE.sub(unescape, text))
    for _ in range(4):
        unescaped = html_module.unescape(text)
        if unescaped == text:
            break
        text = unescaped
    text = _INVISIBLE.sub("", unicodedata.normalize("NFKC", text)).casefold()
    return " ".join(text.split())


def readings(name: str, text: str) -> set[str]:
    """The canonical forms of one artifact file.

    For markup: the text a visitor reads, joined both ways a tag boundary can
    join words, every attribute a link or image may carry, and the raw source.
    For anything else: the file itself.
    """
    if not name.endswith((".html", ".svg", ".xml")):
        return {canonical(text)}
    attributes = " ".join(m.group(1) or m.group(2) or m.group(3) or "" for m in _ATTRIBUTE.finditer(text))
    pieces = _TAG.sub("\x00", text).split("\x00")
    return {canonical("".join(pieces)), canonical(" ".join(pieces)), canonical(attributes), canonical(text)}


def artifact_leaks(artifact: Path, needles: list[str]) -> list[str]:
    """Built artifact files in which any reading carries one of the needles.

    It reports file names only: on real data both the needle and the text are
    things that must never reach a log.
    """
    wanted = [canonical(needle) for needle in needles]
    found = []
    for path in sorted(artifact.rglob("*")):
        if not path.is_file():
            continue
        try:
            text = path.read_bytes().decode("utf-8")
        except UnicodeDecodeError:
            continue  # images, fonts, video
        name = path.relative_to(artifact).as_posix()
        if any(needle in reading for reading in readings(name, text) for needle in wanted):
            found.append(name)
    return found


class ArtifactBoundaryTests(unittest.TestCase):
    def test_publish_artifact_excludes_every_unconfirmed_entry(self) -> None:
        """Build the real Pages artifact and read every text file in it — the
        generated page and the hand-maintained sources alike (proof rows,
        dictionaries, static pages): nothing may name an entry the dataset
        does not confirm, and no profile source file may ship.

        The reading is canonical (``readings``): entities, escapes, case,
        look-alike characters and tag boundaries cannot hide a reference. A
        failure names the file alone — never the entry it carries."""
        cfg = json.loads((PROJECT_ROOT / "profile" / "projects.json").read_text())
        dataset = json.loads((PROJECT_ROOT / "profile" / "data" / "pr-stats.json").read_text())
        shown = {(dataset["repos"][row[1]], row[2]) for row in dataset["pulls"] if row[0] == 1 and row[5] == "m"}
        shown_titles = [e["title"] for e in cfg["contributions"] if (e["repo"], e["pr_number"]) in shown]
        hidden = [e for e in cfg["contributions"] if e.get("merged") and (e["repo"], e["pr_number"]) not in shown]
        # ``hidden`` may be empty on a clean registry; the loop below then checks
        # nothing, and the positive control below still proves the scanner works.
        needles = [f'{e["repo"]}/pull/{e["pr_number"]}' for e in hidden]
        needles += [f'{e["repo"]}#{e["pr_number"]}' for e in hidden]
        needles += [e["title"] for e in hidden if not any(shown_title.count(e["title"]) for shown_title in shown_titles)]
        needles += sorted({e["repo"] for e in hidden} - {repo for repo, _ in shown})

        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            for relative in (*build_pages.PUBLIC_FILES, *build_pages.VENDORED_DEMOSCENE_FILES,
                             *build_pages.CASE_ASSET_FILES, *build_pages.SKIN_ASSET_FILES):
                (root / relative).parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(PROJECT_ROOT / relative, root / relative)
            (root / "profile" / "data").mkdir(parents=True)
            shutil.copyfile(PROJECT_ROOT / "profile" / "data" / "stars-history.json",
                            root / "profile" / "data" / "stars-history.json")
            build = root / "build"
            with contextlib.redirect_stderr(io.StringIO()):
                self.assertEqual(generate.main(["--offline", "--out-dir", str(build)]), 0)
            build_pages.build_pages(root, build)
            artifact = root / ".pages-dist"
            shipped = {path.relative_to(artifact).as_posix() for path in artifact.rglob("*") if path.is_file()}
            self.assertEqual(shipped, set(build_pages.ALLOWED_ARTIFACT_FILES))
            self.assertFalse(any(name.startswith("profile/") or name.endswith("projects.json") for name in shipped))
            self.assertEqual(artifact_leaks(artifact, needles), [])

            # Positive control: hand-maintained content that names an unconfirmed
            # entry must not slip past the scanner.
            page = artifact / "index.html"
            page.write_text(page.read_text() + f'<a href="https://github.com/{PRIVATE_REPO}/pull/{PRIVATE_NUMBER}">{PRIVATE_TITLE}</a>')
            self.assertEqual(artifact_leaks(artifact, [PRIVATE_REPO, PRIVATE_TITLE, str(PRIVATE_NUMBER)]), ["index.html"])


class ArtifactBoundaryEvasionTests(unittest.TestCase):
    """Invented data only. A hand-maintained reference to an entry the dataset
    does not confirm must not slip past the Pages boundary however it is spelled."""

    def planted(self, **files: str) -> Path:
        artifact = Path(self.enterContext(TemporaryDirectory()))
        for name, text in files.items():
            (artifact / name).parent.mkdir(parents=True, exist_ok=True)
            (artifact / name).write_text(text)
        return artifact

    def test_entities_escapes_and_case_do_not_hide_a_reference(self) -> None:
        artifact = self.planted(
            **{
                "index.html": '<a class="proof-row" '
                              'href="https://github.com/&#83;ENTINEL&#x2d;7f3a/not&#45;public/pull/424&#50;42">'
                              f'<span>{PRIVATE_TITLE}</span></a>\n',
                "i18n.js": '"opensource.row9Status": "\\u004derged \\u00b7 SENTINEL\\u002d7f3a/not-public#424242",\n',
            },
        )
        # A plain substring check sees neither one.
        self.assertNotIn(PRIVATE_REPO, (artifact / "index.html").read_text())
        self.assertNotIn(PRIVATE_REPO, (artifact / "i18n.js").read_text())
        self.assertEqual(artifact_leaks(artifact, [f"{PRIVATE_REPO}/pull/{PRIVATE_NUMBER}"]), ["index.html"])
        self.assertEqual(artifact_leaks(artifact, [f"{PRIVATE_REPO}#{PRIVATE_NUMBER}"]), ["i18n.js"])

    def test_visible_text_is_read_the_way_a_visitor_sees_it(self) -> None:
        note = "SENTINEL hand maintained note"
        artifact = self.planted(
            **{
                # A full-width letter, entities, a zero-width space and tag boundaries
                # inside the word; and a line break plus a non-breaking space inside a
                # phrase: each is one visible text.
                "index.html": "<article class=\"proof-row\">\n  <p>ＳENTINEL&#x2D;7f3a&#8203;-priv<b>ate</b>&#45;ti<i>tle</i></p>\n"
                              "  <p>sentinel&nbsp;hand\n  maintained <em>note</em></p>\n</article>\n",
                "ao/notes.html": f'<a href="https://github.com/{SENTINEL}/not%2Dpublic/pull/{PRIVATE_NUMBER}">notes</a>\n',
            },
        )
        self.assertNotIn(PRIVATE_TITLE, (artifact / "index.html").read_text())
        self.assertNotIn(PRIVATE_REPO, (artifact / "ao/notes.html").read_text())
        self.assertEqual(artifact_leaks(artifact, [PRIVATE_TITLE]), ["index.html"])
        self.assertEqual(artifact_leaks(artifact, [note]), ["index.html"])
        self.assertEqual(artifact_leaks(artifact, [f"{PRIVATE_REPO}/pull/{PRIVATE_NUMBER}"]), ["ao/notes.html"])
        self.assertEqual(artifact_leaks(artifact, [PUBLIC_REPO]), [])  # a confirmed repository is no needle


if __name__ == "__main__":
    unittest.main()
