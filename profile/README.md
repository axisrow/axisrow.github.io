# profile

Profile data and generators for the canonical
[`axisrow/axisrow.github.io`](https://github.com/axisrow/axisrow.github.io)
repository. The README on [`github.com/axisrow`](https://github.com/axisrow)
and generated portfolio sections are built from this directory.

## How it works

```
profile/projects.json ──▶ profile/sync/generate.py ──▶ .build/profile/axisrow/README.md
                                   │
                                   └─────────────────▶ .build/profile/site/*.html
```

- Edit `profile/projects.json` (descriptions, cases, grouping and contributions)
  and commit to `main` only after the public-only gate passes.
- Root GitHub Actions workflows run checks on pull requests and publish from
  `main`, daily, or on manual dispatch.
- It mints a short-lived GitHub App installation token via [`pat`](https://github.com/etopro/plugin-marketplace/tree/main/plugins/pat)
  (CI mode — PEM from the `APP_PRIVATE_KEY` secret, **no Bitwarden in CI**),
  pulls live star counts, renders the Pages artifact, and cross-pushes only the
  generated README to `axisrow/axisrow` as `axisrow-ci[bot]`.
- Portfolio fragments are replaced only inside the stable
  `PROFILE:PROJECTS`, `PROFILE:STARS` and `PROFILE:CONTRIBUTIONS` marker blocks. The sync never patches
  the site's JavaScript or unrelated presentation markup.

## Edit content

Change `profile/projects.json`. Generated files live in `.build/` and
`.pages-dist/` (both gitignored). The Pages builder (`profile/sync/build_pages.py`)
owns `.pages-dist` as a canonical, derived output and only ever writes the known
allowlisted files; it performs no recursive deletion, and a `.pages-dist` holding
any unexpected entry fails the build closed.

To preview locally:

```bash
GH_TOKEN="$(gh auth token)" python3 profile/sync/generate.py
python3 profile/sync/build_pages.py
```

## Secrets (in `axisrow/axisrow.github.io` → Settings → Secrets)

- `APP_PRIVATE_KEY` — the `axisrow-ci` GitHub App private key (PEM). One-time,
  never expires; `pat` mints a fresh 1h token from it on every run.
- `PAT_APP_ID` — `4278593` (the App ID; not secret).

## Public counters and history

The daily publish runs `python3 profile/sync/refresh_public_registry.py` which stages the verified public source, PR dataset, star history, and generated outputs before promoting them.
It saves the current public counts in `projects.json` for subsequent offline
renders. Run `python3 profile/sync/generate.py --offline` to reproduce that
snapshot without contacting GitHub. The normal generator reads live counts
without changing tracked files.

- `stars_earned` sums current stars on all public repositories owned by the
  profile, including forks. `starred_projects` counts original public
  repositories with at least one star. The cards are a curated selection.
- If the public inventory cannot be read, the generator keeps the last
  complete snapshot, including the counts on the cards.
- The chart uses `data/stars-history.json`. It tracks recorded gains on
  original repositories and keeps them when a star is later removed.
  `star_history_initial_total` is the historical baseline for reconstruction.
  Changes to today's fork count never shift earlier points.
- `merged_upstream_prs` counts the verified entries in the contributions
  registry. `discover_contributions.py` adds new merged PRs from public
  repositories only (it sweeps closed PRs by the handle: the search index
  files some merged PRs as unmerged). Only entries that the PR dataset
  confirms as merged in a public repository are rendered and counted: any
  unverified, unmerged, or definitively 404/unconfirmed entry is excluded from the local public projection. A 404 is not labeled private. Unknown visibility, malformed API replies, transient errors and rate limits abort the refresh without publishing guessed data.

## Pull-request dataset

`data/pr-stats.json` is the public dataset behind the counter block in the
Open Source section (merged and closed-without-merge PRs by period, the label
triage and the hour histogram) and the merged-PR timeline in the stars card.
The daily publish runs
`python3 profile/sync/refresh_public_registry.py`, using the existing discovery and collector.

- The scope is fixed in code and public only: the portfolio cards (`projects`,
  every closed PR, any author) and the repositories of the merged upstream
  registry (PRs by the handle). A portfolio card that is not a public
  repository of the handle fails the run. A registered upstream merge counts
  only while GitHub still confirms it in a public repository. Uncertain API results stop the staged refresh rather than publishing an unverified registry.
  Upstream rows carry the slug written in the registry, not GitHub's current
  name, so a renamed or transferred repository stays matched to its entries.
- A PR is merged exactly when GitHub reports `merged_at`. A closed PR without
  it is kept apart and never counted as accepted. Every run rebuilds the whole
  file, so a repeated run cannot count a PR twice.
- The timeline has one value per calendar day in Asia/Shanghai (UTC+8), from
  the first merge to the snapshot day; a day without merges is a zero. Night is
  the fixed interval 02:00–08:00 there, a reporting convention and not a record
  of sleep. Repeated rows and rows outside the scope count nowhere, and the log
  gets only their number.
- Upstream merges are the committed registry, the same set as the hero
  counter. A merged PR the registry does not hold yet is reported on stderr
  and waits for the next discovery sweep.
- Only official GitHub labels triage a PR (`LABEL_TYPES`). A PR without a
  usable label is "undefined", and the reason is kept and shown.
- On any API failure the committed snapshot stays and the page keeps showing
  it under its own date. A missing or unreadable file renders as unknown.
- No sync log names what is not confirmed. A refusal raised by the sync itself
  (`github.SyncRefused`) is quoted in the log — its message is written in this
  package, safe by construction and says what to do; an invalid registry is
  rejected by entry position. Any other failure is reported by exception type
  and HTTP status only (`github.describe`), and an uncaught error ends the
  script with one sanitized line instead of a traceback.

### Public-only registry boundary

`profile/projects.json` must itself be public-only, not just its rendered
artifact. The refresh first builds an independent public inventory from the fixed public account, the public user repository list, and paginated public author/involvement/review PR searches. It then intersects the existing registry locally; no registry-derived repo or PR identifier is sent to GitHub. All later API requests use independently returned public values. It retains only confirmed public merges and removes unverified cards and associated metadata. It builds the fresh PR dataset and derived pages in a
temporary staging directory (no raw registry copy), checks hidden identities
against all public outputs and the existing Pages allowlist, and only then
promotes the public projection. Transient API failures, malformed or incomplete search pages, and uncertain visibility stop the refresh; definite 404 or identities absent from the public inventory are unconfirmed and excluded. An unindexed coauthor or renamed historical entry may be lost from the public projection; public involvement is not itself credited as authorship. The report names only aggregate excluded counts. Existing source history is not rewritten or archived. No extra
repository, token or permission is required.

Before the first merge, the owner runs the same refresh on the current branch
and commits only the verified public outputs. CI refuses an unfiltered
tracked registry with `--check`; this source patch alone does not sanitize
the existing data. The historical star series baseline is not rewritten;
future star enumeration explicitly excludes private repositories.

### Positive repository link verification

The refresh also checks each literal standard GitHub repository/PR path in
the composed index, static Pages allowlist, generated README and public
metadata. The public account inventory, public PR search responses and fresh
public dataset are the only possible sources of outward repository
identities. Unknown static repositories abort without sending their names
to GitHub. Independently known public repositories are reused, and a
public search hit not already confirmed by the fresh inventory/dataset
must pass a live repository visibility check. Any PR link in a verified
public repository is permitted for this **privacy** boundary, regardless
of merge/open/nonexistent status; this is not PR existence/link-health
validation, and no PR enumeration or per-link PR request is performed.
Query and fragment values are not interpreted as repo paths.

The generated `profile/data/public-links.json` contains only verified public
repository identities actually linked and is checked offline by both
`--check` and the Pages builder. The publish refresh revalidates live before
rewriting this receipt; the offline receipt alone does not establish that
visibility has not changed today. An independently undiscovered external
repository fails closed rather than being fetched from a static href.
The first release requires a successful authorized refresh to generate
the receipt before CI/build can publish.
