import type { BrandProfile } from '~~/types/brands'

// Shown by logo since 2026-10-15 at the team's request
// (docs/unresolved-content-approvals.md item 1); joined the managed roster
// on 2026-12-07 so the dashboard lists, orders and links every brand shown.
export const fortePharmaBrand: BrandProfile = {
  status: 'draft',
  slug: 'forte-pharma',
  name: 'Forté Pharma',
  logo: { src: '/logos/brands/forte-pharma.png', width: 1200, height: 628 },
}
