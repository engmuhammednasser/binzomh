<script setup lang="ts">
import type { NetworkPageContent } from '~~/types/network'

const props = defineProps<{ content: NetworkPageContent }>()
// An entry earns its place with a name or with artwork. Three marks in
// the company profile's channel slides are real, approved logos that the
// profile never identifies — they have no name to filter on, so requiring
// one dropped them silently. See docs/unresolved-content-approvals.md
// item 9.
const approvedPartners = computed(() =>
  props.content.partners.names.filter(partner =>
    partner.status === 'approved' && (partner.name?.trim() || partner.logo),
  ),
)
// One row per channel, in the channels' own order. A channel with no
// approved entry renders no row.
const partnerGroups = computed(() =>
  props.content.channels
    .map(channel => ({ channel, partners: approvedPartners.value.filter(partner => partner.channel === channel.id) }))
    .filter(group => group.partners.length),
)
const assetUrl = useAssetUrl()
</script>

<template>
  <div class="network-experience">
    <!--
      The page's only h1, kept for screen readers and search engines: the
      hero that showed it was removed at the team's request (2026-10-27),
      and the partner logos open the page on their own.
    -->
    <h1 class="visually-hidden">
      {{ content.title }}
    </h1>

    <section class="network-partners surface-alt">
      <BaseContainer>
        <MotionReveal class="network-partners__head">
          <h2 class="text-h2">
            {{ content.partners.heading }}
          </h2>
          <p class="text-body-lg text-muted">
            {{ content.partners.body }}
          </p>
        </MotionReveal>
        <template v-if="partnerGroups.length">
          <!--
            Laid out as the company profile's "Main Partners & Customers"
            slide: a band per channel holding the channel's icon and name,
            then its logos. The name is a real heading, so each band is
            reachable by heading navigation and labels its own logo list.
          -->
          <div class="network-partners__channels">
            <div
              v-for="group in partnerGroups"
              :key="group.channel.id"
              class="network-partners__channel"
            >
              <div class="network-partners__channel-head">
                <!-- Decorative: the heading beside it names the channel. -->
                <span class="network-partners__icon">
                  <NetworkChannelIcon :name="group.channel.icon" />
                </span>
                <h3
                  :id="`partners-${group.channel.id}`"
                  class="text-h4"
                >
                  {{ group.channel.name }}
                </h3>
              </div>
              <ul
                class="network-partners__logos"
                :aria-labelledby="`partners-${group.channel.id}`"
              >
                <li
                  v-for="partner in group.partners"
                  :key="partner.logo?.src ?? partner.name"
                  class="network-partners__logo"
                >
                  <!--
                    An unnamed mark renders decoratively: alt text has to say
                    something true, and "which company this is" is exactly what
                    nobody has confirmed. A sighted reader may recognise it; a
                    screen reader is told nothing rather than a guess.
                  -->
                  <img
                    v-if="partner.logo"
                    :src="assetUrl(partner.logo.src)"
                    :width="partner.logo.width"
                    :height="partner.logo.height"
                    :alt="partner.name ?? ''"
                    :aria-hidden="partner.name ? undefined : 'true'"
                    decoding="async"
                    loading="lazy"
                  >
                  <span
                    v-else
                    class="text-small"
                  >{{ partner.name }}</span>
                </li>
              </ul>
            </div>
          </div>
          <p
            v-if="content.partners.note"
            class="text-small text-muted network-partners__note"
          >
            {{ content.partners.note }}
          </p>
        </template>
        <div
          v-else
          class="network-partners__pending"
        >
          <p class="text-label">
            {{ content.partners.pendingLabel }}
          </p>
          <p class="text-small text-muted">
            {{ content.partners.pendingBody }}
          </p>
        </div>
      </BaseContainer>
    </section>

    <!--
      Surface rhythm: partners (alt) → channels (base) → enquiry (inverse).
      The hero and the "reach" statement that sat between these were
      removed at the team's request (2026-10-27); the channels band moved
      to the base surface so the two remaining bands do not merge.
    -->
    <NetworkChannels
      :heading="content.channelsHeading"
      :channels="content.channels"
    />

    <section class="network-enquiry surface-inverse">
      <BaseContainer class="network-enquiry__inner">
        <MotionReveal class="network-enquiry__text">
          <h2 class="text-h1 network-enquiry__heading">
            {{ content.enquiry.heading }}
          </h2>
          <p class="text-body-lg network-enquiry__body">
            {{ content.enquiry.body }}
          </p>
        </MotionReveal>
        <MotionReveal
          :delay="120"
          class="network-enquiry__action"
        >
          <BaseButton
            :to="content.enquiry.cta.to"
            variant="primary-bordered"
          >
            {{ content.enquiry.cta.label }}
          </BaseButton>
        </MotionReveal>
      </BaseContainer>
    </section>
  </div>
</template>

<style scoped>
.network-partners {
  padding-block: var(--space-section);
}

.network-enquiry {
  padding-block: clamp(var(--space-9), 8vw, var(--space-10));
}

.network-enquiry__inner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: clamp(var(--space-6), 5vw, var(--space-9));
}

.network-enquiry__heading {
  color: var(--color-text-on-dark);
  max-inline-size: 20ch;
}

.network-enquiry__body {
  margin-block-start: var(--space-4);
  max-inline-size: 34rem;
  color: var(--color-text-on-dark-muted);
}

.network-enquiry__action {
  flex-shrink: 0;
}

.network-partners__head {
  max-inline-size: 34rem;
  margin-block-end: var(--space-7);
}

.network-partners p {
  margin-block-start: var(--space-4);
}

.network-partners__pending {
  padding: var(--space-6);
  border: 1px dashed var(--color-border-strong);
}

.network-partners__pending p:first-child {
  margin-block-start: 0;
}

/* A band per channel: the head sits in a fixed column so every row's
   logos start on the same line, and the logos wrap within their own
   column when a channel outgrows it. */
.network-partners__channels {
  display: grid;
  gap: var(--space-4);
}

.network-partners__channel {
  display: grid;
  grid-template-columns: 14rem minmax(0, 1fr);
  align-items: center;
  gap: var(--space-6);
  padding: var(--space-4) var(--space-5);
  background: var(--color-bg-raised);
  border-radius: var(--radius-md);
}

.network-partners__channel-head {
  display: flex;
  align-items: center;
  gap: var(--space-4);
}

/* Same hairline silver ring as the homepage channel cards. */
.network-partners__icon {
  flex-shrink: 0;
  display: flex;
  inline-size: 4.5rem;
  block-size: 4.5rem;
  padding: var(--space-3);
  color: var(--color-text);
  border: 1px solid transparent;
  border-radius: 999px;
  background:
    linear-gradient(var(--color-bg), var(--color-bg)) padding-box,
    var(--gradient-silver) border-box;
}

.network-partners__icon svg {
  inline-size: 100%;
  block-size: 100%;
}

/* Source logos (public/logos/partners/) are already circular badges on
   transparent corners, cut from the profile's channel slides at ~130-200px,
   so each fills a circle of its own and shows in its original colours, as
   on the slide. See docs/unresolved-content-approvals.md item 9 for the
   scoped approval. */
.network-partners__logos {
  list-style: none;
  padding: 0;
  margin: 0;
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.network-partners__logo {
  display: flex;
  align-items: center;
  justify-content: center;
  inline-size: 4rem;
  block-size: 4rem;
  overflow: hidden;
  background: var(--color-bg);
  border: 1px solid var(--color-border);
  border-radius: 999px;
}

.network-partners__logo img {
  inline-size: 100%;
  block-size: 100%;
  object-fit: contain;
}

/* A name-only entry has no artwork to fill the circle. */
.network-partners__logo span {
  padding: var(--space-2);
  text-align: center;
  overflow-wrap: anywhere;
}

.network-partners__note {
  margin-block-start: var(--space-6);
  max-inline-size: 34rem;
}

@media (max-width: 767px) {
  .network-enquiry__inner {
    flex-direction: column;
    align-items: flex-start;
  }

  /* Stacked: the head above its logos, so the logos get the full width. */
  .network-partners__channel {
    grid-template-columns: minmax(0, 1fr);
    gap: var(--space-4);
    padding: var(--space-4);
  }

  .network-partners__icon {
    inline-size: 3.5rem;
    block-size: 3.5rem;
    padding: var(--space-2);
  }
}
</style>
