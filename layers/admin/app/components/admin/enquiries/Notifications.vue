<script setup lang="ts">
import type { DeliveryView } from '~~/types/cms'
import { formatReceived } from '../../../composables/useAdminEnquiries'

/**
 * Email notification history for one enquiry: one row per recipient, with
 * the address captured when the enquiry arrived. "Accepted" means the mail
 * server accepted the message, not that it reached the inbox. Failed rows
 * can be retried a few times; accepted ones never are.
 */
const props = defineProps<{ enquiryId: string }>()
const { t, locale } = useI18n()
const { session, base } = useAdminSession()
const items = ref<DeliveryView[]>([])
const failed = ref(false)
const busyId = ref<string | null>(null)
const notice = ref('')

async function load() {
  try {
    items.value = await $fetch<DeliveryView[]>(`${base}/api/admin/enquiry-deliveries`, { query: { enquiry: props.enquiryId } })
    failed.value = false
  }
  catch {
    failed.value = true
  }
}
watch(() => props.enquiryId, () => {
  notice.value = ''
  load()
}, { immediate: true })

async function retry(item: DeliveryView) {
  busyId.value = item.id
  notice.value = ''
  try {
    const updated = await $fetch<DeliveryView>(`${base}/api/admin/enquiry-retry`, { method: 'POST', headers: { 'x-csrf-token': session.value?.csrf || '' }, body: { deliveryId: item.id } })
    items.value = items.value.map(entry => (entry.id === updated.id ? updated : entry))
    notice.value = t('admin.enquiries.notifications.retried')
  }
  catch (cause) {
    const code = (cause as { data?: { statusCode?: number } }).data?.statusCode
    notice.value = code === 429 ? t('admin.enquirySettings.errors.tooMany') : t('admin.enquirySettings.errors.generic')
    await load()
  }
  finally { busyId.value = null }
}
const when = (iso: string | null) => (iso ? formatReceived(iso, locale.value) : '–')
</script>

<template>
  <section
    class="notifications"
    aria-labelledby="notifications-heading"
  >
    <h3
      id="notifications-heading"
      class="notifications__title"
    >
      {{ t('admin.enquiries.notifications.heading') }}
    </h3>
    <p
      v-if="failed"
      role="alert"
    >
      {{ t('admin.enquiries.notifications.failedLoad') }}
    </p>
    <p
      v-else-if="!items.length"
      class="notifications__none"
    >
      {{ t('admin.enquiries.notifications.none') }}
    </p>
    <ul
      v-else
      class="notifications__list"
    >
      <li
        v-for="item in items"
        :key="item.id"
        class="notification"
      >
        <div class="notification__head">
          <bdi
            class="notification__recipient"
            dir="ltr"
          >{{ item.recipient }}</bdi>
          <AdminStatus :status="item.state" />
        </div>
        <dl class="notification__facts">
          <div>
            <dt>{{ t('admin.enquiries.notifications.attempts') }}</dt>
            <dd>{{ item.attempts }}</dd>
          </div>
          <div>
            <dt>{{ t('admin.enquiries.notifications.lastAttempt') }}</dt>
            <dd>
              <time
                v-if="item.lastAttempt"
                :datetime="item.lastAttempt"
              >{{ when(item.lastAttempt) }}</time>
              <template v-else>
                –
              </template>
            </dd>
          </div>
          <div v-if="item.acceptedAt">
            <dt>{{ t('admin.enquiries.notifications.acceptedAt') }}</dt>
            <dd>
              <time :datetime="item.acceptedAt">{{ when(item.acceptedAt) }}</time>
            </dd>
          </div>
        </dl>
        <p
          v-if="item.error"
          class="notification__error"
        >
          {{ item.error }}
        </p>
        <button
          v-if="item.retryable"
          class="admin-btn admin-btn--small"
          :disabled="busyId === item.id"
          @click="retry(item)"
        >
          {{ t('admin.enquiries.notifications.retry') }}
        </button>
      </li>
    </ul>
    <p
      class="notifications__notice"
      role="status"
    >
      {{ notice }}
    </p>
  </section>
</template>

<style scoped>
.notifications {
  display: grid;
  gap: var(--space-3);
  margin-block-start: var(--space-5);
}

.notifications__title {
  margin: 0;
  font-size: var(--font-size-label);
  font-weight: 600;
  color: var(--color-text-muted);
}

.notifications__none,
.notifications__notice {
  margin: 0;
  color: var(--color-text-muted);
  font-size: var(--font-size-small);
}

.notifications__notice:empty {
  display: none;
}

.notifications__list {
  display: grid;
  gap: var(--space-3);
  margin: 0;
  padding: 0;
  list-style: none;
}

.notification {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--color-border);
  border-radius: var(--radius-sm);
}

.notification__head {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}

.notification__recipient {
  font-weight: 600;
  overflow-wrap: anywhere;
}

.notification__facts {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2) var(--space-5);
  margin: 0;
  font-size: var(--font-size-small);
}

.notification__facts dt {
  color: var(--color-text-muted);
}

.notification__facts dd {
  margin: 0;
}

.notification__error {
  margin: 0;
  color: var(--admin-error-text);
  font-size: var(--font-size-small);
}
</style>
