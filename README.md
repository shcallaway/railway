# railway

railway is a configuration standard for Railway services, with a reusable GitHub Actions check that fails a repo when its Railway config drifts from it.

[![CI](https://github.com/shcallaway/railway/actions/workflows/ci.yml/badge.svg)](https://github.com/shcallaway/railway/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

```text
$ bun src/check.ts --root /tmp/demo-rw
Railway standard check: 1 config file(s), 1 Dockerfile(s) in /tmp/demo-rw

FAIL: 1 difference(s) from the standard:

  railway.toml  [restart-policy]
    - expected: deploy.restartPolicyType = one of ALWAYS | ON_FAILURE
    + found:    deploy.restartPolicyType = (not set)
```

```sh
git clone https://github.com/shcallaway/railway.git && bun railway/src/check.ts --root .
```

## Install

Copy `templates/railway.json` and `templates/Dockerfile` into a service as a starting point. To run the check in CI, add `.github/workflows/railway.yml` to the repo:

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

No token or registry is needed.

## Usage

The job finds every `railway.json`, `railway.toml` and `Dockerfile*` (up to four folders deep, skipping `node_modules`) and fails with a diff like the one above. Run it locally with `bun src/check.ts --root /path/to/repo`.

When a service cannot follow a rule (a worker with no HTTP port, a third-party image with its own health path), record a deliberate deviation in `railway-standard.json` at the repo root. The reason is required and is printed on every run:

```json
{
  "exceptions": [
    { "rule": "healthcheck-path", "path": "railway.json", "reason": "Serves /healthz; renaming is a behavior change." }
  ]
}
```

`path` is the file the finding is in, or `*` for all files.

## How it works

Settings live in the repo as config-as-code (`railway.json` or `railway.toml`), not in the dashboard. The check reads them and applies six rules:

| Rule | Standard |
| --- | --- |
| `config-present` | The repo has a `railway.json` or `railway.toml`. |
| `builder` | `build.builder` is `DOCKERFILE`: the repo's own Dockerfile builds, not Railpack, so the pinned image is what runs. |
| `dockerfile-exists` | `build.dockerfilePath` (default `Dockerfile`) points at a real file. |
| `healthcheck-path` | `deploy.healthcheckPath` is `/health`. |
| `restart-policy` | `deploy.restartPolicyType` is set explicitly: `ON_FAILURE` (with `restartPolicyMaxRetries`) or `ALWAYS`. |
| `dockerfile-pinned` | Every `FROM` in every Dockerfile is pinned by digest (`tag@sha256:...`), with an explicit version tag. |

The rules came from what the author's working services already did: across about 40 Railway-backed repos, every one that builds from a Dockerfile used the DOCKERFILE builder, and almost all set a health check, a restart policy and digest-pinned base images. The check turns that majority into a rule.

The template also follows conventions the check does not enforce: a Bun base image (`oven/bun`, explicit version, `-slim`), running as the `bun` user, `PORT=8080`, and `watchPatterns` for services that share a repo.

## Limitations

- It checks files in the repo only. Custom domains, variables, project naming and replica count are invisible to it.
- The standard is opinionated: Dockerfile builds, a `/health` path and digest-pinned images. A service that does things differently needs a recorded exception.
- `v1` is a moving major tag. The reusable workflow checks out this repo at `v1` for the script, so a fix reaches every caller without a PR. A change that would fail a repo that passes today ships as `v2`.
- There are no tagged GitHub releases yet, only the `v1` tag.

## Configuration

| File | Purpose |
| --- | --- |
| `railway-standard.json` | Optional, in the checked repo. Lists deliberate deviations, each with a reason. |

## Development

```sh
bun install --frozen-lockfile
bun run lint && bun run build
```

PRs welcome; open an issue first for big changes.

## Status

Actively maintained.

---

Built by [Sherwood Callaway](https://sherwoodcallaway.com). [MIT licensed](LICENSE).
