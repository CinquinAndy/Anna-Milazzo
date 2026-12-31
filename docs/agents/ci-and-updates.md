# The gate, and what merges itself

Two things live together here: a continuous integration workflow that runs the same checks
`bun run validate` runs locally, and a Renovate configuration that lets some dependency
updates merge themselves once that workflow is green. The second is only safe because of
the first, so read them in that order.

## What runs on every pull request

`.github/workflows/ci.yml`, four jobs, ordered by how quickly they tell you something is
wrong.

**check** is the linter, the types and the unit tests. No database, no browser, under a
minute. Note that `bun run lint` is `biome ci`, which enables rules `biome check` does not:
running the convenient command by hand is how four errors accumulated before this existed.

**verify** is the real thing. A Postgres container, the migrations, the seed, a production
build, and the end-to-end suite against it.

**image** builds what Coolify will build. `verify` runs the project with the bun and the
Node of the runner; production is the Dockerfile, on the Node named in it, started by its
own `CMD`. So this job builds the image with every variable passed as a build argument and
the database reachable from the build, starts it, waits for Docker to call it healthy, and
then runs `scripts/prod-smoke.mjs` against the container: the pages, the CMS, the editor,
the share card and the health route. It is the only job a bump of `node:` or `oven/bun:`
in the Dockerfile actually runs through.

**render** answers the question the other three cannot: *did the page change?* It builds the
pull request, fingerprints what the browser computes for every element, checks out the
merge base, reinstalls, builds that, fingerprints it too, and compares. Both sides are
measured with one browser, the head's Playwright, installed once in its own directory. See
below.

### What CI does not have, on purpose

No `S3_*`. Without those four values `src/lib/storage.ts` skips the bucket and Payload
writes uploads to local disk, so a pull request never puts Anna's fixtures into the real
bucket. `src/tests/storage.test.ts` fails if that ever becomes unconditional again.

The Turnstile pair in the workflow is Cloudflare's published always-passes test key. It is
not a secret, and it is what makes the contact form's success path deterministic without
holding a real key in a public repository.

`SEED_OVERWRITE_LIVE_CONTENT=yes` appears only in CI. The seed refuses everywhere else,
because the database this repository is normally pointed at is the live one.

## The render comparison

`scripts/render-fingerprint.mjs` walks every element on six routes at nine viewports and
hashes its box and its full computed style, as two hashes rather than one, so a reported
difference says whether the box moved, a property changed, or both. `render-diff.mjs`
compares two of those files and counts each kind.

It is stronger than a screenshot, because it sees what does not paint: `overflow: clip`
against `hidden`, `container-type`, `z-index`, `overscroll-behavior`, every value that
decides what happens tomorrow rather than what is on screen today.

Four things had to be true before it was worth anything, and each cost a round to find:

- **It must not hang.** The first version waited for every image to load, and an image
  below the fold that is lazily loaded never fires either event, so a run took twenty
  minutes instead of two and a half. The wait is raced against a timer now.
- **It must be anchored on the page, not the framework.** Walking from `body` counted the
  scripts, meta tags, route announcer and `<div hidden>` streaming markers Next injects in
  an order and a number that vary between runs, which renumbered every sibling and reported
  the whole page as changed. The walk starts at `header`, `main` and `footer`.
- **It must record only values the renderer reports consistently.** Chromium's reported
  *used* value for a margin specified `auto` depends on the page's load history: the hero's
  `.shell` reads either `0px` or `208px` for identical geometry. The four margin longhands
  are no longer recorded, which loses nothing, because a margin that really changes moves
  the box and the box is on the same row.
- **It must measure only boxes this site draws.** Cloudflare replaces the Turnstile mount
  point's contents and sizes it whenever the widget lands, so the walk stops at
  `[data-turnstile]`. The `.check-slot` above it is still recorded, and that is the element
  reserving the height.

**What "reproducible" turned out to mean, because getting this wrong cost a day.** Two runs
of the *same* build producing identical files is not the property that matters and was
never in doubt. CI builds the two sides separately, and across two builds the gate reported
`Changed 1` on one run of a branch and `Changed 5` on the next, with the two hashes for one
element swapping sides between them. A claim of reproducibility is only worth anything if
it was measured the way the gate is actually used. The last two rules above came out of
that; `.scratch/render-gate/issues/01` carries the measurements.

It is also proved to catch something: changing `--border-brutal` from 4px to 5px moves
every row, because every element inherits the token.

The comparison fails the run only for `renovate[bot]`. A person changing the design on
purpose gets the report without the red cross.

## Turning Renovate on

Two steps, both on GitHub, both yours:

1. Install the Renovate app on the repository, at <https://github.com/apps/renovate>. It is
   free for public repositories, and `renovate.json` is already here, so nothing else is
   needed. Renovate opens a "Configure Renovate" pull request first; merging it is what
   starts everything.
2. **Protect `main` and mark the checks required**, in Settings, Branches. Require
   `Lint, types, unit tests`, `Build and end-to-end`, `The image starts and answers` and
   `Did the page change`. Without this, GitHub's auto-merge merges as soon as it is asked
   rather than when the checks pass, and the whole arrangement is decoration. A job that
   is not on that list does not hold anything back, however red it is.

## What merges itself, and what does not

Decided in ADR-0012: everything below a major, once the checks are green, after a one
day wait.

| | |
|---|---|
| Merges itself | Every patch and every minor, runtime and toolchain alike: biome, vitest, playwright, typescript, the type packages, `next`, `react`, the Payload group, `bun`. |
| Merges itself | The weekly lockfile refresh, all Monday and outside the pull request limits. |
| Waits for you | Every major, labelled `major`. It is opened as a pull request, so the checks say whether it breaks before you read anything, and it never merges by itself. |
| Waits for you | A 0.x minor, labelled `needs a read`: it is a breaking change by that ecosystem's convention. Today that is `sharp`. |
| Waits for you | A replacement, labelled `needs a read`: Renovate proposing another package in place of one that was renamed or abandoned. It is not a patch or a minor of anything. |
| Never touched | `engines`. `engines.node` is a floor; the pin strategy once rewrote it to an exact Node the project does not run. |

An open pull request that never merges holds a place until somebody reads it, so there are
two limits. Everything shares ten places (`prConcurrentLimit`), and a major is only opened
while fewer than five pull requests are open (the same option, on the rule for majors).
Majors can therefore never hold more than five of the ten, and the ones not opened yet stay
on the dashboard with a box to open them anyway. With a single limit of five, two majors
nobody had read and two other waiting pull requests once left one place for everything
that merges by itself.

The one day wait is Renovate's, and it only knows the age of a release it proposes by
version. The weekly lockfile refresh has no release date to hold: `bunfig.toml` applies the
same wait there, in bun, indirect packages included. A new build of a base image under the
same tag does wait one day, counted from the last push of the tag on Docker Hub. Renovate loses
that date when it is about to merge: `timestamp-optional` on that rule keeps its own check,
`renovate/stability-days`, from staying pending for ever. That check is not one GitHub requires,
so an update whose check is still pending can merge all the same once the required ones are green.

`next`, `@next/env` and `@next/swc-*` are exempt in `bunfig.toml`, because bun would refuse a
security fix of Next on its first day. For another package in that case, add its name to
`minimumReleaseAgeExcludes`, run `bun install`, take the name out again and commit `bun.lock`.

Security advisories ignore the schedule and the one day wait, and open immediately.
Renovate hears about them from the public OSV database (`osvVulnerabilityAlerts`), and from
GitHub's Dependabot alerts as well if those are switched on in the repository settings. The
table above still applies to them: a patch or a minor that fixes an advisory merges itself as
soon as the checks are green, a 0.x minor waits to be read, and a major opens whatever the
number of pull requests already open but does not merge itself. A security pull request is never grouped, so one for
`payload` alone does not build: tick the `payload` group on the dashboard instead.

Actions in the workflows are named by commit, with the version in a comment beside it.
Renovate keeps the two in step (`helpers:pinGitHubActionDigests`), and
`src/tests/toolchain.test.ts` fails if one is named by a tag or a branch again.

`bun` and `oven/bun` are one group, because `package.json` and the Dockerfile name the same
bun and `src/tests/toolchain.test.ts` fails if they differ.

The dependency dashboard is an issue in the repository listing everything waiting, whether
it has a pull request open or not.

## When Renovate goes quiet

The hosted app answers an invalid `renovate.json` by opening an issue titled "Action
Required: Fix Renovate Configuration" and creating nothing, so a repository can go weeks
with no update and no failing check. CI runs `renovate-config-validator --strict` in the
`check` job for that reason. If the dependency dashboard has not moved in a week, look for
that issue first.

## What Coolify does with a container that does not answer

The image has a `HEALTHCHECK`: every fifteen seconds Docker asks the server for
`/api/health` on its own port, with `node`, because the image has neither `curl` nor
`wget`. The route answers `{"status":"ok"}` from the running process and touches nothing
else, not Payload and not the database.

During a deployment Coolify starts the new container beside the old one and reads that
verdict. Healthy, and it switches. Unhealthy, or still not healthy when the time the
`HEALTHCHECK` allows has run out, and it removes the new container and the old one keeps
serving. So a bump that passes every check and still produces a server that does not start
stops there instead of taking the site down.

Two things that are settings in Coolify and not in this repository:

- The health check of the dashboard must stay **off**. Switched on, it replaces the one of
  the Dockerfile with a `curl` or `wget` run inside the container, which this image does
  not have, and every deployment would fail.
- The verdict is about the process. A server that starts and whose pages fail is healthy;
  that is what the checks before the merge and the look at the live site are for.

## The live site

`.github/workflows/prod-smoke.yml` runs `scripts/prod-smoke.mjs` every six hours and on demand
from the Actions tab: the pages, the CMS, the editor and the share card. It is read-only. It
is the only thing that sees the real database and domain, so it is what notices a bump that
passed everything before the merge and still broke the live site.

## When a bot's pull request goes red

Read which job failed.

`check` or `verify`: the update broke something a test already covers. The failing test
names it.

`render`: the update changed the page. The job summary says how many elements moved and on
which routes, and the two fingerprints are attached as an artifact. Download both and diff
them to see exactly which properties changed. A dependency that changes the render is not
automatically wrong, but it is never something to merge without looking.

## Proved, not assumed

The render comparison ran green on its own pull request before anyone relied on it, and
the first real CI run found a test that had silently depended on the bucket being
configured. Both are in the history.
