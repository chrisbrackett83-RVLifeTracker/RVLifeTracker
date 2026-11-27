// ── Maintenance ───────────────────────────────────────────────────────────────
export type Cadence = 'daily' | 'weekly' | 'monthly' | 'yearly' | 'custom'
export type Season = 'spring' | 'summer' | 'fall' | 'winter'
export type ScheduleType = 'recurring' | 'one_time'

export type Category =
  | 'tires' | 'roof' | 'generator' | 'hvac' | 'plumbing' | 'electrical'
  | 'appliances' | 'exterior' | 'interior' | 'engine' | 'brakes'
  | 'water_system' | 'propane' | 'slideout' | 'awning' | 'other'

export const CATEGORY_LABELS: Record<string, string> = {
  tires: 'Tires', roof: 'Roof', generator: 'Generator', hvac: 'HVAC / AC',
  plumbing: 'Plumbing', electrical: 'Electrical', appliances: 'Appliances',
  exterior: 'Exterior', interior: 'Interior', engine: 'Engine', brakes: 'Brakes',
  water_system: 'Water System', propane: 'Propane', slideout: 'Slide-out',
  awning: 'Awning', utilities: 'Utilities', campground: 'Campground',
  fuel: 'Gas / Diesel', other: 'Other',
}

export type FuelUsage = 'local' | 'travel'

export const FUEL_USAGE_LABELS: Record<FuelUsage, string> = {
  local: 'Local Driving',
  travel: 'Travel',
}

export function expenseCategoryLabel(expense: { category: string; fuel_usage?: string | null }): string {
  const base = CATEGORY_LABELS[expense.category] ?? expense.category.replace(/_/g, ' ')
  if (expense.category === 'fuel' && expense.fuel_usage) {
    const usage = FUEL_USAGE_LABELS[expense.fuel_usage as FuelUsage]
    return usage ? `${base} — ${usage}` : base
  }
  return base
}

export const CADENCE_LABELS: Record<Cadence, string> = {
  daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly', yearly: 'Yearly', custom: 'Custom',
}

export const CADENCE_DAYS: Record<Cadence, number> = {
  daily: 1, weekly: 7, monthly: 30, yearly: 365, custom: 0,
}

export interface MaintenanceTask {
  id: string; user_id: number; title: string; description: string | null
  category: Category; cadence: Cadence; season: Season | null
  schedule_type: ScheduleType; frequency_days: number | null
  next_due_date: string | null
  labor_cost: number | null
  notes: string | null; is_active: number; created_at: string; updated_at: string
}

export interface TaskPart {
  id: string; task_id: string; user_id: number
  catalog_part_id: string | null
  part_name: string; part_number: string | null
  quantity: number; unit_cost: number | null
  supplier: string | null; notes: string | null
}

export interface CompletionPart {
  id: string; completion_id: string; catalog_part_id?: string | null
  part_name: string; part_number: string | null
  quantity: number; unit_cost: number | null; supplier: string | null; notes: string | null
}

export interface MaintenanceCompletion {
  id: string; task_id: string | null; user_id: number; title: string
  category: string | null; completed_date: string; notes: string | null
  total_cost: number | null; labor_cost: number | null
  created_at: string; parts: CompletionPart[]
  inventory_expenses?: Pick<Expense, 'id' | 'amount' | 'description' | 'inventory_item_id'>[]
}

export type InventoryExpenseTiming = 'on_purchase' | 'on_use'

export const INVENTORY_EXPENSE_TIMING_LABELS: Record<InventoryExpenseTiming, string> = {
  on_purchase: 'Expense when purchased',
  on_use: 'Expense when used',
}

export interface PartFile {
  id: string; part_id: string; user_id: number; filename: string
  original_name: string; doc_type?: string | null; created_at: string
}

export interface PartCategory {
  id: string; user_id: number; name: string; created_at: string
}

export interface TaskCategory {
  id: string; user_id: number; name: string; created_at: string
}

export interface PartsCatalogItem {
  id: string; user_id: number; name: string; part_number: string | null
  description: string | null; category: string; supplier: string | null
  last_purchase_price: number | null
  purchase_quantity: number | null
  purchase_unit: string | null
  purchase_url: string | null
  notes: string | null; created_at: string; updated_at: string
  preview_image?: string | null
}

export interface InventoryList {
  id: string; user_id: number; name: string; description: string | null
  created_at: string; updated_at: string
  item_count?: number; low_count?: number
}

export type WishListType = 'rv_item' | 'campground' | 'trip' | 'gear' | 'other'
export type WishListPriority = 'low' | 'normal' | 'high'

export const WISH_LIST_TYPE_LABELS: Record<WishListType, string> = {
  rv_item: 'RV Items',
  campground: 'Campgrounds',
  trip: 'Trips & Destinations',
  gear: 'Gear & Upgrades',
  other: 'Other',
}

export const WISH_LIST_PRIORITY_LABELS: Record<WishListPriority, string> = {
  low: 'Low',
  normal: 'Normal',
  high: 'High',
}

export interface WishList {
  id: string; user_id: number; name: string; list_type: WishListType
  description: string | null; created_at: string; updated_at: string
  item_count?: number; open_count?: number
}

export interface WishListItem {
  id: string; list_id: string; user_id: number; title: string
  description: string | null; url: string | null; location: string | null
  estimated_cost: number | null; priority: WishListPriority
  is_done: number; notes: string | null; sort_order: number
  list_name?: string; list_type?: WishListType
  created_at: string; updated_at: string
}

export interface InventoryItem {
  id: string; user_id: number; list_id: string | null; catalog_part_id: string | null
  name: string; part_number: string | null
  qty_on_hand: number; qty_min: number; qty_max: number
  unit: string; notes: string | null
  expense_timing?: InventoryExpenseTiming
  unit_cost?: number | null
  purchase_url?: string | null; catalog_supplier?: string | null; list_name?: string | null
  preview_image?: string | null
  archived_at?: string | null
  created_at: string; updated_at: string
}

export function needsReorder(item: Pick<InventoryItem, 'qty_on_hand' | 'qty_min'>): boolean {
  return item.qty_on_hand <= 0 || item.qty_on_hand < item.qty_min
}

/** Prefer inventory preview_image; fall back to linked catalog part image. */
export function resolveInventoryPreviewImage(
  item: Pick<InventoryItem, 'preview_image' | 'catalog_part_id'>,
  catalogParts?: Pick<PartsCatalogItem, 'id' | 'preview_image'>[],
): string | null {
  if (item.preview_image) return item.preview_image
  if (!item.catalog_part_id || !catalogParts) return null
  return catalogParts.find((p) => p.id === item.catalog_part_id)?.preview_image ?? null
}

export function inventoryStatus(item: Pick<InventoryItem, 'qty_on_hand' | 'qty_min' | 'qty_max'>): 'low' | 'ok' | 'over' {
  if (needsReorder(item)) return 'low'
  if (item.qty_max > 0 && item.qty_on_hand > item.qty_max) return 'over'
  return 'ok'
}

/** Computed cost per single purchase_unit */
export function unitCost(p: Pick<PartsCatalogItem, 'last_purchase_price' | 'purchase_quantity'>): number | null {
  if (p.last_purchase_price == null || !p.purchase_quantity || p.purchase_quantity <= 0) return null
  return p.last_purchase_price / p.purchase_quantity
}

export interface ExpenseReceipt {
  id: string; expense_id: string; user_id: number
  filename: string; original_name: string; mime_type: string | null; created_at: string
}

export interface Expense {
  id: string; user_id: number; completion_id: string | null; utility_log_id: string | null; campground_log_id: string | null
  inventory_item_id?: string | null
  description: string; amount: number; category: string; fuel_usage?: string | null
  expense_date: string; vendor: string | null; notes: string | null; created_at: string
  receipts: ExpenseReceipt[]
}

// ── RV Profile ────────────────────────────────────────────────────────────────
export interface RVProfile {
  id: string; user_id: number; nickname: string | null; manufacturer: string | null; make: string | null
  model: string | null; year: number | null; vin: string | null; rv_type: string | null
  length_ft: number | null; height_ft: number | null; gvwr_lbs: number | null; slide_count: number | null
  axle_count: number | null; tire_size: string | null; hitch_type: string | null
  engine_type: string | null; fuel_type: string | null; insurance_co: string | null
  policy_number: string | null; policy_expiry: string | null; notes: string | null
  created_at: string; updated_at: string
}

export interface RVAppliance {
  id: string; user_id: number; name: string; make: string | null; model: string | null
  serial_num: string | null; installed: string | null; notes: string | null
}

// ── Campground ────────────────────────────────────────────────────────────────
export interface CampgroundLog {
  id: string; user_id: number; name: string; city: string | null; state: string | null
  site_number: string | null; site_type: string | null; hookups: string | null
  arrived_date: string; departed_date: string | null; nightly_rate: number | null
  total_cost: number | null; overall_rating: number | null; wifi_rating: number | null
  amenities: string | null; notes: string | null; created_at: string
}

// ── Travel ────────────────────────────────────────────────────────────────────
export interface TravelLog {
  id: string; user_id: number; travel_date: string; from_location: string | null
  to_location: string; miles: number | null; fuel_gallons: number | null
  fuel_cost: number | null; fuel_price_per_gal: number | null
  odometer_start: number | null; odometer_end: number | null
  drive_time_hrs: number | null; road_conditions: string | null
  notes: string | null; created_at: string
}

// ── Service Directory ─────────────────────────────────────────────────────────
export type ServiceCenterType = 'local' | 'multi_location' | 'national'

export const SERVICE_CENTER_TYPE_LABELS: Record<ServiceCenterType, string> = {
  local: 'Local',
  multi_location: 'Multi-Location',
  national: 'National',
}

const LEGACY_SERVICE_CENTER_TYPE_LABELS: Record<string, string> = {
  rv_service: 'RV Service Center',
  rv_service_dealership: 'RV Service Center / Dealership',
  mobile_service: 'Mobile RV Service',
  parts: 'Parts & Supplies',
  other: 'Other',
  dealership: 'Dealership',
}

export function serviceCenterTypeLabel(type: string): string {
  if (type in SERVICE_CENTER_TYPE_LABELS) return SERVICE_CENTER_TYPE_LABELS[type as ServiceCenterType]
  return LEGACY_SERVICE_CENTER_TYPE_LABELS[type] ?? type
}

export function knownServiceType(...candidates: Array<string | null | undefined>): ServiceCenterType {
  for (const type of candidates) {
    if (type && type in SERVICE_CENTER_TYPE_LABELS) return type as ServiceCenterType
  }
  return 'local'
}

export function isDualServiceCenterType(type: string): boolean {
  return type === 'rv_service_dealership'
}

export interface ServiceCenter {
  id: string; user_id: number; name: string; center_type: ServiceCenterType
  contact_name: string | null; phone: string | null; email: string | null; website: string | null
  address: string | null; city: string | null; state: string | null; zip: string | null
  specialties: string | null; rating: number | null; distance_miles: number | null
  used_before: number; would_use_again: number; notes: string | null
  linked_dealership_id: string | null
  linked_parts_store_id: string | null
  created_at: string; updated_at: string
}

export interface ServiceTechnician {
  id: string; user_id: number; name: string; company: string | null
  phone: string | null; email: string | null; website: string | null
  address: string | null; city: string | null; state: string | null; zip: string | null
  service_area: string | null
  specialties: string | null; is_shop: number; is_mobile: number; rating: number | null; distance_miles: number | null
  used_before: number; would_use_again: number; notes: string | null
  created_at: string; updated_at: string
}

export interface ServiceDealership {
  id: string; user_id: number; name: string; brands: string | null
  contact_name: string | null; phone: string | null; email: string | null; website: string | null
  address: string | null; city: string | null; state: string | null; zip: string | null
  departments: string | null; membership_name: string | null; membership_number: string | null
  service_type: ServiceCenterType
  rating: number | null; distance_miles: number | null
  used_before: number; would_use_again: number; notes: string | null
  linked_center_id: string | null
  linked_parts_store_id: string | null
  created_at: string; updated_at: string
}

export type PartsStoreType = 'online' | 'online_physical' | 'location'

export const PARTS_STORE_TYPE_LABELS: Record<PartsStoreType, string> = {
  online: 'Online only',
  online_physical: 'Online + Location',
  location: 'Location only',
}

export function partsStoreHasLocations(type: string): boolean {
  return type === 'online_physical' || type === 'location'
}

export interface PartsStore {
  id: string; user_id: number; name: string; store_type: PartsStoreType
  categories: string | null
  membership_name: string | null; membership_number: string | null
  contact_name: string | null; phone: string | null; email: string | null; website: string | null
  address: string | null; city: string | null; state: string | null; zip: string | null
  locations: string | null
  service_type: ServiceCenterType
  rating: number | null; distance_miles: number | null
  used_before: number; would_use_again: number; notes: string | null
  linked_center_id: string | null
  linked_dealership_id: string | null
  created_at: string; updated_at: string
}

// ── Utilities ─────────────────────────────────────────────────────────────────
export type UtilityType = 'propane' | 'electric' | 'water' | 'diesel' | 'gasoline' | 'sewer' | 'internet' | 'tv_streaming' | 'other'

export const UTILITY_LABELS: Record<UtilityType, string> = {
  propane: 'Propane', electric: 'Electric (kWh)', water: 'Water (gal)',
  diesel: 'Diesel / Gasoline', gasoline: 'Diesel / Gasoline', sewer: 'Sewer',
  internet: 'Internet', tv_streaming: 'TV / Streaming', other: 'Other',
}

export const UTILITY_UNITS: Record<UtilityType, string> = {
  propane: 'lbs', electric: 'kWh', water: 'gal',
  diesel: 'gal', gasoline: 'gal', sewer: 'dump',
  internet: 'month', tv_streaming: 'month', other: 'unit',
}

export interface UtilityLog {
  id: string; user_id: number; log_date: string; util_type: UtilityType
  amount: number; unit: string | null; cost: number | null
  location: string | null; notes: string | null; created_at: string
}

// ── Budget ────────────────────────────────────────────────────────────────────
export interface BudgetCategory {
  id: string; user_id: number; name: string; type: 'income' | 'expense'
  color: string | null; sort_order: number
}

export interface BudgetTransaction {
  id: string; user_id: number; category_id: string | null; description: string
  amount: number; type: 'income' | 'expense'; txn_date: string
  vendor: string | null; notes: string | null; created_at: string
}

export interface BudgetTarget {
  id: string; user_id: number; category_id: string; month: string; amount: number
}

// ── Checklists ────────────────────────────────────────────────────────────────
export type ChecklistType = 'departure' | 'arrival' | 'setup' | 'winterization' | 'custom'

export const CHECKLIST_TYPE_LABELS: Record<ChecklistType, string> = {
  departure: 'Departure', arrival: 'Arrival', setup: 'Setup / Leveling',
  winterization: 'Winterization', custom: 'Custom',
}

export interface ChecklistItem {
  id: string; template_id: string; label: string; notes: string | null; sort_order: number
}

export interface ChecklistTemplate {
  id: string; user_id: number; name: string; description: string | null
  template_type: ChecklistType; created_at: string; items: ChecklistItem[]
}

export type CompletionPartInput = {
  part_name: string
  part_number?: string | null
  quantity?: number
  unit_cost?: number | null
  supplier?: string | null
  notes?: string | null
}

export type CompletionInput = Omit<Partial<MaintenanceCompletion>, 'parts'> & {
  parts?: CompletionPartInput[]
}

export type ChecklistTemplateInput = Omit<Partial<ChecklistTemplate>, 'items'> & {
  items?: { label: string; notes?: string }[]
}

export interface ChecklistRunItem {
  id: string; run_id: string; item_id: string | null; checked: number
  label: string; item_notes: string | null; sort_order: number
}

export interface ChecklistRun {
  id: string; user_id: number; template_id: string | null; name: string | null; run_date: string
  completed: number; notes: string | null; created_at: string
  template_name?: string; items?: ChecklistRunItem[]
  item_count?: number; checked_count?: number
}

export type ChecklistListInput = {
  name: string
  template_id?: string
  items?: { label: string; notes?: string }[]
}

// ── Document Library ──────────────────────────────────────────────────────────
export type DocumentCategory = 'rv' | 'appliance' | 'warranty' | 'insurance' | 'maintenance' | 'other'

export const DOCUMENT_CATEGORY_LABELS: Record<DocumentCategory, string> = {
  rv: 'RV Manual / Specs',
  appliance: 'Appliance',
  warranty: 'Warranty',
  insurance: 'Insurance',
  maintenance: 'Maintenance',
  other: 'Other',
}

export interface LibraryDocument {
  id: string; user_id: number; title: string; category: DocumentCategory
  description: string | null; related_to: string | null
  filename: string; original_name: string; mime_type: string | null; notes: string | null
  created_at: string; updated_at: string
}

// ── Auth / User ───────────────────────────────────────────────────────────────
export interface User {
  id: number; email: string; setup_complete: number; created_at: string
}

// ── Blog ──────────────────────────────────────────────────────────────────────
export interface BlogPostRecord {
  id: string
  slug: string
  title: string
  excerpt: string | null
  content: string
  is_published: boolean
  published_at: string | null
  created_at: string
  updated_at: string
  author_user_id: number | null
  display_date: string
}

export interface BlogPostInput {
  title: string
  slug?: string
  excerpt?: string
  content: string
  is_published?: boolean
}

// ── Dashboard ─────────────────────────────────────────────────────────────────
export interface DashboardStats {
  totalTasks: number; overdue: number; dueThisWeek: number; completedThisMonth: number
  ytdCost: number; ytdExpenses: number; totalMiles: number; campgrounds: number
  lastCampground: { name: string; city: string | null; state: string | null; departed_date: string } | null
  currentLocation: { name: string; city: string | null; state: string | null } | null
  monthlyIncome: number; monthlyExpense: number
  recentCompletions: (MaintenanceCompletion & { cadence?: Cadence })[]
  upcomingTasks: MaintenanceTask[]
  costByCategory: { category: string; total: number; count: number }[]
  costByCadence: { cadence: string; total: number; count: number }[]
  recentTravel: TravelLog[]
  lowStockCount: number
  lowStockItems: InventoryItem[]
}
