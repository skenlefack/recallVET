// Permission needed to create records from each page (names of backend/middleware/permissions.js).
// Whether the signed-in member has it comes from GET /v1/tenant/permissions (TenantContext).
const CREATE_PERMISSION = {
  '/clinic/parties': 'frontDesk',
  '/clinic/animals': 'frontDesk',
  '/clinic/appointments': 'frontDesk',
  '/clinic/encounters': 'clinicalCare',
  '/clinic/vaccinations': 'clinicalCare',
  '/clinic/lab': 'clinicalCare',
  '/clinic/hospitalizations': 'clinicalCare',
  '/clinic/surgeries': 'clinicalCare',
  '/clinic/prescriptions': 'prescribe',
  '/clinic/invoices': 'billing',
  '/clinic/catalog': 'manageCatalog',
  '/farm/': 'farmWork',
  '/pharmacy/products': 'manageStock',
  '/pharmacy/suppliers': 'manageStock',
  '/pharmacy/purchase-orders': 'manageStock',
  '/pharmacy/goods-receipts': 'manageStock',
  '/pharmacy/stock': 'manageStock',
  '/pharmacy/dispensing': 'dispense',
  '/pharmacy/sales': 'sell'
}

/** Permission guarding a path ("/clinic/animals/new" → "frontDesk"), or null when none is needed. */
export function permissionFor(path) {
  const prefix = Object.keys(CREATE_PERMISSION).find(p => path.startsWith(p))
  return prefix ? CREATE_PERMISSION[prefix] : null
}
