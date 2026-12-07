# N02 content decisions and outstanding approvals

Owner decisions recorded on 2026-09-20 govern the next phase. They
supersede conflicting N01 assumptions within the scope stated below.
Evidence references are owner-provided; this update does not constitute
an independent re-verification of the company profile.

Historical evidence and approval records remain in the source project at
`C:\xampp\htdocs\binzomh\docs\content\` (`ASSET-AND-APPROVAL-REGISTER.md`
and `BILINGUAL-CONTENT-MATRIX.md`). This local record captures the owner's
subsequent decisions; the historical registers have not been updated here.
Design permission does not approve production assets, contractual claims,
or legal names.

## 1. Brand logos

Production use: **APPROVED (2026-09-22)** for the three working-roster
logos — Embryolisse, Zoā, RVB LAB — on the homepage brand teaser.

The owner confirmed the PowerPoint-extracted files as the official current
logos and directed their production use. Files were copied byte-for-byte
from the reference library (`profile company/01-logos/brands/`) into
`public/logos/brands/` with no cropping, recoloring, or background
removal — each source file carries its own flattened (non-transparent)
background, framed by the homepage teaser's logo tile rather than edited.
**Scope extended (2026-09-24)** to the `/brands` roster, on the owner's
direction: the same three files, unedited, now also identify each row of
the brand list on that page. No new assets, and no change to the files.

**Embryolisse file replaced (2026-10-15)**, at the project team's request:
the deck extract (`embryolisse.png`, 630x630 on a flattened peach
background) gave way to the official SVG wordmark the team supplied
(`LOGO_RVB_BLACK_BLOC_MARQUE_SIGLE.svg` — "RVB" is the French RGB colour
mode, not the RVB LAB brand). It was copied byte-for-byte to
`public/logos/brands/embryolisse.svg` and shows on a transparent
background in both placements above. Zoā and RVB LAB are unchanged.

**Embryolisse file replaced again (2026-10-27)**, at the project team's
request: the team supplied the same wordmark without the "E" sigle above
it (`logo-without3.svg`, viewBox 1300x600). It was copied byte-for-byte
over `public/logos/brands/embryolisse.svg`, so the path, and with it the
dashboard's logo key, is unchanged.

**Ecowell and Forté Pharma logos added (2026-10-15)**, at the project
team's request, as a second row under the three roster cards in **both
placements above** — the homepage teaser and the `/brands` list — and
nowhere else. They are not roster brands: no profile page, no sitemap
entry, no contact-form option, so they render as images (on `/brands`,
named cards) rather than links. Files are the ones the team supplied
(`ecowell.png`, `fortepharam.png`), copied byte-for-byte to
`public/logos/brands/ecowell.png` and `public/logos/brands/forte-pharma.png`;
listed once, as `logoOnlyBrands` in `content/brands/index.ts`.

**Ecowell file trimmed (2026-10-25)**, at the project team's request: the
supplied file is a 1080x1080 white square with the wordmark in a band
across its middle, so the card fitted it by height and drew the mark at
about 40% of its neighbours' width. `public/logos/brands/ecowell.png` is
now a 1000x454 crop of that file around the mark, with even white margins.
Only blank margin was removed; the artwork is unchanged. Forté Pharma is
still the supplied file, byte-for-byte.

Beyond the dated changes above, this approval still covers only those
three roster files, in those two placements. It does not extend to the ~28 other partner/customer logos in
the reference library, nor to any further page, without a separate, scoped
approval. Do not fabricate, redraw, or imitate any logo not covered by an
approval like this one.

## 2. Brand roster and relationships

Working roster for design: **Embryolisse**, **Zoā**, **RVB LAB**.

Evidence: current company profile, as identified by the owner.
Status: **DRAFT / PENDING COMPANY CONFIRMATION**.

These names may appear as portfolio material in N02 design placeholders.
Do not use “exclusive distributor,” “exclusive partner,” “official
distributor,” or similar contractual language. The profile does not
establish contractual exclusivity for website publication. Production
roster, relationship claims, descriptions, and logo approvals remain
separate requirements; see [brand content rules](../content/brands/README.md).

**Official links approved and profile pages removed (2026-10-27)**, at the
project team's request. Every place a brand can be clicked — the
homepage teaser, the `/brands` cards and the footer's brand list — now
opens the brand's official site in a new tab: Embryolisse at
`https://embryolisse-sa.com/`, Zoā at `https://zoabeauty-ksa.com/`.
Any other brand is shown but is not a link: RVB LAB, Ecowell and Forté
Pharma. Since 2026-12-07 every brand's website is set in the dashboard
(Brands), which also orders and hides brands; Ecowell and Forté Pharma
joined the same roster then. The `/brands/[slug]` profile pages are gone
(their paths return 404 and left the sitemap), and so is their page
copy. The brands stay on the contact form's brand choice.

## 3. Imagery

**Hero visual: SUPPLIED AND APPROVED (2026-09-20)** — the owner provided
`public/images/home/hero.png`, a designed brand visual (metallic
"Z"-ribbon geometry with the binZomah Cosmetics lockup), and directed its
use in the homepage Hero on both `/en` and `/ar`. This is a supplied
creative asset, not photography of a real facility/product, so it does
not need the "not a real facility" caveat below.

**About and Capabilities photography: SUPPLIED AND APPROVED (2026-09-22)**
— the owner separately supplied `public/images/home/about.png` (real
corporate photography, replacing the About teaser's placeholder) and
`public/images/home/capabilities-1/2/3.png` (one photo per capability
area, replacing the Capabilities teaser's placeholders), committed the
same day. This entry was missed at commit time; recorded here after the
fact from the owner's prior direction to use them on the homepage. Both
sets are approved for the homepage teasers and, as of 2026-09-22, are
also reused on the `/capabilities` page's own Hero and three sections
(same photos, same approval — no new imagery). Not yet extended to the
`/about` page's own Hero/Overview, which still show the placeholder.

**About page Hero visual: SUPPLIED AND APPROVED (2026-09-23)** — the owner
supplied `public/images/about/hero.png` (1448x1086) and directed its use in
the `/about` Hero, replacing the abstract EditorialVisual placeholder. It is
a conceptual architectural image, not documentation of a Binzomah site, so
it carries no facility claim and needs no "not a real facility" caveat —
the same footing as the homepage Hero's supplied brand visual above. It is
rendered decoratively (`alt=""`), since the heading and intro beside it
carry the section's meaning in text. The `/about` Overview still shows the
placeholder.

**Chairman portrait: REPLACED BY THE OWNER (2026-09-23)** — the 540x720
extraction from profile slide 3 was superseded on disk by a supplied
1122x1402 studio portrait at the same path. The content files' declared
`width`/`height` were corrected to match; leaving the old numbers would
have reserved the wrong box and shifted the layout on load.

**About Overview and Location visuals: SUPPLIED AND APPROVED
(2026-09-23)** — the owner supplied two further images and directed their
use on `/about`, replacing the last two EditorialVisual placeholders on the
page:

- `public/images/about/overview.png` (1086x1448, 3:4) in the Company
  Overview section.
- `public/images/about/location.png` (1536x1024, 3:2) in the "At the Heart
  of the GCC" section, where the city name is now set over it in real text
  rather than on a plain panel.

Both are conceptual images, not documentation of a Binzomah site, and both
render decoratively (`alt=""`). Neither is captioned as a facility, and no
coverage figures accompany them. Files were renamed from the owner's
section-named originals to match the project's asset conventions; the bytes
are unchanged. No EditorialVisual placeholder remains anywhere on `/about`.

**Delivery format (2026-09-23):** the four supplied page visuals were
re-encoded from PNG to JPEG at quality 85 for delivery, taking the page's
imagery from about 8.4 MB to about 0.9 MB. Photographic content in a
lossless format was the whole cost — the pixels, dimensions and framing are
unchanged, and no crop, recolour or retouch was applied. Both encodes were
compared before the PNGs were removed.

The encode used the JPEG encoder built into Windows (System.Drawing), not a
new dependency; the project still has no image toolchain, so AVIF/WebP
derivatives and multiple widths remain ungenerated. The seven team
portraits were already JPEGs and are untouched.

**Brands page Hero visual: SUPPLIED AND APPROVED (2026-09-27)** — the
owner supplied `public/images/brands/hero.jpeg` (1672x941, the same 16:9
as the homepage Hero) and directed its use in the `/brands` Hero,
replacing the EditorialVisual placeholder. It is a conceptual still life of
unbranded vessels, not a photograph of any product Binzomah distributes, so
it makes no claim about the roster beneath it and needs no caveat. It
renders decoratively (`alt=""`). Re-encoded from the supplied PNG to JPEG
at quality 85 for delivery — 1,859 KB to 171 KB, pixels and framing
unchanged; both encodes were compared before the PNG was removed.

Warehouse and channel photography: **NOT APPROVED**.

Use intentional, high-quality design placeholders where final approved
imagery is unavailable. Define each placeholder's aspect ratio and
content purpose in the design. Do not present random stock photography as
Binzomah facilities. PowerPoint imagery is visual reference only unless
later explicitly approved for public use.

**Image slots and galleries (2026-09-28):** page images now come from one
registry, `content/images.ts` — one independent entry per place on a page,
plus a free gallery per page (empty, so nothing is shown yet). The approval
rule is unchanged and applies to both: a file goes into a slot or a gallery
only once approved here. Removing a slot's image shows the design
placeholder (EditorialVisual), consistent with the placeholder guidance in
this section; it never falls back to stock photography.

**WebP as the main format (2026-09-29):** every approved page image now has
a full-size WebP copy beside its original (`hero.png` → `hero.webp`), and
pages offer WebP first, then AVIF where derivatives exist, with the
original PNG/JPEG as the fallback. The nine copies were encoded at quality
85 with Chrome's built-in WebP encoder (no new dependency) from the
approved files: same pixels, dimensions and framing, no crop, recolour or
retouch, 73–195 KB each. They are delivery copies of approved assets, not
new imagery. New images arrive from the designer as the original plus a
WebP copy (docs/DESIGNER_IMAGE_BRIEF_2026-09-29.pdf).

## 4. Company chronology

Working interpretation for planning only:

- **1970:** group/family-business origin referenced in the profile.
- **2015:** the Group's first cosmetics enterprise launched as Cozma Care.
- **2021:** rebranding/transformation to Binzomah Cosmetics and a strategic
  shift toward dermo-cosmetics.

Founding language: **RESOLVED (2026-09-23)**. The owner confirmed that the
earlier year is the founding year and the later year is the rebranding —
**founded 1970, rebranded to Binzomah Cosmetics in 2021**. Slide 2's
“Established in 2015” describes the Group's first cosmetics enterprise
(Cozma Care), not the founding of Binzomah, so the two statements are no
longer treated as contradictory. The /about timeline may state this
sequence as documented.

“Binzomah Group” / «مجموعة بنزوما»: **APPROVED (2026-09-28)**. The owner
confirmed the name for published copy, so the /about timeline's founding
entry ("…what would become the Binzomah Group") stands as published. Raised
by the QA review of the same date (docs/QA_SECURITY_REVIEW_2026-09-28.md,
F06).

Still open: the **legal entity name** “RMZ Holding Company” remains
**UNCONFIRMED** and stays out of published copy — neither decision covered
the rest of the corporate structure. Do not present 1970, 2015, or 2021 as
a prominent homepage statistic.

## 5. Metrics

All current company metrics: **BLOCKED FOR PUBLIC DISPLAY** pending
company approval. Profile candidates are recorded here for layout planning
only:

- 70+ cities covered
- 3000+ retail points
- 2 warehouses
- 100+ delivered orders/day distribution capacity
- 50% annual sales growth

Do not render these values in public N02 designs. Either omit the metrics
section or use explicitly labelled design placeholders without fake
numbers. Other metrics, including years in market, remain blocked too.

## 6. Contact details

Public display: **APPROVED (2026-09-23)** for the three profile-sourced
details below, plus working hours supplied by the owner in the same
decision. This supersedes the earlier "labelled review/demo state only"
restriction, and the footer's "Draft — pending confirmation" badge on the
address was removed with it.

- Phone: +966 50 006 4807
- Email: info@binzomah.net
- Address: Sahafa District – Anas Ibn Malek Road – Riyadh – Saudi Arabia
- Working hours: Sunday – Thursday, 9:00 AM – 6:00 PM

The owner confirmed these are the current, publishable details and
directed their display in the site footer. Values live in
`content/en/contact.ts` / `content/ar/contact.ts` and are rendered by
`app/components/global/AppFooter.vue` (phone as a `tel:` link, email as
`mailto:`). Working hours have no other source in this project — the
owner's statement is the record.

Still **BLOCKED**: the `/contact` page's partnership enquiry form, which
has no approved submission backend. That page stays `status: 'blocked'`.

Social profiles: **NOT AVAILABLE**. The owner confirmed on 2026-09-23 that
no official profile URLs are ready. Do not create a social URL from
`@Binzomah Cosmetics`; its platform is unidentified. `content/social.ts`
is intentionally empty and the footer's "Follow Us" block renders nothing
until real, company-supplied URLs are added there. Platform glyphs are
rendered as plain text names, not redrawn marks — see the item 1 caution,
which applies to third-party platform logos too.

## 7. Official domain

**PRODUCTION DOMAIN = CONFIRMED: https://binzomah.net**.

The owner's subsequent domain decision on 2026-09-20 supersedes the
earlier pending status. This confirmation is explicit, not derived from
the contact email. The canonical production host has no `www` prefix.

- Production: `NUXT_PUBLIC_SITE_URL=https://binzomah.net`
- Local development: `NUXT_PUBLIC_SITE_URL=http://localhost:3000`
- Staging: override the same variable with that environment's origin.

Use the configured origin for canonical, hreflang, Open Graph, sitemap,
and structured-data URLs, and any future robots/sitemap configuration.
Keep runtime overrides supported; do not bake localhost into production
output. See [deployment assumptions](deployment-assumptions.md) for the
difference between server builds and static generation.

## 8. Arabic display name

- Working brand name: **بنزوما**.
- Full working website display name: **بنزوما كوزمتكس**.
- Arabic working display copy: **APPROVED FOR PROJECT DESIGN/CONTENT COPY**
  by the owner on 2026-09-20.
- Registered legal/trademark Arabic name: **UNVERIFIED**.

Use the short or full working name as appropriate in N02 Arabic copy.
Do not describe either as a registered legal or trademark name without
formal company documentation. Legal-name verification does not block N02.
This approval applies to the display-name fields, not to whole pages or
unrelated draft content.

## 9. Channel partner / customer logos

Production use: **APPROVED (2026-09-22)** for 25 named entries, on the
`/network` page's "Clients & partners" section, **and** (approved the same
day, extending scope) as an 8-logo curated preview in the homepage's
Network teaser section (`content/en/home.ts` / `content/ar/home.ts`
`network.logos`) — a subset of the same 25, not new assets.

The owner approved display of the identifiable client/partner logos from
the company profile's channel slides (pharmacies, e-commerce, hospitals,
wholesale, cosmetics stores) — see `content/en/network.ts` and
`content/ar/network.ts` for the exact roster. Files were copied
byte-for-byte from the reference library
(`profile company/01-logos/partners-and-customers/`) into
`public/logos/partners/` with no cropping, recoloring or background
removal.

Explicitly **excluded** from this approval, and still **BLOCKED**:

- ~~The 3 unidentified generic marks~~ — **released (2026-09-27)**. The
  owner directed that `wholesale-mark-01`, `wholesale-mark-02` and
  `cosmetics-store-mark-12` be shown alongside the other 25, so all 28
  logos on the profile's channel slides now appear. Files were copied
  byte-for-byte like the rest.

  Still true, and the reason these render without a caption: **no
  confirmed company name exists for any of the three**. They carry an
  empty `name` and are marked `aria-hidden`, so nothing on the page or in
  the accessibility tree claims to identify them. Do not invent a name to
  fill the gap — if the companies are identified later, set the real names
  and the decorative treatment falls away on its own.
- Any use of these logos, or any other partner/customer logo in the
  reference library, on a page other than `/network` and the homepage
  Network teaser, without a separate, scoped approval.
- Any relationship language beyond reproducing the company profile's own
  listing (see the "Brand roster and relationships" caution in item 2,
  which applies equally here) — logo presence does not establish or claim
  a current, verified commercial relationship. The displayed copy
  (`partners.note` in both locale files) states this explicitly.

## 10. Leadership and team

Public display: **APPROVED (2026-09-23)** for the chairman and the seven
named managers from the company profile, on the `/about` page's Leadership
section — names, job titles, portraits, and the chairman's biography and
quote.

The owner directed publication of the people on profile slides 3 (Our
Chairman) and 9 (Meet The Team). This replaces the section's previous
status, which was a structural placeholder explicitly forbidden from
carrying any name, photo, or biography.

Portraits were copied byte-for-byte from the reference library
(`profile company/02-photos/leadership/` and `.../team/`) into
`public/images/about/` with no cropping, recoloring, or retouching. The
grid applies a CSS `object-fit` crop to a shared 3/4 box for alignment —
a presentational frame, not an edit to the files.

Each portrait is matched to its person from the slide 9 XML groups rather
than from text order: every card in that slide wraps one image with one
name and one title, so the pairing is unambiguous and verifiable. The
source's “HEAD OF FINACNE AND ACCOUNTING” typo is corrected to “Finance”.

Explicitly **excluded** from this approval, and still **BLOCKED**:

- The chairman biography's “owner of RMZ Holding, which owns five
  companies” — the legal entity names stay unconfirmed under item 4.
- Any person not named on slides 3 or 9. Never invent a colleague, a title,
  or a portrait to fill out a grid.
- Reuse of these portraits on any other page without a separate, scoped
  approval.

Pending, not blocking: AVIF/WebP derivatives have not been generated for
these eight files (no image tooling in this project), so the originals ship
as supplied — about 1.5 MB in total, lazy-loaded below the fold.

## Other continuing N01 assumptions

The palette and typography in [design tokens](design-tokens.md) remain a
working direction, not signed-off branding. The owner decisions above do
not change that status.
