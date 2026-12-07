import type { BrandProfile } from './brands'
import type { SocialPlatform } from './content'
import type { SiteImageFile, SiteImagePage } from './images'
import type { NetworkChannelId } from './network'

export interface CopyRow { path: string, en: string, ar: string }
export interface ManagedGalleryImage {
  key: string
  src: `/images/${string}`
  width: number
  height: number
  altEn: string
  altAr: string
}
/** A brand or partner logo as published: its approved file, or an owner upload replacing it. */
export interface ManagedLogo {
  src: `/logos/${string}` | `/images/admin/${string}`
  width: number
  height: number
}
/** A management-team member, in slider order. The photo is an approved portrait or an upload. */
export interface ManagedPerson {
  key: string
  nameEn: string
  nameAr: string
  roleEn: string
  roleAr: string
  photo: { src: `/images/about/${string}` | `/images/admin/${string}`, width: number, height: number }
}
/** A client or partner logo, in display order within its channel row. Names are optional: some marks are unidentified. */
export interface ManagedPartner {
  key: string
  channel: NetworkChannelId
  nameEn: string
  nameAr: string
  logo: ManagedLogo
}
export interface Workspace {
  copy: Record<SiteImagePage, CopyRow[]>
  brands: BrandProfile[]
  social: Record<SocialPlatform, string>
  slots: Record<string, SiteImageFile | null>
  galleries: Record<SiteImagePage, ManagedGalleryImage[]>
  /** Keyed by the approved logo path (content/logos.ts), so one change reaches every place it shows. */
  logos: Record<string, ManagedLogo>
  team: ManagedPerson[]
  partners: ManagedPartner[]
}
/** One upload in the dashboard's media library. */
export interface MediaItem {
  src: `/images/admin/${string}`
  width: number
  height: number
  bytes: number
}
export interface Revision { id: number, action: string, createdAt: string }
export interface WorkspaceResponse {
  draft: Workspace
  revision: number
  publishedRevision: number
  history: Revision[]
}
export interface AdminSession { email: string, csrf: string, username: string | null, role: 'owner' | 'editor' }
export interface AdminLoginAttempt {
  id: number
  at: string
  ok: boolean
  /** Why it failed: wrong password, too many tries from the address, or a locked account. */
  reason: 'password' | 'ip-limit' | 'locked' | null
  email: string | null
  username: string | null
  ip: string
  agent: string
}
export interface AdminUsersView {
  users: { email: string, username: string | null, role: 'owner' | 'editor', created: string | null, lastLogin: string | null, lockedUntil: string | null, failures: number }[]
  logins: AdminLoginAttempt[]
  failures: AdminLoginAttempt[]
  /** Failed attempts and distinct addresses in the last 24 hours; accounts locked now. */
  summary: { failed: number, addresses: number, locked: number }
}
export interface Enquiry {
  id: string
  name: string
  email: string
  company?: string
  message: string
  receivedAt: string
  status: 'new' | 'replied' | 'archived'
  /** Set on website submissions; absent on manually recorded enquiries. */
  mobile?: string
  brand?: string
  locale?: 'en' | 'ar'
  source?: 'website'
}

/** One notification message to one recipient. "accepted" = accepted by the mail transport, not proof of inbox delivery. */
export interface DeliveryView {
  id: string
  kind: 'enquiry' | 'test'
  recipient: string
  state: 'pending' | 'accepted' | 'retrying' | 'failed'
  attempts: number
  lastAttempt: string | null
  acceptedAt: string | null
  created: string
  /** A fixed, safe description; never raw transport output. */
  error: string | null
  retryable: boolean
}
export interface RecipientView { id: string, email: string, enabled: boolean, last: DeliveryView | null }
export interface EnquirySettingsView {
  /** The server is configured to serve the public form endpoint. */
  formWired: boolean
  formEnabled: boolean
  notifyEnabled: boolean
  maxRecipients: number
  recipients: RecipientView[]
  latest: DeliveryView | null
  lastWeek: Partial<Record<DeliveryView['state'], number>>
}
