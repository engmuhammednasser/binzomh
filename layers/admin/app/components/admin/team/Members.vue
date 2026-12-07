<script setup lang="ts">
import type { ManagedPerson } from '~~/types/cms'
import { teamThumb } from '~~/shared/utils/cms-lists'

/**
 * The management team, in the order the About page slider shows it.
 * Members can be reordered, added (with a photo) and removed; like every
 * dashboard edit, nothing reaches the site until it is published.
 */
const { t, locale } = useI18n()
const assetUrl = useAssetUrl()
const { draft } = useAdminWorkspace()
const team = computed(() => draft.value?.team ?? [])

const displayName = (person: ManagedPerson) => (locale.value === 'ar' ? person.nameAr || person.nameEn : person.nameEn || person.nameAr) || t('admin.team.unnamed')
const displayRole = (person: ManagedPerson) => locale.value === 'ar' ? person.roleAr || person.roleEn : person.roleEn || person.roleAr

const editingKey = ref<string | null>(null)
// The fields below edit the open entry, or the one being added.
const editing = computed(() => team.value.find(person => person.key === editingKey.value) ?? null)
const adding = ref(false)
const blank = () => ({ nameEn: '', nameAr: '', roleEn: '', roleAr: '', photo: null as ManagedPerson['photo'] | null, position: team.value.length + 1 })
const added = reactive(blank())
const target = computed(() => editing.value ?? added)
const canAdd = computed(() => Boolean((added.nameEn.trim() || added.nameAr.trim()) && added.photo))

function moveTo(key: string, position: number) {
  const list = draft.value!.team
  const from = list.findIndex(person => person.key === key)
  const to = Math.min(Math.max(position - 1, 0), list.length - 1)
  if (from < 0 || from === to) return
  list.splice(to, 0, ...list.splice(from, 1))
}
function edit(key: string) {
  adding.value = false
  editingKey.value = key
}
function startAdding() {
  editingKey.value = null
  Object.assign(added, blank())
  adding.value = true
}
function add() {
  if (!canAdd.value) return
  const { position, photo, ...text } = added
  const key = `member-${Date.now().toString(36)}`
  draft.value!.team.splice(Math.min(Math.max(position - 1, 0), team.value.length), 0, { key, ...text, photo: photo! })
  adding.value = false
  editingKey.value = key
}
function remove(person: ManagedPerson) {
  if (!window.confirm(t('admin.lists.confirmRemove', { name: displayName(person) }))) return
  draft.value!.team.splice(draft.value!.team.indexOf(person), 1)
  if (editingKey.value === person.key) editingKey.value = null
}
const setPhoto = (target: { photo: ManagedPerson['photo'] | null }, image: { src: string, width: number, height: number }) => {
  target.photo = { src: image.src as ManagedPerson['photo']['src'], width: image.width, height: image.height }
}
</script>

<template>
  <section
    id="team-members"
    class="admin-block"
  >
    <div class="admin-block__head">
      <div>
        <h2 class="text-h4 admin-block__title">
          {{ t('admin.team.teamHeading') }}
          <span class="text-small text-muted">({{ team.length }})</span>
        </h2>
        <p class="text-small text-muted">
          {{ t('admin.team.orderHint') }}
        </p>
      </div>
      <button
        type="button"
        class="admin-btn admin-btn--small"
        @click="startAdding"
      >
        {{ t('admin.team.add') }}
      </button>
    </div>

    <ol class="people">
      <li
        v-for="(person, index) in team"
        :key="person.key"
        class="admin-panel person"
        :class="{ 'is-editing': person.key === editingKey }"
      >
        <span
          class="person__position"
          :aria-label="t('admin.lists.position', { n: index + 1 })"
        >{{ index + 1 }}</span>
        <img
          :src="assetUrl(teamThumb(person))"
          width="132"
          height="132"
          alt=""
          class="person__photo"
          loading="lazy"
        >
        <div class="person__text">
          <p class="person__name">
            {{ displayName(person) }}
          </p>
          <p class="text-small text-muted person__role">
            {{ displayRole(person) }}
          </p>
        </div>
        <div class="person__actions">
          <button
            type="button"
            class="admin-btn admin-btn--small"
            :disabled="index === 0"
            :aria-label="t('admin.lists.moveUp', { name: displayName(person) })"
            @click="moveTo(person.key, index)"
          >
            <span aria-hidden="true">↑</span>
          </button>
          <button
            type="button"
            class="admin-btn admin-btn--small"
            :disabled="index === team.length - 1"
            :aria-label="t('admin.lists.moveDown', { name: displayName(person) })"
            @click="moveTo(person.key, index + 2)"
          >
            <span aria-hidden="true">↓</span>
          </button>
          <button
            type="button"
            class="admin-btn admin-btn--small"
            @click="edit(person.key)"
          >
            {{ t('admin.common.edit') }}
            <span class="visually-hidden">{{ displayName(person) }}</span>
          </button>
        </div>
      </li>
    </ol>

    <section
      v-if="editing || adding"
      class="admin-panel admin-editor"
      :aria-label="editing ? t('admin.team.editing', { name: displayName(editing) }) : t('admin.team.add')"
    >
      <div class="admin-editor__head">
        <h3 class="text-h4 admin-editor__title">
          {{ editing ? t('admin.team.editing', { name: displayName(editing) }) : t('admin.team.add') }}
        </h3>
        <button
          type="button"
          class="admin-btn admin-btn--small"
          @click="editingKey = null; adding = false"
        >
          {{ t('admin.common.close') }}
        </button>
      </div>
      <fieldset
        class="admin-pair"
      >
        <legend class="admin-field__label">
          {{ t('admin.team.name') }}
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

      <fieldset
        class="admin-pair"
      >
        <legend class="admin-field__label">
          {{ t('admin.team.role') }}
        </legend>
        <label class="admin-field">
          <span class="text-small text-muted">{{ t('admin.common.english') }}</span>
          <input
            v-model="target.roleEn"
            class="admin-field__input"
            dir="ltr"
            lang="en"
          >
        </label>
        <label class="admin-field">
          <span class="text-small text-muted">{{ t('admin.common.arabic') }}</span>
          <input
            v-model="target.roleAr"
            class="admin-field__input"
            dir="rtl"
            lang="ar"
          >
        </label>
      </fieldset>

      <div
        class="admin-field"
      >
        <span class="admin-field__label">{{ t('admin.team.photo') }}</span>
        <AdminListPicture
          :src="target.photo?.src"
          :label="t('admin.team.choosePhoto')"
          round
          @pick="setPhoto(target, $event)"
        />
      </div>

      <label class="admin-field">
        <span class="admin-field__label">{{ t('admin.team.position') }}</span>
        <select
          v-if="editing"
          class="admin-field__input editor__position"
          :value="team.indexOf(editing) + 1"
          @change="moveTo(editing.key, Number(($event.target as HTMLSelectElement).value))"
        >
          <option
            v-for="n in team.length"
            :key="n"
            :value="n"
          >{{ n }}</option>
        </select>
        <select
          v-else
          v-model.number="added.position"
          class="admin-field__input editor__position"
        >
          <option
            v-for="n in team.length + 1"
            :key="n"
            :value="n"
          >{{ n }}</option>
        </select>
      </label>

      <div class="admin-editor__foot editor__foot">
        <button
          v-if="!editing"
          type="button"
          class="admin-btn"
          :disabled="!canAdd"
          @click="add"
        >
          {{ t('admin.team.addConfirm') }}
        </button>
        <p
          v-if="!editing && !canAdd"
          class="text-small text-muted"
        >
          {{ t('admin.team.addNeeds') }}
        </p>
        <button
          v-if="editing"
          type="button"
          class="admin-btn admin-btn--small"
          @click="remove(editing)"
        >
          {{ t('admin.lists.remove') }}
          <span class="visually-hidden">{{ displayName(editing) }}</span>
        </button>
      </div>
    </section>
  </section>
</template>

<style scoped>
.people {
  list-style: none;
  padding: 0;
  margin: 0;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(min(100%, 22rem), 1fr));
  gap: var(--space-3);
}

.person {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-3) var(--space-4);
}

.person.is-editing {
  border-color: var(--color-text);
}

.person__position {
  flex: 0 0 auto;
  min-inline-size: 2ch;
  font-weight: 600;
  font-variant-numeric: tabular-nums;
}

.person__photo {
  flex: 0 0 auto;
  inline-size: 3rem;
  block-size: 3rem;
  border-radius: 999px;
  object-fit: cover;
  background: var(--color-bg-raised);
}

.person__text {
  flex: 1;
  min-inline-size: 0;
}

.person__name {
  margin: 0;
  font-weight: 600;
}

.person__role {
  margin: 0;
}

.person__actions {
  display: flex;
  gap: var(--space-2);
}

.editor__position {
  max-inline-size: 8rem;
}

.editor__foot {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}
</style>
