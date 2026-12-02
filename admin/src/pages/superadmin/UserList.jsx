import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import Pagination from '../../components/Pagination'
import { useTranslation } from 'react-i18next'

const ROLES = ['superadmin', 'admin', 'veterinarian', 'assistant', 'receptionist']

export default function UserList() {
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
    const res = await api.get(`/admin/users?page=${currentPage}&limit=${itemsPerPage}`, getToken())
    if (res.success) {
      setItems(res.data)
      setTotalItems(res.total || 0)
    }
    setLoading(false)
  }

  const filtered = items.filter(u =>
    !search || `${u.first_name} ${u.last_name} ${u.email}`.toLowerCase().includes(search.toLowerCase())
  )

  const roleLabel = (role) => {
    return ROLES.includes(role) ? t(`admin.userList.roles.${role}`) : role || '-'
  }

  const roleColor = (role) => {
    const map = { superadmin: 'danger', admin: 'primary', veterinarian: 'success', assistant: 'info', receptionist: 'secondary' }
    return map[role] || 'secondary'
  }

  const fmtDate = (date) => date ? new Date(date).toLocaleDateString(i18n.language) : '-'

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('admin.superAdmin')}</span>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.users')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-users-cog" />{t('nav.users')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
      </div>

      <div className="filter-bar">
        <div className="row g-2">
          <div className="col-md-6">
            <input type="text" className="form-control" placeholder={t('admin.userList.searchPlaceholder')}
              value={search} onChange={e => setSearch(e.target.value)} />
          </div>
        </div>
      </div>

      <div className="card form-card">
        <div className="card-body p-0">
          {loading ? (
            <div className="loading-container">
              <div className="spinner-border text-success" />
              <p>{t('admin.userList.loading')}</p>
            </div>
          ) : filtered.length === 0 ? (
            <div className="empty-state">
              <i className="fas fa-users-cog empty-icon" />
              <p>{t('admin.userList.empty')}</p>
            </div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{t('admin.fields.name')}</th>
                    <th>{t('admin.fields.email')}</th>
                    <th>{t('admin.fields.role')}</th>
                    <th>{t('common.status')}</th>
                    <th>{t('admin.fields.createdOn')}</th>
                  </tr>
                </thead>
                <tbody>
                  {filtered.map(u => (
                    <tr key={u.id}>
                      <td className="fw-bold">{u.first_name} {u.last_name}</td>
                      <td><small>{u.email}</small></td>
                      <td><span className={`badge bg-${roleColor(u.role)}`}>{roleLabel(u.role)}</span></td>
                      <td>
                        {u.is_active !== false
                          ? <span className="badge-status active"><i className="fas fa-check me-1" />{t('common.active')}</span>
                          : <span className="badge-status cancelled"><i className="fas fa-ban me-1" />{t('common.inactive')}</span>
                        }
                      </td>
                      <td><small className="text-muted">{fmtDate(u.created_at)}</small></td>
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
          onPageChange={setCurrentPage} itemName={t('admin.userList.itemName')} />
      )}
    </div>
  )
}
