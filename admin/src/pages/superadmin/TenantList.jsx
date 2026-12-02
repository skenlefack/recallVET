import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import Pagination from '../../components/Pagination'
import useConfirm from '../../hooks/useConfirm'
import { apiErrorMessage } from '../../components/ConfirmModal'
import { useTranslation } from 'react-i18next'

// Subscription statuses, labels in admin.subscriptionStatus
const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'cancelled', 'expired']

export default function TenantList() {
  const { t, i18n } = useTranslation()
  const [tenants, setTenants] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const { confirm, alert, dialog } = useConfirm()
  const itemsPerPage = 10

  useEffect(() => { loadTenants() }, [currentPage])

  const loadTenants = async () => {
    setLoading(true)
    const res = await api.get(`/admin/tenants?page=${currentPage}&limit=${itemsPerPage}`, getToken())
    if (res.success) {
      setTenants(res.data)
      setTotalItems(res.total || 0)
    }
    setLoading(false)
  }

  const toggleTenant = async (id, name, isActive) => {
    if (!(await confirm({
      title: t(isActive ? 'admin.toggle.deactivateTitle' : 'admin.toggle.activateTitle'),
      message: t(isActive ? 'admin.toggle.deactivateMessage' : 'admin.toggle.activateMessage', { name }),
      confirmLabel: t(isActive ? 'admin.toggle.deactivate' : 'admin.toggle.activate'),
      variant: isActive ? 'danger' : 'success'
    }))) return
    const res = await api.put(`/admin/tenants/${id}/toggle`, {}, getToken())
    if (!res.success) alert(apiErrorMessage(res, t('admin.toggle.failed')))
    loadTenants()
  }

  const filteredTenants = tenants.filter(tn =>
    !search || tn.name.toLowerCase().includes(search.toLowerCase())
  )

  const statusClass = (status) => {
    const map = { active: 'active', trialing: 'trialing', past_due: 'draft', cancelled: 'cancelled', expired: 'expired' }
    return map[status] || ''
  }

  const statusLabel = (status) => {
    return SUBSCRIPTION_STATUSES.includes(status) ? t(`admin.subscriptionStatus.${status}`) : status || '-'
  }

  const relativeDate = (date) => {
    if (!date) return '-'
    const d = new Date(date)
    const now = new Date()
    const days = Math.floor((now - d) / (1000 * 60 * 60 * 24))
    if (days === 0) return t('admin.tenantList.today')
    if (days === 1) return t('admin.tenantList.yesterday')
    if (days < 30) return t('admin.tenantList.daysAgo', { days })
    if (days < 365) return t('admin.tenantList.monthsAgo', { months: Math.floor(days/30) })
    return d.toLocaleDateString(i18n.language)
  }

  return (
    <div>
      {dialog}
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('admin.superAdmin')}</span>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.tenants')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-sitemap" />{t('nav.tenants')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
      </div>

      <div className="filter-bar">
        <div className="row g-2">
          <div className="col-md-6">
            <input type="text" className="form-control" placeholder={t('admin.tenantList.searchPlaceholder')}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card form-card">
        <div className="card-body p-0">
          {loading ? (
            <div className="loading-container">
              <div className="spinner-border text-success" />
              <p>{t('admin.tenantList.loading')}</p>
            </div>
          ) : filteredTenants.length === 0 ? (
            <div className="empty-state">
              <i className="fas fa-sitemap empty-icon" />
              <p>{t('admin.tenantList.empty')}</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{t('admin.fields.name')}</th>
                    <th>{t('admin.fields.plan')}</th>
                    <th>{t('common.status')}</th>
                    <th>{t('nav.users')}</th>
                    <th>{t('common.active')}</th>
                    <th>{t('admin.tenantList.created')}</th>
                    <th>{t('common.actions')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredTenants.map(tn => (
                    <tr key={tn.id}>
                      <td>
                        <Link to={`/superadmin/tenants/${tn.id}`} className="text-decoration-none fw-bold">
                          {tn.name}
                        </Link>
                        <div className="text-muted" style={{fontSize:'0.75rem'}}>{tn.slug}</div>
                      </td>
                      <td><span className="badge bg-light text-dark">{tn.plan_name || '-'}</span></td>
                      <td><span className={`badge-status ${statusClass(tn.sub_status)}`}>{statusLabel(tn.sub_status)}</span></td>
                      <td>
                        <span className="fw-bold">{tn.user_count}</span>
                        <i className="fas fa-users ms-1 text-muted" style={{fontSize:'0.7rem'}} />
                      </td>
                      <td>
                        {tn.is_active
                          ? <span className="badge-status active"><i className="fas fa-check me-1" />{t('common.active')}</span>
                          : <span className="badge-status cancelled"><i className="fas fa-ban me-1" />{t('common.inactive')}</span>
                        }
                      </td>
                      <td><small className="text-muted">{relativeDate(tn.created_at)}</small></td>
                      <td>
                        <div className="btn-group-actions">
                          <Link to={`/superadmin/tenants/${tn.id}`} className="btn btn-sm btn-outline-info" title={t('common.details')}>
                            <i className="fas fa-eye" />
                          </Link>
                          <button
                            className={`btn btn-sm btn-outline-${tn.is_active ? 'danger' : 'success'}`}
                            onClick={() => toggleTenant(tn.id, tn.name, tn.is_active)}
                            title={tn.is_active ? t('admin.toggle.deactivate') : t('admin.toggle.activate')}
                          >
                            <i className={`fas fa-${tn.is_active ? 'ban' : 'check'}`} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
      {totalItems > 0 && (
        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
          totalItems={totalItems} itemsPerPage={itemsPerPage}
          onPageChange={setCurrentPage} itemName={t('admin.tenantList.itemName')} />
      )}
    </div>
  )
}
