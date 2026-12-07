<script setup lang="ts">
import { formatReceived } from '../../composables/useAdminEnquiries'
import { describeAgent } from '../../utils/describe-agent'

definePageMeta({ layout: 'admin', middleware: 'admin-auth' })

const { t, locale } = useI18n()
const { session } = useAdminSession()
const store = useAdminUsers()
const { view, busy, error, notice } = store
await store.refresh()

useHead({ title: () => t('admin.users.heading') })

const added = reactive({ email: '', username: '', password: '', role: 'editor' as 'owner' | 'editor' })
const removing = ref<string | null>(null)
const renaming = ref<string | null>(null)
const newName = ref('')

async function add() {
  if (await store.add({ ...added })) Object.assign(added, { email: '', username: '', password: '', role: 'editor' })
}
function startRename(email: string, username: string | null) {
  renaming.value = email
  removing.value = null
  newName.value = username ?? ''
  nextTick(() => document.getElementById('user-rename')?.focus())
}
async function rename(email: string) {
  if (await store.rename(email, newName.value)) renaming.value = null
}
async function remove(email: string) {
  if (await store.remove(email)) removing.value = null
}
const when = (iso: string | null) => (iso ? formatReceived(iso, locale.value) : t('admin.users.never'))
const device = (agent: string) => describeAgent(agent) || t('admin.users.unknownDevice')
</script>

<template>
  <div class="page">
    <AdminPageHeader
      :heading="t('admin.users.heading')"
      :intro="t('admin.users.intro')"
    />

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

    <div
      v-if="view"
      class="sections"
    >
      <section
        class="admin-panel section"
        aria-labelledby="users-heading"
      >
        <h2
          id="users-heading"
          class="section__title"
        >
          {{ t('admin.users.accounts') }}
        </h2>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th scope="col">
                  {{ t('admin.users.username') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.email') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.role') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.lastLogin') }}
                </th>
                <th scope="col">
                  <span class="visually-hidden">{{ t('admin.users.actions') }}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="user in view.users"
                :key="user.email"
              >
                <th scope="row">
                  <form
                    v-if="renaming === user.email"
                    class="inline"
                    @submit.prevent="rename(user.email)"
                  >
                    <label
                      for="user-rename"
                      class="visually-hidden"
                    >{{ t('admin.users.username') }}</label>
                    <input
                      id="user-rename"
                      v-model="newName"
                      class="admin-field__input"
                      dir="ltr"
                      autocapitalize="none"
                      spellcheck="false"
                    >
                    <button
                      type="submit"
                      class="admin-btn admin-btn--small admin-btn--primary"
                      :disabled="busy"
                    >
                      {{ t('admin.common.save') }}
                    </button>
                    <button
                      type="button"
                      class="admin-btn admin-btn--small"
                      @click="renaming = null"
                    >
                      {{ t('admin.common.cancel') }}
                    </button>
                  </form>
                  <template v-else>
                    <bdi dir="ltr">{{ user.username ?? '—' }}</bdi>
                    <span
                      v-if="user.email === session?.email"
                      class="text-small text-muted"
                    >&nbsp;{{ t('admin.users.you') }}</span>
                  </template>
                </th>
                <td><bdi dir="ltr">{{ user.email }}</bdi></td>
                <td>{{ t(`admin.users.roles.${user.role}`) }}</td>
                <td>{{ when(user.lastLogin) }}</td>
                <td>
                  <div
                    v-if="removing === user.email"
                    class="actions"
                  >
                    <span>{{ t('admin.users.confirmRemove', { email: user.email }) }}</span>
                    <button
                      type="button"
                      class="admin-btn admin-btn--small admin-btn--danger"
                      :disabled="busy"
                      @click="remove(user.email)"
                    >
                      {{ t('admin.lists.remove') }}
                    </button>
                    <button
                      type="button"
                      class="admin-btn admin-btn--small"
                      @click="removing = null"
                    >
                      {{ t('admin.common.cancel') }}
                    </button>
                  </div>
                  <div
                    v-else-if="renaming !== user.email"
                    class="actions"
                  >
                    <button
                      type="button"
                      class="admin-btn admin-btn--small"
                      @click="startRename(user.email, user.username)"
                    >
                      {{ t('admin.users.rename') }}
                      <span class="visually-hidden">{{ user.email }}</span>
                    </button>
                    <button
                      v-if="user.email !== session?.email"
                      type="button"
                      class="admin-btn admin-btn--small"
                      @click="removing = user.email; renaming = null"
                    >
                      {{ t('admin.lists.remove') }}
                      <span class="visually-hidden">{{ user.email }}</span>
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section
        class="admin-panel section"
        aria-labelledby="add-user-heading"
      >
        <h2
          id="add-user-heading"
          class="section__title"
        >
          {{ t('admin.users.add') }}
        </h2>
        <form
          class="add"
          @submit.prevent="add"
        >
          <label class="admin-field">
            <span class="admin-field__label">{{ t('admin.users.username') }}</span>
            <input
              v-model="added.username"
              class="admin-field__input"
              required
              dir="ltr"
              autocapitalize="none"
              spellcheck="false"
              autocomplete="off"
              aria-describedby="add-username-help"
            >
            <span
              id="add-username-help"
              class="text-small text-muted"
            >{{ t('admin.users.usernameHelp') }}</span>
          </label>
          <label class="admin-field">
            <span class="admin-field__label">{{ t('admin.users.email') }}</span>
            <input
              v-model="added.email"
              class="admin-field__input"
              type="email"
              required
              dir="ltr"
              autocomplete="off"
            >
          </label>
          <label class="admin-field">
            <span class="admin-field__label">{{ t('admin.users.password') }}</span>
            <input
              v-model="added.password"
              class="admin-field__input"
              type="password"
              required
              minlength="12"
              dir="ltr"
              autocomplete="new-password"
              aria-describedby="add-password-help"
            >
            <span
              id="add-password-help"
              class="text-small text-muted"
            >{{ t('admin.users.passwordHelp') }}</span>
          </label>
          <label class="admin-field">
            <span class="admin-field__label">{{ t('admin.users.role') }}</span>
            <select
              v-model="added.role"
              class="admin-field__input"
              aria-describedby="add-role-help"
            >
              <option value="editor">{{ t('admin.users.roles.editor') }}</option>
              <option value="owner">{{ t('admin.users.roles.owner') }}</option>
            </select>
            <span
              id="add-role-help"
              class="text-small text-muted"
            >{{ t('admin.users.roleHelp') }}</span>
          </label>
          <div>
            <button
              type="submit"
              class="admin-btn admin-btn--primary"
              :disabled="busy"
            >
              {{ t('admin.users.addConfirm') }}
            </button>
          </div>
        </form>
      </section>

      <section
        class="admin-panel section"
        aria-labelledby="logins-heading"
      >
        <h2
          id="logins-heading"
          class="section__title"
        >
          {{ t('admin.users.logins') }}
        </h2>
        <p class="section__note">
          {{ t('admin.users.loginsNote') }}
        </p>
        <div class="admin-table-wrap">
          <table class="admin-table">
            <thead>
              <tr>
                <th scope="col">
                  {{ t('admin.users.when') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.account') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.result') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.ip') }}
                </th>
                <th scope="col">
                  {{ t('admin.users.device') }}
                </th>
              </tr>
            </thead>
            <tbody>
              <tr
                v-for="login in view.logins"
                :key="login.id"
              >
                <td>{{ when(login.at) }}</td>
                <th scope="row">
                  <bdi
                    v-if="login.email"
                    dir="ltr"
                  >{{ login.username ?? login.email }}</bdi>
                  <span
                    v-else
                    class="text-muted"
                  >{{ t('admin.users.unknownAccount') }}</span>
                </th>
                <td :class="login.ok ? undefined : 'failed'">
                  {{ login.ok ? t('admin.users.success') : t('admin.users.failure') }}
                </td>
                <td><bdi dir="ltr">{{ login.ip }}</bdi></td>
                <td :title="login.agent">
                  {{ device(login.agent) }}
                </td>
              </tr>
              <tr v-if="!view.logins.length">
                <td colspan="5">
                  {{ t('admin.users.noLogins') }}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  </div>
</template>

<style scoped>
.sections {
  display: grid;
  /* minmax(0, …) lets wide tables scroll inside their panel on phones. */
  grid-template-columns: minmax(0, 1fr);
  gap: var(--space-5);
  max-inline-size: 72rem;
}

.section {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  padding: var(--space-5);
}

.section__title {
  margin: 0;
  font-size: var(--font-size-h4);
}

.section__note {
  margin: 0;
  color: var(--color-text-muted);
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

.admin-table td,
.admin-table th {
  white-space: nowrap;
}

.actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}

.inline {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}

.add {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(min(14rem, 100%), 1fr));
  gap: var(--space-4);
  align-items: start;
}

.admin-btn--danger {
  border-color: var(--admin-error-text);
  color: var(--admin-error-text-strong);
}

.failed {
  color: var(--admin-error-text-strong);
  font-weight: 600;
}
</style>
