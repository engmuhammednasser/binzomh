# GitHub setup for production deployments

Workflow: `.github/workflows/deploy-production.yml`. Facts checked on 2026-11-30:

- Repository `engmuhammednasser/binzomh` is **public**, and your account is
  admin. GitHub's docs say Free plans can configure environments for
  **public** repositories. Required reviewers and environment secrets
  therefore work here. If the repository is ever made private, they need
  GitHub Pro/Team, and GitHub states that protection rules and environment
  secrets are **ignored** on a public→private change. Re-check this before
  changing visibility.
- Because the repository is public, everything committed (including
  `deploy/` and `docs/deployment/`) is world-readable. Both are written to
  contain no secrets. The server IP and hostnames are already public
  through DNS.

## What the workflow guarantees

- Trigger: `workflow_dispatch` only. No push, pull request or fork can
  start it, so untrusted pull requests never reach the `production`
  environment or its secrets.
- Runs only from `main` or a `v*` tag (checked in the workflow; configure
  the same restriction in the environment, step 2).
- `permissions: {}` at the top; each job gets `contents: read` only.
  Checkout uses `persist-credentials: false`.
- Actions are pinned by commit SHA (checkout v4.4.0, upload-artifact
  v4.6.2, download-artifact v4.3.0). The build image `almalinux:9` is
  pinned by digest.
- Build job: AlmaLinux 9 + Node 24 → `npm ci`, `scripts/audit.mjs`, lint,
  typecheck, `npm test`, `test:admin`, release tarball + SHA-256. It has no
  secrets.
- Deploy job: `production` environment (approval) → checksum check → SSH
  with the deploy-only key to the forced command. The server takes a
  backup, runs a sandboxed candidate check, switches atomically, runs smoke
  tests (loopback and through Apache), and rolls back automatically if any
  of that fails.
- `concurrency: production` keeps deploys and rollbacks one at a time.

## Steps for you (in this order)

1. **Environment**: Settings → Environments → New environment →
   `production`.
   - Required reviewers: add yourself (and a second person if available).
     Enable "Prevent self-review" only if a second reviewer exists.
   - Deployment branches and tags: "Selected branches and tags" → add the
     branch `main` and the tag pattern `v*`.
2. **Environment secrets** (in `production`, not repository secrets):
   - `PRODUCTION_DEPLOY_KEY`: the full contents of
     `%USERPROFILE%\.ssh\binzomah_deploy_ci_ed25519` (private key; it
     only reaches the forced command on the server). Copy it with
     `Get-Content -Raw $env:USERPROFILE\.ssh\binzomah_deploy_ci_ed25519 | Set-Clipboard`,
     paste it, then clear the clipboard. After it is stored, move the local
     file to your password manager or delete it.
   - `PRODUCTION_KNOWN_HOSTS`: the server's pinned host keys. Generate them
     on your PC with
     `ssh-keygen -F 92.205.109.37 -f $env:USERPROFILE\.ssh\known_hosts | Select-String -NotMatch '^#'`.
     Before using this output, compare its fingerprint with WHM → Server
     Configuration → "Manage root's SSH Keys", or run `ssh-keyscan` from a
     second network and compare.
3. **Environment variable** `PRODUCTION_HOST` = `92.205.109.37`.
4. **Repository settings**: Settings → Actions → General → Workflow
   permissions: "Read repository contents" (default token read-only);
   untick "Allow GitHub Actions to create and approve pull requests".
   Under "Fork pull request workflows", keep "Require approval for all
   outside collaborators".
5. **Branch protection** for `main` (recommended): require pull requests
   and the `build` check from the Pages workflow; disallow force-push.
6. When you approve: push `deploy/production-cms`, open a PR to `main`,
   review, merge. Then run "Deploy production" from `main` or a `v*` tag.
   Nothing deploys without the environment approval.

## Not changed

`.github/workflows/deploy-pages.yml` (GitHub Pages, existing) still uses
version tags (`@v4`/`@v5`), not SHAs. Pinning it is a separate small change.
