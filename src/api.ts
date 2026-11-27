import type {
  User, DashboardStats, MaintenanceTask, MaintenanceCompletion, TaskPart,
  PartsCatalogItem, PartCategory, TaskCategory, PartFile, Expense, ExpenseReceipt, RVProfile, RVAppliance,
  CampgroundLog, TravelLog, UtilityLog, ServiceCenter, ServiceTechnician, ServiceDealership, PartsStore,
  BudgetCategory, BudgetTransaction, BudgetTarget,
  ChecklistTemplate, ChecklistRun, CompletionInput, ChecklistTemplateInput, ChecklistListInput, LibraryDocument, InventoryItem, InventoryList, InventoryExpenseTiming,
  WishList, WishListItem, WishListType, WishListPriority,
  BlogPostRecord, BlogPostInput,
} from './types'

const BASE = '/api'

function getToken() { return localStorage.getItem('rv_mt_token') }

function authHeaders(): HeadersInit {
  const t = getToken()
  return t ? { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' } : { 'Content-Type': 'application/json' }
}

async function req<T>(method: string, path: string, body?: unknown): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { method, headers: authHeaders(), body: body !== undefined ? JSON.stringify(body) : undefined })
  } catch {
    throw new Error('Cannot reach the server. Check that the API is running and /api is proxied correctly.')
  }
  const ct = res.headers.get('content-type') ?? ''
  if (!res.ok) {
    const where = `${method} ${BASE}${path}`
    if (ct.includes('application/json')) {
      const e = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(e.error ?? `HTTP ${res.status} (${where})`)
    }
    if (res.status === 404) {
      throw new Error(
        `HTTP 404 on ${where}. If health checks pass on the server, Nginx may not be proxying /api on the site you use in the browser (HTTP vs HTTPS).`,
      )
    }
    throw new Error(`HTTP ${res.status} (${where}): ${res.statusText || 'no details'}`)
  }
  if (!ct.includes('application/json')) {
    throw new Error(`Non-JSON response from ${method} ${BASE}${path}. Check that Nginx proxies /api to the backend.`)
  }
  return res.json() as Promise<T>
}

const get  = <T>(p: string) => req<T>('GET', p)
const post = <T>(p: string, b: unknown) => req<T>('POST', p, b)
const put  = <T>(p: string, b: unknown) => req<T>('PUT', p, b)
const patch = <T>(p: string, b: unknown) => req<T>('PATCH', p, b)
const del  = <T>(p: string) => req<T>('DELETE', p)

// Auth
export const register = (email: string, password: string) => post<{ token: string; user: User }>('/auth/register', { email, password })
export const login    = (email: string, password: string) => post<{ token: string; user: User }>('/auth/login', { email, password })
export const me       = () => get<User>('/auth/me')
export const markSetupComplete = () => post<{ ok: boolean }>('/auth/setup-complete', {})
export const updateProfile = (data: { email?: string; currentPassword?: string; newPassword?: string }) =>
  put<User>('/auth/profile', data)

// Stats
export const fetchStats = () => get<DashboardStats>('/stats')

// RV Profile
export const fetchRVProfile = () => get<{ profile: RVProfile | null; appliances: RVAppliance[] }>('/rv-profile')
export const saveRVProfile  = (data: Partial<RVProfile>) => put<RVProfile>('/rv-profile', data)
export const createAppliance = (data: Partial<RVAppliance>) => post<RVAppliance>('/rv-profile/appliances', data)
export const updateAppliance = (id: string, data: Partial<RVAppliance>) => put<{ ok: boolean }>(`/rv-profile/appliances/${id}`, data)
export const deleteAppliance = (id: string) => del<{ ok: boolean }>(`/rv-profile/appliances/${id}`)

// Tasks
export const fetchTasks      = () => get<MaintenanceTask[]>('/tasks')
export const createTask      = (d: Partial<MaintenanceTask>) => post<MaintenanceTask>('/tasks', d)
export const updateTask      = (id: string, d: Partial<MaintenanceTask>) => put<MaintenanceTask>(`/tasks/${id}`, d)
export const deleteTask      = (id: string) => del<{ ok: boolean }>(`/tasks/${id}`)
export const completeTask    = (id: string, d: CompletionInput) => post<MaintenanceCompletion>(`/tasks/${id}/complete`, d)
export const fetchTaskParts      = (taskId: string) => get<TaskPart[]>(`/tasks/${taskId}/parts`)
export const saveTaskParts       = (taskId: string, parts: Partial<TaskPart>[]) => put<TaskPart[]>(`/tasks/${taskId}/parts`, parts)
export const fetchTaskCategories = () => get<TaskCategory[]>('/tasks/categories')
export const createTaskCategory  = (name: string) => post<TaskCategory>('/tasks/categories', { name })
export const updateTaskCategory  = (id: string, name: string) => put<TaskCategory>(`/tasks/categories/${id}`, { name })
export const deleteTaskCategory  = (id: string) => del<{ ok: boolean }>(`/tasks/categories/${id}`)

// Completions
export const fetchCompletions  = (p?: { limit?: number; task_id?: string }) => get<MaintenanceCompletion[]>(`/completions${p ? '?' + new URLSearchParams(Object.entries(p).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])) : ''}`)
export const createCompletion  = (d: CompletionInput) => post<MaintenanceCompletion>('/completions', d)
export const updateCompletion  = (id: string, d: CompletionInput) => put<MaintenanceCompletion>(`/completions/${id}`, d)
export const deleteCompletion  = (id: string) => del<{ ok: boolean }>(`/completions/${id}`)

// Parts
export const fetchPartCategories  = () => get<PartCategory[]>('/parts/categories')
export const createPartCategory   = (name: string) => post<PartCategory>('/parts/categories', { name })
export const updatePartCategory   = (id: string, name: string) => put<PartCategory>(`/parts/categories/${id}`, { name })
export const deletePartCategory   = (id: string) => del<{ ok: boolean }>(`/parts/categories/${id}`)
export const fetchParts  = () => get<PartsCatalogItem[]>('/parts')
export const createPart  = (d: Partial<PartsCatalogItem>) => post<PartsCatalogItem>('/parts', d)
export const updatePart  = (id: string, d: Partial<PartsCatalogItem>) => put<PartsCatalogItem>(`/parts/${id}`, d)
export const deletePart  = (id: string) => del<{ ok: boolean }>(`/parts/${id}`)

// Part Images & Documents
export const fetchPartImages    = (partId: string) => get<PartFile[]>(`/parts/${partId}/images`)
export const fetchPartDocuments = (partId: string) => get<PartFile[]>(`/parts/${partId}/documents`)
export const deletePartImage    = (imgId: string)  => del<{ ok: boolean }>(`/parts/images/${imgId}`)
export const deletePartDocument = (docId: string)  => del<{ ok: boolean }>(`/parts/documents/${docId}`)

export async function uploadPartImage(partId: string, file: File): Promise<PartFile> {
  const form = new FormData(); form.append('image', file)
  const res = await fetch(`/api/parts/${partId}/images`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('rv_mt_token')}` }, body: form })
  if (!res.ok) { const e = await res.json().catch(() => ({ error: res.statusText })); throw new Error(e.error) }
  return res.json()
}

export async function uploadPartDocument(partId: string, file: File, docType?: string): Promise<PartFile> {
  const form = new FormData(); form.append('document', file); if (docType) form.append('doc_type', docType)
  const res = await fetch(`/api/parts/${partId}/documents`, { method: 'POST', headers: { Authorization: `Bearer ${localStorage.getItem('rv_mt_token')}` }, body: form })
  if (!res.ok) { const e = await res.json().catch(() => ({ error: res.statusText })); throw new Error(e.error) }
  return res.json()
}

// Campgrounds
export const fetchCampgrounds  = () => get<CampgroundLog[]>('/campgrounds')
export const createCampground  = (d: Partial<CampgroundLog>) => post<CampgroundLog>('/campgrounds', d)
export const updateCampground  = (id: string, d: Partial<CampgroundLog>) => put<CampgroundLog>(`/campgrounds/${id}`, d)
export const deleteCampground  = (id: string) => del<{ ok: boolean }>(`/campgrounds/${id}`)

// Travel
export const fetchTravelLogs   = () => get<TravelLog[]>('/travel')
export const createTravelLog   = (d: Partial<TravelLog>) => post<TravelLog>('/travel', d)
export const updateTravelLog   = (id: string, d: Partial<TravelLog>) => put<TravelLog>(`/travel/${id}`, d)
export const deleteTravelLog   = (id: string) => del<{ ok: boolean }>(`/travel/${id}`)

// Service Directory
export const fetchServiceCenters      = () => get<ServiceCenter[]>('/service-centers')
export const createServiceCenter      = (d: Partial<ServiceCenter>) => post<ServiceCenter>('/service-centers', d)
export const updateServiceCenter      = (id: string, d: Partial<ServiceCenter>) => put<ServiceCenter>(`/service-centers/${id}`, d)
export const deleteServiceCenter      = (id: string) => del<{ ok: boolean }>(`/service-centers/${id}`)
export const fetchServiceTechnicians  = () => get<ServiceTechnician[]>('/service-technicians')
export const createServiceTechnician  = (d: Partial<ServiceTechnician>) => post<ServiceTechnician>('/service-technicians', d)
export const updateServiceTechnician  = (id: string, d: Partial<ServiceTechnician>) => put<ServiceTechnician>(`/service-technicians/${id}`, d)
export const deleteServiceTechnician  = (id: string) => del<{ ok: boolean }>(`/service-technicians/${id}`)
export const fetchServiceDealerships  = () => get<ServiceDealership[]>('/service-dealerships')
export const createServiceDealership  = (d: Partial<ServiceDealership>) => post<ServiceDealership>('/service-dealerships', d)
export const updateServiceDealership  = (id: string, d: Partial<ServiceDealership>) => put<ServiceDealership>(`/service-dealerships/${id}`, d)
export const deleteServiceDealership  = (id: string) => del<{ ok: boolean }>(`/service-dealerships/${id}`)
export const fetchPartsStores         = () => get<PartsStore[]>('/parts-stores')
export const createPartsStore         = (d: Partial<PartsStore>) => post<PartsStore>('/parts-stores', d)
export const updatePartsStore         = (id: string, d: Partial<PartsStore>) => put<PartsStore>(`/parts-stores/${id}`, d)
export const deletePartsStore         = (id: string) => del<{ ok: boolean }>(`/parts-stores/${id}`)

// Utilities
export const fetchUtilityLogs  = () => get<UtilityLog[]>('/utilities')
export const createUtilityLog  = (d: Partial<UtilityLog>) => post<UtilityLog>('/utilities', d)
export const updateUtilityLog  = (id: string, d: Partial<UtilityLog>) => put<UtilityLog>(`/utilities/${id}`, d)
export const deleteUtilityLog  = (id: string) => del<{ ok: boolean }>(`/utilities/${id}`)

// Budget
export const fetchBudgetCategories    = () => get<BudgetCategory[]>('/budget/categories')
export const createBudgetCategory     = (d: Partial<BudgetCategory>) => post<BudgetCategory>('/budget/categories', d)
export const updateBudgetCategory     = (id: string, d: Partial<BudgetCategory>) => put<{ ok: boolean }>(`/budget/categories/${id}`, d)
export const deleteBudgetCategory     = (id: string) => del<{ ok: boolean }>(`/budget/categories/${id}`)
export const fetchBudgetTransactions  = (p?: { month?: string; limit?: number }) => get<BudgetTransaction[]>(`/budget/transactions${p ? '?' + new URLSearchParams(Object.entries(p).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])) : ''}`)
export const createBudgetTransaction  = (d: Partial<BudgetTransaction>) => post<BudgetTransaction>('/budget/transactions', d)
export const updateBudgetTransaction  = (id: string, d: Partial<BudgetTransaction>) => put<BudgetTransaction>(`/budget/transactions/${id}`, d)
export const deleteBudgetTransaction  = (id: string) => del<{ ok: boolean }>(`/budget/transactions/${id}`)
export const fetchBudgetTargets       = (month: string) => get<BudgetTarget[]>(`/budget/targets?month=${month}`)
export const saveBudgetTarget         = (d: Partial<BudgetTarget>) => post<{ id: string }>('/budget/targets', d)

// Checklists
export const fetchChecklists      = () => get<ChecklistTemplate[]>('/checklists')
export const createChecklist      = (d: ChecklistTemplateInput) => post<ChecklistTemplate>('/checklists', d)
export const updateChecklist      = (id: string, d: Partial<ChecklistTemplate> & { items?: { id?: string; label: string; notes?: string }[] }) => put<{ ok: boolean }>(`/checklists/${id}`, d)
export const deleteChecklist      = (id: string) => del<{ ok: boolean }>(`/checklists/${id}`)
export const fetchChecklistLists  = () => get<ChecklistRun[]>('/checklists/runs')
export const createChecklistList  = (d: ChecklistListInput) => post<ChecklistRun>('/checklists/lists', d)
export const deleteChecklistList  = (id: string) => del<{ ok: boolean }>(`/checklists/runs/${id}`)
export const fetchChecklistRun    = (runId: string) => get<ChecklistRun>(`/checklists/runs/${runId}`)
export const toggleChecklistItem  = (runId: string, itemId: string, checked: boolean) => patch<{ ok: boolean }>(`/checklists/runs/${runId}/items/${itemId}`, { checked })

// Expenses
export const fetchExpenses  = (p?: { year?: number; limit?: number }) => get<Expense[]>(`/expenses${p ? '?' + new URLSearchParams(Object.entries(p).filter(([,v]) => v != null).map(([k,v]) => [k, String(v)])) : ''}`)
export const createExpense  = (d: Partial<Expense>) => post<Expense>('/expenses', d)
export const updateExpense  = (id: string, d: Partial<Expense>) => put<Expense>(`/expenses/${id}`, d)
export const deleteExpense  = (id: string) => del<{ ok: boolean }>(`/expenses/${id}`)

export async function uploadExpenseReceipt(expenseId: string, file: File): Promise<ExpenseReceipt> {
  const fd = new FormData(); fd.append('file', file)
  const t = localStorage.getItem('rv_mt_token')
  const res = await fetch(`${BASE}/expenses/${expenseId}/receipts`, {
    method: 'POST', headers: t ? { Authorization: `Bearer ${t}` } : {}, body: fd,
  })
  if (!res.ok) throw new Error(await res.text())
  return res.json()
}
export const deleteExpenseReceipt = (expenseId: string, rid: string) => del<{ ok: boolean }>(`/expenses/${expenseId}/receipts/${rid}`)

// Document Library
export const fetchDocuments = (category?: string) =>
  get<LibraryDocument[]>(`/documents${category && category !== 'all' ? `?category=${encodeURIComponent(category)}` : ''}`)

export async function createDocument(data: {
  title: string; category: string; description?: string; related_to?: string; notes?: string
}, file: File): Promise<LibraryDocument> {
  const fd = new FormData()
  fd.append('title', data.title)
  fd.append('category', data.category)
  if (data.description) fd.append('description', data.description)
  if (data.related_to) fd.append('related_to', data.related_to)
  if (data.notes) fd.append('notes', data.notes)
  fd.append('file', file)
  const t = localStorage.getItem('rv_mt_token')
  const res = await fetch(`${BASE}/documents`, {
    method: 'POST',
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: fd,
  })
  if (!res.ok) {
    const e = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(e.error ?? `HTTP ${res.status}`)
  }
  return res.json()
}

export const updateDocument = (id: string, d: Partial<LibraryDocument>) =>
  put<LibraryDocument>(`/documents/${id}`, d)

export async function replaceDocumentFile(id: string, file: File): Promise<LibraryDocument> {
  const fd = new FormData()
  fd.append('file', file)
  const t = localStorage.getItem('rv_mt_token')
  const res = await fetch(`${BASE}/documents/${id}/file`, {
    method: 'POST',
    headers: t ? { Authorization: `Bearer ${t}` } : {},
    body: fd,
  })
  if (!res.ok) {
    const e = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(e.error ?? `HTTP ${res.status}`)
  }
  return res.json()
}

export const deleteDocument = (id: string) => del<{ ok: boolean }>(`/documents/${id}`)

// Inventory
export const fetchInventoryLists = () => get<InventoryList[]>('/inventory/lists')
export const createInventoryList = (d: { name: string; description?: string }) => post<InventoryList>('/inventory/lists', d)
export const updateInventoryList = (id: string, d: { name?: string; description?: string }) => put<InventoryList>(`/inventory/lists/${id}`, d)
export const deleteInventoryList = (id: string) => del<{ ok: boolean }>(`/inventory/lists/${id}`)
export const fetchInventory = (listId?: string) => get<InventoryItem[]>(`/inventory${listId ? `?list_id=${encodeURIComponent(listId)}` : ''}`)
export const fetchArchivedInventory = (listId?: string) => get<InventoryItem[]>(`/inventory/archived${listId ? `?list_id=${encodeURIComponent(listId)}` : ''}`)
export const fetchLowStock = (listId?: string) => get<InventoryItem[]>(`/inventory/low-stock${listId ? `?list_id=${encodeURIComponent(listId)}` : ''}`)
export const createInventoryItem = (d: {
  list_id?: string; catalog_part_id?: string; name?: string; part_number?: string
  qty_on_hand?: number; qty_min?: number; qty_max?: number; unit?: string; notes?: string
  expense_timing?: InventoryExpenseTiming; unit_cost?: number | null
}) => post<InventoryItem>('/inventory', d)
export const updateInventoryItem = (id: string, d: Partial<InventoryItem>) => put<InventoryItem>(`/inventory/${id}`, d)
export const archiveInventoryItem = (id: string) => post<InventoryItem>(`/inventory/${id}/archive`, {})
export const deleteInventoryItem = (id: string) => del<{ ok: boolean }>(`/inventory/${id}`)

// Wish Lists (/api/wish-list — also registered as /api/wishlists on the server)
const WISH_API = '/wish-list'
export const fetchWishLists = () => get<WishList[]>(WISH_API)
export const createWishList = (d: { name: string; list_type?: WishListType; description?: string }) => post<WishList>(WISH_API, d)
export const updateWishList = (id: string, d: { name?: string; list_type?: WishListType; description?: string }) => put<WishList>(`${WISH_API}/${id}`, d)
export const deleteWishList = (id: string) => del<{ ok: boolean }>(`${WISH_API}/${id}`)
export const fetchWishListItems = (listId?: string) => get<WishListItem[]>(`${WISH_API}/items${listId ? `?list_id=${encodeURIComponent(listId)}` : ''}`)
export const createWishListItem = (d: {
  list_id: string; title: string; description?: string; url?: string; location?: string
  estimated_cost?: number | null; priority?: WishListPriority; is_done?: boolean; notes?: string; sort_order?: number
}) => post<WishListItem>(`${WISH_API}/items`, d)
export const updateWishListItem = (id: string, d: Omit<Partial<WishListItem>, 'is_done'> & { is_done?: boolean }) => put<WishListItem>(`${WISH_API}/items/${id}`, d)
export const deleteWishListItem = (id: string) => del<{ ok: boolean }>(`${WISH_API}/items/${id}`)

// Blog (public reads)
async function publicGet<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`)
  const ct = res.headers.get('content-type') ?? ''
  if (!res.ok) {
    if (ct.includes('application/json')) {
      const e = await res.json().catch(() => ({ error: res.statusText }))
      throw new Error(e.error ?? `HTTP ${res.status}`)
    }
    throw new Error(`HTTP ${res.status}: ${res.statusText}`)
  }
  return res.json() as Promise<T>
}

export const fetchPublishedBlogPosts = () => publicGet<BlogPostRecord[]>('/blog')
export const fetchPublishedBlogPost = (slug: string) => publicGet<BlogPostRecord>(`/blog/post/${slug}`)

// Blog (auth)
export const fetchAllBlogPosts = () => get<BlogPostRecord[]>('/blog/admin/all')
export const fetchBlogPostPreview = (slug: string) => get<BlogPostRecord>(`/blog/preview/${slug}`)
export const createBlogPost = (d: BlogPostInput) => post<BlogPostRecord>('/blog', d)
export const updateBlogPost = (id: string, d: Partial<BlogPostInput>) => put<BlogPostRecord>(`/blog/${id}`, d)
export const deleteBlogPost = (id: string) => del<{ ok: boolean }>(`/blog/${id}`)

export async function uploadBlogImage(file: File): Promise<{ url: string; filename: string }> {
  const form = new FormData()
  form.append('image', file)
  const res = await fetch('/api/blog/images', {
    method: 'POST',
    headers: { Authorization: `Bearer ${localStorage.getItem('rv_mt_token')}` },
    body: form,
  })
  if (!res.ok) {
    const e = await res.json().catch(() => ({ error: res.statusText }))
    throw new Error(e.error ?? `HTTP ${res.status}`)
  }
  return res.json()
}
