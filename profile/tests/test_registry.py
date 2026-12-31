from __future__ import annotations

import contextlib
import io
import json
import re
import sys
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

PROJECT_ROOT = Path(__file__).resolve().parents[2]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from profile.sync import pr_stats  # noqa: E402
from profile.sync.generate import confirmed_entries, contributions_registry, load_pr_stats, make_env  # noqa: E402

import jinja2  # noqa: E402

TEMPLATES = PROJECT_ROOT / "profile" / "sync" / "templates"


def _load_cfg() -> dict:
    return json.loads((PROJECT_ROOT / "profile" / "projects.json").read_text())


def _confirmed_cfg() -> dict:
    """The committed configuration plus the dataset view that says which
    registry entries GitHub confirms in a public repository."""
    cfg = _load_cfg()
    cfg["pr_stats"] = load_pr_stats()
    return cfg


def _registry(cfg: dict | None = None) -> dict:
    return contributions_registry(_confirmed_cfg() if cfg is None else cfg)


def _index_html() -> str:
    return (PROJECT_ROOT / "index.html").read_text()


def _marker_block(html: str, name: str) -> str:
    """The generated content between the marker lines (what replace_marker
    swaps out), excluding the marker comments themselves."""
    start = html.index(f"<!-- PROFILE:{name}:START -->")
    start = html.index("\n", start) + 1
    end = html.index(f"<!-- PROFILE:{name}:END -->")
    return html[start:end]


def _render(template: str, cfg: dict) -> str:
    env = make_env(TEMPLATES, autoescape=template.endswith(".html.j2"))
    env.filters["no_period"] = lambda s: s[:-1] if s.endswith(".") else s
    return env.get_template(template).render(**cfg)


class ContributionsRegistryTests(unittest.TestCase):
    """The merged-PR registry is the single source of truth for the
    merged_upstream_prs counter: the site renders the same confirmed set the
    counter is derived from, so they can never disagree."""

    def test_registry_keys_are_unique(self) -> None:
        cfg = _load_cfg()
        keys = [(c["repo"], c["pr_number"]) for c in cfg["contributions"]]
        self.assertEqual(len(keys), len(set(keys)), "registry keys must be unique repo+pr_number")

    def test_counter_counts_what_github_confirms_in_a_public_repository(self) -> None:
        cfg = _confirmed_cfg()
        # The hand-maintained counter must not exist in projects.json —
        # generate.py derives it from the registry at render time.
        self.assertNotIn("merged_upstream_prs", cfg["stats"])
        registry = _registry(cfg)
        self.assertGreater(registry["merged_count"], 0)
        registered = sum(1 for c in cfg["contributions"] if c["merged"])
        self.assertEqual(registry["merged_count"] + registry["hidden_count"], registered)
        self.assertEqual(registry["merged_count"], len(confirmed_entries(cfg["pr_stats"])))

    def test_roles_are_validated(self) -> None:
        cfg = _load_cfg()
        for entry in cfg["contributions"]:
            self.assertIn(entry["role"], ("author", "coauthor"))

    def test_merged_entries_carry_a_merge_date(self) -> None:
        cfg = _load_cfg()
        for entry in cfg["contributions"]:
            if entry.get("merged"):
                self.assertRegex(str(entry["merged_at"]), r"^\d{4}-\d{2}-\d{2}$")

    def test_registry_groups_by_repository_with_newest_pr_first(self) -> None:
        html = _marker_block(_index_html(), "CONTRIBUTIONS")
        groups = _registry()["groups"]
        panels = re.findall(r'<details class="proof-repo">(.*?)</details>', html, re.S)
        self.assertEqual(len(panels), len(groups))
        for panel, (repo, entries) in zip(panels, groups.items()):
            self.assertIn(f"<summary><span>{repo}</span>", panel)
            dates = re.findall(r'class="proof-all-date">(\d{4}-\d{2}-\d{2})<', panel)
            self.assertEqual(len(dates), len(entries))
            self.assertEqual(dates, sorted(dates, reverse=True))
            self.assertIn(f'class="proof-count">{len(entries)}</span>', panel)

    def test_featured_is_a_subset_of_confirmed_merges(self) -> None:
        # A proof row is hand-maintained public markup: it may only point at an
        # entry GitHub confirms in a public repository.
        cfg = _confirmed_cfg()
        registry = _registry(cfg)
        for entry in cfg["contributions"]:
            if entry.get("merged") and entry.get("featured"):
                self.assertIn(entry["pr_number"], [m["pr_number"] for m in registry["merged"]], entry["repo"])
        for entry in registry["featured"]:
            self.assertTrue(entry["merged"])
            self.assertIn(entry["pr_number"], [m["pr_number"] for m in registry["merged"]])

    def test_duplicate_keys_raise(self) -> None:
        cfg = _load_cfg()
        cfg["contributions"].append(dict(cfg["contributions"][0]))
        with self.assertRaisesRegex(ValueError, "duplicate contribution key"):
            contributions_registry(cfg)

    def test_committed_registry_block_is_reproducible_by_the_generator(self) -> None:
        """Everything between the PROFILE:CONTRIBUTIONS markers must match the
        template render from projects.json — a hand-edited block would be
        silently overwritten on the next daily sync."""
        cfg = _confirmed_cfg()
        registry = _registry(cfg)
        cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=registry["merged_count"])
        cfg["contributions_registry"] = registry
        rendered = _render("contributions.html.j2", cfg)
        # replace_marker rstrips the fragment, so only the END marker's own
        # indentation differs from the raw render.
        self.assertEqual(_marker_block(_index_html(), "CONTRIBUTIONS").rstrip(), rendered.rstrip())

    def test_rendered_registry_size_matches_the_counter(self) -> None:
        """The count the user can open (list items inside the disclosure) must
        equal the counter the page displays — same set, checked dynamically so
        no number is pinned in the test."""
        html = _marker_block(_index_html(), "CONTRIBUTIONS")
        match = re.search(r'"count":"(\d+)"', html)
        assert match is not None
        rendered_count = int(match.group(1))
        self.assertEqual(rendered_count, html.count("<li>"))
        self.assertEqual(rendered_count, _registry()["merged_count"])

    def test_featured_rows_in_index_match_the_registry(self) -> None:
        """The featured proof rows must correspond 1:1 to featured
        registry entries (repo + number), so the sample and the registry can
        never drift apart."""
        html = _index_html()
        registry = _registry()
        for entry in registry["featured"]:
            self.assertRegex(html, rf'github\.com/{re.escape(entry["repo"])}/pull/{entry["pr_number"]}')
        # and conversely: every featured registry URL appears exactly once
        # outside the registry block itself.
        outside = html.replace(_marker_block(html, "CONTRIBUTIONS"), "")
        for entry in registry["featured"]:
            url = f"https://github.com/{entry['repo']}/pull/{entry['pr_number']}"
            self.assertEqual(outside.count(url), 1)

    def test_unconfirmed_entry_is_hidden_and_only_counted(self) -> None:
        """Synthetic regression. An entry GitHub does not confirm in a public
        repository — unknown, invisible, or flagged because its public URL is
        gone — never reaches the page or the README with its name, number or
        title. It is a count."""

        def entry(repo: str, number: int, **extra) -> dict:
            return {"repo": repo, "pr_number": number, "title": f"title {repo} #{number}", "merged": True,
                    "merged_at": "2026-10-01", "role": "author", "featured": False, **extra}

        hidden_entries = [entry("acme/gone", 2, link_unavailable=True),   # flagged: public URL disappeared
                          entry("acme/unknown", 7),                       # repository not found
                          entry("acme/invisible", 9),                     # repository not public
                          entry("acme/invisible", 11, featured=True)]     # …and wrongly made a proof row
        cfg = {"handle": "axisrow", "tagline": "t", "projects": {}, "descriptions": {}, "tech_stack": [],
               "stats": {}, "stars": {},
               "contributions": [entry("acme/public", 1, featured=True), *hidden_entries]}
        snapshot = {"schema": 1, "generated_at": "2026-12-30T12:00:00Z", "handle": "axisrow", "timezone": "Asia/Shanghai",
                    "repos": ["acme/public"], "scope": {"own": [], "upstream": [0]}, "labels": [],
                    "repo_labels": {}, "not_counted": len(hidden_entries),
                    "pulls": [[1, 0, 1, "axisrow", "2026-10-01T10:00:00Z", "m", []]]}
        cfg["pr_stats"] = pr_stats.summarize(snapshot)
        self.assertEqual(confirmed_entries(cfg["pr_stats"]), {("acme/public", 1)})

        stderr = io.StringIO()
        with contextlib.redirect_stderr(stderr):
            registry = contributions_registry(cfg)
        self.assertIn("featured proof rows point at entries GitHub does not confirm", stderr.getvalue())
        self.assertEqual((registry["merged_count"], registry["hidden_count"]), (1, 4))
        self.assertEqual([f["pr_number"] for f in registry["featured"]], [1])  # the proof row of #11 is not repeated
        cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=registry["merged_count"])
        cfg["contributions_registry"] = registry
        html = _render("contributions.html.j2", cfg)
        readme = _render("README.md.j2", cfg)
        self.assertIn("https://github.com/acme/public/pull/1", html)
        self.assertIn('data-i18n-vars=\'{"n":"4"}\'', html)  # the aggregate count is shown
        self.assertIn('data-i18n-vars=\'{"count":"1"}\'', html)  # and the counter is the confirmed count
        for output in (html, readme):
            for hidden in hidden_entries:
                self.assertNotIn(f'{hidden["repo"]}/pull/{hidden["pr_number"]}', output)
                self.assertNotIn(hidden["title"], output)
            for repo in ("acme/gone", "acme/unknown", "acme/invisible"):  # repositories without a confirmed entry
                self.assertNotIn(repo, output)
        self.assertIn("1 merged upstream PRs", readme)

    def test_nothing_is_confirmed_without_the_dataset(self) -> None:
        # Fail closed: with no dataset there is no public confirmation, so the
        # list stays empty and every registered entry is only counted.
        cfg = _load_cfg()
        cfg["pr_stats"] = None
        registry = contributions_registry(cfg)
        registered = sum(1 for c in cfg["contributions"] if c["merged"])
        self.assertEqual((registry["merged_count"], registry["hidden_count"]), (0, registered))
        cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=0)
        cfg["contributions_registry"] = registry
        html = _render("contributions.html.j2", cfg)
        self.assertIn(f'data-i18n-vars=\'{{"n":"{registered}"}}\'', html)
        for entry in cfg["contributions"]:
            self.assertNotIn(f'{entry["repo"]}/pull/{entry["pr_number"]}', html)

    def test_generated_public_files_carry_no_unconfirmed_entry(self) -> None:
        """Committed data: every entry GitHub does not confirm in a public
        repository is absent — name, number, link, title — from each generated
        public file: the page, the profile README and the PR dataset."""
        cfg = _confirmed_cfg()
        registry = _registry(cfg)
        confirmed = confirmed_entries(cfg["pr_stats"])
        hidden = [e for e in cfg["contributions"] if e.get("merged") and (e["repo"], e["pr_number"]) not in confirmed]
        # No requirement on ``hidden`` being non-empty: a clean registry is the
        # goal. The branch with hidden entries is covered on synthetic data by
        # test_unconfirmed_entry_is_hidden_and_only_counted.
        shown_titles = {e["title"] for e in cfg["contributions"] if (e["repo"], e["pr_number"]) in confirmed}
        readme = _render("README.md.j2", dict(cfg, contributions_registry=registry, stars=cfg["stats"]["project_stars"]))
        outputs = {
            "index.html": _index_html(),
            "README.md": readme,
            "pr-stats.json": (PROJECT_ROOT / "profile" / "data" / "pr-stats.json").read_text(),
        }
        # One scanner for everything that ships, with the same canonical reading
        # of markup as the Pages boundary test.
        from profile.tests.test_public_only import artifact_leaks

        needles = [f'{entry["repo"]}/pull/{entry["pr_number"]}' for entry in hidden]
        needles += [entry["title"] for entry in hidden if entry["title"] not in shown_titles]
        needles += sorted({entry["repo"] for entry in hidden} - set(registry["groups"]))
        with TemporaryDirectory() as tmp:
            for name, text in outputs.items():
                (Path(tmp) / name).write_text(text)
            # On real data neither the identifier nor the text may be printed:
            # a failure names the file alone.
            self.assertEqual(artifact_leaks(Path(tmp), needles), [])
        self.assertEqual(registry["hidden_count"], len(hidden))

    def test_an_entry_added_after_the_snapshot_is_counted_not_rendered(self) -> None:
        """A hand-added co-author entry, or one discovery added after a failed
        refresh, is newer than the snapshot. It is hidden and counted, and the
        page stays consistent instead of failing the daily publish."""
        before = _registry()["hidden_count"]
        cfg = _confirmed_cfg()
        cfg["contributions"].append({"repo": "acme/coauthored", "pr_number": 1, "title": "synthetic co-author entry",
                                     "merged": True, "merged_at": "2026-01-01", "role": "coauthor", "featured": False})
        registry = _registry(cfg)
        assert cfg["pr_stats"] is not None
        self.assertEqual(registry["merged_count"], cfg["pr_stats"]["upstream"]["merged"])
        self.assertEqual(registry["hidden_count"], before + 1)
        cfg["stats"] = dict(cfg["stats"], merged_upstream_prs=registry["merged_count"])
        cfg["contributions_registry"] = registry
        page = _render("contributions.html.j2", cfg)
        self.assertEqual(page.count("<li>"), registry["merged_count"])
        self.assertNotIn("synthetic co-author entry", page)
        self.assertNotIn("acme/coauthored", page)
        self.assertIn(f'"n":"{registry["hidden_count"]}"', page)

    def test_counter_block_and_registry_list_tell_the_same_story(self) -> None:
        """The counter block is rendered from profile/data/pr-stats.json: its
        upstream merged count is the confirmed registry, the label categories
        add up to the merged total, and every listed upstream PR carries its
        triage."""
        from profile.sync.pr_stats import CATEGORIES

        view = load_pr_stats()
        assert view is not None, "the committed dataset must be readable"
        html = _marker_block(_index_html(), "CONTRIBUTIONS")
        block = html[: html.index('<details class="proof-all')]
        registry = _registry()
        self.assertEqual(view["upstream"]["merged"], registry["merged_count"])
        registered = sum(1 for c in _load_cfg()["contributions"] if c["merged"])
        if registered == view["upstream"]["merged"] + view["not_counted"]:
            # The registry has not changed since the snapshot: what is hidden is
            # exactly what GitHub did not confirm then.
            self.assertEqual(registry["hidden_count"], view["not_counted"])
        # Otherwise the registry moved on after the snapshot was taken (discovery
        # ran after a failed refresh, or an entry was added by hand). The page is
        # still consistent — only the confirmed entries are rendered and the rest
        # is a count — so nothing stricter can be demanded of it.
        self.assertEqual(sum(view["all"]["triage"].values()), view["all"]["merged"])
        self.assertEqual(set(view["all"]["triage"]), set(CATEGORIES))
        self.assertIn(f'<strong>{view["all"]["merged"]}</strong>', block)
        self.assertIn(f'data-i18n-vars=\'{{"time":"{view["generated_time"]}"}}\'', block)  # the exact snapshot time is shown
        if registry["hidden_count"]:
            self.assertIn(f'data-i18n-vars=\'{{"n":"{registry["hidden_count"]}"}}\'', block)  # and what was left out
        for category in CATEGORIES:  # one header cell per category in the triage table
            self.assertEqual(block.count(f'data-i18n="pr.cat.{category}"'), 1, category)
        self.assertEqual(block.count("<li>"), 0)  # the list-size checks above count <li> across this block
        self.assertEqual(len(re.findall(r'<th scope="row">\d\d:00', block)), 24)
        self.assertEqual(block.count('class="pr-night-tag"'), 6)  # 02:00–08:00, end exclusive
        history = view["history"]
        self.assertEqual((sum(history["totals"]), history["day"] + history["night"], sum(history["upstream"])),
                         (view["all"]["merged"], view["all"]["merged"], view["upstream"]["merged"]))
        self.assertEqual(history["night"], view["hours"]["night"])
        badges = re.findall(r'data-i18n="pr\.cat\.([a-z]+)"', html)
        self.assertEqual(len(badges), len(CATEGORIES) + view["upstream"]["merged"])


if __name__ == "__main__":
    unittest.main()
