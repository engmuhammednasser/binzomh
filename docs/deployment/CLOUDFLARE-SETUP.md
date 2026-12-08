# Cloudflare in front of binzomahcosmetics.com

Goal: absorb DDoS and abusive traffic at Cloudflare's edge (audit finding H1)
without changing how the site, dashboard or email work.

## Already prepared on the server (2026-12-08)

- Apache restores the real visitor address from `CF-Connecting-IP`, only for
  Cloudflare's ranges (`/etc/apache2/conf.d/includes/cloudflare.conf`,
  cPanel-managed). ModSecurity, logs and the app (sign-in limits, sign-in log)
  therefore keep seeing real addresses.
- nftables `binz_guard`: Cloudflare's ranges skip the per-address web limits,
  so Cloudflare's edge servers are never throttled
  (`deploy/server/nftables/binz-guard.nft`).
- The origin certificate is valid, so Cloudflare can use **Full (strict)**.

## Owner steps

1. Create a Cloudflare account, **Add a site** `binzomahcosmetics.com`, choose
   the **Free** plan.
2. Check the imported DNS records against GoDaddy before going further:

   | Name | Type | Value | Proxy |
   |---|---|---|---|
   | `binzomahcosmetics.com` | A | `92.205.109.37` | **Proxied** (orange) |
   | `www` | CNAME | `binzomahcosmetics.com` | **Proxied** |
   | `@` SPF, `_dmarc`, `default._domainkey` | TXT | as in GoDaddy | (TXT is never proxied) |
   | any MX, `mail`, `webmail`, `cpanel`, `whm`, `ftp`, ... | | as in GoDaddy | **DNS only** (grey) |

   Every record in GoDaddy must exist in Cloudflare, with the same value.
   Mail records must stay grey, or email breaks.
3. **SSL/TLS → Overview**: Full (strict). **Edge Certificates**: Always Use
   HTTPS on, Minimum TLS 1.2. Leave Cloudflare's HSTS off (the server sends it).
4. If DNSSEC is on in GoDaddy, turn it off first.
5. In GoDaddy, change the nameservers to the two Cloudflare shows. Propagation
   takes minutes to a few hours; the site keeps working throughout.
6. Tell the developer when Cloudflare shows the site as **Active**.

## After it is active (developer)

- Confirm real visitor addresses in the Apache log and the Admins sign-in log.
- Confirm sign-in, uploads, the contact form, AutoSSL renewal and email.
- Security: Security Level Medium; one rate-limiting rule on
  `/api/admin/login` and `/api/contact`.
- Caching HTML at the edge, bypassing `/admin`, `/api/` and `?preview=`.
- After a few stable days: accept 80/443 only from Cloudflare's ranges, so
  the origin address cannot be attacked directly.

Rollback: switch the records to DNS only (grey) or restore the GoDaddy
nameservers. The server needs no change either way.

## Status (2026-12-08)

Active. Nameservers `ian.ns.cloudflare.com`, `irena.ns.cloudflare.com`.
Records copied from GoDaddy, including the three the scan missed
(`server01` A, its SPF and DKIM, all DNS only); `_domainconnect` DNS only.
SSL Full (strict), Always Use HTTPS, minimum TLS 1.2. Rate-limiting rule:
POST to `/api/admin/login` or `/api/contact`, 5 per 10 s per address → block
10 s. Verified: pages, redirects and sign-in work; Apache and the app log the
real visitor address.

Cache rule "Public pages 1 minute": `/en`, `/ar` and pages under them, no query
string, not `/admin` → edge TTL 1 minute (origin headers ignored), browser
TTL bypass. `?preview=1`, `/admin` and `/api` stay DYNAMIC; Cloudflare drops
the locale cookie on cached pages (the root redirect then uses
Accept-Language). Published changes show within a minute.

Still to do: accept 80/443 only from Cloudflare after a
few stable days (`server01` stays DNS only for mail, so its address is public).
