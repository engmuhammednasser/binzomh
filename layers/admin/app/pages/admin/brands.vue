<script setup lang="ts">
const { draft } = useAdminWorkspace()
const brandProfiles = computed(() => draft.value?.brands ?? [])

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })
// The add form and editor pick logos from the media library.
useAdminMedia()

const { t } = useI18n()

useHead({ title: () => t('admin.brands.heading') })

const editingSlug = ref<string | null>(useRoute().hash.replace('#brand-', '') || null)
const adding = ref(false)
function startAdding() {
  editingSlug.value = null
  adding.value = true
}
function edit(slug: string) {
  adding.value = false
  editingSlug.value = slug
}
const editing = computed(() => brandProfiles.value.find(brand => brand.slug === editingSlug.value) ?? null)
</script>

<template>
  <div>
    <AdminPageHeader
      :heading="t('admin.brands.heading')"
      :intro="t('admin.brands.intro')"
    />

    <button
      type="button"
      class="admin-btn admin-btn--primary add"
      @click="startAdding"
    >
      {{ t('admin.brands.add') }}
    </button>

    <AdminBrandsTable
      :brands="brandProfiles"
      :editing-slug="editingSlug"
      @edit="brand => edit(brand.slug)"
    />

    <AdminBrandsAdd
      v-if="adding"
      @added="edit"
      @close="adding = false"
    />

    <AdminBrandsEditor
      v-if="editing"
      :brand="editing"
      @close="editingSlug = null"
    />
  </div>
</template>

<style scoped>
.add {
  margin-block-end: var(--space-4);
}
</style>
