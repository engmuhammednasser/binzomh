# Server baseline

Target: GoDaddy self-managed VPS `server01.binzomahcosmetics.com` (`92.205.109.37`),
AlmaLinux 9.9, cPanel/WHM, Apache 2.4 (MPM event), 4 vCPU / 8 GB RAM / 200 GB / 4 GiB swap.

## Verification status

Everything below the "Supplied" heading comes from the operator's brief of
2026-11-30. None of it has been verified by an agent yet. On 2026-11-30 the
agent could not open an SSH session:

- The host key for `92.205.109.37` is present in the Windows `known_hosts`
  (ed25519, rsa, ecdsa). Connections use `StrictHostKeyChecking=yes`.
- The private key `%USERPROFILE%\.ssh\binzomah_vps_ed25519` is
  passphrase-protected, and the Windows `ssh-agent` service is stopped.
  Agents must not type key passphrases. An operator has to load the key into
  an agent, then connect with Windows OpenSSH (`ssh.exe`):

  ```powershell
  Set-Service ssh-agent -StartupType Manual   # elevated PowerShell, once
  Start-Service ssh-agent
  ssh-add "$env:USERPROFILE\.ssh\binzomah_vps_ed25519"
  ```

Once SSH works, run the Phase 00 read-only audit
(`DEPLOYMENT-PLAN.md`, task P00-02) and record the results here.

## Supplied (unverified)

| Area | Supplied state | Deployment relevance |
|---|---|---|
| SSH | Key-only, no root login, admin user `binzops` with sudo | Admin path only; never used by CI |
| Firewall | nftables table `inet binz_guard`, input policy DROP | Node port must never be opened; the loopback restriction is added here (P05-04) |
| WAF | ModSecurity + OWASP CRS enabled | Expect body-limit conflicts on CMS endpoints (SEC-05) |
| Apache | 2.4.71, event, MaxRequestWorkers 150, Timeout 180, proxy/headers/rewrite/ssl/http2/brotli/deflate/expires modules | Reverse proxy via cPanel userdata includes |
| Node.js | v24.22.1 (AppStream `nodejs:24`), npm 11.19.1, `/usr/bin/node`, SQLite 3.54.1 | Meets `engines.node >=24.20.0` |
| PHP / MariaDB / Redis | Reserved for WooCommerce; Redis service disabled | Not touched by this deployment |
| Account | `binzomah`, home `/home/binzomah`, DocumentRoot `public_html` (Coming Soon page), shell disabled, ~10 GB quota | App lives in `/home/binzomah/app`, outside `public_html` |
| TLS | AutoSSL (Let's Encrypt) for apex and `www`, HTTP/2 200 on both | Keep `/.well-known/` out of the proxy |
| Backups | GoDaddy on-demand snapshot `prekernel261130` only; WHM backups deferred; no off-site; restore untested | Application backups added in Phase 08 |
| Package limits | Reported "Unlimited" for FTP/email/SQL despite intended zero | Review in P01-04 |
