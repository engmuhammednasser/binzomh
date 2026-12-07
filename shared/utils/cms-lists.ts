import type { AboutPerson, PartnerLogo } from '../../types/content'
import type { ManagedPartner, ManagedPerson } from '../../types/cms'
import type { NetworkPageContent } from '../../types/network'

type PartnerEntry = NetworkPageContent['partners']['names'][number]

/**
 * The team slider and the partner logo rows are lists the dashboard
 * manages whole (order, additions, removals), so their copy is not edited
 * as page fields: these paths are left out of the page copy and the lists
 * replace the code's arrays when the page renders.
 */
export const LIST_COPY_PREFIXES = { about: 'leadership.team.', network: 'partners.names.' } as const

/** An approved portrait has a matching small thumbnail; an upload is its own. */
export function teamThumb(person: ManagedPerson) {
  return person.photo.src.startsWith('/images/about/team/') ? `/images/about/team/thumbs/${person.photo.src.split('/').pop()}` : person.photo.src
}

export function teamForLocale(team: ManagedPerson[], locale: 'en' | 'ar'): AboutPerson[] {
  return team.map(person => ({
    slug: person.key,
    name: locale === 'ar' ? person.nameAr : person.nameEn,
    role: locale === 'ar' ? person.roleAr : person.roleEn,
    photo: person.photo.src,
    thumb: teamThumb(person),
    width: person.photo.width,
    height: person.photo.height,
  }))
}

export function partnersForLocale(partners: ManagedPartner[], locale: 'en' | 'ar'): PartnerEntry[] {
  return partners.map((partner) => {
    const name = (locale === 'ar' ? partner.nameAr || partner.nameEn : partner.nameEn).trim()
    return { ...(name && { name }), status: 'approved', channel: partner.channel, logo: { src: partner.logo.src as PartnerLogo['src'], width: partner.logo.width, height: partner.logo.height } }
  })
}
