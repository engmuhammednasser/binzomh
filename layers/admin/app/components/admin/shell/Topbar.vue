<script setup lang="ts">
const { t } = useI18n()
const { current } = useAdminNav()
const { name, avatar } = useAdminIdentity()
// Page changes inside the dashboard: a spinner next to the tools.
const { isLoading } = useLoadingIndicator()
</script>

<template>
  <header class="admin__topbar">
    <p class="admin__breadcrumb">
      <span>{{ t('admin.title') }}</span>
      <span aria-hidden="true">/</span>
      <span class="admin__current">{{ current }}</span>
    </p>
    <div class="admin__tools">
      <!-- Visual only: the layout marks the main region aria-busy meanwhile. -->
      <span
        class="admin__loading"
        aria-hidden="true"
      >
        <span
          v-if="isLoading"
          class="admin__spinner"
        />
      </span>
      <span class="admin__prototype-badge">{{ t('admin.prototypeBadge') }}</span>
      <span
        v-if="name"
        class="admin__me"
      >
        <span
          class="admin__avatar"
          aria-hidden="true"
        >{{ avatar }}</span>
        <span class="visually-hidden">{{ t('admin.signedInAs') }}</span>
        <bdi
          class="admin__me-name"
          dir="ltr"
        >{{ name }}</bdi>
      </span>
      <LanguageSwitcher />
    </div>
  </header>
</template>

<style scoped>
.admin__topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  min-block-size: 76px;
  padding: 1rem clamp(1rem, 3vw, 3rem);
  border-block-end: 1px solid var(--color-border);
}

.admin__breadcrumb {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  margin: 0;
  color: var(--color-text-muted);
  font-size: 0.875rem;
}

.admin__current {
  color: var(--color-text);
}

.admin__tools {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  flex-shrink: 0;
}

.admin__prototype-badge {
  padding: 0.2rem 0.625rem;
  border: 1px solid var(--color-border);
  border-radius: 6px;
  color: var(--color-text-muted);
  font-size: var(--font-size-label);
  white-space: nowrap;
}

.admin__loading {
  display: inline-flex;
  inline-size: 1.25rem;
  justify-content: center;
}

.admin__spinner {
  inline-size: 1.1rem;
  block-size: 1.1rem;
  border: 2px solid var(--color-border);
  border-block-start-color: var(--admin-accent);
  border-radius: 50%;
  animation: admin-spin 0.7s linear infinite;
}

@keyframes admin-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .admin__spinner { animation-duration: 2s; }
}

.admin__me {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.2rem 0.75rem 0.2rem 0.25rem;
  border: 1px solid var(--color-border);
  border-radius: 999px;
  font-size: var(--font-size-label);
  white-space: nowrap;
}

.admin__me:dir(rtl) {
  padding: 0.2rem 0.25rem 0.2rem 0.75rem;
}

.admin__avatar {
  display: inline-grid;
  place-items: center;
  inline-size: 1.75rem;
  block-size: 1.75rem;
  border-radius: 50%;
  background: var(--color-bg-raised);
  font-size: 1rem;
  line-height: 1;
}

@media (max-width: 540px) {
  .admin__me-name { display: none; }

  .admin__me,
  .admin__me:dir(rtl) { padding: 0.2rem; }

  .admin__breadcrumb > span:not(:last-child),
  .admin__prototype-badge { display: none; }

  .admin__topbar {
    align-items: center;
    gap: 0.75rem;
    flex-wrap: wrap;
    min-block-size: auto;
    padding-block: 0.875rem;
  }

  .admin__tools {
    margin-inline-start: auto;
  }
}
</style>
