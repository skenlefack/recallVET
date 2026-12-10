import { useState, useEffect, Fragment } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../../services/api'
import { useTenant } from '../../context/TenantContext'

// Order and grouping of the permissions on the page (names of backend/middleware/permissions.js)
const GROUPS = [
  { key: 'clinic', permissions: ['frontDesk', 'clinicalCare', 'prescribe', 'signEncounter'] },
  { key: 'billing', permissions: ['billing', 'cancelInvoice', 'manageCatalog'] },
  { key: 'farm', permissions: ['farmWork'] },
  { key: 'pharmacy', permissions: ['manageStock', 'dispense', 'sell', 'voidSale'] },
  { key: 'admin', permissions: ['manageTenant', 'deleteRecords', 'bulkImport', 'editReference'] }
]

// Who may do what in the clinic: the default matrix, adjusted by the owner or an administrator
export default function RolePermissions() {
  const { t } = useTranslation()
  const { refreshPermissions } = useTenant()
  const [matrix, setMatrix] = useState(null)
  const [grid, setGrid] = useState({})
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => { load() }, [])

  const load = async () => {
    const res = await api.get('/v1/tenant/role-permissions', getToken())
    if (res.success && Array.isArray(res.data?.roles)) {
      setMatrix(res.data)
      setGrid(res.data.grid)
    } else {
      setError(res.message || t('common.error'))
    }
  }

  if (error) return <div className="container-fluid"><div className="alert alert-warning mt-3">{error}</div></div>
  if (!matrix) return <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>

  const permission = (name) => matrix.permissions.find(p => p.name === name)
  const editableRoles = matrix.roles.filter(r => r !== 'owner')
  const toggle = (role, name) => setGrid(prev => ({ ...prev, [role]: { ...prev[role], [name]: !prev[role][name] } }))
  const isDefault = (role, name) => grid[role]?.[name] === permission(name).defaults.includes(role)
  const changed = matrix.roles.some(r => matrix.permissions.some(p => grid[r]?.[p.name] !== matrix.grid[r]?.[p.name]))

  const save = async (values) => {
    setSaving(true)
    // Everything editable is sent: the server keeps only what differs from the defaults
    const payload = Object.fromEntries(editableRoles.map(r => [r, Object.fromEntries(
      matrix.permissions.filter(p => p.editable).map(p => [p.name, !!values[r]?.[p.name]]))]))
    const res = await api.put('/v1/tenant/role-permissions', { grid: payload }, getToken())
    setSaving(false)
    if (res.success) {
      setMatrix(res.data)
      setGrid(res.data.grid)
      refreshPermissions?.()
      setToast({ type: 'success', message: t('settings.roles.saved') })
    } else {
      setToast({ type: 'danger', message: res.message || t('common.saveError') })
    }
  }

  const resetToDefaults = () => save(Object.fromEntries(editableRoles.map(r => [r, Object.fromEntries(
    matrix.permissions.map(p => [p.name, p.defaults.includes(r)]))])))

  return (
    <div className="container-fluid">
      {toast && (
        <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`}
          style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
          {toast.message}
          <button className="btn-close" onClick={() => setToast(null)}></button>
        </div>
      )}

      <div className="rv-breadcrumb">
        <Link to="/home">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/settings/team">{t('nav.users')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('settings.roles.title')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-user-shield" />{t('settings.roles.title')}</h4>
        <div className="d-flex gap-2">
          <button className="btn btn-outline-secondary btn-sm" onClick={resetToDefaults} disabled={saving}>
            <i className="fas fa-rotate-left me-1" />{t('settings.roles.reset')}
          </button>
          <button className="btn btn-rv-primary btn-sm" onClick={() => save(grid)} disabled={saving || !changed}>
            {saving ? <span className="spinner-border spinner-border-sm" /> : <><i className="fas fa-save me-1" />{t('common.save')}</>}
          </button>
        </div>
      </div>
      <p className="text-muted small">{t('settings.roles.subtitle')}</p>

      <div className="card">
        <div className="card-body p-0">
          <div className="table-responsive">
            <table className="table table-sm mb-0 align-middle">
              <thead className="table-light">
                <tr>
                  <th style={{ minWidth: 260 }}>{t('settings.roles.permission')}</th>
                  {matrix.roles.map(r => <th key={r} className="text-center small">{t(`team.roles.${r}`)}</th>)}
                </tr>
              </thead>
              <tbody>
                {GROUPS.map(group => (
                  <Fragment key={group.key}>
                    <tr className="table-light">
                      <td colSpan={matrix.roles.length + 1} className="fw-bold small text-uppercase text-muted">{t(`settings.roles.groups.${group.key}`)}</td>
                    </tr>
                    {group.permissions.filter(permission).map(name => (
                      <tr key={name}>
                        <td>
                          <div className="fw-semibold">{t(`settings.roles.perm.${name}.label`)}</div>
                          <div className="small text-muted">{t(`settings.roles.perm.${name}.help`)}</div>
                        </td>
                        {matrix.roles.map(role => {
                          const locked = role === 'owner' || !permission(name).editable
                          return (
                            <td key={role} className="text-center">
                              <input type="checkbox" className="form-check-input" aria-label={`${role} ${name}`}
                                checked={!!grid[role]?.[name]} disabled={locked || saving}
                                onChange={() => toggle(role, name)}
                                title={locked ? t('settings.roles.locked') : (isDefault(role, name) ? '' : t('settings.roles.changedFromDefault'))}
                                style={!locked && !isDefault(role, name) ? { outline: '2px solid var(--bs-warning)' } : undefined} />
                            </td>
                          )
                        })}
                      </tr>
                    ))}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
      <p className="small text-muted mt-2"><i className="fas fa-circle-info me-1" />{t('settings.roles.legend')}</p>
    </div>
  )
}
