import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import Pagination from '../../components/Pagination'
import { useTranslation } from 'react-i18next'

// Subscription statuses, labels in admin.subscriptionStatus
const SUBSCRIPTION_STATUSES = ['active', 'trialing', 'past_due', 'cancelled', 'expired']

export default function SubscriptionList() {
  const { t, i18n } = useTranslation()
  const [items, setItems] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const [totalItems, setTotalItems] = useState(0)
  const itemsPerPage = 10

  useEffect(() => { loadData() }, [currentPage])

  const loadData = async () => {
    setLoading(true)
    const res = await api.get(`/admin/subscriptions?page=${currentPage}&limit=${itemsPerPage}`, getToken())
    if (res.success) {
      setItems(res.data)
      setTotalItems(res.total || 0)
    }
    setLoading(false)
  }

  const filtered = items.filter(s =>
    !search || (s.tenant_name || '').toLowerCase().includes(search.toLowerCase())
  )

  const statusClass = (status) => {
    const map = { active: 'active', trialing: 'trialing', past_due: 'draft', cancelled: 'cancelled', expired: 'expired' }
    return map[status] || ''
  }

  const statusLabel = (status) => {
    return SUBSCRIPTION_STATUSES.includes(status) ? t(`admin.subscriptionStatus.${status}`) : status || '-'
  }

  const fmtDate = (date) => date ? new Date(date).toLocaleDateString(i18n.language) : '-'

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('admin.superAdmin')}</span>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.subscriptions')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-credit-card" />{t('nav.subscriptions')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
      </div>

      <div className="filter-bar">
        <div className="row g-2">
          <div className="col-md-6">
            <input type="text" className="form-control" placeholder={t('admin.subscriptions.searchPlaceholder')}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card form-card">
        <div className="card-body p-0">
          {loading ? (
            <div className="loading-container">
              <div className="spinner-border text-success" />
              <p>{t('admin.subscriptions.loading')}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <i className="fas fa-credit-card empty-icon" />
              <p>{t('admin.subscriptions.empty')}</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{t('admin.fields.tenant')}</th>
                    <th>{t('admin.fields.plan')}</th>
                    <th>{t('common.status')}</th>
                    <th>{t('admin.subscriptions.start')}</th>
                    <th>{t('admin.subscriptions.end')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(s => (
                    <tr key={s.id}>
                      <td className="fw-bold">{s.tenant_name || '-'}</td>
                      <td><span className="badge bg-light text-dark">{s.plan_name || '-'}</span></td>
                      <td><span className={`badge-status ${statusClass(s.status)}`}>{statusLabel(s.status)}</span></td>
                      <td><small className="text-muted">{fmtDate(s.start_date || s.created_at)}</small></td>
                      <td><small className="text-muted">{fmtDate(s.end_date)}</small></td>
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
          onPageChange={setCurrentPage} itemName={t('admin.subscriptions.itemName')} />
      )}
    </div>
  )
}
