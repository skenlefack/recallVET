import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import useConfirm from '../../hooks/useConfirm'
import { apiErrorMessage } from '../../components/ConfirmModal'
import { formatMoney } from '../../utils/format'
import { useTranslation } from 'react-i18next'

// Subscription statuses, labels in admin.subscriptionStatus
const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'cancelled', 'expired']

export default function TenantDetail() {
  const { t, i18n } = useTranslation()
  const { id } = useParams()
  const [tenant, setTenant] = useState(null)
  const [loading, setLoading] = useState(true)
  const [toggling, setToggling] = useState(false)
  const { confirm, alert, dialog } = useConfirm()

  useEffect(() => { loadTenant() }, [id])

  const loadTenant = async () => {
    setLoading(true)
    const res = await api.get(`/admin/tenants/${id}`, getToken())
    if (res.success) setTenant(res.data)
    setLoading(false)
  }

  const toggleTenant = async () => {
    const isActive = tenant.is_active
    if (!(await confirm({
      title: t(isActive ? 'admin.toggle.deactivateTitle' : 'admin.toggle.activateTitle'),
      message: t(isActive ? 'admin.toggle.deactivateMessage' : 'admin.toggle.activateMessage', { name: tenant.name }),
      confirmLabel: t(isActive ? 'admin.toggle.deactivate' : 'admin.toggle.activate'),
      variant: isActive ? 'danger' : 'success'
    }))) return
    setToggling(true)
    const res = await api.put(`/admin/tenants/${id}/toggle`, {}, getToken())
    if (!res.success) alert(apiErrorMessage(res, t('admin.toggle.failed')))
    await loadTenant()
    setToggling(false)
  }

  const statusClass = (status) => {
    const map = { active: 'active', trialing: 'trialing', past_due: 'draft', cancelled: 'cancelled', expired: 'expired' }
    return map[status] || ''
  }

  const statusLabel = (status) => {
    return SUBSCRIPTION_STATUSES.includes(status) ? t(`admin.subscriptionStatus.${status}`) : status || '-'
  }

  const formatDate = (date) => {
    if (!date) return '-'
    return new Date(date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  if (loading) return (
    <div className="loading-container">
      <div className="spinner-border text-success" />
      <p>{t('admin.tenantDetail.loading')}</p>
    </div>
  )

  if (!tenant) return (
    <div className="alert alert-danger">{t('admin.tenantDetail.loadError')}</div>
  )

  const sub = tenant.subscription || {}
  const members = tenant.members || tenant.users || []
  const stats = tenant.stats || {}

  return (
    <div>
      {dialog}
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/superadmin/tenants">{t('nav.tenants')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('common.details')}</span>
      </div>
      <div className="page-title-bar">
        <h4>
          <i className="fas fa-sitemap me-2" />
          {tenant.name}
          {tenant.is_active
            ? <span className="badge-status active ms-2"><i className="fas fa-check me-1" />{t('common.active')}</span>
            : <span className="badge-status cancelled ms-2"><i className="fas fa-ban me-1" />{t('common.inactive')}</span>
          }
        </h4>
        <button
          className={`btn btn-${tenant.is_active ? 'danger' : 'success'}`}
          onClick={toggleTenant}
          disabled={toggling}
        >
          {toggling && <span className="spinner-border spinner-border-sm me-2" />}
          <i className={`fas fa-${tenant.is_active ? 'ban' : 'check'} me-1`} />
          {tenant.is_active ? t('admin.toggle.deactivate') : t('admin.toggle.activate')}
        </button>
      </div>

      <div className="row g-3 mb-4">
        {[
          { label: t('nav.animals'), value: stats.animals ?? stats.totalAnimals ?? '-', icon: 'fas fa-paw', color: '#00BCD4' },
          { label: t('nav.parties'), value: stats.parties ?? stats.totalParties ?? '-', icon: 'fas fa-address-book', color: '#E91E63' },
          { label: t('nav.appointments'), value: stats.appointments ?? stats.totalAppointments ?? '-', icon: 'fas fa-calendar-check', color: '#FF9800' },
          { label: t('nav.users'), value: stats.users ?? tenant.user_count ?? members.length ?? '-', icon: 'fas fa-users', color: '#2196F3' },
        ].map(s => (
          <div key={s.label} className="col-sm-6 col-xl-3">
            <div className="card stat-mini-card">
              <div className="stat-mini-icon" style={{ background: s.color }}><i className={s.icon} /></div>
              <div className="stat-mini-value">{s.value}</div>
              <div className="stat-mini-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-3">
        {/* Informations du tenant */}
        <div className="col-lg-6">
          <div className="card form-card">
            <div className="card-header"><i className="fas fa-info-circle me-2" />{t('admin.tenantDetail.information')}</div>
            <div className="card-body">
              <table className="table table-sm mb-0">
                <tbody>
                  <tr><td className="text-muted" style={{ width: '40%' }}>{t('admin.fields.name')}</td><td>{tenant.name}</td></tr>
                  <tr><td className="text-muted">{t('admin.tenantDetail.slug')}</td><td><code>{tenant.slug}</code></td></tr>
                  <tr><td className="text-muted">{t('admin.fields.email')}</td><td>{tenant.email || '-'}</td></tr>
                  <tr><td className="text-muted">{t('auth.phone')}</td><td>{tenant.phone || '-'}</td></tr>
                  <tr><td className="text-muted">{t('admin.tenantDetail.address')}</td><td>{tenant.address || '-'}</td></tr>
                  <tr><td className="text-muted">{t('admin.fields.createdOn')}</td><td>{formatDate(tenant.created_at)}</td></tr>
                </tbody>
              </table>
            </div>
          </div>
        </div>

        {/* Abonnement */}
        <div className="col-lg-6">
          <div className="card form-card">
            <div className="card-header"><i className="fas fa-crown me-2" />{t('nav.subscription')}</div>
            <div className="card-body">
              {sub.plan_name || sub.plan_code ? (
                <table className="table table-sm mb-0">
                  <tbody>
                    <tr>
                      <td className="text-muted" style={{ width: '40%' }}>{t('admin.fields.plan')}</td>
                      <td><span className="badge bg-primary">{sub.plan_name || sub.plan_code}</span></td>
                    </tr>
                    <tr>
                      <td className="text-muted">{t('common.status')}</td>
                      <td><span className={`badge-status ${statusClass(sub.status)}`}>{statusLabel(sub.status)}</span></td>
                    </tr>
                    {sub.trial_starts_at && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.trialStart')}</td><td>{formatDate(sub.trial_starts_at)}</td></tr>
                    )}
                    {sub.trial_ends_at && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.trialEnd')}</td><td>{formatDate(sub.trial_ends_at)}</td></tr>
                    )}
                    {sub.current_period_start && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.periodStart')}</td><td>{formatDate(sub.current_period_start)}</td></tr>
                    )}
                    {sub.current_period_end && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.periodEnd')}</td><td>{formatDate(sub.current_period_end)}</td></tr>
                    )}
                    {sub.billing_cycle && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.billing')}</td><td>{sub.billing_cycle === 'yearly' ? t('admin.tenantDetail.yearly') : t('admin.tenantDetail.monthly')}</td></tr>
                    )}
                    {sub.price_monthly != null && (
                      <tr><td className="text-muted">{t('admin.tenantDetail.price')}</td><td>{t('admin.tenantDetail.pricePerMonth', { price: formatMoney(sub.price_monthly, sub.currency, i18n.language) })}</td></tr>
                    )}
                  </tbody>
                </table>
              ) : (
                <div className="text-center text-muted py-3">
                  <i className="fas fa-box-open fa-2x mb-2 d-block" />
                  {t('admin.tenantDetail.noSubscription')}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Membres de l'équipe */}
        <div className="col-12">
          <div className="card form-card">
            <div className="card-header">
              <i className="fas fa-users me-2" />{t('admin.tenantDetail.members')}
              <span className="badge bg-light text-dark ms-2" style={{ fontSize: '0.75rem' }}>{members.length}</span>
            </div>
            <div className="card-body p-0">
              {members.length > 0 ? (
                <div className="table-responsive">
                  <table className="table table-hover mb-0">
                    <thead className="table-light">
                      <tr>
                        <th>{t('admin.fields.name')}</th>
                        <th>{t('admin.fields.email')}</th>
                        <th>{t('admin.fields.role')}</th>
                        <th>{t('admin.tenantDetail.joinedOn')}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {members.map(m => (
                        <tr key={m.id}>
                          <td>{m.first_name} {m.last_name}</td>
                          <td><small>{m.email}</small></td>
                          <td>
                            <span className={`badge bg-${m.role === 'owner' ? 'primary' : m.role === 'admin' ? 'info' : 'secondary'}`}>
                              {m.role === 'owner' ? t('admin.tenantDetail.owner') : m.role === 'admin' ? t('admin.tenantDetail.admin') : m.role || '-'}
                            </span>
                          </td>
                          <td><small className="text-muted">{formatDate(m.created_at)}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : (
                <div className="text-center text-muted py-4">
                  <i className="fas fa-users fa-2x mb-2 d-block" />
                  {t('admin.tenantDetail.noMembers')}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
