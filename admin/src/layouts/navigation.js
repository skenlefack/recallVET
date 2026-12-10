// App navigation: each group is one "app" icon in the dock; its items open in the side panel.
// Labels: dock.groups.<key>.label / .hint (translation.json), items reuse the nav.* keys.
export const NAV_GROUPS = [
  {
    key: 'home',
    icon: 'fas fa-house',
    colors: ['#60a5fa', '#2563eb'],
    items: [
      { title: 'nav.dashboard', icon: 'fas fa-gauge-high', to: '/dashboard' },
      { title: 'nav.multiClinic', icon: 'fas fa-building', to: '/multi-clinic' },
      { title: 'nav.analytics', icon: 'fas fa-chart-column', to: '/analytics' }
    ]
  },
  {
    key: 'patients',
    icon: 'fas fa-paw',
    colors: ['#34d399', '#059669'],
    items: [
      { title: 'nav.parties', icon: 'fas fa-users', to: '/clinic/parties' },
      { title: 'nav.animals', icon: 'fas fa-dog', to: '/clinic/animals' },
      { title: 'nav.partyMap', icon: 'fas fa-map-location-dot', to: '/clinic/parties/map' }
    ]
  },
  {
    key: 'agenda',
    icon: 'fas fa-calendar-days',
    colors: ['#fb7185', '#e11d48'],
    items: [
      { title: 'nav.appointments', icon: 'fas fa-calendar-check', to: '/clinic/appointments' },
      { title: 'nav.calendar', icon: 'fas fa-calendar-week', to: '/clinic/calendar' },
      { title: 'nav.reminders', icon: 'fas fa-bell', to: '/clinic/reminders' }
    ]
  },
  {
    key: 'care',
    icon: 'fas fa-stethoscope',
    colors: ['#22d3ee', '#0e7490'],
    items: [
      { title: 'nav.encounters', icon: 'fas fa-notes-medical', to: '/clinic/encounters' },
      { title: 'nav.vaccinations', icon: 'fas fa-syringe', to: '/clinic/vaccinations' },
      { title: 'nav.prescriptions', icon: 'fas fa-prescription', to: '/clinic/prescriptions' },
      { title: 'nav.lab', icon: 'fas fa-flask', to: '/clinic/lab' },
      { title: 'nav.hospitalizations', icon: 'fas fa-bed-pulse', to: '/clinic/hospitalizations' },
      { title: 'nav.surgeries', icon: 'fas fa-scissors', to: '/clinic/surgeries' },
      { title: 'nav.protocols', icon: 'fas fa-clipboard-list', to: '/clinic/protocols' }
    ]
  },
  {
    key: 'billing',
    icon: 'fas fa-wallet',
    colors: ['#fbbf24', '#d97706'],
    items: [
      { title: 'nav.invoices', icon: 'fas fa-file-invoice-dollar', to: '/clinic/invoices' },
      { title: 'nav.serviceCatalog', icon: 'fas fa-tags', to: '/clinic/catalog' },
      { title: 'nav.mobilePayments', icon: 'fas fa-mobile-screen-button', to: '/clinic/payments' }
    ]
  },
  {
    key: 'farm',
    icon: 'fas fa-tractor',
    colors: ['#a3e635', '#4d7c0f'],
    items: [
      { title: 'nav.farms', icon: 'fas fa-warehouse', to: '/farm/farms' },
      { title: 'nav.herds', icon: 'fas fa-cow', to: '/farm/herds' },
      { title: 'nav.visits', icon: 'fas fa-clipboard-check', to: '/farm/visits' },
      { title: 'nav.healthEvents', icon: 'fas fa-triangle-exclamation', to: '/farm/health-events' }
    ]
  },
  {
    key: 'pharmacy',
    icon: 'fas fa-pills',
    colors: ['#c084fc', '#7c3aed'],
    items: [
      { title: 'nav.products', icon: 'fas fa-capsules', to: '/pharmacy/products' },
      { title: 'nav.sales', icon: 'fas fa-cash-register', to: '/pharmacy/sales' },
      { title: 'nav.dispensing', icon: 'fas fa-prescription-bottle-medical', to: '/pharmacy/dispensing' },
      { title: 'nav.stock', icon: 'fas fa-boxes-stacked', to: '/pharmacy/stock' },
      { title: 'nav.stockMovements', icon: 'fas fa-right-left', to: '/pharmacy/stock/movements' },
      { title: 'nav.purchaseOrders', icon: 'fas fa-cart-shopping', to: '/pharmacy/purchase-orders' },
      { title: 'nav.goodsReceipts', icon: 'fas fa-truck-ramp-box', to: '/pharmacy/goods-receipts' },
      { title: 'nav.suppliers', icon: 'fas fa-truck', to: '/pharmacy/suppliers' }
    ]
  },
  {
    key: 'settings',
    icon: 'fas fa-gear',
    colors: ['#94a3b8', '#475569'],
    items: [
      { title: 'nav.profile', icon: 'fas fa-user-gear', to: '/settings/profile' },
      { title: 'nav.tenant', icon: 'fas fa-hospital', to: '/settings/tenant' },
      { title: 'nav.users', icon: 'fas fa-user-group', to: '/settings/team' },
      { title: 'nav.rolePermissions', icon: 'fas fa-user-shield', to: '/settings/roles' },
      { title: 'nav.subscription', icon: 'fas fa-crown', to: '/settings/subscription' },
      { title: 'nav.billing', icon: 'fas fa-receipt', to: '/settings/billing' },
      { title: 'nav.integrations', icon: 'fas fa-plug', to: '/settings/integrations' },
      { title: 'nav.reference', icon: 'fas fa-database', to: '/settings/reference' }
    ]
  },
  {
    key: 'platform',
    icon: 'fas fa-shield-halved',
    colors: ['#818cf8', '#4338ca'],
    superadmin: true,
    items: [
      { title: 'nav.platform', icon: 'fas fa-chart-line', to: '/superadmin/dashboard' },
      { title: 'nav.tenants', icon: 'fas fa-sitemap', to: '/superadmin/tenants' },
      { title: 'nav.subscriptions', icon: 'fas fa-credit-card', to: '/superadmin/subscriptions' },
      { title: 'nav.users', icon: 'fas fa-users-gear', to: '/superadmin/users' },
      { title: 'nav.demoRequests', icon: 'fas fa-envelope-open-text', to: '/superadmin/demo-requests' },
      { title: 'nav.messages', icon: 'fas fa-inbox', to: '/superadmin/contacts' },
      { title: 'nav.auditLog', icon: 'fas fa-clock-rotate-left', to: '/superadmin/audit-log' },
      { title: 'nav.integrations', icon: 'fas fa-plug', to: '/superadmin/integrations' },
      { title: 'nav.countries', icon: 'fas fa-earth-africa', to: '/superadmin/countries' },
      { title: 'nav.adminGuide', icon: 'fas fa-book', to: '/superadmin/guide' }
    ]
  }
]

export const groupsFor = (user) => NAV_GROUPS.filter(g => !g.superadmin || user?.role === 'superadmin')

/** The item the current URL belongs to: longest matching path, so /clinic/parties/map is not "Clients" */
export function activeItem(pathname, groups) {
  let best = null
  for (const group of groups) {
    for (const item of group.items) {
      if ((pathname === item.to || pathname.startsWith(`${item.to}/`)) && (!best || item.to.length > best.item.to.length)) {
        best = { group, item }
      }
    }
  }
  return best
}
