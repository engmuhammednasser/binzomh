# Brand content — design permission and production gates

The owner's 2026-09-20 decisions authorize **Embryolisse**, **Zoā**, and
**RVB LAB** as the working N02 design roster. Evidence is the current
company profile; roster status remains **DRAFT / PENDING COMPANY
CONFIRMATION**. See the [owner decision record](../../docs/unresolved-content-approvals.md).

N02 may use draft brand content with neutral text placeholders carrying
these names. Do not fabricate or redraw logos.

Logo production use for these three brands is **APPROVED (2026-09-22)**,
scoped to the homepage brand teaser — see
[owner decision record](../../docs/unresolved-content-approvals.md) item 1.
All other PowerPoint-extracted logos (partner/customer logos, other
brands) remain reference-only; production use of any logo outside this
scoped approval is still **BLOCKED**.

Do not describe any brand relationship as “exclusive distributor,”
“exclusive partner,” “official distributor,” or similar contractual
language. The profile names do not establish contractual exclusivity.

Before promoting brand content to production, confirm that:

1. the roster is confirmed as current,
2. relationship terms are confirmed (never assume exclusivity),
3. an approved short description exists, and
4. an official, production-quality logo file has been supplied.

## N03 detail content

Each `content/brands/<slug>.ts` exports a `BrandProfile` from
`types/brands.ts`. `index.ts` is the single roster for the listing, the
footer, the contact form's brand choice and the homepage teaser. The
three current entries remain draft and contain only design-approved
names.

Brands have no profile pages (removed 2026-10-27): every `/brands/<slug>`
path returns 404. A brand with an approved `website` links to that
site, in a new tab, wherever it can be clicked; a brand without one is
never a link. See the [owner decision record](../../docs/unresolved-content-approvals.md)
item 2.

Introduction, relationship, image and ranges are independently optional
`BrandField<T>` values. Each has `status` and a `content` object keyed by
`en` and `ar`. `presentation.ts` treats a field as present only when its
status is `approved` and the current locale has content; the dashboard's
brand review uses it. With the profile pages gone, the public site shows
none of these fields.

Before supplying any approved field or official link, record the dated,
scoped approval. Images must use approved local files under
`public/images/brands/` with real dimensions and useful localized alt
text. No product claims or reference-deck content are supplied here.

Run `npm run build`, `npm run test:site-origin`, and `npm run test:n03`.
The tests cover approval isolation, missing translations, locale parity,
brand links, removed brand paths and per-route runtime SEO origins.
