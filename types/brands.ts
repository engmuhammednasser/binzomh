import type { BrandLogo, ContentBase, ContentStatus, CtaLink, LocaleCode } from './content'

/** Approval belongs to this field, not to the roster entry or its neighbours. */
export interface BrandField<T> {
  status: ContentStatus
  content?: Partial<Record<LocaleCode, T>>
}

export interface BrandImage {
  /** Approved local artwork only; presentation-deck extracts are not assets. */
  src: `/images/brands/${string}`
  alt: string
  width: number
  height: number
}

export interface BrandRange {
  name: string
  description?: string
}

export interface BrandProfile extends ContentBase {
  slug: string
  /** The design-approved name is shared across locales; it is not a logo. */
  name: string
  /** Approved production logo — docs/unresolved-content-approvals.md item 1
   *  (approved 2026-09-22). Optional so a future roster entry can ship
   *  before its own logo clears approval. */
  logo?: BrandLogo
  /** The brand's own site, opened in a new tab wherever the brand can be
   *  clicked. A brand without one is shown but is never a link. */
  website?: string
  /** Added from the dashboard rather than the code roster; it can be
   *  removed there, and its logo is an upload. */
  custom?: boolean
  /** Kept in the dashboard but left off the public site. */
  hidden?: boolean
  introduction?: BrandField<string>
  relationship?: BrandField<string>
  image?: BrandField<BrandImage>
  ranges?: BrandField<BrandRange[]>
}

export interface BrandsPageContent extends ContentBase {
  title: string
  description: string
  eyebrow: string
  intro: string
  rosterNotice: string
  viewBrand: string
  enquiryHeading: string
  enquiryBody: string
  enquiryCta: CtaLink
}
