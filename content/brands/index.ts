import type { BrandContent } from '~~/types/content'
import type { BrandProfile } from '~~/types/brands'
import { embryolisseBrand } from './embryolisse.ts'
import { zoaBrand } from './zoa.ts'
import { rvbLabBrand } from './rvb-lab.ts'
import { ecowellBrand } from './ecowell.ts'
import { fortePharmaBrand } from './forte-pharma.ts'

// Every brand the site shows, in its default order. The dashboard can
// reorder, hide and re-link them (server/cms/seed.ts); this list is the
// fallback when no CMS data is published, and the set of known slugs for
// the contact form. Brands have no profile pages of their own (removed
// 2026-10-27): a brand links to its website, or nowhere.
export const brandProfiles: BrandProfile[] = [embryolisseBrand, zoaBrand, rvbLabBrand, ecowellBrand, fortePharmaBrand]

export function findBrand(slug: string) {
  return brandProfiles.find(brand => brand.slug === slug)
}

// Preserve the homepage's existing contract without exposing optional claims.
export const homeBrandCandidates: BrandContent[] = brandProfiles.map(({ slug, name, status, logo, website }) => ({ slug, name, status, logo, website }))
