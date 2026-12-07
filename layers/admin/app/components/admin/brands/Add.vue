<script setup lang="ts">
import type { BrandLogo } from '~~/types/content'

/** Adds a brand to the end of the roster; it reaches the site once published. */
const emit = defineEmits<{ added: [slug: string], close: [] }>()

const { t } = useI18n()
const { draft } = useAdminWorkspace()
const added = reactive({ name: '', website: '', logo: null as BrandLogo | null })
const canAdd = computed(() => Boolean(added.name.trim() && added.logo))

/** A readable, unique key from the name (Latin letters and digits), or a generated one. */
function slugFor(name: string) {
  const base = name.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 40) || 'brand'
  const taken = new Set(draft.value!.brands.map(brand => brand.slug))
  let slug = base
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`
  return slug
}
function add() {
  if (!canAdd.value) return
  const slug = slugFor(added.name)
  draft.value!.brands.push({ status: 'draft', slug, name: added.name.trim(), website: added.website.trim(), custom: true, logo: added.logo! })
  emit('added', slug)
}
</script>

<template>
  <section
    class="admin-panel admin-editor"
    :aria-label="t('admin.brands.add')"
  >
    <div class="admin-editor__head">
      <h2 class="text-h4 admin-editor__title">
        {{ t('admin.brands.add') }}
      </h2>
      <button
        type="button"
        class="admin-btn admin-btn--small"
        @click="emit('close')"
      >
        {{ t('admin.common.close') }}
      </button>
    </div>

    <div class="admin-field">
      <span class="admin-field__label">{{ t('admin.brands.logo') }}</span>
      <AdminListPicture
        :src="added.logo?.src"
        :label="t('admin.brands.chooseLogo')"
        @pick="image => added.logo = image as BrandLogo"
      />
    </div>

    <label class="admin-field">
      <span class="admin-field__label">{{ t('admin.brands.name') }}</span>
      <input
        v-model="added.name"
        class="admin-field__input"
        type="text"
        maxlength="150"
      >
    </label>

    <label class="admin-field">
      <span class="admin-field__label">{{ t('admin.brands.website') }}</span>
      <input
        v-model="added.website"
        class="admin-field__input"
        type="url"
        inputmode="url"
        dir="ltr"
        placeholder="https://"
        aria-describedby="brand-add-website-help"
      >
      <span
        id="brand-add-website-help"
        class="text-small text-muted"
      >{{ t('admin.brands.websiteHelp') }}</span>
    </label>

    <div class="admin-editor__foot">
      <button
        type="button"
        class="admin-btn admin-btn--primary"
        :disabled="!canAdd"
        @click="add"
      >
        {{ t('admin.brands.addConfirm') }}
      </button>
      <p
        v-if="!canAdd"
        class="text-small text-muted"
      >
        {{ t('admin.brands.addNeeds') }}
      </p>
    </div>
  </section>
</template>
