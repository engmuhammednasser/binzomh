const AVATARS = ['🦊', '🐼', '🐨', '🦁', '🐯', '🐸', '🐵', '🦄', '🐙', '🦉', '🐧', '🐢', '🦋', '🐳', '🐝', '🦜', '🐬', '🦔', '🐞', '🦒'] as const

/**
 * Who is signed in, for greetings: the username, or the part of the email
 * before "@" for accounts without one. The avatar is a playful emoji chosen
 * from the session's CSRF token, so it stays put while signed in and changes
 * at the next sign-in.
 */
export function useAdminIdentity() {
  const { session } = useAdminSession()
  const name = computed(() => session.value?.username || session.value?.email.split('@')[0] || '')
  const avatar = computed(() => {
    const seed = session.value?.csrf ?? ''
    let hash = 0
    for (const char of seed) hash = (hash * 31 + char.charCodeAt(0)) >>> 0
    return AVATARS[hash % AVATARS.length]!
  })
  return { name, avatar }
}
