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
  registry. `discover_contributions.py` adds new merged PRs. Mark an entry
  with `link_unavailable` if its public URL disappears so the registry
  retains the contribution without rendering a broken link.
