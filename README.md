# railway

How Sherwood's personal projects configure Railway, plus a reusable GitHub check that fails a repo when its config drifts.

Railway hosts only what Vercel can't: APIs, MCP servers, Postgres, workers and other long-running processes. Frontends go on Vercel.

## The standard

One Railway project per slug (same name as the GitHub repo), a single `production` environment in us-west2, one replica, and services named by role (`api`, `worker`, `scheduler`, `postgres`). Services deploy from `main` with Wait for CI.

Settings live in the repo as config-as-code (`railway.json`, or `railway.toml`; the check reads both), not in the dashboard:

| Rule | Standard |
| --- | --- |
| `config-present` | The repo has a `railway.json` or `railway.toml`. |
| `builder` | `build.builder` is `DOCKERFILE`: the repo's own Dockerfile builds, not Railpack, so the pinned image is what runs. |
| `dockerfile-exists` | `build.dockerfilePath` (default `Dockerfile`) points at a real file. |
| `healthcheck-path` | `deploy.healthcheckPath` is `/health`. |
| `restart-policy` | `deploy.restartPolicyType` is set explicitly: `ON_FAILURE` (with `restartPolicyMaxRetries`) or `ALWAYS`. |
| `dockerfile-pinned` | Every `FROM` in every Dockerfile is pinned by digest (`tag@sha256:...`), with an explicit version tag. |

Not enforced, but the template follows it: Bun base image (`oven/bun`, explicit version, `-slim`), run as the `bun` user, `PORT=8080`, `watchPatterns` for services that share a repo (so a change to one doesn't rebuild the others).

Start from `templates/railway.json` and `templates/Dockerfile`.

### Where this came from

It is what the working services already do. Across the 40-odd Railway-backed repos: every one that builds from a Dockerfile uses the DOCKERFILE builder; almost all healthcheck `/health` and set a restart policy; almost all pin base images by digest. The check turns that majority into a rule.

## Use the check

Add `.github/workflows/railway.yml` to a repo that deploys to Railway:

```yaml
name: Railway
on:
  pull_request:
  push:
    branches: [main]
jobs:
  railway:
    permissions: { contents: read }
    uses: shcallaway/railway/.github/workflows/check.yml@<full commit sha of the v1 tag> # v1
```

The job finds every `railway.json`/`railway.toml` and `Dockerfile*` (up to four folders deep, skipping `node_modules`) and fails with a diff:

```
FAIL: 1 difference(s) from the standard:

  railway.toml  [restart-policy]
    - expected: deploy.restartPolicyType = one of ALWAYS | ON_FAILURE
    + found:    deploy.restartPolicyType = (not set)
```

Run it locally: `bun src/check.ts --root /path/to/repo`.

### Deliberate deviations

Some services can't follow a rule (a worker with no HTTP port, a third-party image with its own health path). Record it in `railway-standard.json` at the repo root; the reason is required and is printed on every run:

```json
{
  "exceptions": [
    { "rule": "healthcheck-path", "path": "railway.json", "reason": "Serves /healthz; renaming is a behavior change." }
  ]
}
```

`path` is the file the finding is in (or `*` for all). Rule ids are the first column of the table above.

### Versions

`v1` is a moving major tag. The reusable workflow checks out this repo at `v1` for the script, so a fix to the check reaches every caller without a PR. A change that would fail a repo that passes today ships as `v2`.

Out of scope for CI because it can't see them: custom domains, variables, project naming, replica count. Those are covered by the periodic audit.
