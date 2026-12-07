import type { BrandProfile } from '~~/types/brands'

// Draft N02 design entry — see content/brands/README.md. Logo approved
// 2026-09-22, replaced 2026-10-15 with the official SVG wordmark and
// 2026-10-27 with the wordmark without the sigle
// (docs/unresolved-content-approvals.md item 1). Official link approved
// 2026-10-27 (item 2); introduction, relationship and image remain
// unapproved.
export const embryolisseBrand: BrandProfile = {
  status: 'draft',
  slug: 'embryolisse',
  name: 'Embryolisse',
  // The SVG has no width/height of its own: these are its viewBox
  // (1300 x 600), so the <img> reserves the right shape.
  logo: { src: '/logos/brands/embryolisse.svg', width: 1300, height: 600 },
  website: 'https://embryolisse-sa.com/',
  note: 'Working design roster per the 2026-09-20 project decision (docs/unresolved-content-approvals.md item 2). No exclusivity implied.',
}
