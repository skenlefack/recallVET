import { NavLink } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useTenant } from '../context/TenantContext'
import { permissionFor } from '../utils/permissions'

const tabs = [
  { to: '/home', icon: 'fas fa-grip', label: 'nav.home' },
  { to: '/clinic/appointments', icon: 'fas fa-calendar-check', label: 'nav.appointmentsShort' },
  { to: '/clinic/animals', icon: 'fas fa-paw', label: 'nav.animals' },
  { to: '/clinic/encounters/new', icon: 'fas fa-plus-circle', label: 'nav.encounterShort', primary: true },
  { to: '/pharmacy/products', icon: 'fas fa-pills', label: 'nav.pharmacyShort' }
]

export default function MobileBottomNav() {
  const { t } = useTranslation()
  const { can } = useTenant()
  return (
    <nav className="rv-mobile-nav">
      {tabs.filter(tab => !tab.to.endsWith('/new') || can(permissionFor(tab.to))).map(tab => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) => `rv-mobile-tab ${isActive ? 'active' : ''} ${tab.primary ? 'primary' : ''}`}
        >
          <i className={tab.icon} />
          <span>{t(tab.label)}</span>
        </NavLink>
      ))}
    </nav>
  )
}
