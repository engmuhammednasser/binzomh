<script setup lang="ts">
import { formatReceived } from '../../composables/useAdminEnquiries'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const { t, locale } = useI18n()
const store = useAdminEnquirySettings()
const { settings, busy, error, notice } = store
const { session } = useAdminSession()
// Who is emailed customers' details is for owners only (the API enforces it too).
const readOnly = computed(() => busy.value || session.value?.role !== 'owner')
await store.refresh()

useHead({ title: () => t('admin.enquirySettings.heading') })

const newEmail = ref('')
const editingId = ref<string | null>(null)
const editValue = ref('')
const removingId = ref<string | null>(null)
const enabledCount = computed(() => settings.value?.recipients.filter(item => item.enabled).length ?? 0)
const full = computed(() => !!settings.value && settings.value.recipients.length >= settings.value.maxRecipients)

async function add() {
  if (await store.add(newEmail.value)) newEmail.value = ''
}
function startEdit(id: string, email: string) {
  editingId.value = id
  editValue.value = email
  removingId.value = null
  nextTick(() => document.getElementById(`recipient-edit-${id}`)?.focus())
}
async function saveEdit(id: string) {
  if (await store.update(id, { email: editValue.value })) editingId.value = null
}
async function remove(id: string) {
  if (await store.remove(id)) removingId.value = null
}
const checked = (event: Event) => (event.target as HTMLInputElement).checked
const when = (iso: string | null) => (iso ? formatReceived(iso, locale.value) : '')
</script>

<template>
  <div class="page">
    <AdminPageHeader
      :heading="t('admin.enquirySettings.heading')"
      :intro="t('admin.enquirySettings.intro')"
    />

    <!-- One live region for outcomes; errors are assertive, successes polite. -->
    <p
      v-if="error"
      class="message message--error"
      role="alert"
    >
      {{ error }}
    </p>
    <p
      class="message"
      role="status"
    >
      {{ notice }}
    </p>

    <p
      v-if="session?.role !== 'owner'"
      class="message"
    >
      {{ t('admin.enquirySettings.ownersOnly') }}
    </p>

    <div
      v-if="settings"
      class="sections"
    >
      <section
        class="admin-panel section"
        aria-labelledby="form-heading"
      >
        <h2
          id="form-heading"
          class="section__title"
        >
          {{ t('admin.enquirySettings.form.heading') }}
        </h2>
        <p class="section__note">
          {{ settings.formWired ? t('admin.enquirySettings.form.note') : t('admin.enquirySettings.form.notWired') }}
        </p>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settings.formEnabled"
            :disabled="readOnly || !settings.formWired"
            @change="store.setForm(checked($event))"
          >
          <span>{{ t('admin.enquirySettings.form.toggle') }}</span>
        </label>
      </section>

      <section
        class="admin-panel section"
        aria-labelledby="notify-heading"
      >
        <h2
          id="notify-heading"
          class="section__title"
        >
          {{ t('admin.enquirySettings.notify.heading') }}
        </h2>
        <p class="section__note">
          {{ t('admin.enquirySettings.notify.note') }}
        </p>
        <label class="toggle">
          <input
            type="checkbox"
            :checked="settings.notifyEnabled"
            :disabled="readOnly"
            @change="store.setNotify(checked($event))"
          >
          <span>{{ t('admin.enquirySettings.notify.toggle') }}</span>
        </label>
        <p
          v-if="settings.notifyEnabled && !enabledCount"
          class="section__warning"
        >
          {{ t('admin.enquirySettings.notify.noRecipients') }}
        </p>
      </section>

      <section
        class="admin-panel section"
        aria-labelledby="recipients-heading"
      >
        <div class="section__head">
          <h2
            id="recipients-heading"
            class="section__title"
          >
            {{ t('admin.enquirySettings.recipients.heading') }}
          </h2>
          <span class="section__count">{{ t('admin.enquirySettings.recipients.count', { n: settings.recipients.length, max: settings.maxRecipients }) }}</span>
        </div>

        <form
          class="add"
          @submit.prevent="add"
        >
          <label class="admin-field add__field">
            <span class="admin-field__label">{{ t('admin.enquirySettings.recipients.addLabel') }}</span>
            <input
              v-model="newEmail"
              class="admin-field__input"
              type="email"
              inputmode="email"
              autocomplete="off"
              dir="ltr"
              maxlength="254"
              required
              :disabled="readOnly || full"
            >
          </label>
          <button
            class="admin-btn admin-btn--primary"
            :disabled="readOnly || full"
          >
            {{ t('admin.enquirySettings.recipients.add') }}
          </button>
        </form>

        <ul
          v-if="settings.recipients.length"
          class="recipients"
        >
          <li
            v-for="item in settings.recipients"
            :key="item.id"
            class="recipient"
            :class="{ 'is-disabled': !item.enabled }"
          >
            <div class="recipient__main">
              <form
                v-if="editingId === item.id"
                class="recipient__edit"
                @submit.prevent="saveEdit(item.id)"
              >
                <label
                  class="visually-hidden"
                  :for="`recipient-edit-${item.id}`"
                >{{ t('admin.enquirySettings.recipients.editLabel', { email: item.email }) }}</label>
                <input
                  :id="`recipient-edit-${item.id}`"
                  v-model="editValue"
                  class="admin-field__input"
                  type="email"
                  dir="ltr"
                  maxlength="254"
                  required
                  :disabled="readOnly"
                >
                <button
                  class="admin-btn admin-btn--small admin-btn--primary"
                  :disabled="readOnly"
                >
                  {{ t('admin.enquirySettings.recipients.save') }}
                </button>
                <button
                  type="button"
                  class="admin-btn admin-btn--small"
                  @click="editingId = null"
                >
                  {{ t('admin.enquirySettings.recipients.cancel') }}
                </button>
              </form>
              <bdi
                v-else
                class="recipient__email"
                dir="ltr"
              >{{ item.email }}</bdi>

              <label class="toggle toggle--small">
                <input
                  type="checkbox"
                  :checked="item.enabled"
                  :disabled="readOnly"
                  :aria-label="t('admin.enquirySettings.recipients.enabledLabel', { email: item.email })"
                  @change="store.update(item.id, { enabled: checked($event) })"
                >
                <span aria-hidden="true">{{ t('admin.enquirySettings.recipients.enabled') }}</span>
              </label>
            </div>

            <p class="recipient__latest">
              <span class="recipient__label">{{ t('admin.enquirySettings.recipients.latest') }}:</span>
              <template v-if="item.last">
                <AdminStatus :status="item.last.state" />
                <time
                  v-if="item.last.lastAttempt || item.last.created"
                  :datetime="item.last.lastAttempt || item.last.created"
                >{{ when(item.last.lastAttempt || item.last.created) }}</time>
                <span
                  v-if="item.last.error"
                  class="recipient__error"
                >{{ item.last.error }}</span>
              </template>
              <span v-else>{{ t('admin.enquirySettings.recipients.never') }}</span>
            </p>

            <div
              class="recipient__actions"
              role="group"
              :aria-label="`${t('admin.enquirySettings.recipients.actions')}: ${item.email}`"
            >
              <template v-if="removingId === item.id">
                <span class="recipient__confirm">{{ t('admin.enquirySettings.recipients.confirmRemove', { email: item.email }) }}</span>
                <button
                  class="admin-btn admin-btn--small admin-btn--danger"
                  :disabled="readOnly"
                  @click="remove(item.id)"
                >
                  {{ t('admin.enquirySettings.recipients.confirm') }}
                </button>
                <button
                  class="admin-btn admin-btn--small"
                  @click="removingId = null"
                >
                  {{ t('admin.enquirySettings.recipients.cancel') }}
                </button>
              </template>
              <template v-else>
                <button
                  class="admin-btn admin-btn--small"
                  :disabled="busy"
                  @click="store.test(item.id, item.email)"
                >
                  {{ t('admin.enquirySettings.recipients.test') }}
                </button>
                <button
                  v-if="editingId !== item.id"
                  class="admin-btn admin-btn--small"
                  :disabled="readOnly"
                  @click="startEdit(item.id, item.email)"
                >
                  {{ t('admin.enquirySettings.recipients.edit') }}
                </button>
                <button
                  class="admin-btn admin-btn--small"
                  :disabled="readOnly"
                  @click="removingId = item.id; editingId = null"
                >
                  {{ t('admin.enquirySettings.recipients.remove') }}
                </button>
              </template>
            </div>
          </li>
        </ul>
        <p
          v-else
          class="section__note"
        >
          {{ t('admin.enquirySettings.recipients.empty') }}
        </p>
      </section>

      <section
        class="admin-panel section"
        aria-labelledby="latest-heading"
      >
        <h2
          id="latest-heading"
          class="section__title"
        >
          {{ t('admin.enquirySettings.latest.heading') }}
        </h2>
        <p
          v-if="settings.latest"
          class="recipient__latest"
        >
          <AdminStatus :status="settings.latest.state" />
          <bdi dir="ltr">{{ settings.latest.recipient }}</bdi>
          <time :datetime="settings.latest.lastAttempt || settings.latest.created">{{ when(settings.latest.lastAttempt || settings.latest.created) }}</time>
        </p>
        <p
          v-else
          class="section__note"
        >
          {{ t('admin.enquirySettings.latest.none') }}
        </p>
        <p class="section__note">
          {{ t('admin.enquirySettings.latest.week', {
            accepted: settings.lastWeek.accepted ?? 0,
            failed: settings.lastWeek.failed ?? 0,
            waiting: (settings.lastWeek.pending ?? 0) + (settings.lastWeek.retrying ?? 0),
          }) }}
        </p>
        <p class="section__note">
          {{ t('admin.enquirySettings.latest.acceptedNote') }}
        </p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.sections {
  display: grid;
  gap: var(--space-5);
  max-inline-size: 60rem;
}

.section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
}

.section__head {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  justify-content: space-between;
  gap: var(--space-2);
}

.section__title {
  margin: 0;
  font-size: var(--font-size-h4);
}

.section__count,
.section__note {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

.section__warning {
  margin: 0;
  color: var(--admin-warning);
  font-size: var(--font-size-small);
}

.message {
  margin-block: 0 var(--space-4);
}

.message:empty {
  display: none;
}

.message--error {
  color: var(--admin-error-text-strong);
}

.toggle {
  display: inline-flex;
  align-items: center;
  gap: var(--space-2);
  min-block-size: 44px;
  font-weight: 600;
  cursor: pointer;
}

.toggle input {
  inline-size: 1.25rem;
  block-size: 1.25rem;
  accent-color: var(--color-text);
}

.toggle--small {
  min-block-size: 36px;
  font-weight: 400;
  font-size: var(--font-size-small);
}

.add {
  display: flex;
  flex-wrap: wrap;
  align-items: flex-end;
  gap: var(--space-3);
}

.add__field {
  flex: 1 1 18rem;
}

.recipients {
  display: grid;
  gap: 0;
  margin: 0;
  padding: 0;
  list-style: none;
  border-block-start: 1px solid var(--color-border);
}

.recipient {
  display: grid;
  gap: var(--space-2);
  padding-block: var(--space-4);
  border-block-end: 1px solid var(--color-border);
}

.recipient.is-disabled .recipient__email {
  color: var(--color-text-muted);
}

.recipient__main {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-3);
}

.recipient__email {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.recipient__edit {
  display: flex;
  flex: 1 1 20rem;
  flex-wrap: wrap;
  gap: var(--space-2);
}

.recipient__edit .admin-field__input {
  flex: 1 1 14rem;
  inline-size: auto;
}

.recipient__latest {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
  margin: 0;
  font-size: var(--font-size-small);
  color: var(--color-text-muted);
}

.recipient__label {
  font-weight: 600;
}

.recipient__error {
  flex-basis: 100%;
}

.recipient__actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.recipient__confirm {
  flex-basis: 100%;
  font-size: var(--font-size-small);
}

.admin-btn--danger {
  border-color: var(--admin-error-text);
  color: var(--admin-error-text-strong);
}
</style>
