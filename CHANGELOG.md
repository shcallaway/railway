# Changelog

## v1

- Six rules: `config-present`, `builder`, `dockerfile-exists`, `healthcheck-path`, `restart-policy`, `dockerfile-pinned`.
- Deliberate deviations go in `railway-standard.json` with a required reason.
- `v1` is a moving major tag; a change that would fail a repo that passes today ships as `v2`.
