const { requireRvRole } = require('./tenantAuth');

/**
 * Role matrix for sensitive actions (tenant roles from rv_user_tenant.role).
 * Superadmin always passes (see requireRvRole). Routes not listed here stay open to every tenant member.
 */
const PERMISSIONS = {
  manageTenant: ['owner', 'admin'],
  // Clients, animals and appointments: the front desk included
  frontDesk: ['owner', 'admin', 'vet', 'assistant', 'receptionist'],
  // Medical records: consultations, vaccinations, hospitalisations, surgeries, lab requests and results
  clinicalCare: ['owner', 'admin', 'vet', 'assistant'],
  // Invoices and payments; cancelling or refunding an invoice is kept to the managers
  billing: ['owner', 'admin', 'vet', 'assistant', 'receptionist'],
  cancelInvoice: ['owner', 'admin'],
  // Farms, herds, visits and health events
  farmWork: ['owner', 'admin', 'vet', 'assistant', 'farm_tech'],
  bulkImport: ['owner', 'admin'],
  deleteRecords: ['owner', 'admin'],
  // Medical acts that legally require a veterinarian
  prescribe: ['owner', 'admin', 'vet'],
  signEncounter: ['owner', 'admin', 'vet'],
  editReference: ['owner', 'admin', 'vet'],
  // Prices of the services billed by the clinic
  manageCatalog: ['owner', 'admin', 'vet'],
  // Pharmacy
  manageStock: ['owner', 'admin', 'pharmacist'],
  dispense: ['owner', 'admin', 'pharmacist', 'vet'],
  sell: ['owner', 'admin', 'pharmacist', 'receptionist', 'assistant', 'vet'],
  voidSale: ['owner', 'admin', 'pharmacist']
};

const can = (permission) => {
  const roles = PERMISSIONS[permission];
  if (!roles) throw new Error(`Unknown permission: ${permission}`);
  return requireRvRole(...roles);
};

module.exports = { PERMISSIONS, can };
