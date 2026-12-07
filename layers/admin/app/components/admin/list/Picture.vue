<script setup lang="ts">
import type { ReplacementError } from '../../../composables/useAdminImages'
import { ACCEPTED_IMAGE_TYPES, validateImageFile } from '../../../../utils/image-validation'

/**
 * Upload a new picture, or choose one already uploaded, for one entry of a
 * managed list (a team member's photo, a partner's logo). The page that
 * uses it must call useAdminMedia() to provide the library.
 */
const props = defineProps<{ src?: string, label: string, round?: boolean }>()
const emit = defineEmits<{ pick: [image: { src: string, width: number, height: number }] }>()

const { t } = useI18n()
const assetUrl = useAssetUrl()
const upload = useAdminUpload()
const { loadUploads } = useAdminMediaContext()
const busy = ref(false)
const error = ref<ReplacementError | null>(null)
const picking = ref(false)

async function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  // Cleared so choosing the same file again still fires a change.
  input.value = ''
  if (!file || busy.value) return
  error.value = validateImageFile(file)
  if (error.value) return
  busy.value = true
  const image = await upload(file)
  busy.value = false
  if (!image) {
    error.value = 'read'
    return
  }
  emit('pick', image)
  await loadUploads()
}
</script>

<template>
  <div class="picture">
    <div
      class="picture__art"
      :class="{ 'picture__art--round': round }"
    >
      <img
        v-if="props.src"
        :src="assetUrl(props.src)"
        alt=""
      >
      <span
        v-else
        class="text-small text-muted"
      >{{ t('admin.lists.noPicture') }}</span>
    </div>
    <div class="picture__actions">
      <label class="admin-btn admin-btn--small picture__upload">
        <input
          type="file"
          class="picture__input"
          :disabled="busy"
          :accept="ACCEPTED_IMAGE_TYPES.join(',')"
          @change="onFile"
        >
        {{ t('admin.lists.upload') }}
        <span class="visually-hidden">{{ label }}</span>
      </label>
      <button
        type="button"
        class="admin-btn admin-btn--small"
        :disabled="busy"
        @click="picking = true"
      >
        {{ t('admin.media.fromLibrary') }}
        <span class="visually-hidden">{{ label }}</span>
      </button>
    </div>
    <p
      v-if="busy"
      class="text-small text-muted"
      role="status"
    >
      {{ t('admin.lists.uploading') }}
    </p>
    <p
      v-if="error"
      class="text-small picture__error"
      role="alert"
    >
      {{ t(`admin.images.errors.${error}`) }}
    </p>
    <AdminMediaPicker
      :open="picking"
      :heading="label"
      :kinds="['upload']"
      :taken="props.src ? [props.src] : []"
      @pick="emit('pick', $event)"
      @close="picking = false"
    />
  </div>
</template>

<style scoped>
.picture {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-3);
}

.picture__art {
  display: grid;
  place-items: center;
  inline-size: 5rem;
  block-size: 5rem;
  padding: var(--space-2);
  border-radius: var(--radius-sm);
  background: #f7f7f5;
  overflow: hidden;
}

.picture__art--round {
  padding: 0;
  border-radius: 999px;
}

.picture__art img {
  max-inline-size: 100%;
  max-block-size: 100%;
  object-fit: contain;
}

.picture__art--round img {
  inline-size: 100%;
  block-size: 100%;
  object-fit: cover;
}

.picture__actions {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.picture__upload {
  position: relative;
  cursor: pointer;
}

.picture__upload:focus-within {
  outline: 2px solid var(--color-focus-ring);
  outline-offset: 2px;
}

.picture__input {
  position: absolute;
  inline-size: 1px;
  block-size: 1px;
  opacity: 0;
}

.picture__error {
  flex-basis: 100%;
  margin: 0;
  color: var(--admin-error-text);
}
</style>
