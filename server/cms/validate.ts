import type { DatabaseSync } from 'node:sqlite'
import type { ManagedPartner, Workspace } from '../../types/cms'
import type { SiteImageFile } from '../../types/images'
import type { BrandProfile } from '../../types/brands'
import type { BrandLogo } from '../../types/content'
import { networkContent } from '../../content/en/network'
import { seedWorkspace } from './seed'
import { invalid, record, stringValue } from './http'
import { SOCIAL_PLATFORMS, validateEmail, validatePhone, validateSocialUrl } from '#shared/utils/contact-validation'

const MAX_ADDED_BRANDS = 30
const BRAND_SLUG = /^[a-z0-9][a-z0-9-]{0,59}$/

/** An absolute http(s) address with a dotted host, as typed into the dashboard. */
function isWebsite(value: string) {
  try {
    const url = new URL(value)
    return (url.protocol === 'https:' || url.protocol === 'http:') && url.hostname.includes('.') && !url.username && !url.password
  }
  catch {
    return false
  }
}

export function validateWorkspace(input: unknown, db: DatabaseSync, publishing = false): Workspace {
  const value = record(input)
  const seed = seedWorkspace()
  const copy = record(value.copy)
  for (const page of Object.keys(seed.copy) as (keyof Workspace['copy'])[]) {
    const rows = copy[page]
    if (!Array.isArray(rows) || rows.length !== seed.copy[page].length) invalid('Invalid page fields')
    seed.copy[page] = seed.copy[page].map((expected, index) => {
      const row = record((rows as unknown[])[index])
      if (row.path !== expected.path) invalid('Unknown content field')
      const en = stringValue(row.en, expected.path)
      const ar = stringValue(row.ar, expected.path)
      if (publishing && (!en.trim() || !ar.trim())) invalid(`Complete both languages: ${expected.path}`)
      return { path: expected.path, en, ar }
    })
  }
  // Contact URLs are derived from these fields by the public site.
  for (const row of seed.copy.contact) {
    if (row.path === 'email' && (validateEmail(row.en) || validateEmail(row.ar))) invalid('Invalid contact email')
    if (row.path === 'phone' && (validatePhone(row.en) || validatePhone(row.ar))) invalid('Invalid contact phone')
  }
  const social = record(value.social)
  for (const platform of SOCIAL_PLATFORMS) {
    const url = stringValue(social[platform], platform, 1000).trim()
    if (validateSocialUrl(platform, url)) invalid(`Invalid ${platform} URL`)
    seed.social[platform] = url
  }
  // Brands from the code roster can be reordered or hidden but never
  // removed; the dashboard can add up to MAX_ADDED_BRANDS of its own.
  if (!Array.isArray(value.brands) || value.brands.length < seed.brands.length || value.brands.length > seed.brands.length + MAX_ADDED_BRANDS) invalid('Invalid brand roster')
  const knownBrands = new Map(seed.brands.map(brand => [brand.slug, brand]))
  const brandSlugs = new Set<string>()
  const brandEntries = (value.brands as unknown[]).map(entry => record(entry))
  seed.brands = brandEntries.map((brand) => {
    const slug = String(brand.slug)
    if (brandSlugs.has(slug)) invalid('Duplicate brand')
    brandSlugs.add(slug)
    const original: BrandProfile = knownBrands.get(slug) ?? addedBrand(slug, brand.logo)
    original.name = stringValue(brand.name, 'brand name', 150).trim()
    if (!original.name) invalid('Brand name is required')
    const website = stringValue(brand.website ?? '', 'brand website', 500).trim()
    if (website && !isWebsite(website)) invalid(`Invalid website: ${original.name}`)
    original.website = website
    if (brand.hidden === true) original.hidden = true
    else delete original.hidden
    for (const field of ['introduction', 'relationship'] as const) {
      if (brand[field] === undefined) continue
      const entry = record(brand[field])
      if (!['approved', 'draft', 'blocked', 'missing'].includes(String(entry.status))) invalid('Invalid approval state')
      const content = record(entry.content)
      const en = stringValue(content.en ?? '', field)
      const ar = stringValue(content.ar ?? '', field)
      if (publishing && entry.status === 'approved' && (!en.trim() || !ar.trim())) invalid(`Complete both languages: ${original.slug} ${field}`)
      original[field] = { status: entry.status as 'approved' | 'draft' | 'blocked' | 'missing', content: { en, ar } }
    }
    return original
  })
  if ([...knownBrands.keys()].some(slug => !brandSlugs.has(slug))) invalid('Invalid brand roster')
  function addedBrand(slug: string, logo: unknown): BrandProfile {
    if (!BRAND_SLUG.test(slug)) invalid('Invalid brand')
    const source = stringValue(record(logo).src, 'logo path', 200)
    const approved = Object.values(seed.logos).find(entry => entry.src === source && entry.src.startsWith('/logos/brands/'))
    return { status: 'draft', slug, name: '', custom: true, logo: approved ? { ...approved } as BrandLogo : upload(source) }
  }
  // Dimensions come from the stored upload, never from the client.
  function upload(source: string) {
    const name = /^\/images\/admin\/([a-f0-9-]+\.webp)$/.exec(source)?.[1]
    const media = (name ? db.prepare('SELECT width,height FROM media WHERE name=?').get(name) : undefined) as { width: number, height: number } | undefined
    if (!media) invalid('Unknown image')
    return { src: source as `/images/admin/${string}`, width: media!.width, height: media!.height }
  }
  function image(value: unknown): SiteImageFile {
    const img = record(value)
    const source = stringValue(img.src, 'image path', 200)
    const existing = Object.values(seed.slots).find(entry => entry?.src === source)
    if (existing) return JSON.parse(JSON.stringify(existing))
    return { ...upload(source), formats: ['webp'], alt: 'decorative' }
  }
  // A logo shows an approved logo file or an upload — never a page photo.
  const approvedLogos = Object.values(seed.logos)
  const logos = value.logos === undefined ? {} : record(value.logos)
  for (const id of Object.keys(seed.logos)) {
    if (logos[id] === undefined) continue
    const source = stringValue(record(logos[id]).src, 'logo path', 200)
    const approved = approvedLogos.find(entry => entry.src === source)
    seed.logos[id] = approved ? { ...approved } : upload(source)
  }
  const slots = record(value.slots)
  // Resolve against the immutable seed before assigning, so shared source files remain valid.
  const updatedSlots: Workspace['slots'] = {}
  for (const id of Object.keys(seed.slots)) updatedSlots[id] = slots[id] === null ? null : image(slots[id])
  const galleries = record(value.galleries)
  for (const page of Object.keys(seed.galleries) as (keyof Workspace['galleries'])[]) {
    const items = galleries[page]
    if (!Array.isArray(items) || items.length > 40) invalid('Maximum 40 gallery images per page')
    const seen = new Set<string>()
    seed.galleries[page] = (items as unknown[]).map((entry) => {
      const row = record(entry)
      const img = image(row)
      const key = stringValue(row.key, 'image key', 200)
      if (seen.has(key)) invalid('Duplicate gallery image')
      seen.add(key)
      const altEn = stringValue(row.altEn, 'image description', 500)
      const altAr = stringValue(row.altAr, 'image description', 500)
      if (publishing && (!altEn.trim() || !altAr.trim())) invalid('Describe every gallery image in both languages')
      return { key, src: img.src, width: img.width, height: img.height, altEn, altAr }
    })
  }
  seed.slots = updatedSlots

  // The team and the partner logos are ordered lists the dashboard edits
  // whole. Pictures are an approved file of the same kind, or an upload.
  const listKey = (raw: unknown, seen: Set<string>) => {
    const key = stringValue(raw, 'key', 80)
    if (!/^[a-z0-9][a-z0-9-]*$/.test(key) || seen.has(key)) invalid('Invalid or duplicate key')
    seen.add(key)
    return key
  }
  if (!Array.isArray(value.team) || value.team.length > 40) invalid('Reload the dashboard: the team list is missing or too long')
  const approvedPortraits = seed.team.map(person => person.photo)
  const teamKeys = new Set<string>()
  seed.team = (value.team as unknown[]).map((entry) => {
    const person = record(entry)
    const key = listKey(person.key, teamKeys)
    const text = (field: string, label: string, limit: number) => stringValue(person[field] ?? '', label, limit).trim()
    const nameEn = text('nameEn', 'name', 150)
    const nameAr = text('nameAr', 'name', 150)
    const roleEn = text('roleEn', 'role', 200)
    const roleAr = text('roleAr', 'role', 200)
    if (!nameEn && !nameAr) invalid('Every team member needs a name')
    if (publishing && (!nameEn || !nameAr || !roleEn || !roleAr)) invalid(`Complete both languages for ${nameEn || nameAr}`)
    const source = stringValue(record(person.photo).src, 'photo path', 200)
    const approved = approvedPortraits.find(photo => photo.src === source)
    return { key, nameEn, nameAr, roleEn, roleAr, photo: approved ? { ...approved } : upload(source) }
  })

  if (!Array.isArray(value.partners) || value.partners.length > 150) invalid('Reload the dashboard: the partner list is missing or too long')
  const channels = new Set<string>(networkContent.channels.map(channel => channel.id))
  const approvedPartnerLogos = seed.partners.map(partner => partner.logo)
  const partnerKeys = new Set<string>()
  seed.partners = (value.partners as unknown[]).map((entry) => {
    const partner = record(entry)
    const key = listKey(partner.key, partnerKeys)
    const channel = String(partner.channel)
    if (!channels.has(channel)) invalid('Unknown channel')
    const source = stringValue(record(partner.logo).src, 'logo path', 200)
    const approved = approvedPartnerLogos.find(logo => logo.src === source)
    return {
      key,
      channel: channel as ManagedPartner['channel'],
      nameEn: stringValue(partner.nameEn ?? '', 'name', 150).trim(),
      nameAr: stringValue(partner.nameAr ?? '', 'name', 150).trim(),
      logo: approved ? { ...approved } : upload(source),
    }
  })
  return seed
}
