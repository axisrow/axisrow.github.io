"""Actual staged workflow with invented data and inert API fixtures only."""
from __future__ import annotations

import contextlib
import io
import json
import unittest
import urllib.error
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest import mock

from profile.sync import build_pages, github, public_inventory, public_links, refresh_public_registry as refresh, stars_history
from urllib.parse import unquote
from datetime import date

HANDLE = "fixture-owner"
OWN_PUBLIC = HANDLE + "/public-card"
OWN_PRIVATE = HANDLE + "/PRIVATE-CARD-UNIQUE"
UP_PUBLIC = "fixture-upstream/public"
UP_PRIVATE = "PRIVATE-REPO-UNIQUE/private"
SECRET_TITLE = "raw-private-title-UNIQUE-SENTINEL"
PRIVATE_DESCRIPTION = "private-only-card-description"
PAGE = {"hasNextPage": False, "endCursor": None}
SHELL = """<head><meta content="1 merged upstream PRs · 2 stars · 1 starred projects."></head>
<body>
<!-- PROFILE:PROJECTS:START -->
<!-- PROFILE:PROJECTS:END -->
<span data-profile-value="stars_earned" data-target="2">2</span>
<span data-profile-value="merged_upstream_prs" data-target="1">1</span>
<span data-profile-value="starred_projects" data-target="1">1</span>
<!-- PROFILE:STARS:START -->
<!-- PROFILE:STARS:END -->
<!-- PROFILE:CONTRIBUTIONS:START -->
<!-- PROFILE:CONTRIBUTIONS:END -->
</body>
"""


def entry(repo, number, title, **extra):
    return {"repo": repo, "pr_number": number, "title": title, "merged": True, "merged_at": "2026-10-01",
            "role": "author", "featured": False, **extra}


def hit(repo, number, author=HANDLE):
    return {"repository_url": "https://api.github.com/repos/" + repo, "number": number,
            "state": "closed", "pull_request": {}, "user": {"login": author}}


def search_reply(*hits):
    return {"total_count": len(hits), "incomplete_results": False, "items": list(hits)}, 200


def fixture_api(path, accept=None, **kwargs):
    if path == f"repos/{OWN_PUBLIC}":
        return {"private": False, "visibility": "public", "owner": {"login": HANDLE}, "stargazers_count": 2}, 200
    if path == f"repos/{UP_PUBLIC}":
        return {"private": False, "visibility": "public", "owner": {"login": "fixture-upstream"}, "stargazers_count": 2}, 200
    if path == f"repos/{UP_PUBLIC}/pulls/1":
        return {"merged": True, "number": 1, "merged_at": "2026-10-01T10:00:00Z",
                "title": "Public PR title", "base": {"repo": {"private": False}}}, 200
    if path.startswith("search/issues"):
        assert "is:public" in unquote(path)
        return search_reply(hit(UP_PUBLIC, 1))
    if path.startswith(f"users/{HANDLE}/repos"):
        return [{"private": False, "visibility": "public", "owner": {"login": HANDLE}, "name": "public-card",
                 "full_name": OWN_PUBLIC, "stargazers_count": 2, "fork": False}], 200
    if path.startswith(f"repos/{OWN_PUBLIC}/stargazers"):
        return [], 200
    raise AssertionError("unexpected API path (private PRs/star feeds must never be read)")


def fixture_graphql(query, variables):
    slug = f"{variables['owner']}/{variables['name']}"
    if slug not in (OWN_PUBLIC, UP_PUBLIC):
        raise AssertionError("private repo passed to public collector")
    if "isPrivate" in query:
        return {"repository": {"isPrivate": False, "nameWithOwner": slug, "owner": {"login": variables["owner"]}}}
    if "pullRequests(" in query:
        rows = [] if slug == OWN_PUBLIC else [
            {"databaseId": 1, "number": 1, "state": "MERGED", "mergedAt": "2026-10-01T10:00:00Z",
             "author": {"login": HANDLE}, "labels": {"totalCount": 0, "nodes": []}}]
        return {"repository": {"pullRequests": {"totalCount": len(rows), "nodes": rows, "pageInfo": PAGE}}}
    if "labels(first" in query:
        return {"repository": {"labels": {"totalCount": 0, "nodes": [], "pageInfo": PAGE}}}
    raise AssertionError("unexpected query")


class PublicRegistryRefreshTests(unittest.TestCase):
    def setUp(self):
        self.temp = self.enterContext(TemporaryDirectory())
        self.root = Path(self.temp)
        self.profile = self.root / "profile"
        (self.profile / "data").mkdir(parents=True)
        self.config = self.profile / "projects.json"
        self.dataset = self.profile / "data/pr-stats.json"
        self.history = self.profile / "data/stars-history.json"
        self.index = self.root / "index.html"
        self.cfg = {"handle": HANDLE, "tagline": "fixture", "portfolio_url": "https://example.invalid",
                    "projects": {"Tools": ["public-card", "PRIVATE-CARD-UNIQUE"]},
                    "descriptions": {"public-card": "public description", "PRIVATE-CARD-UNIQUE": PRIVATE_DESCRIPTION},
                    "tech_stack": [], "cases": [{"project": "PRIVATE-CARD-UNIQUE", "task": PRIVATE_DESCRIPTION}],
                    "stats": {"project_stars": {"public-card": 2, "PRIVATE-CARD-UNIQUE": 1},
                              "stars_earned": 2, "starred_projects": 1, "merged_upstream_prs": 2,
                              "star_history_start": "2026-10-01", "star_history_initial_total": 2},
                    "contributions": [entry(UP_PUBLIC, 1, "Old public title", featured=True, desc="curated public description"),
                                      entry(UP_PRIVATE, 987654, SECRET_TITLE)]}
        self.config.write_text(json.dumps(self.cfg))
        self.dataset.write_text(json.dumps({"repos": [], "pulls": []}))
        self.history.write_text(json.dumps({"opening_balance": 2, "entries": [{"date": "2026-10-01", "gained": 0, "total": 2}]}))
        self.index.write_text(SHELL)
        # Exact Pages allowlist structure, only synthetic inert content.
        for relative in build_pages.ALLOWED_ARTIFACT_FILES:
            if relative in ("index.html", "stars-history.json"):
                continue
            path = self.root / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text("public fixture")
        self.log = io.StringIO()
        self.enterContext(contextlib.redirect_stdout(self.log))
        self.enterContext(contextlib.redirect_stderr(self.log))
        self.enterContext(mock.patch.object(refresh, "REPO_ROOT", self.root))
        self.enterContext(mock.patch.object(public_inventory, "PUBLIC_HANDLE", HANDLE))
        self.api = self.enterContext(mock.patch.object(github, "api_get", side_effect=fixture_api))
        self.graphql = self.enterContext(mock.patch.object(github, "graphql", side_effect=fixture_graphql))

    def last_outputs(self):
        return tuple(path.read_bytes() for path in (self.config, self.dataset, self.history, self.index))

    def test_actual_refresh_build_and_commit_input_are_public_only(self):
        self.assertEqual(refresh.main([]), 0)
        cfg = json.loads(self.config.read_text())
        self.assertEqual(cfg["projects"], {"Tools": ["public-card"]})
        self.assertNotIn("merged_upstream_prs", cfg["stats"])
        self.assertEqual(cfg["contributions"], [entry(UP_PUBLIC, 1, "Public PR title", featured=True, desc="curated public description")])
        self.assertEqual(json.loads(self.dataset.read_text())["repos"], [OWN_PUBLIC, UP_PUBLIC])
        self.assertEqual(refresh.main(["--check"]), 0)
        # Actual builder: fixed allowlist artifact, generated README and source registry.
        build_pages.build_pages(self.root, self.root / ".build/profile")
        files = [self.config, self.dataset, self.history, self.index, *[p for p in (self.root / ".build/profile").rglob("*") if p.is_file()],
                 *[p for p in (self.root / ".pages-dist").rglob("*") if p.is_file()]]
        for path in files:
            text = path.read_text()
            for needle in (OWN_PRIVATE, "PRIVATE-CARD-UNIQUE", UP_PRIVATE, SECRET_TITLE, PRIVATE_DESCRIPTION):
                self.assertNotIn(needle, text)
                self.assertNotIn(needle, self.log.getvalue())
        # Private repositories may be known via metadata, but never PR/star feeds.
        requests = [call.args[0] for call in self.api.call_args_list]
        # No raw/private identifier reaches any API call, including metadata.
        for value in (UP_PRIVATE, OWN_PRIVATE, "987654", SECRET_TITLE):
            self.assertFalse(any(value in str(call) for call in self.api.call_args_list + self.graphql.call_args_list))
        self.assertTrue(all("is:public" in unquote(url) for url in requests if url.startswith("search/issues")))
        self.assertFalse(any(url.startswith("installation/repositories") for url in requests))

    def test_public_non_card_repository_is_counted_without_adding_card(self):
        extra = HANDLE + "/public-extra"
        inventory = ({"public-card": "public-card", "public-extra": "public-extra"},
                     {public_inventory.key(UP_PUBLIC, 1): (UP_PUBLIC, 1, True)})
        def graphql(query, variables):
            if variables["name"] != "public-extra":
                return fixture_graphql(query, variables)
            if "isPrivate" in query:
                return {"repository": {"isPrivate": False, "nameWithOwner": extra, "owner": {"login": HANDLE}}}
            if "pullRequests(" in query:
                rows = [{"databaseId": 2, "number": 2, "state": "MERGED", "mergedAt": "2026-10-01T18:00:00Z",
                         "author": {"login": "bot"}, "labels": {"totalCount": 0, "nodes": []}}]
                return {"repository": {"pullRequests": {"totalCount": 1, "nodes": rows, "pageInfo": PAGE}}}
            if "labels(first" in query:
                return {"repository": {"labels": {"totalCount": 0, "nodes": [], "pageInfo": PAGE}}}
            raise AssertionError("unexpected query")
        self.graphql.side_effect = graphql
        projection, snapshot, _ = refresh.project(self.cfg, {"repos": [], "pulls": []}, inventory)
        self.assertEqual(projection["projects"], {"Tools": ["public-card"]})
        self.assertEqual(snapshot["own_scope"], "all_public")
        self.assertEqual({snapshot["repos"][i] for i in snapshot["scope"]["own"]}, {OWN_PUBLIC, extra})
        self.assertEqual([row[2] for row in snapshot["pulls"] if row[0] == 0], [2])
        refresh.check_projection(projection, snapshot, inventory[0])
        with self.assertRaises(ValueError):
            refresh.check_projection(projection, snapshot, {"public-card": "public-card"})
        self.assertNotIn(OWN_PRIVATE, json.dumps(snapshot))
        self.assertNotIn(UP_PRIVATE, json.dumps(snapshot))

    def test_unknown_visibility_rate_limit_and_inaccessible_are_fail_closed(self):
        original = self.last_outputs()
        for code in (403, 429):
            def broken(path, *args, **kwargs):
                if path == f"repos/{UP_PUBLIC}":
                    raise urllib.error.HTTPError("https://example.invalid/" + SECRET_TITLE, code, SECRET_TITLE, None, None)
                return fixture_api(path, *args, **kwargs)
            with self.subTest(code=code), mock.patch.object(github, "api_get", side_effect=broken):
                self.assertEqual(refresh.main([]), 1)
                self.assertEqual(self.last_outputs(), original)
        self.assertNotIn(SECRET_TITLE, self.log.getvalue())
        def unknown(path, *args, **kwargs):
            if path == f"repos/{UP_PUBLIC}":
                return {"private": None}, 200
            return fixture_api(path, *args, **kwargs)
        with mock.patch.object(github, "api_get", side_effect=unknown):
            self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)

    def test_definite_404_public_hit_repo_excluded_without_blocking_other_public_entries(self):
        gone = "public-hit/gone"
        self.cfg["contributions"].append(entry(gone, 123, "Unavailable public hit"))
        self.config.write_text(json.dumps(self.cfg))
        def missing(path, *args, **kwargs):
            if path.startswith("search/issues"):
                return search_reply(hit(UP_PUBLIC, 1), hit(gone, 123))
            if path == f"repos/{gone}":
                self.assertEqual(kwargs.get("tolerate"), (404,))
                return None, 404
            return fixture_api(path, *args, **kwargs)
        with mock.patch.object(github, "api_get", side_effect=missing) as calls:
            self.assertEqual(refresh.main([]), 0)
        cfg = json.loads(self.config.read_text())
        self.assertEqual(cfg["projects"], {"Tools": ["public-card"]})
        self.assertEqual([row["repo"] for row in cfg["contributions"]], [UP_PUBLIC])
        self.assertNotIn(gone, self.config.read_text() + self.dataset.read_text() + self.log.getvalue())
        for sentinel in (UP_PRIVATE, OWN_PRIVATE, SECRET_TITLE):
            self.assertFalse(any(sentinel in str(call) for call in calls.call_args_list))

    def test_definite_404_pr_is_excluded_but_other_public_pr_still_publishes(self):
        unavailable = entry(UP_PUBLIC, 567890, SECRET_TITLE)
        self.cfg["contributions"].append(unavailable)
        self.config.write_text(json.dumps(self.cfg))
        def missing(path, *args, **kwargs):
            if path.startswith("search/issues"):
                return search_reply(hit(UP_PUBLIC, 1), hit(UP_PUBLIC, 567890))
            if path == f"repos/{UP_PUBLIC}/pulls/567890":
                self.assertEqual(kwargs.get("tolerate"), (404,))
                return None, 404
            return fixture_api(path, *args, **kwargs)
        with mock.patch.object(github, "api_get", side_effect=missing):
            self.assertEqual(refresh.main([]), 0)
        self.assertEqual([row["pr_number"] for row in json.loads(self.config.read_text())["contributions"]], [1])
        for path in (self.config, self.dataset, self.index):
            self.assertNotIn(SECRET_TITLE, path.read_text())
            self.assertNotIn("567890", path.read_text())
        self.assertNotIn(SECRET_TITLE, self.log.getvalue())
        self.assertNotIn("567890", self.log.getvalue())

    def test_unindexed_registry_pr_id_never_sent_even_when_repo_is_public(self):
        self.cfg["contributions"].append(entry(UP_PUBLIC, 7654321, "Unindexed private note", role="coauthor"))
        self.config.write_text(json.dumps(self.cfg))
        self.assertEqual(refresh.main([]), 0)
        self.assertEqual([row["pr_number"] for row in json.loads(self.config.read_text())["contributions"]], [1])
        self.assertFalse(any("7654321" in str(call) for call in self.api.call_args_list + self.graphql.call_args_list))
        self.assertIn("including 1 curated coauthors", self.log.getvalue())
        self.assertNotIn("7654321", self.config.read_text() + self.dataset.read_text() + self.log.getvalue())

    def test_curated_coauthor_retained_from_independent_involvement_not_auto_attributed(self):
        self.cfg["contributions"].append(entry(UP_PUBLIC, 2, "Curated coauthor", role="coauthor"))
        self.config.write_text(json.dumps(self.cfg))
        def api(path, *args, **kwargs):
            if path.startswith("search/issues"):
                q = unquote(path)
                return search_reply(hit(UP_PUBLIC, 1), hit(UP_PUBLIC, 2, "other-account"), hit(UP_PUBLIC, 3, "other-account")) \
                    if "involves:" in q else search_reply(hit(UP_PUBLIC, 1))
            if path == f"repos/{UP_PUBLIC}/pulls/2":
                return {"merged": True, "number": 2, "merged_at": "2026-10-01T10:00:00Z",
                        "title": "Public coauthor title", "base": {"repo": {"private": False}}}, 200
            return fixture_api(path, *args, **kwargs)
        def gql(query, variables):
            if "pullRequest(number" in query:
                return {"repository": {"pullRequest": {"databaseId": 2, "number": 2, "state": "MERGED",
                          "mergedAt": "2026-10-01T10:00:00Z", "author": {"login": "other-account"},
                          "labels": {"totalCount": 0, "nodes": []}}}}
            return fixture_graphql(query, variables)
        with mock.patch.object(github, "api_get", side_effect=api) as calls, mock.patch.object(github, "graphql", side_effect=gql):
            self.assertEqual(refresh.main([]), 0)
        kept = json.loads(self.config.read_text())["contributions"]
        self.assertEqual([(row["pr_number"], row["role"]) for row in kept], [(1, "author"), (2, "coauthor")])
        self.assertFalse(any(f"repos/{UP_PUBLIC}/pulls/3" in str(call) for call in calls.call_args_list))

    def test_incomplete_or_rate_limited_public_search_stops_before_raw_registry_read(self):
        original = self.last_outputs()
        read = refresh.read_json
        reads = []
        def spy(path):
            reads.append(path)
            return read(path)
        for payload in ({"total_count": 100, "incomplete_results": True, "items": []},
                        {"total_count": 2, "incomplete_results": False, "items": [hit(UP_PUBLIC, 1)]}):
            def broken(path, *args, **kwargs):
                if path.startswith("search/issues"):
                    return payload, 200
                return fixture_api(path, *args, **kwargs)
            with mock.patch.object(github, "api_get", side_effect=broken), mock.patch.object(refresh, "read_json", side_effect=spy):
                self.assertEqual(refresh.main([]), 1)
            self.assertEqual(self.last_outputs(), original)
        self.assertNotIn(self.config, reads)

    def test_static_artifact_reference_refuses_even_escaped_and_preserves_outputs(self):
        original = self.last_outputs()
        (self.root / "i18n.js").write_text("PRIVATE-REPO-UNIQUE&#x2f;private")
        self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)
        self.assertFalse((self.root / ".build").exists())
        self.assertNotIn(UP_PRIVATE, self.log.getvalue())

    def test_private_description_in_static_artifact_alone_blocks_promotion(self):
        original = self.last_outputs()
        (self.root / "i18n.js").write_text(PRIVATE_DESCRIPTION)
        self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)
        self.assertNotIn(PRIVATE_DESCRIPTION, self.log.getvalue())

    def test_symlinked_build_destination_refuses_before_writing(self):
        original = self.last_outputs()
        (self.root / ".build").symlink_to(self.root / "elsewhere", target_is_directory=True)
        self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)

    def test_collect_error_and_star_feed_rate_limit_preserve_outputs(self):
        original = self.last_outputs()
        with mock.patch.object(github, "graphql", side_effect=RuntimeError(SECRET_TITLE)):
            self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)
        with mock.patch.object(stars_history, "build_history", side_effect=RuntimeError(SECRET_TITLE)):
            self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)
        self.assertNotIn(SECRET_TITLE, self.log.getvalue())

    def test_ci_rejects_unfiltered_tracked_registry(self):
        original = self.last_outputs()
        self.assertEqual(refresh.main(["--check"]), 1)
        self.assertEqual(self.last_outputs(), original)

    def test_after_cleanup_unknown_static_repo_refused_by_refresh_check_and_builder(self):
        self.assertEqual(refresh.main([]), 0)
        self.assertEqual(refresh.main(["--check"]), 0)
        proof = self.root / public_links.RECEIPT
        before_receipt = proof.read_bytes()
        build_pages.build_pages(self.root, self.root / ".build/profile")
        artifact_index = self.root / ".pages-dist/index.html"
        previous_artifact = artifact_index.read_bytes()
        # The old hidden row no longer exists in projects.json. An unrelated
        # unknown link outside the managed markers still has no positive proof.
        unknown = "UNINDEXED-REPO-SENTINEL/unknown"
        self.index.write_text(self.index.read_text() + f'<a href="https://github.com/{unknown}/pull/999999">link</a>')
        original = self.last_outputs()
        self.api.reset_mock()
        self.graphql.reset_mock()
        self.assertEqual(refresh.main([]), 1)
        self.assertEqual(self.last_outputs(), original)
        self.assertEqual(proof.read_bytes(), before_receipt)
        self.assertEqual(refresh.main(["--check"]), 1)
        with self.assertRaises(ValueError):
            build_pages.build_pages(self.root, self.root / ".build/profile")
        self.assertEqual(artifact_index.read_bytes(), previous_artifact)
        self.assertFalse(any(unknown.casefold() in str(call).casefold() for call in self.api.call_args_list + self.graphql.call_args_list))
        self.assertNotIn(unknown, self.log.getvalue())

    def test_after_cleanup_unknown_static_repo_with_explicit_port_is_refused(self):
        self.assertEqual(refresh.main([]), 0)
        build_pages.build_pages(self.root, self.root / ".build/profile")
        artifact_index = self.root / ".pages-dist/index.html"
        prior_artifact = artifact_index.read_bytes()
        prior_receipt = (self.root / public_links.RECEIPT).read_bytes()
        clean_index = self.index.read_text()
        for host in ("github.com:443", "github.com.:443", "www.github.com:443"):
            with self.subTest(host=host):
                self.index.write_text(clean_index + f'<a href="https://{host}/fictional-qa-unknown/repo/pull/87654321">link</a>')
                self.api.reset_mock()
                self.graphql.reset_mock()
                self.assertEqual(refresh.main([]), 1)
                self.assertEqual(refresh.main(["--check"]), 1)
                with self.assertRaises(ValueError):
                    build_pages.build_pages(self.root, self.root / ".build/profile")
                self.assertEqual(artifact_index.read_bytes(), prior_artifact)
                self.assertEqual((self.root / public_links.RECEIPT).read_bytes(), prior_receipt)
                self.assertFalse(any("fictional-qa-unknown" in str(c) for c in self.api.call_args_list + self.graphql.call_args_list))

    def test_public_repo_unmerged_or_unverified_pr_number_not_a_private_repo(self):
        self.index.write_text(self.index.read_text() + f'<a href="https://github.com/{UP_PUBLIC}/pull/999999">open PR</a>')
        self.assertEqual(refresh.main([]), 0)
        self.assertEqual(refresh.main(["--check"]), 0)
        build_pages.build_pages(self.root, self.root / ".build/profile")
        self.assertIn(f"{UP_PUBLIC}/pull/999999", (self.root / ".pages-dist/index.html").read_text())
        self.assertFalse(any("999999" in str(call) for call in self.api.call_args_list + self.graphql.call_args_list))
        receipt = json.loads((self.root / public_links.RECEIPT).read_text())
        self.assertIn(UP_PUBLIC.casefold(), receipt["repos"])
        self.assertNotIn("999999", json.dumps(receipt))

    def test_missing_public_proof_receipt_refuses_check_and_builder(self):
        self.assertEqual(refresh.main([]), 0)
        (self.root / public_links.RECEIPT).unlink()
        self.assertEqual(refresh.main(["--check"]), 1)
        with self.assertRaises(ValueError):
            build_pages.build_pages(self.root, self.root / ".build/profile")
        self.assertFalse((self.root / ".pages-dist").exists())

    def test_hourly_comparison_preserves_index_only_badge_changes(self):
        output = self.root / "actions-output"
        self.assertEqual(refresh.main(["--github-output", str(output)]), 0)
        self.index.write_text(self.index.read_text().replace(
            "</body>", f'<span data-contribution-repo="{UP_PUBLIC}">★ 2</span></body>'))
        baseline = self.index.read_text()
        output.write_text("")
        self.assertEqual(refresh.main(["--github-output", str(output)]), 0)
        self.assertEqual(output.read_text(), "timestamp_only=true\n")

        def changed_api(path, accept=None, **kwargs):
            data, status = fixture_api(path, accept=accept, **kwargs)
            if path == f"repos/{UP_PUBLIC}":
                data = {**data, "stargazers_count": 3}
            return data, status

        output.write_text("")
        with mock.patch.object(github, "api_get", side_effect=changed_api):
            self.assertEqual(refresh.main(["--github-output", str(output)]), 0)
        self.assertEqual(output.read_text(), "timestamp_only=false\n")
        self.assertIn("★ 3", self.index.read_text())
        self.assertNotEqual(baseline, self.index.read_text())

    def test_workflow_uses_staged_refresh_not_private_credentials(self):
        root = Path(__file__).resolve().parents[2]
        publish = (root / ".github/workflows/publish.yml").read_text()
        self.assertLess(publish.index("refresh_public_registry.py"), publish.index("Sync README to axisrow/axisrow"))
        self.assertLess(publish.index("refresh_public_registry.py"), publish.index("actions/upload-pages-artifact"))
        self.assertNotIn("REGISTRY_READ_TOKEN", publish)
        self.assertNotIn("REGISTRY_SOURCE_REPO", publish)
        self.assertIn("profile/projects.json", publish)
        ci = (root / ".github/workflows/ci.yml").read_text()
        self.assertIn("refresh_public_registry.py --check", ci)
