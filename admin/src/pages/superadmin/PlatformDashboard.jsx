import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import { useTranslation } from 'react-i18next'

const DEMO_STATUSES = ['new', 'contacted', 'completed', 'converted', 'cancelled']

export default function PlatformDashboard() {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    loadDashboard()
  }, [])

  const loadDashboard = async () => {
    const res = await api.get('/admin/dashboard', getToken())
    if (res.success) setData(res.data)
    setLoading(false)
  }

  if (loading) return <div className="text-center py-5"><div className="spinner-border text-success" /></div>
  if (!data) return <div className="alert alert-danger">{t('admin.platform.loadError')}</div>

  const { stats, recentSignups, recentDemos } = data

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/superadmin">{t('admin.superAdmin')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.dashboard')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-chart-line me-2" />{t('nav.platform')}</h4>
      </div>

      <div className="row g-3 mb-4">
        {[
          { label: t('admin.platform.activeTenants'), value: stats.totalTenants, icon: 'fas fa-sitemap', color: '#1a8b3f' },
          { label: t('nav.users'), value: stats.totalUsers, icon: 'fas fa-users', color: '#2196F3' },
          { label: t('admin.platform.activeSubscriptions'), value: stats.activeSubscriptions, icon: 'fas fa-credit-card', color: '#FF9800' },
          { label: t('admin.platform.trials'), value: stats.trialSubscriptions, icon: 'fas fa-clock', color: '#9C27B0' },
          { label: t('nav.animals'), value: stats.totalAnimals, icon: 'fas fa-paw', color: '#00BCD4' },
          { label: t('nav.parties'), value: stats.totalParties, icon: 'fas fa-address-book', color: '#E91E63' }
        ].map(s => (
          <div key={s.label} className="col-sm-6 col-xl-2">
            <div className="card stat-mini-card">
              <div className="stat-mini-icon" style={{ background: s.color }}><i className={s.icon} /></div>
              <div className="stat-mini-value">{s.value}</div>
              <div className="stat-mini-label">{s.label}</div>
            </div>
          </div>
        ))}
      </div>

      <div className="row g-3">
        <div className="col-lg-6">
          <div className="card form-card">
            <div className="card-header"><i className="fas fa-user-plus" />{t('admin.platform.recentSignups')}</div>
            <div className="card-body p-0">
              <table className="table table-hover mb-0">
                <thead><tr><th>{t('admin.fields.name')}</th><th>{t('admin.fields.email')}</th><th>{t('common.date')}</th></tr></thead>
                <tbody>
                  {recentSignups?.map(u => (
                    <tr key={u.id}>
                      <td>{u.first_name} {u.last_name}</td>
                      <td><small>{u.email}</small></td>
                      <td><small className="text-muted">{new Date(u.created_at).toLocaleDateString(i18n.language)}</small></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="col-lg-6">
          <div className="card form-card">
            <div className="card-header"><i className="fas fa-headset" />{t('admin.demoRequests.title')}</div>
            <div className="card-body p-0">
              <table className="table table-hover mb-0">
                <thead><tr><th>{t('admin.fields.name')}</th><th>{t('admin.fields.practice')}</th><th>{t('common.status')}</th></tr></thead>
                <tbody>
                  {recentDemos?.map(d => (
                    <tr key={d.id}>
                      <td>{d.full_name}</td>
                      <td><small>{d.practice_name || '-'}</small></td>
                      <td><span className={`badge bg-${d.status === 'new' ? 'info' : d.status === 'converted' ? 'success' : 'secondary'}`}>{DEMO_STATUSES.includes(d.status) ? t(`admin.demoRequests.status.${d.status}`) : d.status}</span></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
