import type { BrandProfile } from '~~/types/brands'

// Shown by logo since 2026-10-15 at the team's request
// (docs/unresolved-content-approvals.md item 1); joined the managed roster
// on 2026-12-07 so the dashboard lists, orders and links every brand shown.
export const ecowellBrand: BrandProfile = {
  status: 'draft',
  slug: 'ecowell',
  name: 'Ecowell',
  logo: { src: '/logos/brands/ecowell.png', width: 1000, height: 454 },
}
