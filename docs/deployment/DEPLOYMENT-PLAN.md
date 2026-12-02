# Production deployment plan: Nuxt site + CMS

Approved architecture: Nitro `node-server` output on Node.js 24 (AppStream),
managed by systemd, behind Apache through cPanel userdata includes. Persistent
SQLite lives outside the web root, releases are versioned, and CI deploys and
rolls back automatically. No Node port is publicly reachable.

Production origin: `https://binzomahcosmetics.com`. The apex is canonical and
`www` redirects to it. Nothing in this plan changes `info@binzomah.net` in
content (that needs owner approval).

Status: implemented on the host on 2026-11-30, except the Apache cut-over.
Live status is in `DEPLOYMENT-PROGRESS.md`. The files actually installed
live in `deploy/` (they supersede the drafts quoted below where the two
differ).

## Layout (Phase 01), as implemented

```
/home/binzomah/                 binzomah:binzomah 0711 (cPanel-managed, unchanged)
├── public_html/                unchanged; keeps the Coming Soon page until cut-over
└── app/                        root:binzomah 0750
    ├── releases/<utc>-<sha>/   root:binzomah 0750/0640: the app can read but never modify its code
    ├── current -> releases/…   atomic symlink swap (root)
    ├── .previous -> releases/… rollback target (root)
    └── shared/                 root:binzomah 0750
        ├── config/             root:binzomah 0750; production.env 0640 (read by systemd and the app, writable by root only)
        ├── data/               binzomah 0700  admin.sqlite (+ -wal/-shm)
        └── backups/            binzomah 0700  online SQLite backups
```

Runtime identity: the cPanel account user `binzomah`. It is not root, its
shell stays disabled (systemd does not need one), and cPanel account backups
include the data. The account hosts no PHP, so nothing else runs under that
identity. Code and config are root-owned so that neither the app nor anyone
using the account's FTP or file manager can change them.

Backend isolation as implemented: TCP 127.0.0.1:3100 plus the nftables
`app_backend` chain (only uid 0 and 65534 may connect). The Unix-socket
alternative was not needed.

## Cut-over procedure (P06-02, awaiting approval)

1. `install -d /etc/apache2/conf.d/userdata/{ssl,std}/2_4/binzomah/binzomahcosmetics.com`
2. Copy `/etc/binzomah/apache-staged/ssl-binzomah-proxy.conf` →
   `ssl/…/binzomah-proxy.conf`, and `std-binzomah-redirect.conf` →
   `std/…/binzomah-https.conf`.
3. `/usr/local/cpanel/scripts/rebuildhttpdconf`, then `apachectl -t`.
4. `/scripts/restartsrv_httpd --graceful` (only if step 3 says Syntax OK).
5. Phase 09 public tests. Rollback: remove the two files, rebuild,
   graceful restart; the Coming Soon page returns unchanged.

Deployment identity: a separate system user `binzdeploy`. Its only
`authorized_keys` entry is restricted to a forced command, and one sudoers
rule allows exactly three fixed command lines (no wildcards, no shell):

```
# /etc/sudoers.d/binzdeploy  (validate with visudo -cf)
binzdeploy ALL=(root) NOPASSWD: /usr/local/sbin/binzomah-deploy deploy, /usr/local/sbin/binzomah-deploy rollback, /usr/local/sbin/binzomah-deploy status
```

```
# ~binzdeploy/.ssh/authorized_keys
restrict,command="/usr/local/sbin/binzomah-deploy-gate" ssh-ed25519 AAAA… github-actions-binzomah
```

`binzomah-deploy-gate` maps `$SSH_ORIGINAL_COMMAND` to one of those three
verbs and nothing else. The release tarball arrives on stdin. The `binzops`
admin key and its sudo rights never go into GitHub.

## Production environment (Phase 04)

`/home/binzomah/app/shared/config/production.env`, mode 0600, loaded by
systemd and never committed:

```
NODE_ENV=production
NUXT_PUBLIC_SITE_URL=https://binzomahcosmetics.com
NUXT_PUBLIC_I18N_BASE_URL=https://binzomahcosmetics.com
NUXT_ADMIN_ENABLED=true
NUXT_ADMIN_DB_PATH=/home/binzomah/app/shared/data/admin.sqlite
NUXT_ADMIN_ORIGIN=https://binzomahcosmetics.com
NUXT_ADMIN_SECURE_COOKIES=true
NUXT_ADMIN_TRUST_PROXY=true
NUXT_PUBLIC_CONTACT_FORM_ENDPOINT=
NITRO_HOST=127.0.0.1
NITRO_PORT=3100
VIPS_CONCURRENCY=2
```

`NUXT_APP_BASE_URL` stays unset (`/`). The app has no session or signing
secrets: session tokens are random per login and stored hashed, so this file
holds no credentials today. It stays 0600 anyway.

`NUXT_ADMIN_TRUST_PROXY=true` is only safe once task P05-04 has made Apache
the only local client that can reach port 3100. Until that is verified,
leave it `false`.

## Systemd service (Phase 05), draft

`/etc/systemd/system/binzomah-corporate.service`:

```ini
[Unit]
Description=Binzomah Cosmetics corporate site (Nuxt/Nitro)
After=network-online.target
Wants=network-online.target
StartLimitIntervalSec=300
StartLimitBurst=5

[Service]
Type=simple
User=binzomah
Group=binzomah
WorkingDirectory=/home/binzomah/app/current
EnvironmentFile=/home/binzomah/app/shared/config/production.env
ExecStart=/usr/bin/node /home/binzomah/app/current/.output/server/index.mjs
Restart=on-failure
RestartSec=5
TimeoutStopSec=20
UMask=0077

# Resource budget (re-check after the image-upload memory test)
MemoryHigh=640M
MemoryMax=768M
TasksMax=64
LimitNOFILE=4096
CPUQuota=150%

# Hardening; test each one against Node, sharp and SQLite before enforcing
NoNewPrivileges=yes
CapabilityBoundingSet=
AmbientCapabilities=
PrivateTmp=yes
PrivateDevices=yes
ProtectSystem=strict
ProtectHome=tmpfs
BindReadOnlyPaths=/home/binzomah/app/releases /home/binzomah/app/current
BindPaths=/home/binzomah/app/shared/data /home/binzomah/app/shared/backups
ProtectKernelTunables=yes
ProtectKernelModules=yes
ProtectKernelLogs=yes
ProtectControlGroups=yes
ProtectClock=yes
ProtectHostname=yes
RestrictAddressFamilies=AF_INET AF_INET6 AF_UNIX
RestrictNamespaces=yes
RestrictRealtime=yes
RestrictSUIDSGID=yes
LockPersonality=yes
SystemCallArchitectures=native
# V8's JIT needs writable+executable memory:
MemoryDenyWriteExecute=no

[Install]
WantedBy=multi-user.target
```

Open questions to verify on the host: whether `ProtectHome=tmpfs` with the
binds resolves the `current` symlink; whether journald captures Nitro's
stdout; and what `systemd-analyze security` scores it.

### P05-04: only Apache may reach the backend

Binding to `127.0.0.1` is not enough on a shared server: PHP-FPM pools of the
future WooCommerce accounts run as their own users and could connect to
`127.0.0.1:3100`, skip ModSecurity and forge `X-Forwarded-For`. The plan is to
add an output rule to the existing `inet binz_guard` table so that only
Apache's user (expected `nobody`; verify) and root can open the port. The
exact chain and hook depend on the table's real structure, so this is
drafted only after reading `nft list table inet binz_guard`:

```
# illustrative only
oif "lo" tcp dport 3100 meta skuid != { 0, "nobody" } reject with tcp reset
```

Verification: connecting as `binzomah` or a test account user is refused,
while connecting through Apache works.

The alternative is a Unix socket (`NITRO_UNIX_SOCKET`). It needs the
socket's group set to Apache's group after Node creates it, because Nitro
does not set socket permissions. That is fragile, so it is only the fallback.

## Apache reverse proxy (Phase 06), draft

These includes survive `rebuildhttpdconf`. `httpd.conf` itself is never edited.

`/etc/apache2/conf.d/userdata/ssl/2_4/binzomah/binzomahcosmetics.com/binzomah-proxy.conf`:

```apache
# Canonical host
RewriteEngine On
RewriteCond %{HTTP_HOST} ^www\.binzomahcosmetics\.com$ [NC]
RewriteCond %{REQUEST_URI} !^/\.well-known/
RewriteRule ^ https://binzomahcosmetics.com%{REQUEST_URI} [R=301,L]

ProxyRequests Off
ProxyPreserveHost On
ProxyAddHeaders On
RequestHeader set X-Forwarded-Proto "https"
ProxyPass        /.well-known/ !
ProxyPass        / http://127.0.0.1:3100/ connectiontimeout=5 timeout=60 retry=0
ProxyPassReverse / http://127.0.0.1:3100/

LimitRequestBody 1100000
<Location "/api/admin/media">
    LimitRequestBody 10600000
</Location>
```

The `std/2_4/…` include redirects HTTP to HTTPS, except for `/.well-known/`.

Security headers: Nitro already sends nosniff, frame and referrer policy,
Permissions-Policy and a per-response CSP. Apache adds only HSTS
(`Header always set Strict-Transport-Security "max-age=31536000"`; add
`includeSubDomains` only after confirming every subdomain is HTTPS). Use
`Header setifempty` for anything else so no header appears twice.

Caching: `/_nuxt/*` → `public, max-age=31536000, immutable` (hashed names).
HTML stays as Nitro sets it. Admin and preview responses are already
`private, no-store` (server middleware).

ModSecurity: the CRS default `SecRequestBodyNoFilesLimit` (128 KiB) is
expected to reject `PUT /api/admin/workspace` (up to 1 MiB of JSON) and
`POST /api/admin/media` (raw image body, up to 10 MiB). Reproduce it first,
read the exact rule ID in `modsec_audit.log`, then add a `<LocationMatch>`
exception scoped to those two authenticated endpoints only. The WAF stays on
everywhere.

## Build and CI/CD (Phases 03 and 07)

- Build inside an `almalinux:9` container on GitHub Actions with
  `dnf module enable nodejs:24`. Then sharp's prebuilt `linux-x64` binary and
  every other platform-specific package match the server. A Windows build
  ships `@img/sharp-win32-x64` (confirmed in `.output/server/node_modules`),
  so local builds can never be deployed.
- Pipeline: `npm ci` → `node scripts/audit.mjs` → lint → typecheck →
  `npm run build` + `npm test` → `npm run build:admin` + `npm run test:admin`
  → tar `.output` with a `RELEASE` file (commit SHA, build time) plus a
  SHA-256 checksum.
- Trigger: `workflow_dispatch` on a tag or commit, gated by the GitHub
  `production` environment (required reviewer). Secrets: deploy key and
  pinned `known_hosts` only.
- Server side, `binzomah-deploy deploy`:
  1. verify the checksum and unpack into `releases/<utc>-<sha>` as `binzomah`;
  2. online SQLite backup into `shared/backups/pre-deploy-<sha>.sqlite`, then
     check it with `PRAGMA integrity_check`;
  3. start a candidate check (a node `--check` import of the entry is not
     enough; run the release on a spare loopback port and probe `/en` and
     `/api/content`);
  4. swap `current` atomically (`ln -sfn` + `mv -T`), then
     `systemctl restart binzomah-corporate`;
  5. smoke-test through Apache (`/`, `/en`, `/ar`, `/sitemap.xml`,
     `/api/content`, `/en/admin/login`);
  6. if anything fails, point `current` back and restart, then exit non-zero;
  7. keep the 5 newest releases.
- Schema compatibility: `openDatabase()` only runs
  `CREATE TABLE IF NOT EXISTS`. Rolling back therefore keeps working until
  someone adds a destructive migration. Such a change must come with a
  backward-compatible first release.

## Backups (Phase 08)

See `BACKUP-RESTORE.md`.
