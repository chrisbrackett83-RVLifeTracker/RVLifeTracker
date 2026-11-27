import { useEffect, useMemo, useState } from 'react'
import * as api from '../api'
import type { PartsStore, PartsStoreType, ServiceCenter, ServiceCenterType, ServiceDealership, ServiceTechnician } from '../types'
import {
  PARTS_STORE_TYPE_LABELS,
  SERVICE_CENTER_TYPE_LABELS,
  isDualServiceCenterType,
  knownServiceType,
  partsStoreHasLocations,
  serviceCenterTypeLabel,
} from '../types'
import {
  SERVICE_DIRECTORY_SORT_LABELS,
  loadServiceDirectorySort,
  saveServiceDirectorySort,
  sortServiceDirectory,
  type ServiceDirectorySort,
} from '../utils/serviceDirectorySort'
import {
  buildLocationQuery,
  computeDistancesForItems,
  formatDistanceMiles,
  getUserLocation,
  googleMapsDirectionsUrl,
  type LocationInput,
} from '../utils/geoDistance'
import Modal, { Field, inputCls, btnPrimary, btnSecondary } from '../components/Modal'

type Tab = 'centers' | 'technicians' | 'dealerships' | 'parts'

const PARTS_STORE_TYPES = Object.keys(PARTS_STORE_TYPE_LABELS) as PartsStoreType[]

// The combined "service center / dealership" type is legacy — cross-listing is
// now controlled by the "also list in…" checkbox on both forms.
const CENTER_TYPES = (Object.keys(SERVICE_CENTER_TYPE_LABELS) as ServiceCenterType[])
  .filter((t) => !isDualServiceCenterType(t))

function Stars({ rating }: { rating: number | null }) {
  if (rating == null) return null
  return <span className="text-amber-400 text-sm">{'★'.repeat(rating)}{'☆'.repeat(5 - rating)}</span>
}

function UsageBadges({ used_before, would_use_again }: { used_before: number; would_use_again: number }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {used_before ? (
        <span className="text-xs px-2 py-0.5 rounded-full bg-green-100 text-green-700 font-medium">Used before</span>
      ) : null}
      {would_use_again ? (
        <span className="text-xs px-2 py-0.5 rounded-full bg-blue-100 text-blue-700 font-medium">Would use again</span>
      ) : null}
      {!used_before && !would_use_again ? (
        <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-500 font-medium">Saved for reference</span>
      ) : null}
    </div>
  )
}

function ContactLinks({ phone, email, website }: { phone?: string | null; email?: string | null; website?: string | null }) {
  const links = [
    phone ? { href: `tel:${phone}`, label: phone, icon: '📞' } : null,
    email ? { href: `mailto:${email}`, label: email, icon: '✉️' } : null,
    website ? { href: website.startsWith('http') ? website : `https://${website}`, label: 'Website', icon: '🔗' } : null,
  ].filter(Boolean) as { href: string; label: string; icon: string }[]

  if (!links.length) return null
  return (
    <div className="flex flex-wrap gap-x-3 gap-y-1 mt-1.5 text-xs">
      {links.map((l) => (
        <a key={l.href} href={l.href} target={l.icon === '🔗' ? '_blank' : undefined} rel="noopener noreferrer"
          className="text-brand-600 hover:text-brand-700 truncate max-w-full">
          {l.icon} {l.label}
        </a>
      ))}
    </div>
  )
}

function DirectionsLink({ parts }: { parts: Parameters<typeof googleMapsDirectionsUrl>[0] }) {
  const url = googleMapsDirectionsUrl(parts)
  if (!url) return null
  return (
    <a
      href={url}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 text-xs font-medium text-brand-600 hover:text-brand-700 mt-1.5"
    >
      🗺️ Get directions
    </a>
  )
}

type PartsLinkForm = {
  also_parts: boolean
  parts_store_type: PartsStoreType
  parts_categories: string
  parts_membership_name: string
  parts_membership_number: string
  parts_locations: string
}

const EMPTY_PARTS_LINK: PartsLinkForm = {
  also_parts: false, parts_store_type: 'online', parts_categories: '',
  parts_membership_name: '', parts_membership_number: '', parts_locations: '',
}

type CenterForm = PartsLinkForm & {
  name: string; center_type: ServiceCenterType; specialties: string
  also_dealership: boolean; brands: string; departments: string
  membership_name: string; membership_number: string
  contact_name: string; phone: string; email: string; website: string
  address: string; city: string; state: string; zip: string
  rating: string; used_before: boolean; would_use_again: boolean; notes: string
}

type DealerForm = PartsLinkForm & {
  name: string; brands: string; departments: string
  membership_name: string; membership_number: string
  also_center: boolean; center_type: ServiceCenterType; specialties: string
  contact_name: string; phone: string; email: string; website: string
  address: string; city: string; state: string; zip: string
  rating: string; used_before: boolean; would_use_again: boolean; notes: string
}

type PartsForm = {
  name: string; store_type: PartsStoreType; categories: string
  membership_name: string; membership_number: string
  also_center: boolean; center_type: ServiceCenterType; specialties: string
  also_dealership: boolean; brands: string; departments: string
  dealer_membership_name: string; dealer_membership_number: string
  contact_name: string; phone: string; email: string; website: string
  address: string; city: string; state: string; zip: string; locations: string
  rating: string; used_before: boolean; would_use_again: boolean; notes: string
}

type TechForm = {
  name: string; company: string; phone: string; email: string; website: string
  address: string; city: string; state: string; zip: string
  service_area: string; specialties: string
  is_shop: boolean; is_mobile: boolean
  rating: string; used_before: boolean; would_use_again: boolean; notes: string
}

const DEFAULT_CENTER: CenterForm = {
  name: '', center_type: 'local', specialties: '',
  also_dealership: false, brands: '', departments: '',
  membership_name: '', membership_number: '',
  ...EMPTY_PARTS_LINK,
  contact_name: '', phone: '', email: '', website: '',
  address: '', city: '', state: '', zip: '', rating: '',
  used_before: false, would_use_again: true, notes: '',
}

const DEFAULT_DEALER: DealerForm = {
  name: '', brands: '', departments: '', membership_name: '', membership_number: '',
  also_center: false, center_type: 'local', specialties: '',
  ...EMPTY_PARTS_LINK,
  contact_name: '', phone: '', email: '', website: '',
  address: '', city: '', state: '', zip: '', rating: '',
  used_before: false, would_use_again: true, notes: '',
}

const DEFAULT_PARTS: PartsForm = {
  name: '', store_type: 'online', categories: '',
  membership_name: '', membership_number: '',
  also_center: false, center_type: 'local', specialties: '',
  also_dealership: false, brands: '', departments: '',
  dealer_membership_name: '', dealer_membership_number: '',
  contact_name: '', phone: '', email: '', website: '',
  address: '', city: '', state: '', zip: '', locations: '',
  rating: '', used_before: false, would_use_again: true, notes: '',
}

const DEFAULT_TECH: TechForm = {
  name: '', company: '', phone: '', email: '', website: '',
  address: '', city: '', state: '', zip: '',
  service_area: '', specialties: '', is_shop: false, is_mobile: false,
  rating: '', used_before: false, would_use_again: true, notes: '',
}

function partsLinkFromRecord(store?: PartsStore | null): PartsLinkForm {
  if (!store) return { ...EMPTY_PARTS_LINK }
  return {
    also_parts: true,
    parts_store_type: store.store_type in PARTS_STORE_TYPE_LABELS ? store.store_type : 'online',
    parts_categories: store.categories ?? '',
    parts_membership_name: store.membership_name ?? '',
    parts_membership_number: store.membership_number ?? '',
    parts_locations: store.locations ?? '',
  }
}

function centerFormFromRecord(center: ServiceCenter, dealer?: ServiceDealership | null, parts?: PartsStore | null): CenterForm {
  const dual = isDualServiceCenterType(center.center_type) || !!center.linked_dealership_id
  return {
    name: center.name,
    center_type: knownServiceType(
      isDualServiceCenterType(center.center_type) ? null : center.center_type,
      dealer?.service_type,
      parts?.service_type,
    ),
    specialties: center.specialties ?? '',
    also_dealership: dual,
    brands: dealer?.brands ?? '',
    departments: dealer?.departments ?? '',
    membership_name: dealer?.membership_name ?? '',
    membership_number: dealer?.membership_number ?? '',
    ...partsLinkFromRecord(parts),
    contact_name: center.contact_name ?? '',
    phone: center.phone ?? '',
    email: center.email ?? '',
    website: center.website ?? '',
    address: center.address ?? '',
    city: center.city ?? '',
    state: center.state ?? '',
    zip: center.zip ?? '',
    rating: center.rating != null ? String(center.rating) : '',
    used_before: !!center.used_before,
    would_use_again: !!center.would_use_again,
    notes: center.notes ?? '',
  }
}

function dealerFormFromRecord(dealer: ServiceDealership, center?: ServiceCenter | null, parts?: PartsStore | null): DealerForm {
  return {
    name: dealer.name,
    brands: dealer.brands ?? '',
    departments: dealer.departments ?? '',
    membership_name: dealer.membership_name ?? '',
    membership_number: dealer.membership_number ?? '',
    ...partsLinkFromRecord(parts),
    also_center: !!center,
    center_type: knownServiceType(
      dealer.service_type,
      center && !isDualServiceCenterType(center.center_type) ? center.center_type : null,
      parts?.service_type,
    ),
    specialties: center?.specialties ?? '',
    contact_name: dealer.contact_name ?? '',
    phone: dealer.phone ?? '',
    email: dealer.email ?? '',
    website: dealer.website ?? '',
    address: dealer.address ?? '',
    city: dealer.city ?? '',
    state: dealer.state ?? '',
    zip: dealer.zip ?? '',
    rating: dealer.rating != null ? String(dealer.rating) : '',
    used_before: !!dealer.used_before,
    would_use_again: !!dealer.would_use_again,
    notes: dealer.notes ?? '',
  }
}

function partsFormFromRecord(store: PartsStore, center?: ServiceCenter | null, dealer?: ServiceDealership | null): PartsForm {
  const addressFrom = partsStoreHasLocations(store.store_type) ? store : (center ?? dealer ?? store)
  return {
    name: store.name,
    store_type: store.store_type in PARTS_STORE_TYPE_LABELS ? store.store_type : 'online',
    categories: store.categories ?? '',
    membership_name: store.membership_name ?? '',
    membership_number: store.membership_number ?? '',
    also_center: !!center,
    center_type: knownServiceType(
      store.service_type,
      center && !isDualServiceCenterType(center.center_type) ? center.center_type : null,
      dealer?.service_type,
    ),
    specialties: center?.specialties ?? '',
    also_dealership: !!dealer,
    brands: dealer?.brands ?? '',
    departments: dealer?.departments ?? '',
    dealer_membership_name: dealer?.membership_name ?? '',
    dealer_membership_number: dealer?.membership_number ?? '',
    contact_name: store.contact_name ?? '',
    phone: store.phone ?? '',
    email: store.email ?? '',
    website: store.website ?? '',
    address: addressFrom.address ?? '',
    city: addressFrom.city ?? '',
    state: addressFrom.state ?? '',
    zip: addressFrom.zip ?? '',
    locations: store.locations ?? '',
    rating: store.rating != null ? String(store.rating) : '',
    used_before: !!store.used_before,
    would_use_again: !!store.would_use_again,
    notes: store.notes ?? '',
  }
}

function ServiceTypeField({ value, onChange, shared }: {
  value: string
  onChange: (value: string) => void
  shared: boolean
}) {
  return (
    <Field label="Service Type">
      <select value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>
        {CENTER_TYPES.map((t) => <option key={t} value={t}>{SERVICE_CENTER_TYPE_LABELS[t]}</option>)}
      </select>
      {shared && (
        <p className="text-xs text-gray-500 mt-1">This type stays the same on the linked service center, dealership, and parts store.</p>
      )}
    </Field>
  )
}

function AlsoPartsFields({ form, set }: {
  form: PartsLinkForm
  set: (key: keyof PartsLinkForm, value: string | boolean) => void
}) {
  return (
    <div className="space-y-3 rounded-lg border border-amber-100 bg-amber-50/40 px-3 py-3">
      <label className="flex items-start gap-2 text-sm cursor-pointer">
        <input type="checkbox" checked={form.also_parts} onChange={(e) => set('also_parts', e.target.checked)} className="rounded text-brand-600 mt-0.5" />
        <span>
          <span className="font-medium text-amber-950">This is also a parts store</span>
          <span className="block text-xs text-amber-900">It will appear on the Parts Stores tab too, and stay in sync when you edit it from either place.</span>
        </span>
      </label>
      {form.also_parts && (
        <>
          <Field label="Parts Store Type">
            <select value={form.parts_store_type} onChange={(e) => set('parts_store_type', e.target.value)} className={inputCls}>
              {PARTS_STORE_TYPES.map((t) => <option key={t} value={t}>{PARTS_STORE_TYPE_LABELS[t]}</option>)}
            </select>
          </Field>
          <Field label="Parts Carried">
            <input value={form.parts_categories} onChange={(e) => set('parts_categories', e.target.value)} className={inputCls} placeholder="Hitches, Dometic, plumbing, 12V…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Store Membership Name">
              <input value={form.parts_membership_name} onChange={(e) => set('parts_membership_name', e.target.value)} className={inputCls} placeholder="e.g. Good Sam" />
            </Field>
            <Field label="Store Membership Number">
              <input value={form.parts_membership_number} onChange={(e) => set('parts_membership_number', e.target.value)} className={inputCls} />
            </Field>
          </div>
          {partsStoreHasLocations(form.parts_store_type) && (
            <Field label="Other Store Locations">
              <textarea value={form.parts_locations} onChange={(e) => set('parts_locations', e.target.value)} rows={3} className={inputCls + ' resize-none'} placeholder={'One per line — e.g.\nTucson, AZ\nAlbuquerque, NM'} />
            </Field>
          )}
          <p className="text-xs text-amber-900">
            {partsStoreHasLocations(form.parts_store_type)
              ? 'The street address above is used as this store’s main location.'
              : 'Online-only stores don’t list a street address on the Parts Stores tab. The address above still applies to the service center or dealership.'}
          </p>
        </>
      )}
    </div>
  )
}

function removalConfirm(places: string[], singular: string) {
  if (places.length <= 1) return `Remove this ${singular} from your directory?`
  if (places.length === 2) return `Remove this business from both ${places[0]} and ${places[1]}?`
  return `Remove this business from ${places.slice(0, -1).join(', ')}, and ${places[places.length - 1]}?`
}

function locationLine(city?: string | null, state?: string | null, extra?: string | null) {
  const loc = [city, state].filter(Boolean).join(', ')
  if (loc && extra) return `${loc} · ${extra}`
  return loc || extra || null
}

function technicianLocation(t: { address?: string | null; city?: string | null; state?: string | null; zip?: string | null }) {
  const place = [[t.city, t.state].filter(Boolean).join(', '), t.zip].filter(Boolean).join(' ')
  return [place, t.address].filter(Boolean).join(' · ') || null
}

export default function ServiceProviders() {
  const [tab, setTab] = useState<Tab>('centers')
  const [centers, setCenters] = useState<ServiceCenter[]>([])
  const [technicians, setTechnicians] = useState<ServiceTechnician[]>([])
  const [dealerships, setDealerships] = useState<ServiceDealership[]>([])
  const [partsStores, setPartsStores] = useState<PartsStore[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [sortBy, setSortBy] = useState<ServiceDirectorySort>(() => loadServiceDirectorySort('centers'))
  const [computedDistances, setComputedDistances] = useState<Record<string, number>>({})
  const [distanceLoading, setDistanceLoading] = useState(false)
  const [distanceError, setDistanceError] = useState('')
  const [distanceProgress, setDistanceProgress] = useState('')
  const [distanceStats, setDistanceStats] = useState<{ mapped: number; total: number } | null>(null)
  const [showModal, setShowModal] = useState(false)
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState('')
  const [editingCenter, setEditingCenter] = useState<ServiceCenter | null>(null)
  const [editingTech, setEditingTech] = useState<ServiceTechnician | null>(null)
  const [editingDealer, setEditingDealer] = useState<ServiceDealership | null>(null)
  const [editingParts, setEditingParts] = useState<PartsStore | null>(null)
  const [centerForm, setCenterForm] = useState<CenterForm>(DEFAULT_CENTER)
  const [dealerForm, setDealerForm] = useState<DealerForm>(DEFAULT_DEALER)
  const [techForm, setTechForm] = useState<TechForm>(DEFAULT_TECH)
  const [partsForm, setPartsForm] = useState<PartsForm>(DEFAULT_PARTS)

  async function load() {
    try {
      const [c, t, d, p] = await Promise.all([
        api.fetchServiceCenters(),
        api.fetchServiceTechnicians(),
        api.fetchServiceDealerships(),
        api.fetchPartsStores(),
      ])
      setCenters(c)
      setTechnicians(t)
      setDealerships(d)
      setPartsStores(p)
    } finally {
      setLoading(false)
    }
  }
  useEffect(() => { load() }, [])

  useEffect(() => {
    setSortBy(loadServiceDirectorySort(tab))
  }, [tab])

  function handleSortChange(next: ServiceDirectorySort) {
    setSortBy(next)
    saveServiceDirectorySort(tab, next)
    if (next !== 'distance') {
      setDistanceError('')
      setDistanceProgress('')
      setDistanceStats(null)
      setDistanceLoading(false)
    }
  }

  const q = search.trim().toLowerCase()
  const baseCenters = useMemo(() => (
    !q ? centers : centers.filter((c) =>
      [c.name, c.city, c.state, c.specialties, c.contact_name, serviceCenterTypeLabel(c.center_type)]
        .some((v) => v?.toLowerCase().includes(q))
    )
  ), [centers, q])

  const baseTechs = useMemo(() => (
    !q ? technicians : technicians.filter((t) =>
      [t.name, t.company, t.address, t.city, t.state, t.zip, t.service_area, t.specialties]
        .some((v) => v?.toLowerCase().includes(q))
    )
  ), [technicians, q])

  const baseDealers = useMemo(() => (
    !q ? dealerships : dealerships.filter((d) =>
      [d.name, d.brands, d.city, d.state, d.departments, d.contact_name, serviceCenterTypeLabel(d.service_type)]
        .some((v) => v?.toLowerCase().includes(q))
    )
  ), [dealerships, q])

  const baseParts = useMemo(() => (
    !q ? partsStores : partsStores.filter((p) =>
      [p.name, p.categories, p.city, p.state, p.locations, p.membership_name, p.contact_name, PARTS_STORE_TYPE_LABELS[p.store_type], serviceCenterTypeLabel(p.service_type)]
        .some((v) => v?.toLowerCase().includes(q))
    )
  ), [partsStores, q])

  const distanceSourceItems = useMemo(() => {
    if (tab === 'technicians') return baseTechs
    if (tab === 'dealerships') return baseDealers
    if (tab === 'parts') return baseParts
    return baseCenters
  }, [tab, baseCenters, baseTechs, baseDealers, baseParts])

  useEffect(() => {
    if (sortBy !== 'distance') {
      setDistanceLoading(false)
      return
    }

    let cancelled = false
    ;(async () => {
      setComputedDistances({})
      setDistanceLoading(true)
      setDistanceError('')
      setDistanceStats(null)
      setDistanceProgress('Getting your location…')
      try {
        const userLoc = await getUserLocation()
        if (cancelled) return

        const getLocation = (item: ServiceCenter | ServiceDealership | ServiceTechnician | PartsStore): LocationInput | null => {
          if ('service_area' in item && !item.city?.trim() && !item.state?.trim()) {
            const area = item.service_area?.trim()
            return area ? { query: `${area}, USA` } : null
          }
          const query = buildLocationQuery(item)
          if (!query) return null
          return {
            query,
            parts: {
              address: 'address' in item ? item.address : null,
              city: item.city,
              state: item.state,
              zip: 'zip' in item ? item.zip : null,
            },
          }
        }

        const withAddress = distanceSourceItems.filter((item) => getLocation(item))
        if (!withAddress.length) {
          setComputedDistances({})
          setDistanceStats(null)
          setDistanceError('No listings on this tab have enough address info. Add city and state (or ZIP) to each entry.')
          return
        }

        const { distances, serviceUnavailable, unmatched } = await computeDistancesForItems(
          withAddress,
          getLocation,
          userLoc,
          (done, total) => {
            if (!cancelled) setDistanceProgress(`Looking up locations… ${done}/${total}`)
          },
        )
        if (cancelled) return

        const mapped = Object.keys(distances).length
        const stats = { mapped, total: withAddress.length }
        setComputedDistances(distances)
        setDistanceStats(stats.mapped > 0 ? stats : null)
        if (serviceUnavailable && !mapped) {
          setDistanceError('Geocoding service is temporarily unavailable. Try again in a moment.')
        } else if (!mapped) {
          setDistanceError('Could not map listing addresses. Check city, state, and ZIP spelling on your entries.')
        } else if (unmatched > 0) {
          setDistanceError(`${unmatched} listing${unmatched === 1 ? '' : 's'} could not be mapped — check city, state, and ZIP. Others are sorted by distance.`)
          setDistanceProgress('')
        } else {
          setDistanceProgress('')
        }
      } catch (e) {
        if (!cancelled) {
          setComputedDistances({})
          setDistanceStats(null)
          setDistanceError(e instanceof Error ? e.message : 'Could not calculate distances.')
        }
      } finally {
        if (!cancelled) setDistanceLoading(false)
      }
    })()

    return () => { cancelled = true }
  }, [sortBy, distanceSourceItems])

  function displayDistance(id: string, manual?: number | null) {
    const computed = computedDistances[id]
    if (computed != null) return formatDistanceMiles(computed)
    if (manual != null) return formatDistanceMiles(manual)
    return null
  }

  const filteredCenters = useMemo(
    () => sortServiceDirectory(baseCenters, sortBy, computedDistances),
    [baseCenters, sortBy, computedDistances],
  )

  const filteredTechs = useMemo(
    () => sortServiceDirectory(baseTechs, sortBy, computedDistances),
    [baseTechs, sortBy, computedDistances],
  )

  const filteredDealers = useMemo(
    () => sortServiceDirectory(baseDealers, sortBy, computedDistances),
    [baseDealers, sortBy, computedDistances],
  )

  const filteredParts = useMemo(
    () => sortServiceDirectory(baseParts, sortBy, computedDistances),
    [baseParts, sortBy, computedDistances],
  )

  function setCF(k: keyof CenterForm, v: string | boolean) { setCenterForm((f) => ({ ...f, [k]: v })) }
  function setDF(k: keyof DealerForm, v: string | boolean) { setDealerForm((f) => ({ ...f, [k]: v })) }
  function setTF(k: keyof TechForm, v: string | boolean) { setTechForm((f) => ({ ...f, [k]: v })) }
  function setPF(k: keyof PartsForm, v: string | boolean) { setPartsForm((f) => ({ ...f, [k]: v })) }

  function findLinkedDealer(center: ServiceCenter) {
    return center.linked_dealership_id
      ? dealerships.find((d) => d.id === center.linked_dealership_id) ?? null
      : null
  }
  function findLinkedCenter(dealer: ServiceDealership) {
    return dealer.linked_center_id
      ? centers.find((c) => c.id === dealer.linked_center_id) ?? null
      : null
  }
  function findPartsById(id: string | null | undefined) {
    return id ? partsStores.find((p) => p.id === id) ?? null : null
  }
  function findCenterById(id: string | null | undefined) {
    return id ? centers.find((c) => c.id === id) ?? null : null
  }
  function findDealerById(id: string | null | undefined) {
    return id ? dealerships.find((d) => d.id === id) ?? null : null
  }

  function clearEditing() {
    setEditingCenter(null)
    setEditingTech(null)
    setEditingDealer(null)
    setEditingParts(null)
  }

  function openAddCenter() {
    clearEditing()
    setCenterForm(DEFAULT_CENTER)
    setSaveError('')
    setShowModal(true)
  }
  function openAddDealer() {
    clearEditing()
    setDealerForm(DEFAULT_DEALER)
    setSaveError('')
    setShowModal(true)
  }
  function openAddTech() {
    clearEditing(); setTechForm(DEFAULT_TECH); setSaveError(''); setShowModal(true)
  }
  function openAddParts() {
    clearEditing(); setPartsForm(DEFAULT_PARTS); setSaveError(''); setShowModal(true)
  }
  function openEditParts(p: PartsStore) {
    clearEditing(); setEditingParts(p); setSaveError('')
    setPartsForm(partsFormFromRecord(p, findCenterById(p.linked_center_id), findDealerById(p.linked_dealership_id)))
    setShowModal(true)
  }
  function openEditCenter(c: ServiceCenter) {
    const linked = findLinkedDealer(c)
    clearEditing()
    setEditingCenter(c)
    setSaveError('')
    setCenterForm(centerFormFromRecord(c, linked, findPartsById(c.linked_parts_store_id)))
    setShowModal(true)
  }
  function openEditTech(t: ServiceTechnician) {
    clearEditing(); setEditingTech(t); setSaveError('')
    setTechForm({
      name: t.name, company: t.company ?? '', phone: t.phone ?? '', email: t.email ?? '',
      website: t.website ?? '', address: t.address ?? '', city: t.city ?? '', state: t.state ?? '',
      zip: t.zip ?? '',
      service_area: t.service_area ?? '', specialties: t.specialties ?? '',
      is_shop: !!t.is_shop, is_mobile: !!t.is_mobile,
      rating: t.rating != null ? String(t.rating) : '',
      used_before: !!t.used_before, would_use_again: !!t.would_use_again, notes: t.notes ?? '',
    })
    setShowModal(true)
  }
  function openEditDealer(d: ServiceDealership) {
    const linked = findLinkedCenter(d)
    clearEditing()
    setEditingDealer(d)
    setSaveError('')
    setDealerForm(dealerFormFromRecord(d, linked, findPartsById(d.linked_parts_store_id)))
    setShowModal(true)
  }

  function sharedContactPayload(form: CenterForm | DealerForm | PartsForm) {
    return {
      name: form.name.trim(),
      contact_name: form.contact_name || undefined,
      phone: form.phone || undefined,
      email: form.email || undefined,
      website: form.website || undefined,
      address: form.address || undefined,
      city: form.city || undefined,
      state: form.state || undefined,
      zip: form.zip || undefined,
      rating: form.rating ? parseInt(form.rating, 10) : undefined,
      used_before: form.used_before ? 1 : 0,
      would_use_again: form.would_use_again ? 1 : 0,
      notes: form.notes || undefined,
    }
  }

  function partsLinkPayload(form: PartsLinkForm, shared: ReturnType<typeof sharedContactPayload>) {
    const hasLocations = partsStoreHasLocations(form.parts_store_type)
    return {
      ...shared,
      store_type: form.parts_store_type,
      categories: form.parts_categories || undefined,
      membership_name: form.parts_membership_name.trim() || null,
      membership_number: form.parts_membership_number.trim() || null,
      address: hasLocations ? shared.address ?? null : null,
      city: hasLocations ? shared.city ?? null : null,
      state: hasLocations ? shared.state ?? null : null,
      zip: hasLocations ? shared.zip ?? null : null,
      locations: hasLocations ? form.parts_locations.trim() || null : null,
    }
  }

  async function linkTrio(ids: { centerId: string | null; dealerId: string | null; partsId: string | null }) {
    const { centerId, dealerId, partsId } = ids
    if (centerId) await api.updateServiceCenter(centerId, { linked_dealership_id: dealerId, linked_parts_store_id: partsId })
    if (dealerId) await api.updateServiceDealership(dealerId, { linked_center_id: centerId, linked_parts_store_id: partsId })
    if (partsId) await api.updatePartsStore(partsId, { linked_center_id: centerId, linked_dealership_id: dealerId })
  }

  async function saveCenter() {
    if (!centerForm.name.trim()) { setSaveError('Business name is required'); return }
    setSaving(true)
    setSaveError('')
    try {
      const shared = sharedContactPayload(centerForm)
      let centerId = editingCenter?.id ?? null
      let dealerId = editingCenter ? findLinkedDealer(editingCenter)?.id ?? null : null
      let partsId = editingCenter ? findPartsById(editingCenter.linked_parts_store_id)?.id ?? null : null

      const centerPayload = {
        ...shared,
        center_type: centerForm.center_type,
        specialties: centerForm.specialties || undefined,
      }
      if (centerId) {
        await api.updateServiceCenter(centerId, centerPayload)
      } else {
        const created = await api.createServiceCenter(centerPayload)
        centerId = created.id
      }

      if (centerForm.also_dealership) {
        const dealerPayload = {
          ...shared,
          brands: centerForm.brands || undefined,
          departments: centerForm.departments || undefined,
          membership_name: centerForm.membership_name.trim() || null,
          membership_number: centerForm.membership_number.trim() || null,
          service_type: centerForm.center_type,
        }
        if (dealerId) await api.updateServiceDealership(dealerId, dealerPayload)
        else dealerId = (await api.createServiceDealership(dealerPayload)).id
      } else if (dealerId) {
        await api.deleteServiceDealership(dealerId)
        dealerId = null
      }

      if (centerForm.also_parts) {
        const payload = { ...partsLinkPayload(centerForm, shared), service_type: centerForm.center_type }
        if (partsId) await api.updatePartsStore(partsId, payload)
        else partsId = (await api.createPartsStore(payload)).id
      } else if (partsId) {
        await api.deletePartsStore(partsId)
        partsId = null
      }

      await linkTrio({ centerId, dealerId, partsId })
      setShowModal(false)
      await load()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save service center')
    } finally {
      setSaving(false)
    }
  }

  async function saveDealer() {
    if (!dealerForm.name.trim()) { setSaveError('Dealership name is required'); return }
    setSaving(true)
    setSaveError('')
    try {
      const shared = sharedContactPayload(dealerForm)
      let dealerId = editingDealer?.id ?? null
      let centerId = editingDealer ? findLinkedCenter(editingDealer)?.id ?? null : null
      let partsId = editingDealer ? findPartsById(editingDealer.linked_parts_store_id)?.id ?? null : null

      const dealerPayload = {
        ...shared,
        brands: dealerForm.brands || undefined,
        departments: dealerForm.departments || undefined,
        membership_name: dealerForm.membership_name.trim() || null,
        membership_number: dealerForm.membership_number.trim() || null,
        service_type: dealerForm.center_type,
      }
      if (dealerId) await api.updateServiceDealership(dealerId, dealerPayload)
      else dealerId = (await api.createServiceDealership(dealerPayload)).id

      if (dealerForm.also_center) {
        const centerPayload = {
          ...shared,
          center_type: dealerForm.center_type,
          specialties: dealerForm.specialties || undefined,
        }
        if (centerId) await api.updateServiceCenter(centerId, centerPayload)
        else centerId = (await api.createServiceCenter(centerPayload)).id
      } else if (centerId) {
        await api.deleteServiceCenter(centerId)
        centerId = null
      }

      if (dealerForm.also_parts) {
        const payload = { ...partsLinkPayload(dealerForm, shared), service_type: dealerForm.center_type }
        if (partsId) await api.updatePartsStore(partsId, payload)
        else partsId = (await api.createPartsStore(payload)).id
      } else if (partsId) {
        await api.deletePartsStore(partsId)
        partsId = null
      }

      await linkTrio({ centerId, dealerId, partsId })
      setShowModal(false)
      await load()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save dealership')
    } finally {
      setSaving(false)
    }
  }

  async function saveTech() {
    if (!techForm.name.trim()) { setSaveError('Name is required'); return }
    setSaving(true)
    setSaveError('')
    try {
      const payload = {
        name: techForm.name.trim(), company: techForm.company || undefined,
        phone: techForm.phone || undefined, email: techForm.email || undefined,
        website: techForm.website || undefined, address: techForm.address || undefined,
        city: techForm.city || undefined, state: techForm.state || undefined, zip: techForm.zip || undefined,
        service_area: techForm.service_area || undefined,
        specialties: techForm.specialties || undefined,
        is_shop: techForm.is_shop ? 1 : 0,
        is_mobile: techForm.is_mobile ? 1 : 0,
        rating: techForm.rating ? parseInt(techForm.rating, 10) : undefined,
        used_before: techForm.used_before ? 1 : 0,
        would_use_again: techForm.would_use_again ? 1 : 0,
        notes: techForm.notes || undefined,
      }
      if (editingTech) await api.updateServiceTechnician(editingTech.id, payload)
      else await api.createServiceTechnician(payload)
      setShowModal(false)
      await load()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save technician')
    } finally {
      setSaving(false)
    }
  }

  async function savePartsStore() {
    if (!partsForm.name.trim()) { setSaveError('Store name is required'); return }
    const hasLocations = partsStoreHasLocations(partsForm.store_type)
    setSaving(true)
    setSaveError('')
    try {
      const shared = sharedContactPayload(partsForm)
      let partsId = editingParts?.id ?? null
      let centerId = editingParts ? findCenterById(editingParts.linked_center_id)?.id ?? null : null
      let dealerId = editingParts ? findDealerById(editingParts.linked_dealership_id)?.id ?? null : null

      const payload = {
        ...shared,
        store_type: partsForm.store_type,
        categories: partsForm.categories || undefined,
        membership_name: partsForm.membership_name.trim() || null,
        membership_number: partsForm.membership_number.trim() || null,
        // Online-only stores keep no street address, so clear anything left
        // behind if the type was switched back from "online + physical".
        address: hasLocations ? partsForm.address || null : null,
        city: hasLocations ? partsForm.city || null : null,
        state: hasLocations ? partsForm.state || null : null,
        zip: hasLocations ? partsForm.zip || null : null,
        locations: hasLocations ? partsForm.locations.trim() || null : null,
        service_type: partsForm.center_type,
      }
      if (partsId) await api.updatePartsStore(partsId, payload)
      else partsId = (await api.createPartsStore(payload)).id

      if (partsForm.also_center) {
        const centerPayload = {
          ...shared,
          center_type: partsForm.center_type,
          specialties: partsForm.specialties || undefined,
        }
        if (centerId) await api.updateServiceCenter(centerId, centerPayload)
        else centerId = (await api.createServiceCenter(centerPayload)).id
      } else if (centerId) {
        await api.deleteServiceCenter(centerId)
        centerId = null
      }

      if (partsForm.also_dealership) {
        const dealerPayload = {
          ...shared,
          brands: partsForm.brands || undefined,
          departments: partsForm.departments || undefined,
          membership_name: partsForm.dealer_membership_name.trim() || null,
          membership_number: partsForm.dealer_membership_number.trim() || null,
          service_type: partsForm.center_type,
        }
        if (dealerId) await api.updateServiceDealership(dealerId, dealerPayload)
        else dealerId = (await api.createServiceDealership(dealerPayload)).id
      } else if (dealerId) {
        await api.deleteServiceDealership(dealerId)
        dealerId = null
      }

      await linkTrio({ centerId, dealerId, partsId })
      setShowModal(false)
      await load()
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Failed to save parts store')
    } finally {
      setSaving(false)
    }
  }

  async function removeCenter(c: ServiceCenter) {
    const dealer = findLinkedDealer(c)
    const parts = findPartsById(c.linked_parts_store_id)
    const places = ['Service Centers', dealer && 'Dealerships', parts && 'Parts Stores'].filter((p): p is string => !!p)
    if (!confirm(removalConfirm(places, 'service center'))) return
    if (dealer) await api.deleteServiceDealership(dealer.id)
    if (parts) await api.deletePartsStore(parts.id)
    await api.deleteServiceCenter(c.id)
    load()
  }
  async function removeTech(id: string) {
    if (!confirm('Remove this technician from your directory?')) return
    await api.deleteServiceTechnician(id); load()
  }
  async function removeParts(p: PartsStore) {
    const center = findCenterById(p.linked_center_id)
    const dealer = findDealerById(p.linked_dealership_id)
    const places = ['Parts Stores', center && 'Service Centers', dealer && 'Dealerships'].filter((x): x is string => !!x)
    if (!confirm(removalConfirm(places, 'parts store'))) return
    if (center) await api.deleteServiceCenter(center.id)
    if (dealer) await api.deleteServiceDealership(dealer.id)
    await api.deletePartsStore(p.id)
    load()
  }
  async function removeDealer(d: ServiceDealership) {
    const center = findLinkedCenter(d)
    const parts = findPartsById(d.linked_parts_store_id)
    const places = ['Dealerships', center && 'Service Centers', parts && 'Parts Stores'].filter((p): p is string => !!p)
    if (!confirm(removalConfirm(places, 'dealership'))) return
    if (center) await api.deleteServiceCenter(center.id)
    if (parts) await api.deletePartsStore(parts.id)
    await api.deleteServiceDealership(d.id)
    load()
  }

  if (loading) return <div className="text-center py-16 text-gray-400">Loading…</div>

  const list = tab === 'centers' ? filteredCenters
    : tab === 'technicians' ? filteredTechs
    : tab === 'dealerships' ? filteredDealers
    : filteredParts
  const addHandlers = { centers: openAddCenter, technicians: openAddTech, dealerships: openAddDealer, parts: openAddParts }
  const addLabels = {
    centers: '+ Add Service Center',
    technicians: '+ Add Technician',
    dealerships: '+ Add Dealership',
    parts: '+ Add Parts Store',
  }
  const editingOther = !!editingTech || !!editingParts
  const showCenterModal = showModal && !editingOther && !editingDealer && (tab === 'centers' || !!editingCenter)
  const showDealerModal = showModal && !editingOther && !editingCenter && (tab === 'dealerships' || !!editingDealer)
  const showPartsModal = showModal && !editingTech && !editingCenter && !editingDealer && (tab === 'parts' || !!editingParts)
  const searchPlaceholders = {
    centers: 'Search centers, cities, specialties…',
    technicians: 'Search technicians, companies, areas…',
    dealerships: 'Search dealerships, brands, cities…',
    parts: 'Search parts stores, categories, cities…',
  }
  const emptyTitles = {
    centers: 'No service centers yet',
    technicians: 'No technicians yet',
    dealerships: 'No dealerships yet',
    parts: 'No parts stores yet',
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h1 className="text-2xl font-bold text-gray-900">🔧 Service Directory</h1>
          <p className="text-sm text-gray-500 mt-0.5">
            {centers.length} service center{centers.length !== 1 ? 's' : ''} · {technicians.length} technician{technicians.length !== 1 ? 's' : ''} · {dealerships.length} dealership{dealerships.length !== 1 ? 's' : ''} · {partsStores.length} parts store{partsStores.length !== 1 ? 's' : ''}
          </p>
        </div>
        <button
          type="button"
          onClick={addHandlers[tab]}
          className="px-4 py-2 bg-brand-600 hover:bg-brand-700 text-white text-sm font-medium rounded-lg"
        >
          {addLabels[tab]}
        </button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setTab('centers')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'centers' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          Service Centers ({centers.length})
        </button>
        <button type="button" onClick={() => setTab('technicians')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'technicians' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          Technicians ({technicians.length})
        </button>
        <button type="button" onClick={() => setTab('dealerships')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'dealerships' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          Dealerships ({dealerships.length})
        </button>
        <button type="button" onClick={() => setTab('parts')}
          className={`px-3 py-1.5 rounded-lg text-sm font-medium transition-colors ${tab === 'parts' ? 'bg-brand-600 text-white' : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'}`}>
          Parts Stores ({partsStores.length})
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <input type="text" value={search} onChange={(e) => setSearch(e.target.value)}
          placeholder={searchPlaceholders[tab]}
          className="w-full max-w-md border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400" />
        <div className="flex items-center gap-2">
          <label htmlFor="service-dir-sort" className="text-sm text-gray-600 shrink-0">Sort by</label>
          <select
            id="service-dir-sort"
            value={sortBy}
            onChange={(e) => handleSortChange(e.target.value as ServiceDirectorySort)}
            className="border border-gray-300 rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-brand-400 bg-white"
          >
            {(Object.keys(SERVICE_DIRECTORY_SORT_LABELS) as ServiceDirectorySort[]).map((key) => (
              <option key={key} value={key}>{SERVICE_DIRECTORY_SORT_LABELS[key]}</option>
            ))}
          </select>
        </div>
      </div>

      {sortBy === 'distance' && (
        <div className="text-sm rounded-lg px-3 py-2 border border-brand-100 bg-brand-50 text-brand-900">
          {distanceLoading ? (
            <p>{distanceProgress || 'Calculating distances from your location…'}</p>
          ) : distanceError ? (
            <p>{distanceError}</p>
          ) : distanceStats ? (
            <p>
              Sorted by distance from your location. {distanceStats.mapped} of {distanceStats.total}{' '}
              {distanceStats.total === 1 ? 'listing' : 'listings'} mapped — closest first.
              {' '}Distance appears under each listing name.
            </p>
          ) : null}
        </div>
      )}

      {list.length === 0 ? (
        <div className="text-center py-12 text-gray-400 bg-white rounded-xl border border-gray-200">
          <p className="text-lg mb-1">{q ? 'No matches found' : emptyTitles[tab]}</p>
          <p className="text-sm">
            {q ? 'Try a different search.' : 'Save shops, techs, and dealers you trust or want to try.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {tab === 'centers' && filteredCenters.map((c) => (
            <div key={c.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{c.name}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">
                      {serviceCenterTypeLabel(c.center_type)}
                    </span>
                    {(isDualServiceCenterType(c.center_type) || c.linked_dealership_id) && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Also in Dealerships</span>
                    )}
                    {c.linked_parts_store_id && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Also in Parts Stores</span>
                    )}
                  </div>
                  {locationLine(c.city, c.state, c.address) && (
                    <p className="text-sm text-gray-600 mt-0.5">{locationLine(c.city, c.state, c.address)}</p>
                  )}
                  <DirectionsLink parts={{ address: c.address, city: c.city, state: c.state, zip: c.zip }} />
                  {displayDistance(c.id, c.distance_miles) && (
                    <p className="text-xs text-gray-500 mt-0.5">{displayDistance(c.id, c.distance_miles)}</p>
                  )}
                  {c.contact_name && <p className="text-xs text-gray-500 mt-0.5">Contact: {c.contact_name}</p>}
                  {c.specialties && <p className="text-xs text-gray-500 mt-1">Specialties: {c.specialties}</p>}
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <UsageBadges used_before={c.used_before} would_use_again={c.would_use_again} />
                    <Stars rating={c.rating} />
                  </div>
                  <ContactLinks phone={c.phone} email={c.email} website={c.website} />
                  {c.notes && <p className="text-xs text-gray-400 mt-1 italic">{c.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => openEditCenter(c)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button type="button" onClick={() => removeCenter(c)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}

          {tab === 'technicians' && filteredTechs.map((t) => (
            <div key={t.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{t.name}</p>
                    {t.company && <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{t.company}</span>}
                    {!!t.is_shop && <span className="text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-700">Shop</span>}
                    {!!t.is_mobile && <span className="text-xs px-2 py-0.5 rounded-full bg-teal-100 text-teal-700">Mobile</span>}
                  </div>
                  {technicianLocation(t) && (
                    <p className="text-sm text-gray-600 mt-0.5">{technicianLocation(t)}</p>
                  )}
                  {t.service_area && <p className="text-xs text-gray-500 mt-0.5">Service area: {t.service_area}</p>}
                  <DirectionsLink parts={{ address: t.address, city: t.city, state: t.state, zip: t.zip, service_area: t.service_area }} />
                  {displayDistance(t.id, t.distance_miles) && (
                    <p className="text-xs text-gray-500 mt-0.5">{displayDistance(t.id, t.distance_miles)}</p>
                  )}
                  {t.specialties && <p className="text-xs text-gray-500 mt-1">Specialties: {t.specialties}</p>}
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <UsageBadges used_before={t.used_before} would_use_again={t.would_use_again} />
                    <Stars rating={t.rating} />
                  </div>
                  <ContactLinks phone={t.phone} email={t.email} website={t.website} />
                  {t.notes && <p className="text-xs text-gray-400 mt-1 italic">{t.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => openEditTech(t)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button type="button" onClick={() => removeTech(t.id)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}

          {tab === 'dealerships' && filteredDealers.map((d) => (
            <div key={d.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{d.name}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{serviceCenterTypeLabel(d.service_type)}</span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Dealership</span>
                    {d.linked_center_id && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">Also in Service Centers</span>
                    )}
                    {d.linked_parts_store_id && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">Also in Parts Stores</span>
                    )}
                  </div>
                  {d.brands && <p className="text-sm text-gray-600 mt-0.5">Brands: {d.brands}</p>}
                  {locationLine(d.city, d.state, d.address) && (
                    <p className="text-sm text-gray-600 mt-0.5">{locationLine(d.city, d.state, d.address)}</p>
                  )}
                  <DirectionsLink parts={{ address: d.address, city: d.city, state: d.state, zip: d.zip }} />
                  {displayDistance(d.id, d.distance_miles) && (
                    <p className="text-xs text-gray-500 mt-0.5">{displayDistance(d.id, d.distance_miles)}</p>
                  )}
                  {d.contact_name && <p className="text-xs text-gray-500 mt-0.5">Contact: {d.contact_name}</p>}
                  {d.departments && <p className="text-xs text-gray-500 mt-1">Departments: {d.departments}</p>}
                  {(d.membership_name || d.membership_number) && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      Membership: {[d.membership_name, d.membership_number && `#${d.membership_number}`].filter(Boolean).join(' ')}
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <UsageBadges used_before={d.used_before} would_use_again={d.would_use_again} />
                    <Stars rating={d.rating} />
                  </div>
                  <ContactLinks phone={d.phone} email={d.email} website={d.website} />
                  {d.notes && <p className="text-xs text-gray-400 mt-1 italic">{d.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => openEditDealer(d)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button type="button" onClick={() => removeDealer(d)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}

          {tab === 'parts' && filteredParts.map((p) => (
            <div key={p.id} className="bg-white rounded-xl border border-gray-200 p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3 flex-wrap">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <p className="font-semibold text-gray-900">{p.name}</p>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-amber-100 text-amber-700">
                      {PARTS_STORE_TYPE_LABELS[p.store_type] ?? p.store_type}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">{serviceCenterTypeLabel(p.service_type)}</span>
                    {p.linked_center_id && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-gray-100 text-gray-600">Also in Service Centers</span>
                    )}
                    {p.linked_dealership_id && (
                      <span className="text-xs px-2 py-0.5 rounded-full bg-indigo-100 text-indigo-700">Also in Dealerships</span>
                    )}
                  </div>
                  {partsStoreHasLocations(p.store_type) && (
                    <>
                      {locationLine(p.city, p.state, p.address) && (
                        <p className="text-sm text-gray-600 mt-0.5">{locationLine(p.city, p.state, p.address)}</p>
                      )}
                      <DirectionsLink parts={{ address: p.address, city: p.city, state: p.state, zip: p.zip }} />
                      {displayDistance(p.id, p.distance_miles) && (
                        <p className="text-xs text-gray-500 mt-0.5">{displayDistance(p.id, p.distance_miles)}</p>
                      )}
                      {p.locations && (
                        <p className="text-xs text-gray-500 mt-1 whitespace-pre-line">Other locations: {p.locations}</p>
                      )}
                    </>
                  )}
                  {p.contact_name && <p className="text-xs text-gray-500 mt-0.5">Contact: {p.contact_name}</p>}
                  {p.categories && <p className="text-xs text-gray-500 mt-1">Parts carried: {p.categories}</p>}
                  {(p.membership_name || p.membership_number) && (
                    <p className="text-xs text-gray-500 mt-0.5">
                      Membership: {[p.membership_name, p.membership_number && `#${p.membership_number}`].filter(Boolean).join(' ')}
                    </p>
                  )}
                  <div className="mt-2 flex items-center gap-3 flex-wrap">
                    <UsageBadges used_before={p.used_before} would_use_again={p.would_use_again} />
                    <Stars rating={p.rating} />
                  </div>
                  <ContactLinks phone={p.phone} email={p.email} website={p.website} />
                  {p.notes && <p className="text-xs text-gray-400 mt-1 italic">{p.notes}</p>}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button type="button" onClick={() => openEditParts(p)} className="text-xs font-medium text-gray-600 border border-gray-300 rounded-lg px-3 py-1 hover:bg-gray-50">Edit</button>
                  <button type="button" onClick={() => removeParts(p)} className="text-xs font-medium text-red-600 border border-red-300 rounded-lg px-3 py-1 hover:bg-red-50">Delete</button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCenterModal && (
        <Modal title={editingCenter ? 'Edit Service Center' : 'Add Service Center'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveCenter} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <Field label="Business Name *">
            <input value={centerForm.name} onChange={(e) => setCF('name', e.target.value)} className={inputCls} placeholder="e.g. Lazy Days RV" />
          </Field>
          <ServiceTypeField
            value={centerForm.center_type}
            onChange={(value) => setCF('center_type', value)}
            shared={centerForm.also_dealership || centerForm.also_parts}
          />
          <Field label="Specialties">
            <input value={centerForm.specialties} onChange={(e) => setCF('specialties', e.target.value)} className={inputCls} placeholder="Slide-outs, roof, engine…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Person"><input value={centerForm.contact_name} onChange={(e) => setCF('contact_name', e.target.value)} className={inputCls} /></Field>
            <Field label="Phone"><input value={centerForm.phone} onChange={(e) => setCF('phone', e.target.value)} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={centerForm.email} onChange={(e) => setCF('email', e.target.value)} className={inputCls} /></Field>
            <Field label="Website"><input value={centerForm.website} onChange={(e) => setCF('website', e.target.value)} className={inputCls} placeholder="https://…" /></Field>
            <Field label="City"><input value={centerForm.city} onChange={(e) => setCF('city', e.target.value)} className={inputCls} /></Field>
            <Field label="State"><input value={centerForm.state} onChange={(e) => setCF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
          </div>
          <Field label="Street Address"><input value={centerForm.address} onChange={(e) => setCF('address', e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ZIP"><input value={centerForm.zip} onChange={(e) => setCF('zip', e.target.value)} className={inputCls} /></Field>
            <Field label="Rating (1–5)"><input type="number" min="1" max="5" value={centerForm.rating} onChange={(e) => setCF('rating', e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={centerForm.used_before} onChange={(e) => setCF('used_before', e.target.checked)} className="rounded text-brand-600" />
              I&apos;ve used them before
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={centerForm.would_use_again} onChange={(e) => setCF('would_use_again', e.target.checked)} className="rounded text-brand-600" />
              Would use again / recommend
            </label>
          </div>
          <Field label="Notes"><textarea value={centerForm.notes} onChange={(e) => setCF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
          <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 px-3 py-3">
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={centerForm.also_dealership} onChange={(e) => setCF('also_dealership', e.target.checked)} className="rounded text-brand-600 mt-0.5" />
              <span>
                <span className="font-medium text-indigo-900">This is also a dealership</span>
                <span className="block text-xs text-indigo-800">It will appear on both the Service Centers and Dealerships tabs, and stay in sync when you edit either one.</span>
              </span>
            </label>
            {centerForm.also_dealership && (
              <>
                <Field label="Brands Sold">
                  <input value={centerForm.brands} onChange={(e) => setCF('brands', e.target.value)} className={inputCls} placeholder="Winnebago, Grand Design, Forest River…" />
                </Field>
                <Field label="Departments / Services">
                  <input value={centerForm.departments} onChange={(e) => setCF('departments', e.target.value)} className={inputCls} placeholder="Sales, Service, Parts, Body shop…" />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Membership Name">
                    <input value={centerForm.membership_name} onChange={(e) => setCF('membership_name', e.target.value)} className={inputCls} placeholder="e.g. Good Sam" />
                  </Field>
                  <Field label="Membership Number">
                    <input value={centerForm.membership_number} onChange={(e) => setCF('membership_number', e.target.value)} className={inputCls} />
                  </Field>
                </div>
              </>
            )}
          </div>
          <AlsoPartsFields form={centerForm} set={setCF} />
          {saveError && <p className="text-sm text-red-600" role="alert">{saveError}</p>}
        </Modal>
      )}

      {showDealerModal && (
        <Modal title={editingDealer ? 'Edit Dealership' : 'Add Dealership'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveDealer} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <Field label="Dealership Name *">
            <input value={dealerForm.name} onChange={(e) => setDF('name', e.target.value)} className={inputCls} placeholder="e.g. Lazy Days RV" />
          </Field>
          <ServiceTypeField
            value={dealerForm.center_type}
            onChange={(value) => setDF('center_type', value)}
            shared={dealerForm.also_center || dealerForm.also_parts}
          />
          <Field label="Brands Sold">
            <input value={dealerForm.brands} onChange={(e) => setDF('brands', e.target.value)} className={inputCls} placeholder="Winnebago, Grand Design, Forest River…" />
          </Field>
          <Field label="Departments / Services">
            <input value={dealerForm.departments} onChange={(e) => setDF('departments', e.target.value)} className={inputCls} placeholder="Sales, Service, Parts, Body shop…" />
          </Field>
          <Field label="Membership Name">
            <input value={dealerForm.membership_name} onChange={(e) => setDF('membership_name', e.target.value)} className={inputCls} placeholder="e.g. Good Sam, Lazydays Rewards" />
          </Field>
          <Field label="Membership Number">
            <input value={dealerForm.membership_number} onChange={(e) => setDF('membership_number', e.target.value)} className={inputCls} placeholder="Loyalty / club / account number" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Person"><input value={dealerForm.contact_name} onChange={(e) => setDF('contact_name', e.target.value)} className={inputCls} /></Field>
            <Field label="Phone"><input value={dealerForm.phone} onChange={(e) => setDF('phone', e.target.value)} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={dealerForm.email} onChange={(e) => setDF('email', e.target.value)} className={inputCls} /></Field>
            <Field label="Website"><input value={dealerForm.website} onChange={(e) => setDF('website', e.target.value)} className={inputCls} placeholder="https://…" /></Field>
            <Field label="City"><input value={dealerForm.city} onChange={(e) => setDF('city', e.target.value)} className={inputCls} /></Field>
            <Field label="State"><input value={dealerForm.state} onChange={(e) => setDF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
          </div>
          <Field label="Street Address"><input value={dealerForm.address} onChange={(e) => setDF('address', e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="ZIP"><input value={dealerForm.zip} onChange={(e) => setDF('zip', e.target.value)} className={inputCls} /></Field>
            <Field label="Rating (1–5)"><input type="number" min="1" max="5" value={dealerForm.rating} onChange={(e) => setDF('rating', e.target.value)} className={inputCls} /></Field>
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={dealerForm.used_before} onChange={(e) => setDF('used_before', e.target.checked)} className="rounded text-brand-600" />
              I&apos;ve used them before
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={dealerForm.would_use_again} onChange={(e) => setDF('would_use_again', e.target.checked)} className="rounded text-brand-600" />
              Would use again / recommend
            </label>
          </div>
          <Field label="Notes"><textarea value={dealerForm.notes} onChange={(e) => setDF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
          <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 px-3 py-3">
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={dealerForm.also_center} onChange={(e) => setDF('also_center', e.target.checked)} className="rounded text-brand-600 mt-0.5" />
              <span>
                <span className="font-medium text-indigo-900">This is also a service center</span>
                <span className="block text-xs text-indigo-800">It will appear on both the Dealerships and Service Centers tabs, and stay in sync when you edit either one.</span>
              </span>
            </label>
            {dealerForm.also_center && (
              <>
                <Field label="Specialties">
                  <input value={dealerForm.specialties} onChange={(e) => setDF('specialties', e.target.value)} className={inputCls} placeholder="Slide-outs, roof, engine…" />
                </Field>
              </>
            )}
          </div>
          <AlsoPartsFields form={dealerForm} set={setDF} />
          {saveError && <p className="text-sm text-red-600" role="alert">{saveError}</p>}
        </Modal>
      )}

      {showPartsModal && (
        <Modal title={editingParts ? 'Edit Parts Store' : 'Add Parts Store'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={savePartsStore} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <Field label="Store Name *">
            <input value={partsForm.name} onChange={(e) => setPF('name', e.target.value)} className={inputCls} placeholder="e.g. etrailer, Camping World" />
          </Field>
          <Field label="Store Type">
            <select value={partsForm.store_type} onChange={(e) => setPF('store_type', e.target.value)} className={inputCls}>
              {PARTS_STORE_TYPES.map((t) => <option key={t} value={t}>{PARTS_STORE_TYPE_LABELS[t]}</option>)}
            </select>
          </Field>
          <ServiceTypeField
            value={partsForm.center_type}
            onChange={(value) => setPF('center_type', value)}
            shared={partsForm.also_center || partsForm.also_dealership}
          />
          <Field label="Parts Carried">
            <input value={partsForm.categories} onChange={(e) => setPF('categories', e.target.value)} className={inputCls} placeholder="Hitches, Dometic, plumbing, 12V…" />
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Membership Name">
              <input value={partsForm.membership_name} onChange={(e) => setPF('membership_name', e.target.value)} className={inputCls} placeholder="e.g. Good Sam" />
            </Field>
            <Field label="Membership Number">
              <input value={partsForm.membership_number} onChange={(e) => setPF('membership_number', e.target.value)} className={inputCls} />
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Contact Person"><input value={partsForm.contact_name} onChange={(e) => setPF('contact_name', e.target.value)} className={inputCls} /></Field>
            <Field label="Phone"><input value={partsForm.phone} onChange={(e) => setPF('phone', e.target.value)} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={partsForm.email} onChange={(e) => setPF('email', e.target.value)} className={inputCls} /></Field>
            <Field label="Website"><input value={partsForm.website} onChange={(e) => setPF('website', e.target.value)} className={inputCls} placeholder="https://…" /></Field>
          </div>
          {partsStoreHasLocations(partsForm.store_type) && (
            <div className="space-y-3 rounded-lg border border-amber-100 bg-amber-50/40 px-3 py-3">
              <p className="text-xs text-amber-900">Address of the store you use most — it powers directions and distance sorting.</p>
              <Field label="Street Address"><input value={partsForm.address} onChange={(e) => setPF('address', e.target.value)} className={inputCls} /></Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="City"><input value={partsForm.city} onChange={(e) => setPF('city', e.target.value)} className={inputCls} /></Field>
                <Field label="State"><input value={partsForm.state} onChange={(e) => setPF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
                <Field label="ZIP"><input value={partsForm.zip} onChange={(e) => setPF('zip', e.target.value)} className={inputCls} /></Field>
              </div>
              {partsStoreHasLocations(partsForm.store_type) && (
                <Field label="Other Locations">
                  <textarea value={partsForm.locations} onChange={(e) => setPF('locations', e.target.value)} rows={3} className={inputCls + ' resize-none'} placeholder={'One per line — e.g.\nTucson, AZ\nAlbuquerque, NM'} />
                </Field>
              )}
            </div>
          )}
          <Field label="Rating (1–5)"><input type="number" min="1" max="5" value={partsForm.rating} onChange={(e) => setPF('rating', e.target.value)} className={inputCls} /></Field>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={partsForm.used_before} onChange={(e) => setPF('used_before', e.target.checked)} className="rounded text-brand-600" />
              I&apos;ve ordered from them before
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={partsForm.would_use_again} onChange={(e) => setPF('would_use_again', e.target.checked)} className="rounded text-brand-600" />
              Would use again / recommend
            </label>
          </div>
          <Field label="Notes"><textarea value={partsForm.notes} onChange={(e) => setPF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
          <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 px-3 py-3">
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={partsForm.also_center} onChange={(e) => setPF('also_center', e.target.checked)} className="rounded text-brand-600 mt-0.5" />
              <span>
                <span className="font-medium text-indigo-900">This is also a service center</span>
                <span className="block text-xs text-indigo-800">It will appear on the Service Centers tab too, and stay in sync when you edit it from either place.</span>
              </span>
            </label>
            {partsForm.also_center && (
              <>
                <Field label="Specialties">
                  <input value={partsForm.specialties} onChange={(e) => setPF('specialties', e.target.value)} className={inputCls} placeholder="Slide-outs, roof, engine…" />
                </Field>
              </>
            )}
          </div>
          <div className="space-y-3 rounded-lg border border-indigo-100 bg-indigo-50/40 px-3 py-3">
            <label className="flex items-start gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={partsForm.also_dealership} onChange={(e) => setPF('also_dealership', e.target.checked)} className="rounded text-brand-600 mt-0.5" />
              <span>
                <span className="font-medium text-indigo-900">This is also a dealership</span>
                <span className="block text-xs text-indigo-800">It will appear on the Dealerships tab too, and stay in sync when you edit it from either place.</span>
              </span>
            </label>
            {partsForm.also_dealership && (
              <>
                <Field label="Brands Sold">
                  <input value={partsForm.brands} onChange={(e) => setPF('brands', e.target.value)} className={inputCls} placeholder="Winnebago, Grand Design, Forest River…" />
                </Field>
                <Field label="Departments / Services">
                  <input value={partsForm.departments} onChange={(e) => setPF('departments', e.target.value)} className={inputCls} placeholder="Sales, Service, Parts, Body shop…" />
                </Field>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Dealership Membership Name">
                    <input value={partsForm.dealer_membership_name} onChange={(e) => setPF('dealer_membership_name', e.target.value)} className={inputCls} placeholder="e.g. Good Sam" />
                  </Field>
                  <Field label="Dealership Membership Number">
                    <input value={partsForm.dealer_membership_number} onChange={(e) => setPF('dealer_membership_number', e.target.value)} className={inputCls} />
                  </Field>
                </div>
              </>
            )}
          </div>
          {!partsStoreHasLocations(partsForm.store_type) && (partsForm.also_center || partsForm.also_dealership) && (
            <div className="space-y-3 rounded-lg border border-amber-100 bg-amber-50/40 px-3 py-3">
              <p className="text-xs text-amber-900">Address for the service center or dealership. An online-only parts listing does not show this address.</p>
              <Field label="Street Address"><input value={partsForm.address} onChange={(e) => setPF('address', e.target.value)} className={inputCls} /></Field>
              <div className="grid grid-cols-3 gap-3">
                <Field label="City"><input value={partsForm.city} onChange={(e) => setPF('city', e.target.value)} className={inputCls} /></Field>
                <Field label="State"><input value={partsForm.state} onChange={(e) => setPF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
                <Field label="ZIP"><input value={partsForm.zip} onChange={(e) => setPF('zip', e.target.value)} className={inputCls} /></Field>
              </div>
            </div>
          )}
          {saveError && <p className="text-sm text-red-600" role="alert">{saveError}</p>}
        </Modal>
      )}

      {showModal && tab === 'technicians' && !editingCenter && !editingDealer && (
        <Modal title={editingTech ? 'Edit Technician' : 'Add Technician'} onClose={() => setShowModal(false)}
          footer={<><button className={btnSecondary} onClick={() => setShowModal(false)}>Cancel</button><button className={btnPrimary} onClick={saveTech} disabled={saving}>{saving ? 'Saving…' : 'Save'}</button></>}>
          <Field label="Name *">
            <input value={techForm.name} onChange={(e) => setTF('name', e.target.value)} className={inputCls} placeholder="e.g. Mike Johnson" />
          </Field>
          <Field label="Company / Shop">
            <input value={techForm.company} onChange={(e) => setTF('company', e.target.value)} className={inputCls} placeholder="Shop or employer name" />
          </Field>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={techForm.is_shop} onChange={(e) => setTF('is_shop', e.target.checked)} className="rounded text-brand-600" />
              Shop
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={techForm.is_mobile} onChange={(e) => setTF('is_mobile', e.target.checked)} className="rounded text-brand-600" />
              Mobile technician
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Phone"><input value={techForm.phone} onChange={(e) => setTF('phone', e.target.value)} className={inputCls} /></Field>
            <Field label="Email"><input type="email" value={techForm.email} onChange={(e) => setTF('email', e.target.value)} className={inputCls} /></Field>
            <Field label="Website"><input value={techForm.website} onChange={(e) => setTF('website', e.target.value)} className={inputCls} /></Field>
            <Field label="Rating (1–5)"><input type="number" min="1" max="5" value={techForm.rating} onChange={(e) => setTF('rating', e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Street Address"><input value={techForm.address} onChange={(e) => setTF('address', e.target.value)} className={inputCls} /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="City"><input value={techForm.city} onChange={(e) => setTF('city', e.target.value)} className={inputCls} /></Field>
            <Field label="State"><input value={techForm.state} onChange={(e) => setTF('state', e.target.value)} className={inputCls} placeholder="TX" /></Field>
            <Field label="ZIP"><input value={techForm.zip} onChange={(e) => setTF('zip', e.target.value)} className={inputCls} /></Field>
          </div>
          <Field label="Service Area"><input value={techForm.service_area} onChange={(e) => setTF('service_area', e.target.value)} className={inputCls} placeholder="e.g. DFW metro, within 50 miles of Austin" /></Field>
          <Field label="Specialties"><input value={techForm.specialties} onChange={(e) => setTF('specialties', e.target.value)} className={inputCls} placeholder="Generator, electrical, appliances…" /></Field>
          <div className="flex flex-wrap gap-4">
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={techForm.used_before} onChange={(e) => setTF('used_before', e.target.checked)} className="rounded text-brand-600" />
              I&apos;ve used them before
            </label>
            <label className="flex items-center gap-2 text-sm cursor-pointer">
              <input type="checkbox" checked={techForm.would_use_again} onChange={(e) => setTF('would_use_again', e.target.checked)} className="rounded text-brand-600" />
              Would use again / recommend
            </label>
          </div>
          <Field label="Notes"><textarea value={techForm.notes} onChange={(e) => setTF('notes', e.target.value)} rows={2} className={inputCls + ' resize-none'} /></Field>
          {saveError && <p className="text-sm text-red-600" role="alert">{saveError}</p>}
        </Modal>
      )}
    </div>
  )
}
