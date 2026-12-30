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
  and commit to `main`.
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

The daily publish runs `python3 profile/sync/generate.py --update-snapshot`.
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
  other entry stays in `projects.json` and reaches the page, the README and
  the logs as a count, never with its repository, number or title. Mark an entry
  with `link_unavailable` if its public URL disappears so the registry
  retains the contribution without rendering a broken link.

## Pull-request dataset

`data/pr-stats.json` is the public dataset behind the counter block in the
Open Source section: merged and closed-without-merge PRs by period, the label
triage and the hour histogram. The daily publish runs
`python3 profile/sync/pr_stats.py` right after `discover_contributions.py`.

- The scope is fixed in code and public only: the portfolio cards (`projects`,
  every closed PR, any author) and the repositories of the merged upstream
  registry (PRs by the handle). A portfolio card that is not a public
  repository of the handle fails the run. A registered upstream merge counts
  only while GitHub still confirms it in a public repository; what cannot be
  confirmed is left out of the file and shown as a number, never by name.
  Upstream rows carry the slug written in the registry, not GitHub's current
  name, so a renamed or transferred repository stays matched to its entries.
- A PR is merged exactly when GitHub reports `merged_at`. A closed PR without
  it is kept apart and never counted as accepted. Every run rebuilds the whole
  file, so a repeated run cannot count a PR twice.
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

### Known blocker: the raw registry is still published

`profile/projects.json` is the registry itself and lives in this public
repository. It keeps every entry ever registered — including the ones GitHub
no longer confirms in a public repository — with repository, number and
title. The sync never renders those and they never reach the Pages artifact,
but the daily publish commits and pushes `projects.json` to `main` again
whenever a generated file changes, so each such commit republishes the raw
registry. Removing or anonymising those entries, and the copies already in
git history, is an owner decision; until it is taken, a public-only sign-off
of the repository itself stays blocked.
