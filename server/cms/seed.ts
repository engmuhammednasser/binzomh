import { homeContent as homeEn } from '../../content/en/home'
import { homeContent as homeAr } from '../../content/ar/home'
import { aboutContent as aboutEn } from '../../content/en/about'
import { aboutContent as aboutAr } from '../../content/ar/about'
import { brandsContent as brandsEn } from '../../content/en/brands'
import { brandsContent as brandsAr } from '../../content/ar/brands'
import { capabilitiesContent as capabilitiesEn } from '../../content/en/capabilities'
import { capabilitiesContent as capabilitiesAr } from '../../content/ar/capabilities'
import { networkContent as networkEn } from '../../content/en/network'
import { networkContent as networkAr } from '../../content/ar/network'
import { contactContent as contactEn } from '../../content/en/contact'
import { contactContent as contactAr } from '../../content/ar/contact'
import { brandProfiles } from '../../content/brands'
import { siteImageSlots } from '../../content/images'
import { siteLogos } from '../../content/logos'
import { socialLinks } from '../../content/social'
import { collectCopy } from '../../shared/utils/cms-copy'
import { LIST_COPY_PREFIXES } from '../../shared/utils/cms-lists'
import { SOCIAL_PLATFORMS } from '#shared/utils/contact-validation'
import type { CopyRow, ManagedPartner, ManagedPerson, Workspace } from '../../types/cms'

export const pagePairs = { home: [homeEn, homeAr], about: [aboutEn, aboutAr], brands: [brandsEn, brandsAr], capabilities: [capabilitiesEn, capabilitiesAr], network: [networkEn, networkAr], contact: [contactEn, contactAr] } as const
const listPrefix = (page: string) => LIST_COPY_PREFIXES[page as keyof typeof LIST_COPY_PREFIXES]

/** The team in the code's order, with names and roles from saved page copy when a draft predates the managed list. */
function codeTeam(copy?: CopyRow[]): ManagedPerson[] {
  const saved = new Map((copy ?? []).map(row => [row.path, row]))
  const text = (index: number, field: string, locale: 'en' | 'ar', fallback: string) => saved.get(`leadership.team.${index}.${field}`)?.[locale] ?? fallback
  const arTeam = aboutAr.leadership.team ?? []
  return (aboutEn.leadership.team ?? []).map((person, index) => ({
    key: person.slug,
    nameEn: text(index, 'name', 'en', person.name), nameAr: text(index, 'name', 'ar', arTeam[index]?.name ?? ''),
    roleEn: text(index, 'role', 'en', person.role), roleAr: text(index, 'role', 'ar', arTeam[index]?.role ?? ''),
    photo: { src: person.photo, width: person.width, height: person.height },
  }))
}

/**
 * Partners grouped by channel in the channels' order, keeping the code's
 * order within a channel: the order the network page has always shown.
 * Names come from saved page copy when a draft predates the managed list.
 */
function codePartners(copy?: CopyRow[]): ManagedPartner[] {
  const saved = new Map((copy ?? []).map(row => [row.path, row]))
  const channels = networkEn.channels.map(channel => channel.id)
  return networkEn.partners.names
    .flatMap((entry, index) => entry.logo
      ? [{
          key: entry.logo.src.split('/').pop()!.replace(/\.[a-z]+$/, ''),
          channel: entry.channel,
          nameEn: saved.get(`partners.names.${index}.name`)?.en ?? entry.name ?? '',
          nameAr: saved.get(`partners.names.${index}.name`)?.ar ?? networkAr.partners.names[index]?.name ?? '',
          logo: { ...entry.logo },
        }]
      : [])
    .sort((a, b) => channels.indexOf(a.channel) - channels.indexOf(b.channel))
}

export function seedWorkspace(): Workspace {
  return JSON.parse(JSON.stringify({
    copy: Object.fromEntries(Object.entries(pagePairs).map(([key, [en, ar]]) => [key, collectCopy(en, ar).filter(row => !listPrefix(key) || !row.path.startsWith(listPrefix(key)))])),
    brands: brandProfiles,
    social: Object.fromEntries(SOCIAL_PLATFORMS.map(platform => [platform, socialLinks.find(link => link.platform === platform)?.url ?? ''])),
    slots: Object.fromEntries(Object.values(siteImageSlots).map(slot => [slot.id, slot.image])),
    galleries: Object.fromEntries(Object.keys(pagePairs).map(key => [key, []])),
    logos: Object.fromEntries(siteLogos.map(logo => [logo.id, logo.file])),
    team: codeTeam(),
    partners: codePartners(),
  }))
}

/**
 * Drafts, publications and revisions saved before a page field, an image
 * slot or editable logos existed read with the seed's value for it. Copy
 * rows are rebuilt in the seed's order, since saving expects exactly that
 * list, keeping every saved value whose path still exists.
 *
 * Brands keep only what the dashboard edits (order, name, website,
 * visibility, introduction, relationship — as validateWorkspace does on
 * save), in their saved order with any brand added since appended;
 * everything else,
 * such as the logo file, always reads from the code, so a stored copy
 * never pins a file the code has since replaced.
 */
export function normalizeWorkspace(workspace: Workspace): Workspace {
  const seed = seedWorkspace()
  const copy = Object.fromEntries(Object.entries(seed.copy).map(([page, rows]) => {
    const saved = new Map((workspace.copy?.[page as keyof Workspace['copy']] ?? []).map(row => [row.path, row]))
    return [page, rows.map(row => saved.get(row.path) ?? row)]
  })) as Workspace['copy']
  const savedBrands = new Map((workspace.brands ?? []).map(brand => [brand.slug, brand]))
  const seedBrands = new Map(seed.brands.map(brand => [brand.slug, brand]))
  // Brands added in the dashboard live only in the saved data.
  const order = [...savedBrands.keys(), ...seedBrands.keys()].filter((slug, index, all) => (seedBrands.has(slug) || savedBrands.get(slug)?.custom === true) && all.indexOf(slug) === index)
  const brands = order.map((slug) => {
    const saved = savedBrands.get(slug)
    const brand = seedBrands.get(slug)
    if (!brand) return saved!
    if (!saved) return brand
    return {
      ...brand,
      name: saved.name,
      ...(typeof saved.website === 'string' && { website: saved.website }),
      ...(saved.hidden === true && { hidden: true }),
      ...(saved.introduction && { introduction: saved.introduction }),
      ...(saved.relationship && { relationship: saved.relationship }),
    }
  })
  // Drafts saved before the team and partners were managed lists carry
  // their names as page copy; build the lists from that once.
  const team = Array.isArray(workspace.team) ? workspace.team : codeTeam(workspace.copy?.about)
  const partners = Array.isArray(workspace.partners) ? workspace.partners : codePartners(workspace.copy?.network)
  return { ...workspace, copy, brands, team, partners, slots: { ...seed.slots, ...workspace.slots }, logos: { ...seed.logos, ...workspace.logos } }
}

/** Approval metadata and unapproved brand copy are never included in the public API. */
export function publicWorkspace(draft: Workspace): Workspace {
  const data: Workspace = normalizeWorkspace(JSON.parse(JSON.stringify(draft)))
  data.brands = data.brands.filter(brand => !brand.hidden).map((brand) => {
    delete brand.note
    for (const field of ['introduction', 'relationship', 'image', 'ranges'] as const) {
      if (brand[field]?.status !== 'approved') Reflect.deleteProperty(brand, field)
    }
    return brand
  })
  return data
}
