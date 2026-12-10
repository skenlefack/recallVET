const { getOverrides } = require('../services/rolePermissionService');

/**
 * Default role matrix for sensitive actions (tenant roles from rv_user_tenant.role).
 * Each clinic can change it (rv_role_permission, settings "Rôles et droits"), except the FIXED permissions;
 * the owner keeps every permission and the superadmin always passes.
 * Routes not listed here stay open to every tenant member.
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

// Roles of rv_user_tenant.role (003_tenant_foundation.sql)
const ROLES = ['owner', 'admin', 'vet', 'assistant', 'receptionist', 'pharmacist', 'farm_tech'];

// Not editable by the clinic: whoever manages the settings could otherwise lock everyone out of them
const FIXED = ['manageTenant'];

/** Whether [role] has [permission], given the clinic's exceptions to the default matrix. */
function roleAllows(role, permission, overrides = {}) {
  if (role === 'owner') return true;
  const own = overrides[role]?.[permission];
  if (own !== undefined && !FIXED.includes(permission)) return own;
  return PERMISSIONS[permission].includes(role);
}

/** Every permission → granted or not, for the signed-in member of the current clinic. */
async function grantedTo(req) {
  const superadmin = req.user.role === 'superadmin';
  const overrides = superadmin ? {} : await getOverrides(req.tenant.id);
  return Object.fromEntries(Object.keys(PERMISSIONS).map(p => [p, superadmin || roleAllows(req.rvRole, p, overrides)]));
}

async function isAllowed(req, permission) {
  if (req.user.role === 'superadmin') return true;
  return roleAllows(req.rvRole, permission, await getOverrides(req.tenant.id));
}

const can = (permission) => {
  if (!PERMISSIONS[permission]) throw new Error(`Unknown permission: ${permission}`);
  return async (req, res, next) => {
    try {
      if (await isAllowed(req, permission)) return next();
    } catch (error) {
      return next(error);
    }
    return res.status(403).json({ success: false, message: 'You do not have the required RecallVET role.' });
  };
};

module.exports = { PERMISSIONS, ROLES, FIXED, roleAllows, grantedTo, isAllowed, can };
