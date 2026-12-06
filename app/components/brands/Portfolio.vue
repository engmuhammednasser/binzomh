<script setup lang="ts">
import type { BrandProfile, BrandsPageContent, LogoOnlyBrand } from '~~/types/brands'
import { frameAspect } from '~~/shared/utils/site-image'
import { brandWebsite } from '~~/content/brands'

const { slotFor } = useManagedSite()

defineProps<{ brands: BrandProfile[], logos?: LogoOnlyBrand[], content: BrandsPageContent }>()

// Dynamic src bypasses Nuxt's build-time base-path prefixing (same reason as
// HomeHero.vue / HomeBrands.vue) — apply it explicitly. See
// shared/utils/asset-url.ts.
const assetUrl = useAssetUrl()

// The hero's file, size and alt come from the image registry
// (content/images.ts); the brand logos stay on their brand records.
const slot = computed(() => slotFor('brands-hero')!)
const heroImage = computed(() => slot.value.image)
// With no image chosen for the slot, the design placeholder fills the
// same frame (see content/images.ts).
const siteImage = useSiteImage()
</script>

<template>
  <div class="brand-portfolio">
    <!--
      Built to the homepage's own patterns rather than to this page's
      former ones: an image-led hero with the headline rising out of a
      mask, a card grid for the roster, and a closing statement on the
      inverse surface. The roster leads, so the brands are the first
      thing the page shows: roster (alt) → hero (base) → closing (inverse).
    -->
    <section class="portfolio-roster surface-alt">
      <BaseContainer class="stack-section">
        <MotionReveal>
          <p class="text-small text-muted portfolio-roster__notice">
            {{ content.rosterNotice }}
          </p>
        </MotionReveal>

        <!--
          A card grid on the homepage's model, in place of the stacked
          roster rows this page used to carry. The cards are richer than
          the homepage teaser's, because this is the page the teaser links
          to: each one names its brand and states its action rather than
          leaving the logo to do both jobs alone.
        -->
        <ol class="portfolio-roster__grid">
          <li
            v-for="(brand, index) in brands"
            :key="brand.slug"
            class="portfolio-roster__item"
          >
            <MotionReveal :delay="index * 90">
              <a
                :href="brandWebsite(brand.slug) ?? '#'"
                :target="brandWebsite(brand.slug) ? '_blank' : undefined"
                :rel="brandWebsite(brand.slug) ? 'noopener noreferrer' : undefined"
                :aria-label="`${content.viewBrand} ${brand.name}`"
                class="portfolio-roster__card"
              >
                <!--
                  The approved production logos, extended to this page by
                  the owner on 2026-09-24 (item 1) — the same three files
                  the homepage teaser uses, unedited. Embryolisse's is the
                  official SVG wordmark that replaced its deck extract on
                  2026-10-15.

                  alt="" and aria-hidden: the brand's name sits under the
                  mark in real text and the link already carries its own
                  label, so naming the image too would have a screen reader
                  read the same brand three times per card.

                  object-fit: contain inside a fixed tile — the files differ
                  in background (two opaque, one transparent) and range from
                  225x225 to 1365x667, so a shared frame normalises them
                  instead of stretching the artwork.

                  Eager: the roster opens the page, so these logos are
                  above the fold.
                -->
                <span
                  v-if="brand.logo"
                  class="portfolio-roster__logo"
                >
                  <img
                    :src="assetUrl(brand.logo.src)"
                    :width="brand.logo.width"
                    :height="brand.logo.height"
                    alt=""
                    aria-hidden="true"
                    class="portfolio-roster__logo-img"
                    loading="eager"
                    decoding="async"
                  >
                </span>
                <!-- Fallback for a future roster entry that ships before
                     its own logo clears approval — see the optional
                     BrandLogo field in types/brands.ts. -->
                <span
                  v-else
                  class="portfolio-roster__logo portfolio-roster__logo--empty"
                  aria-hidden="true"
                />

                <span class="portfolio-roster__body">
                  <h2 class="text-h4 portfolio-roster__name"><bdi>{{ brand.name }}</bdi></h2>
                  <span class="text-small portfolio-roster__action">
                    {{ content.viewBrand }}
                    <span
                      class="portfolio-roster__arrow"
                      aria-hidden="true"
                    >↗</span>
                  </span>
                </span>
              </a>
            </MotionReveal>
          </li>
        </ol>

        <!--
          Further brands shown by logo (docs/unresolved-content-approvals.md
          item 1, 2026-10-15). They are not on the roster and have no
          profile page, so each card keeps the roster card's shape but is
          not a link and states no action. The logo stays decorative for
          the same reason as above: the name under it is real text.
        -->
        <ul
          v-if="logos?.length"
          class="portfolio-roster__more"
        >
          <li
            v-for="(entry, index) in logos"
            :key="entry.logo.src"
            class="portfolio-roster__item"
          >
            <MotionReveal :delay="(brands.length + index) * 90">
              <div class="portfolio-roster__card portfolio-roster__card--static">
                <span class="portfolio-roster__logo">
                  <img
                    :src="assetUrl(entry.logo.src)"
                    :width="entry.logo.width"
                    :height="entry.logo.height"
                    alt=""
                    aria-hidden="true"
                    class="portfolio-roster__logo-img"
                    loading="eager"
                    decoding="async"
                  >
                </span>
                <span class="portfolio-roster__body">
                  <h2 class="text-h4 portfolio-roster__name"><bdi>{{ entry.name }}</bdi></h2>
                </span>
              </div>
            </MotionReveal>
          </li>
        </ul>
      </BaseContainer>
    </section>

    <section class="portfolio-hero">
      <BaseContainer class="portfolio-hero__inner">
        <div class="portfolio-hero__text">
          <MotionReveal :delay="0">
            <p class="text-label text-muted portfolio-hero__eyebrow">
              {{ content.eyebrow }}
            </p>
          </MotionReveal>

          <!--
            The same mask reveal the homepage headline uses: the block
            rises into view from behind an overflow-hidden window, rather
            than a per-line JS split — robust across arbitrary wrapping,
            viewport widths, and both writing directions.
          -->
          <MotionReveal
            :delay="90"
            class="portfolio-hero__headline-mask"
          >
            <h1 class="text-display portfolio-hero__headline">
              {{ content.title }}
            </h1>
          </MotionReveal>

          <MotionReveal :delay="220">
            <p class="text-body-lg text-muted portfolio-hero__intro">
              {{ content.intro }}
            </p>
          </MotionReveal>
        </div>

        <MotionReveal
          :delay="180"
          class="portfolio-hero__visual"
        >
          <!--
            Owner-supplied brand visual (2026-09-27), replacing the
            EditorialVisual placeholder this hero opened with. Unbranded
            vessels in the house palette — a conceptual still life, not a
            photograph of any product Binzomah distributes, so it makes no
            claim about the portfolio above it. Decorative: the headline
            and intro beside it carry the section's meaning in real text.

            Its 1672x941 source is the same 16:9 the homepage hero uses, so
            the two pages open on identically proportioned media.

            Lazy: the roster now opens the page, so this sits below the
            fold on most viewports. Served as WebP from a full-size copy,
            with the JPEG original as the fallback; `sizes` matches the
            homepage hero's, since the column split is the same.
          -->
          <div class="portfolio-hero__visual-frame media-frame">
            <picture v-if="heroImage">
              <source
                v-for="source in siteImage.sources(heroImage)"
                :key="source.type"
                :type="source.type"
                :srcset="source.srcset"
                sizes="(max-width: 767px) calc(100vw - 2.5rem), (max-width: 1023px) calc(100vw - 3.25rem), 648px"
              >
              <img
                :src="siteImage.src(heroImage)"
                :width="heroImage.width"
                :height="heroImage.height"
                :alt="siteImage.alt(heroImage)"
                class="portfolio-hero__image"
                loading="lazy"
                decoding="async"
              >
            </picture>
            <HomeEditorialVisual
              v-else
              treatment="photography"
              :aspect="frameAspect(slot.frame)"
            />
          </div>
        </MotionReveal>
      </BaseContainer>
    </section>

    <!--
      Closing in the shape the homepage's partnership block established: a
      statement at heading scale with the action beside it, on the inverse
      surface.
    -->
    <section class="portfolio-enquiry surface-inverse">
      <BaseContainer class="portfolio-enquiry__inner">
        <MotionReveal class="portfolio-enquiry__text">
          <h2 class="text-h1 portfolio-enquiry__heading">
            {{ content.enquiryHeading }}
          </h2>
          <p class="text-body-lg portfolio-enquiry__body">
            {{ content.enquiryBody }}
          </p>
        </MotionReveal>
        <MotionReveal
          :delay="120"
          class="portfolio-enquiry__action"
        >
          <BaseButton
            :to="content.enquiryCta.to"
            variant="primary-bordered"
          >
            {{ content.enquiryCta.label }}
          </BaseButton>
        </MotionReveal>
      </BaseContainer>
    </section>
  </div>
</template>

<style scoped>
/* ---------------------------------------------------------------------
   Hero — the homepage hero's proportions and motion
--------------------------------------------------------------------- */

/* Tighter than the shared --space-section rhythm, sized for when the hero
   opened the page directly under the header; the roster has since moved
   above it. A local override, not a change to the token. */
.portfolio-hero {
  padding-block-start: clamp(var(--space-6), 6vw, var(--space-8));
  padding-block-end: clamp(var(--space-6), 5vw, var(--space-8));
}

.portfolio-hero__inner {
  display: flex;
  align-items: center;
  gap: clamp(var(--space-6), 5vw, var(--space-9));
}

.portfolio-hero__eyebrow {
  margin-block-end: var(--space-4);
}

.portfolio-hero__headline-mask {
  overflow: hidden;
}

.portfolio-hero__headline {
  margin-block-end: var(--space-5);
  transition: transform var(--motion-duration-slow) var(--motion-ease);
}

.portfolio-hero__headline-mask.is-pending .portfolio-hero__headline {
  transform: translateY(35%);
}

.portfolio-hero__intro {
  max-inline-size: 34rem;
}

/* The frame owns the rounding and the die-cut so the image itself needs
   neither, matching how every other section on the site frames a photo. */
.portfolio-hero__visual-frame {
  overflow: hidden;
  border-radius: var(--radius-md);
  background: var(--color-bg-raised);
}

.portfolio-hero__image {
  display: block;
  inline-size: 100%;
  block-size: auto;
}

/* ---------------------------------------------------------------------
   Roster
--------------------------------------------------------------------- */

.portfolio-roster__notice {
  max-inline-size: 34rem;
  margin-block-end: var(--space-7);
}

.portfolio-roster__grid {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: var(--space-5);
}

/* min-inline-size: 0 lets a grid item shrink below its content's
   intrinsic width instead of forcing the track wider. */
.portfolio-roster__item {
  min-inline-size: 0;
}

.portfolio-roster__card {
  display: flex;
  flex-direction: column;
  block-size: 100%;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-md);
  text-decoration: none;
  overflow: hidden;
  transition:
    border-color var(--motion-duration-base) var(--motion-ease),
    box-shadow var(--motion-duration-base) var(--motion-ease);
}

.portfolio-roster__card:hover,
.portfolio-roster__card:focus-visible {
  border-color: var(--color-border-strong);
  box-shadow: var(--shadow-sm);
}

/* Not a link: no hover lift to suggest one. */
.portfolio-roster__card--static:hover {
  border-color: var(--color-border);
  box-shadow: none;
}

/* Each card is one roster column wide, so the two rows read as one set,
   and the shorter row is centred so it reads as intentional. */
.portfolio-roster__more {
  list-style: none;
  padding: 0;
  margin: var(--space-5) 0 0;
  display: flex;
  justify-content: center;
  gap: var(--space-5);
}

.portfolio-roster__more .portfolio-roster__item {
  flex: 0 1 calc((100% - 2 * var(--space-5)) / 3);
}

.portfolio-roster__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  block-size: clamp(7rem, 14vw, 11rem);
  padding: clamp(var(--space-4), 3vw, var(--space-6));
}

.portfolio-roster__logo--empty {
  background: var(--color-bg-raised);
}

.portfolio-roster__logo-img {
  max-inline-size: 100%;
  max-block-size: 100%;
  object-fit: contain;
}

/* The rule separates the mark from the words about it, so the logo tile
   reads as artwork rather than as part of the label block. */
.portfolio-roster__body {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-4);
  padding: var(--space-5);
  border-block-start: 1px solid var(--color-border);
  margin-block-start: auto;
}

.portfolio-roster__name {
  color: var(--color-text);
  overflow-wrap: anywhere;
}

.portfolio-roster__action {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  color: var(--color-text-muted);
  white-space: nowrap;
}

.portfolio-roster__arrow {
  font-size: 1.125rem;
  transition: transform var(--motion-duration-fast) var(--motion-ease);
}

html[dir='rtl'] .portfolio-roster__arrow {
  transform: scaleX(-1);
}

.portfolio-roster__card:hover .portfolio-roster__action,
.portfolio-roster__card:focus-visible .portfolio-roster__action {
  color: var(--color-text);
}

/* The arrow travels the way the row reads, so the nudge is written per
   direction rather than mirrored into pointing backwards. */
.portfolio-roster__card:hover .portfolio-roster__arrow,
.portfolio-roster__card:focus-visible .portfolio-roster__arrow {
  transform: translate(0.15rem, -0.15rem);
}

html[dir='rtl'] .portfolio-roster__card:hover .portfolio-roster__arrow,
html[dir='rtl'] .portfolio-roster__card:focus-visible .portfolio-roster__arrow {
  transform: scaleX(-1) translate(0.15rem, -0.15rem);
}

/* ---------------------------------------------------------------------
   Closing
--------------------------------------------------------------------- */

.portfolio-enquiry {
  padding-block: clamp(var(--space-9), 8vw, var(--space-10));
}

.portfolio-enquiry__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(var(--space-6), 5vw, var(--space-9));
}

.portfolio-enquiry__heading {
  color: var(--color-text-on-dark);
  max-inline-size: 20ch;
}

.portfolio-enquiry__body {
  margin-block-start: var(--space-4);
  max-inline-size: 34rem;
  color: var(--color-text-on-dark-muted);
}

.portfolio-enquiry__action {
  flex-shrink: 0;
}

/* ---------------------------------------------------------------------
   Breakpoints — the homepage hero's own split and scale
--------------------------------------------------------------------- */

@media (min-width: 1024px) {
  .portfolio-hero__inner {
    gap: clamp(var(--space-5), 3vw, var(--space-7));
  }

  .portfolio-hero__text {
    flex: 1 1 43%;
  }

  /* No max-inline-size on purpose: a fixed rem cap doesn't scale with the
     viewport the way the font-size clamp does, which leaves bigger text
     crammed into the same narrow column on a wide screen. */
  .portfolio-hero__headline {
    margin-block-end: var(--space-4);
    font-size: clamp(1.75rem, 1.1rem + 1.6vw, 3rem);
  }

  .portfolio-hero__intro {
    max-inline-size: 27rem;
  }

  .portfolio-hero__visual {
    flex: 1 1 57%;
  }
}

@media (max-width: 1023px) {
  .portfolio-hero__inner {
    flex-direction: column;
    align-items: stretch;
  }

  .portfolio-hero__text,
  .portfolio-hero__visual {
    flex: none;
    inline-size: 100%;
  }

  /* Image first once stacked, as on the homepage: the visual is the
     section's opening statement, not a footnote to the copy. */
  .portfolio-hero__visual {
    order: -1;
    margin-block-end: var(--space-6);
  }
}

@media (max-width: 767px) {
  .portfolio-roster__grid {
    grid-template-columns: 1fr;
  }

  /* One column, like the roster above it. */
  .portfolio-roster__more {
    flex-direction: column;
  }

  .portfolio-roster__more .portfolio-roster__item {
    flex-basis: auto;
  }

  .portfolio-enquiry__inner {
    flex-direction: column;
    align-items: flex-start;
  }
}
</style>
