import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { useTenant } from '../context/TenantContext'
import { permissionFor } from '../utils/permissions'

/**
 * Shows its children only when the signed-in member's role allows the action, so the interface
 * does not offer what the server would refuse. Name the permission (`perm="billing"`) or the page
 * it leads to (`to="/clinic/invoices/new"`). `fallback` is shown otherwise (nothing by default).
 */
export default function Can({ perm, to, fallback = null, children }) {
  const { can } = useTenant()
  const permission = perm || (to ? permissionFor(to) : null)
  return !permission || !can || can(permission) ? children : fallback
}

/** Page shown instead of a form the member's role does not allow. */
export function Forbidden() {
  const { t } = useTranslation()
  return (
    <div className="container-fluid">
      <div className="empty-state">
        <i className="fas fa-lock empty-icon" />
        <p>{t('common.forbidden')}</p>
        <Link to="/home" className="btn btn-outline-secondary btn-sm">{t('nav.home')}</Link>
      </div>
    </div>
  )
}
