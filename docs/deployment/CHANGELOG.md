# Deployment changelog

## 2026-11-30: branch `deploy/production-cms`

- Security (SEC-01): the login throttle can key on the proxy-appended client
  address (`NUXT_ADMIN_TRUST_PROXY`, default off). Files:
  `nuxt.config.ts`, `server/cms/http.ts`, `server/api/admin/login.post.ts`,
  `tests/admin/api.test.mjs`.
- Security (SEC-02): `npm audit fix` without `--force`, lockfile only. Patches
  runtime `vue-i18n` to 11.4.24 and Nuxt to 4.7.0 / Nitro 2.14.0 within the
  existing ranges. `scripts/audit.mjs`: removed the resolved node-forge entry
  and documented the build-time-only vue-i18n 10.0.8.
- Docs: `docs/deployment/*` created.
- Server: no changes made.
