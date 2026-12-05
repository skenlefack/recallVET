import { NavLink } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useTenant } from '../context/TenantContext'
import { useTranslation } from 'react-i18next'

const menuSections = [
  {
    title: 'navSection.main',
    items: [
      { title: 'nav.dashboard', icon: 'fas fa-tachometer-alt', to: '/dashboard' },
      { title: 'nav.multiClinic', icon: 'fas fa-building', to: '/multi-clinic' },
      { title: 'nav.analytics', icon: 'fas fa-chart-bar', to: '/analytics' }
    ]
  },
  {
    title: 'navSection.clinic',
    items: [
      { title: 'nav.parties', icon: 'fas fa-users', to: '/clinic/parties' },
      { title: 'nav.partyMap', icon: 'fas fa-map-marker-alt', to: '/clinic/parties/map' },
      { title: 'nav.animals', icon: 'fas fa-paw', to: '/clinic/animals' },
      { title: 'nav.appointments', icon: 'fas fa-calendar-check', to: '/clinic/appointments' },
      { title: 'nav.calendar', icon: 'fas fa-calendar-alt', to: '/clinic/calendar' },
      { title: 'nav.encounters', icon: 'fas fa-stethoscope', to: '/clinic/encounters' },
      { title: 'nav.vaccinations', icon: 'fas fa-syringe', to: '/clinic/vaccinations' },
      { title: 'nav.reminders', icon: 'fas fa-bell', to: '/clinic/reminders' },
      { title: 'nav.lab', icon: 'fas fa-flask', to: '/clinic/lab' },
      { title: 'nav.protocols', icon: 'fas fa-clipboard-list', to: '/clinic/protocols' },
      { title: 'nav.hospitalizations', icon: 'fas fa-procedures', to: '/clinic/hospitalizations' },
      { title: 'nav.surgeries', icon: 'fas fa-cut', to: '/clinic/surgeries' },
      { title: 'nav.prescriptions', icon: 'fas fa-prescription', to: '/clinic/prescriptions' },
      { title: 'nav.invoices', icon: 'fas fa-file-invoice-dollar', to: '/clinic/invoices' },
      { title: 'nav.mobilePayments', icon: 'fas fa-mobile-alt', to: '/clinic/payments' }
    ]
  },
  {
    title: 'navSection.farm',
    items: [
      { title: 'nav.farms', icon: 'fas fa-tractor', to: '/farm/farms' },
      { title: 'nav.herds', icon: 'fas fa-horse', to: '/farm/herds' },
      { title: 'nav.visits', icon: 'fas fa-clipboard-list', to: '/farm/visits' },
      { title: 'nav.healthEvents', icon: 'fas fa-exclamation-triangle', to: '/farm/health-events' }
    ]
  },
  {
    title: 'navSection.pharmacy',
    items: [
      { title: 'nav.products', icon: 'fas fa-pills', to: '/pharmacy/products' },
      { title: 'nav.suppliers', icon: 'fas fa-truck', to: '/pharmacy/suppliers' },
      { title: 'nav.purchaseOrders', icon: 'fas fa-shopping-cart', to: '/pharmacy/purchase-orders' },
      { title: 'nav.goodsReceipts', icon: 'fas fa-truck-loading', to: '/pharmacy/goods-receipts' },
      { title: 'nav.stock', icon: 'fas fa-boxes', to: '/pharmacy/stock' },
      { title: 'nav.stockMovements', icon: 'fas fa-exchange-alt', to: '/pharmacy/stock/movements' },
      { title: 'nav.dispensing', icon: 'fas fa-prescription-bottle-alt', to: '/pharmacy/dispensing' },
      { title: 'nav.sales', icon: 'fas fa-cash-register', to: '/pharmacy/sales' }
    ]
  },
  {
    title: 'navSection.settings',
    items: [
      { title: 'nav.profile', icon: 'fas fa-user-cog', to: '/settings/profile' },
      { title: 'nav.tenant', icon: 'fas fa-building', to: '/settings/tenant' },
      { title: 'nav.reference', icon: 'fas fa-database', to: '/settings/reference' },
      { title: 'nav.users', icon: 'fas fa-user-friends', to: '/settings/team' },
      { title: 'nav.subscription', icon: 'fas fa-crown', to: '/settings/subscription' },
      { title: 'nav.billing', icon: 'fas fa-file-invoice-dollar', to: '/settings/billing' },
      { title: 'nav.integrations', icon: 'fas fa-plug', to: '/settings/integrations' }
    ]
  }
]

const superadminSection = {
  title: 'navSection.superadmin',
  items: [
    { title: 'nav.platform', icon: 'fas fa-chart-line', to: '/superadmin/dashboard' },
    { title: 'nav.tenants', icon: 'fas fa-sitemap', to: '/superadmin/tenants' },
    { title: 'nav.subscriptions', icon: 'fas fa-credit-card', to: '/superadmin/subscriptions' },
    { title: 'nav.users', icon: 'fas fa-users-cog', to: '/superadmin/users' },
    { title: 'nav.demoRequests', icon: 'fas fa-envelope-open-text', to: '/superadmin/demo-requests' },
    { title: 'nav.messages', icon: 'fas fa-inbox', to: '/superadmin/contacts' },
    { title: 'nav.auditLog', icon: 'fas fa-history', to: '/superadmin/audit-log' },
    { title: 'nav.integrations', icon: 'fas fa-plug', to: '/superadmin/integrations' },
    { title: 'nav.adminGuide', icon: 'fas fa-book', to: '/superadmin/guide' }
  ]
}

export default function Sidebar({ isOpen, toggle }) {
  const { user } = useAuth()
  const { tenant } = useTenant()
  const { t } = useTranslation()
  const [openSections, setOpenSections] = useState({})

  const toggleSection = (title) => {
    setOpenSections(prev => ({ ...prev, [title]: !prev[title] }))
  }

  const allSections = user?.role === 'superadmin' ? [...menuSections, superadminSection] : menuSections

  return (
    <nav className={`sidebar ${isOpen ? 'open' : 'collapsed'}`}>
      {/* Brand */}
      <div className="sidebar-brand">
        <div className="sidebar-brand-icon">
          <i className="fas fa-paw" />
        </div>
        {isOpen && <span className="sidebar-brand-text">RecallVET</span>}
      </div>

      {/* Tenant info */}
      {isOpen && tenant && (
        <div className="sidebar-tenant">
          <i className="fas fa-building me-1" style={{ fontSize: '0.65rem' }} />
          <span>{tenant.name}</span>
        </div>
      )}

      {/* Menu */}
      <div className="sidebar-menu">
        {allSections.map((section) => (
          <div key={section.title} className="sidebar-section">
            {isOpen && (
              <div className="sidebar-section-title" onClick={() => toggleSection(section.title)}>
                {t(section.title)}
                <i className={`fas fa-chevron-${openSections[section.title] === false ? 'right' : 'down'}`} />
              </div>
            )}
            {openSections[section.title] !== false && section.items.map((item) => (
              <NavLink key={item.to} to={item.to}
                className={({ isActive }) => `sidebar-link ${isActive ? 'active' : ''}`}
                title={t(item.title)}>
                <i className={item.icon} />
                {isOpen && <span>{t(item.title)}</span>}
              </NavLink>
            ))}
          </div>
        ))}
      </div>
    </nav>
  )
}
