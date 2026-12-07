<script setup lang="ts">
import type { ManagedPartner } from '~~/types/cms'
import { networkContent as networkEn } from '~~/content/en/network'
import { networkContent as networkAr } from '~~/content/ar/network'

/**
 * Client and partner logos, one row per channel exactly as the network
 * page shows them: channels in their own order, logos in list order within
 * each. Logos can be reordered inside a channel, moved to another channel,
 * added and removed.
 */
const { t, locale } = useI18n()
const assetUrl = useAssetUrl()
const { draft } = useAdminWorkspace()
const partners = computed(() => draft.value?.partners ?? [])

const channelName = (id: string) => (locale.value === 'ar' ? networkAr : networkEn).channels.find(channel => channel.id === id)?.name ?? id
const groups = computed(() => networkEn.channels.map(channel => ({
  id: channel.id,
  name: channelName(channel.id),
  items: partners.value.filter(partner => partner.channel === channel.id),
})))
// Replacements made under Media still apply to the approved files.
const artOf = (partner: ManagedPartner) => draft.value?.logos[partner.logo.src] ?? partner.logo
const nameOf = (partner: ManagedPartner) => (locale.value === 'ar' ? partner.nameAr || partner.nameEn : partner.nameEn || partner.nameAr) || t('admin.team.unnamed')

const editingKey = ref<string | null>(null)
// The fields below edit the open entry, or the one being added.
const editing = computed(() => partners.value.find(partner => partner.key === editingKey.value) ?? null)
const addingTo = ref<ManagedPartner['channel'] | null>(null)
const added = reactive({ nameEn: '', nameAr: '', logo: null as ManagedPartner['logo'] | null })
const target = computed(() => editing.value ?? added)

/** Swap with the neighbour in the same channel; other channels' entries keep their places. */
function move(partner: ManagedPartner, step: -1 | 1) {
  const list = draft.value!.partners
  const same = list.filter(entry => entry.channel === partner.channel)
  const neighbour = same[same.indexOf(partner) + step]
  if (!neighbour) return
  const a = list.indexOf(partner)
  const b = list.indexOf(neighbour)
  list[a] = neighbour
  list[b] = partner
}
/** Moving to another channel puts the logo at the end of that row. */
function setChannel(partner: ManagedPartner, channel: ManagedPartner['channel']) {
  const list = draft.value!.partners
  list.splice(list.indexOf(partner), 1)
  partner.channel = channel
  list.push(partner)
}
function startAdding(channel: ManagedPartner['channel']) {
  editingKey.value = null
  Object.assign(added, { nameEn: '', nameAr: '', logo: null })
  addingTo.value = channel
}
function add() {
  if (!addingTo.value || !added.logo) return
  const key = `partner-${Date.now().toString(36)}`
  draft.value!.partners.push({ key, channel: addingTo.value, nameEn: added.nameEn.trim(), nameAr: added.nameAr.trim(), logo: added.logo })
  addingTo.value = null
  editingKey.value = key
}
function remove(partner: ManagedPartner) {
  if (!window.confirm(t('admin.lists.confirmRemove', { name: nameOf(partner) }))) return
  draft.value!.partners.splice(draft.value!.partners.indexOf(partner), 1)
  editingKey.value = null
}
function edit(key: string) {
  addingTo.value = null
  editingKey.value = key
}
const setLogo = (target: { logo: ManagedPartner['logo'] | null }, image: { src: string, width: number, height: number }) => {
  target.logo = { src: image.src as ManagedPartner['logo']['src'], width: image.width, height: image.height }
}
</script>

<template>
  <section
    id="partner-logos"
    class="admin-block"
  >
    <div class="admin-block__head">
      <div>
        <h2 class="text-h4 admin-block__title">
          {{ t('admin.team.logosHeading') }}
          <span class="text-small text-muted">({{ partners.length }})</span>
        </h2>
        <p class="text-small text-muted">
          {{ t('admin.team.logosHint') }}
        </p>
      </div>
    </div>

    <section
      v-for="group in groups"
      :key="group.id"
      class="channel"
      :aria-labelledby="`channel-${group.id}`"
    >
      <div class="channel__head">
        <h3
          :id="`channel-${group.id}`"
          class="channel__title"
        >
          {{ group.name }} <span class="text-small text-muted">({{ group.items.length }})</span>
        </h3>
        <button
          type="button"
          class="admin-btn admin-btn--small"
          @click="startAdding(group.id)"
        >
          {{ t('admin.team.addLogo') }}
          <span class="visually-hidden">{{ group.name }}</span>
        </button>
      </div>

      <ol class="logos">
        <li
          v-for="(partner, index) in group.items"
          :key="partner.key"
          class="admin-panel logo-card"
          :class="{ 'is-editing': partner.key === editingKey }"
        >
          <div class="logo-card__art">
            <img
              :src="assetUrl(artOf(partner).src)"
              :width="artOf(partner).width"
              :height="artOf(partner).height"
              alt=""
              loading="lazy"
            >
          </div>
          <p
            class="text-small logo-card__name"
            dir="auto"
          >
            <span class="text-muted">{{ index + 1 }}.</span> {{ nameOf(partner) }}
          </p>
          <div class="logo-card__actions">
            <button
              type="button"
              class="admin-btn admin-btn--small"
              :disabled="index === 0"
              :aria-label="t('admin.lists.moveEarlier', { name: nameOf(partner) })"
              @click="move(partner, -1)"
            >
              <span
                aria-hidden="true"
                class="logo-card__arrow"
              >←</span>
            </button>
            <button
              type="button"
              class="admin-btn admin-btn--small"
              :disabled="index === group.items.length - 1"
              :aria-label="t('admin.lists.moveLater', { name: nameOf(partner) })"
              @click="move(partner, 1)"
            >
              <span
                aria-hidden="true"
                class="logo-card__arrow"
              >→</span>
            </button>
            <button
              type="button"
              class="admin-btn admin-btn--small"
              @click="edit(partner.key)"
            >
              {{ t('admin.common.edit') }}
              <span class="visually-hidden">{{ nameOf(partner) }}</span>
            </button>
          </div>
        </li>
      </ol>

      <section
        v-if="(editing && editing.channel === group.id) || addingTo === group.id"
        class="admin-panel admin-editor"
        :aria-label="editing ? t('admin.team.editingLogo', { name: nameOf(editing) }) : t('admin.team.addLogoTo', { channel: group.name })"
      >
        <div class="admin-editor__head">
          <h4 class="text-h4 admin-editor__title">
            {{ editing ? t('admin.team.editingLogo', { name: nameOf(editing) }) : t('admin.team.addLogoTo', { channel: group.name }) }}
          </h4>
          <button
            type="button"
            class="admin-btn admin-btn--small"
            @click="editingKey = null; addingTo = null"
          >
            {{ t('admin.common.close') }}
          </button>
        </div>
        <div
          class="admin-field"
        >
          <span class="admin-field__label">{{ t('admin.team.logo') }}</span>
          <AdminListPicture
            :src="target.logo ? (editing ? artOf(editing).src : target.logo.src) : undefined"
            :label="t('admin.team.chooseLogo')"
            @pick="setLogo(target, $event)"
          />
        </div>
        <fieldset
          class="admin-pair"
        >
          <legend class="admin-field__label">
            {{ t('admin.team.name') }} <span class="text-small text-muted">{{ t('admin.team.nameOptional') }}</span>
          </legend>
          <label class="admin-field">
            <span class="text-small text-muted">{{ t('admin.common.english') }}</span>
            <input
              v-model="target.nameEn"
              class="admin-field__input"
              dir="ltr"
              lang="en"
            >
          </label>
          <label class="admin-field">
            <span class="text-small text-muted">{{ t('admin.common.arabic') }}</span>
            <input
              v-model="target.nameAr"
              class="admin-field__input"
              dir="rtl"
              lang="ar"
            >
          </label>
        </fieldset>

        <label
          v-if="editing"
          class="admin-field"
        >
          <span class="admin-field__label">{{ t('admin.team.channel') }}</span>
          <select
            class="admin-field__input channel__select"
            :value="editing.channel"
            @change="setChannel(editing, ($event.target as HTMLSelectElement).value as ManagedPartner['channel'])"
          >
            <option
              v-for="option in groups"
              :key="option.id"
              :value="option.id"
            >{{ option.name }}</option>
          </select>
        </label>

        <div class="admin-editor__foot channel__foot">
          <button
            v-if="!editing"
            type="button"
            class="admin-btn"
            :disabled="!added.logo"
            @click="add"
          >
            {{ t('admin.team.addLogoConfirm') }}
          </button>
          <p
            v-if="!editing && !added.logo"
            class="text-small text-muted"
          >
            {{ t('admin.team.addLogoNeeds') }}
          </p>
          <button
            v-if="editing"
            type="button"
            class="admin-btn admin-btn--small"
            @click="remove(editing)"
          >
            {{ t('admin.lists.remove') }}
            <span class="visually-hidden">{{ nameOf(editing) }}</span>
          </button>
        </div>
      </section>
    </section>
  </section>
</template>

<style scoped>
.channel {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  margin-block-end: var(--space-6);
}

.channel__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.channel__title {
  margin: 0;
  font-size: var(--font-size-body);
  font-weight: 600;
}

.channel__select {
  max-inline-size: 16rem;
}

.channel__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.logos {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(10rem, 1fr));
  gap: var(--space-3);
}

.logo-card {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: var(--space-2);
  padding: var(--space-3);
}

.logo-card.is-editing {
  border-color: var(--color-text);
}

.logo-card__art {
  display: grid;
  place-items: center;
  inline-size: 100%;
  block-size: 5rem;
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  background: #f7f7f5;
}

/* Fixed caps rather than max-*: 100%: the grid row sizing this box is
   auto, so a percentage max height has nothing definite to resolve
   against and the artwork rendered at its full intrinsic size. */
.logo-card__art img {
  inline-size: auto;
  block-size: auto;
  max-inline-size: 100%;
  max-block-size: 4rem;
  object-fit: contain;
}

.logo-card__name {
  margin: 0;
  font-weight: 600;
}

.logo-card__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

/* "Earlier" points toward the start of the row in either direction. */
.logo-card__arrow:dir(rtl) {
  display: inline-block;
  transform: scaleX(-1);
}
</style>
