import assert from 'node:assert/strict'
import test from 'node:test'
import { brandProfiles, findBrand, homeBrandCandidates } from '../content/brands/index.ts'
import { presentBrand } from '../content/brands/presentation.ts'
import { brandsContent as brandsEn } from '../content/en/brands.ts'
import { brandsContent as brandsAr } from '../content/ar/brands.ts'
import { networkContent as networkEn } from '../content/en/network.ts'
import { networkContent as networkAr } from '../content/ar/network.ts'

test('only the working roster resolves; homepage and detail identities stay aligned', () => {
  assert.deepEqual(brandProfiles.map(({ slug, name }) => [slug, name]), [
    ['embryolisse', 'Embryolisse'], ['zoa', 'Zoā'], ['rvb-lab', 'RVB LAB'], ['ecowell', 'Ecowell'], ['forte-pharma', 'Forté Pharma'],
  ])
  assert.deepEqual(homeBrandCandidates.map(brand => brand.slug), brandProfiles.map(brand => brand.slug))
  for (const brand of brandProfiles) assert.equal(findBrand(brand.slug), brand)
  for (const slug of ['', 'unknown', 'constructor', 'toString', 'Embryolisse']) assert.equal(findBrand(slug), undefined)
})

test('record approval cannot publish draft, blocked or missing brand fields', () => {
  for (const status of ['draft', 'blocked', 'missing']) {
    const record = {
      slug: 'fixture', name: 'Test fixture', status: 'approved',
      introduction: { status, content: { en: 'UNAPPROVED INTRO' } },
      relationship: { status, content: { en: 'UNAPPROVED RELATIONSHIP' } },
      image: { status, content: { en: { src: '/images/brands/unapproved.jpg', alt: 'Unapproved', width: 800, height: 1000 } } },
      ranges: { status, content: { en: [{ name: 'UNAPPROVED RANGE' }] } },
    }
    assert.deepEqual(presentBrand(record, 'en'), {
      slug: 'fixture', name: 'Test fixture', introduction: undefined, relationship: undefined, image: undefined, ranges: [],
    })
  }
})

test('approved fields are independent, locale-specific and never inferred from reference copy', () => {
  const image = { src: '/images/brands/fixture.jpg', alt: 'Approved test image', width: 800, height: 1000 }
  const fixture = {
    slug: 'fixture', name: 'Test fixture', status: 'draft',
    introduction: { status: 'approved', content: { en: 'Approved test introduction' } },
    relationship: { status: 'blocked', content: { en: 'Reference relationship' } },
    image: { status: 'approved', content: { en: image } },
    ranges: { status: 'approved', content: { en: [{ name: 'Approved test category' }] } },
  }
  const en = presentBrand(fixture, 'en')
  assert.equal(en.introduction, 'Approved test introduction')
  assert.equal(en.relationship, undefined)
  assert.deepEqual(en.image, image)
  assert.equal(en.ranges.length, 1)
  const ar = presentBrand(fixture, 'ar')
  assert.equal(ar.introduction, undefined)
  assert.equal(ar.image, undefined)
  assert.deepEqual(ar.ranges, [])
  fixture.introduction.content.en = '   '
  fixture.image.content.en.alt = ''
  fixture.ranges.content.en = [{ name: ' ' }]
  assert.equal(presentBrand(fixture, 'en').introduction, undefined)
  assert.equal(presentBrand(fixture, 'en').image, undefined)
  assert.deepEqual(presentBrand(fixture, 'en').ranges, [])
})

function shape(value) {
  if (Array.isArray(value)) return value.map(shape)
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, shape(item)]))
  assert.notEqual(value, '', 'Page copy must not contain empty strings')
  return typeof value
}

test('EN/AR page copy and channel anchors have matching structures', () => {
  assert.deepEqual(shape(brandsAr), shape(brandsEn))
  assert.deepEqual(shape(networkAr), shape(networkEn))
  assert.deepEqual(networkEn.channels.map(channel => channel.id), ['pharmacies', 'e-commerce', 'cosmetics-stores', 'hospitals', 'wholesale'])
  assert.deepEqual(networkAr.channels.map(channel => channel.id), networkEn.channels.map(channel => channel.id))
  // All 28 logos from the profile's channel slides, including the three
  // the profile never names — see docs/unresolved-content-approvals.md
  // item 9. Those three carry no `name`, which is why the parity check
  // below compares undefined to undefined rather than text to text.
  assert.equal(networkEn.partners.names.length, 28)
  assert.equal(networkEn.partners.names.filter(partner => !partner.name).length, 3)
  assert.deepEqual(networkAr.partners.names.map(partner => partner.name), networkEn.partners.names.map(partner => partner.name))
  for (const partner of networkEn.partners.names) {
    assert.equal(partner.status, 'approved', partner.name)
    assert.match(partner.logo.src, /^\/logos\/partners\//, partner.name)
  }
  for (const brand of brandProfiles) {
    for (const locale of ['en', 'ar']) {
      const view = presentBrand(brand, locale)
      assert.equal(view.image, undefined)
      assert.equal(view.relationship, undefined)
      assert.equal(view.introduction, undefined)
      assert.deepEqual(view.ranges, [])
    }
  }
})

test('every partner logo sits in one channel row, as on the profile slides', async () => {
  const channelIds = networkEn.channels.map(channel => channel.id)
  const count = content => Object.fromEntries(channelIds.map(id => [id, content.partners.names.filter(partner => partner.channel === id).length]))
  // Per-channel counts from the profile's channel folders
  // (profile company/01-logos/partners-and-customers/), all 28 accounted for.
  assert.deepEqual(count(networkEn), { 'pharmacies': 5, 'e-commerce': 4, 'cosmetics-stores': 12, 'hospitals': 4, 'wholesale': 3 })
  assert.deepEqual(networkAr.partners.names.map(partner => partner.channel), networkEn.partners.names.map(partner => partner.channel))
  assert.deepEqual(networkAr.channels.map(channel => channel.icon), networkEn.channels.map(channel => channel.icon))
  // Icon names are checked by the ChannelIcon type; here, no two channels
  // may share one.
  assert.equal(new Set(networkEn.channels.map(channel => channel.icon)).size, networkEn.channels.length)
})

test('homepage channel cards carry the same icon as their /network channel', async () => {
  const { homeContent: homeEn } = await import('../content/en/home.ts')
  const { homeContent: homeAr } = await import('../content/ar/home.ts')
  // channelIcons is a list parallel to channels, so pair them by index and
  // check each pair against the /network channel of the same name.
  for (const [home, network] of [[homeEn, networkEn], [homeAr, networkAr]]) {
    assert.deepEqual(
      home.network.channels.map((name, index) => [name, home.network.channelIcons[index]]),
      network.channels.map(channel => [channel.name, channel.icon]),
    )
  }
})

test('every management-team member has a thumbnail cut for the carousel', async () => {
  const { existsSync } = await import('node:fs')
  const { aboutContent: aboutEn } = await import('../content/en/about.ts')
  const { aboutContent: aboutAr } = await import('../content/ar/about.ts')
  for (const about of [aboutEn, aboutAr]) {
    assert.ok(about.leadership.team?.length, 'team roster missing')
    for (const person of about.leadership.team) {
      assert.ok(existsSync(`public/images/about/team/thumbs/${person.slug}.jpeg`), `missing thumb for ${person.slug}`)
    }
  }
})
