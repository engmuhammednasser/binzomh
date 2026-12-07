/**
 * Selects the Arabic or English half of a paired content pair based on the
 * active i18n locale. Keeps every page's content-selection logic identical
 * and in one place, rather than repeating the ternary per page.
 */
import type { Workspace } from '~~/types/cms'
import type { SiteImagePage } from '~~/types/images'
import { applyCopy } from '~~/shared/utils/cms-copy'
import { applyLogos } from '~~/shared/utils/cms-logos'
import { partnersForLocale, teamForLocale } from '~~/shared/utils/cms-lists'

export function usePairedContent<T>(en: T, ar: T, page?: SiteImagePage) {
  const { locale } = useI18n()
  const managed = useState<Workspace | null>('managed-content', () => null)
  return computed<T>(() => {
    const language = locale.value === 'ar' ? 'ar' : 'en'
    const source = language === 'ar' ? ar : en
    if (!page || !managed.value) return source
    const content = applyCopy(source, managed.value.copy[page], language)
    // The team slider and the partner rows are managed lists, not page copy.
    const lists = content as { leadership?: { team?: unknown }, partners?: { names?: unknown } }
    if (page === 'about' && lists.leadership && managed.value.team) lists.leadership.team = teamForLocale(managed.value.team, language)
    if (page === 'network' && lists.partners && managed.value.partners) lists.partners.names = partnersForLocale(managed.value.partners, language)
    return applyLogos(content, managed.value.logos)
  })
}
