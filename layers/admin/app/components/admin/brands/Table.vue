<script setup lang="ts">
import type { BrandProfile } from '~~/types/brands'
import type { BrandLogo } from '~~/types/content'

defineProps<{ brands: BrandProfile[], editingSlug: string | null }>()
const emit = defineEmits<{ edit: [brand: BrandProfile] }>()

const { t } = useI18n()
const assetUrl = useAssetUrl()
const { draft } = useAdminWorkspace()
// The draft's artwork for this logo (changed under Media), or the approved file.
const logoOf = (logo: BrandLogo) => draft.value?.logos[logo.src] ?? logo

// The table order is the order the site shows the brands in.
function move(index: number, step: -1 | 1) {
  const list = draft.value?.brands
  const target = index + step
  if (!list || target < 0 || target >= list.length) return
  list.splice(target, 0, ...list.splice(index, 1))
}
</script>

<template>
  <div class="admin-panel admin-table-wrap">
    <table class="admin-table">
      <thead>
        <tr>
          <th scope="col">
            {{ t('admin.brands.order') }}
          </th>
          <th scope="col">
            {{ t('admin.brands.logo') }}
          </th>
          <th scope="col">
            {{ t('admin.brands.name') }}
          </th>
          <th scope="col">
            {{ t('admin.brands.website') }}
          </th>
          <th scope="col">
            {{ t('admin.brands.visibility') }}
          </th>
          <th scope="col">
            <span class="visually-hidden">{{ t('admin.common.edit') }}</span>
          </th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="(brand, index) in brands"
          :id="`brand-${brand.slug}`"
          :key="brand.slug"
          :class="{ 'is-editing': brand.slug === editingSlug }"
        >
          <td>
            <div class="order">
              <span class="order__position">{{ index + 1 }}</span>
              <button
                type="button"
                class="admin-btn admin-btn--small"
                :disabled="index === 0"
                :aria-label="t('admin.brands.moveUp', { name: brand.name })"
                @click="move(index, -1)"
              >
                <span aria-hidden="true">↑</span>
              </button>
              <button
                type="button"
                class="admin-btn admin-btn--small"
                :disabled="index === brands.length - 1"
                :aria-label="t('admin.brands.moveDown', { name: brand.name })"
                @click="move(index, 1)"
              >
                <span aria-hidden="true">↓</span>
              </button>
            </div>
          </td>
          <td>
            <img
              v-if="brand.logo"
              :src="assetUrl(logoOf(brand.logo).src)"
              :width="logoOf(brand.logo).width"
              :height="logoOf(brand.logo).height"
              alt=""
              class="logo"
            >
            <span
              v-else
              class="text-small text-muted"
            >{{ t('admin.brands.noLogo') }}</span>
          </td>
          <th scope="row">
            {{ brand.name }}
          </th>
          <td class="website">
            <a
              v-if="brand.website"
              :href="brand.website"
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
            >{{ brand.website }}</a>
            <span
              v-else
              class="text-small text-muted"
            >{{ t('admin.brands.noWebsite') }}</span>
          </td>
          <td>
            <span :class="brand.hidden ? 'text-muted' : undefined">
              {{ brand.hidden ? t('admin.brands.hidden') : t('admin.brands.shown') }}
            </span>
          </td>
          <td>
            <button
              type="button"
              class="admin-btn admin-btn--small"
              @click="emit('edit', brand)"
            >
              {{ t('admin.common.edit') }}
              <span class="visually-hidden">{{ brand.name }}</span>
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>

<style scoped>
.admin-table td,
.admin-table th {
  white-space: nowrap;
}

.admin-table tr.is-editing {
  background: var(--color-bg-raised);
}

.order {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.order__position {
  min-inline-size: 1.5ch;
  font-variant-numeric: tabular-nums;
}

.website {
  max-inline-size: 18rem;
  overflow: hidden;
  text-overflow: ellipsis;
}

.logo {
  display: block;
  inline-size: 3rem;
  block-size: 3rem;
  object-fit: contain;
  padding: 0.25rem;
  border-radius: 6px;
  background: #f7f7f5;
}

.admin-table tr:target {
  background: var(--color-bg-raised);
  box-shadow: inset 3px 0 0 var(--admin-accent);
  scroll-margin-block-start: 2rem;
}

.admin-table tr:target:dir(rtl) {
  box-shadow: inset -3px 0 0 var(--admin-accent);
}
</style>
