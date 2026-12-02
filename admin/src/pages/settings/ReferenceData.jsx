import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../../services/api'
import Pagination from '../../components/Pagination'
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal'

// Labels in settings.referenceData.tabs
const TABS = [
  { key: 'species', icon: 'fas fa-dna', endpoint: '/v1/reference/species' },
  { key: 'breeds', icon: 'fas fa-paw', endpoint: '/v1/reference/breeds' },
  { key: 'diseases', icon: 'fas fa-virus', endpoint: '/v1/reference/diseases' },
  { key: 'signs', icon: 'fas fa-heartbeat', endpoint: '/v1/reference/clinical-signs' },
  { key: 'vaccines', icon: 'fas fa-syringe', endpoint: '/v1/reference/vaccine-types' },
  { key: 'diagnoses', icon: 'fas fa-notes-medical', endpoint: '/v1/reference/diagnosis-codes' },
  { key: 'units', icon: 'fas fa-ruler', endpoint: '/v1/reference/units' },
]

// Category values per tab, labels in settings.referenceData.categories
const SPECIES_CATEGORIES = ['companion', 'livestock', 'equine', 'exotic', 'poultry', 'aquatic']
const DISEASE_CATEGORIES = ['infectious', 'parasitic', 'metabolic', 'genetic', 'traumatic', 'neoplastic', 'other']
const SIGN_CATEGORIES = ['general', 'digestive', 'respiratory', 'cardiovascular', 'neurological', 'dermatological', 'musculoskeletal', 'urogenital', 'ophthalmic', 'other']
const UNIT_CATEGORIES = ['weight', 'volume', 'length', 'count', 'time', 'concentration']
const ALL_CATEGORIES = new Set([...SPECIES_CATEGORIES, ...DISEASE_CATEGORIES, ...SIGN_CATEGORIES, ...UNIT_CATEGORIES])

export default function ReferenceData() {
  const { t } = useTranslation()
  const [activeTab, setActiveTab] = useState('species')
  const [data, setData] = useState({})
  const [loading, setLoading] = useState({})
  const [showForm, setShowForm] = useState(false)
  const [editItem, setEditItem] = useState(null)
  const [toast, setToast] = useState(null)
  const token = getToken()

  // Species list for breed filter
  const [speciesList, setSpeciesList] = useState([])
  const [breedSpeciesFilter, setBreedSpeciesFilter] = useState('')

  useEffect(() => {
    loadTab(activeTab)
    if (activeTab === 'breeds') loadSpecies()
  }, [activeTab])

  const loadSpecies = async () => {
    const res = await api.get('/v1/reference/species', token)
    if (res.success) setSpeciesList(res.data || [])
  }

  const loadTab = async (tab) => {
    const tabDef = TABS.find(td => td.key === tab)
    if (!tabDef) return
    setLoading(prev => ({ ...prev, [tab]: true }))
    const res = await api.get(tabDef.endpoint, token)
    if (res.success) setData(prev => ({ ...prev, [tab]: res.data || [] }))
    setLoading(prev => ({ ...prev, [tab]: false }))
  }

  const [pendingDelete, setPendingDelete] = useState(null) // { tab, id }
  const [deleting, setDeleting] = useState(false)
  const [deleteError, setDeleteError] = useState(null)

  const handleDelete = (tab, id) => { setDeleteError(null); setPendingDelete({ tab, id }) }

  const confirmDelete = async () => {
    const { tab, id } = pendingDelete
    const tabDef = TABS.find(td => td.key === tab)
    setDeleting(true)
    setDeleteError(null)
    const res = await api.delete(`${tabDef.endpoint}/${id}`, token)
    setDeleting(false)
    if (!res.success) { setDeleteError(apiErrorMessage(res, t('settings.common.deleteFailed'))); return }
    setPendingDelete(null)
    setToast({ type: 'success', msg: t('settings.referenceData.deleted') })
    loadTab(tab)
  }

  const handleSave = async (tab, formData) => {
    const tabDef = TABS.find(td => td.key === tab)
    let res
    if (editItem) {
      res = await api.put(`${tabDef.endpoint}/${editItem.id}`, formData, token)
    } else {
      res = await api.post(tabDef.endpoint, formData, token)
    }
    if (res.success) {
      setToast({ type: 'success', msg: editItem ? t('settings.referenceData.updated') : t('settings.referenceData.added') })
      setShowForm(false)
      setEditItem(null)
      loadTab(tab)
    } else {
      setToast({ type: 'danger', msg: res.message || t('common.error') })
    }
  }

  const [currentPage, setCurrentPage] = useState(1)
  const [itemsPerPage, setItemsPerPage] = useState(10)

  // Reset page when tab changes
  useEffect(() => { setCurrentPage(1) }, [activeTab])

  const currentData = data[activeTab] || []
  const currentLoading = loading[activeTab]
  const activeTabDef = TABS.find(td => td.key === activeTab)

  // Client-side pagination
  const filteredData = activeTab === 'breeds' && breedSpeciesFilter
    ? currentData.filter(d => String(d.species_id) === breedSpeciesFilter)
    : currentData
  const totalItems = filteredData.length
  const totalPages = Math.ceil(totalItems / itemsPerPage)
  const paginatedData = filteredData.slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)

  return (
    <div>
      {toast && (
        <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`}
          style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
          {toast.msg}
          <button className="btn-close" onClick={() => setToast(null)} />
        </div>
      )}

      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.settings')}</span>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('settings.referenceData.title')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-database" />{t('settings.referenceData.title')}</h4>
        <button className="btn btn-rv-primary" onClick={() => { setShowForm(true); setEditItem(null); }}>
          <i className="fas fa-plus me-1" />{t('common.add')}
        </button>
      </div>

      <p className="text-muted mb-3" style={{ fontSize: '0.88rem' }}>
        <i className="fas fa-info-circle me-1" />
        {t('settings.referenceData.globalInfo')} <span className="badge bg-light text-dark">{t('settings.referenceData.system')}</span> {t('settings.referenceData.globalInfoEnd')}
        {' '}{t('settings.referenceData.customInfo')} <span className="badge-status trialing">{t('settings.referenceData.custom')}</span> {t('settings.referenceData.customInfoEnd')}
      </p>

      {/* Tabs */}
      <div className="rv-tabs">
        {TABS.map(tab => (
          <button key={tab.key}
            className={`rv-tab ${activeTab === tab.key ? 'active' : ''}`}
            onClick={() => { setActiveTab(tab.key); setShowForm(false); setEditItem(null); }}>
            <i className={tab.icon} />
            {t(`settings.referenceData.tabs.${tab.key}`)}
            <span className="tab-count">{(data[tab.key] || []).length}</span>
          </button>
        ))}
      </div>

      {/* Add/Edit Form (inline) */}
      {showForm && (
        <div className="card form-card mb-3">
          <div className="card-header">
            <i className="fas fa-edit me-2" />
            {editItem ? t('common.edit') : t('common.add')} — {t(`settings.referenceData.tabs.${activeTab}`)}
          </div>
          <div className="card-body">
            <RefForm
              tab={activeTab}
              item={editItem}
              speciesList={speciesList}
              onSave={(formData) => handleSave(activeTab, formData)}
              onCancel={() => { setShowForm(false); setEditItem(null); }}
            />
          </div>
        </div>
      )}

      {/* Data table */}
      <div className="card form-card">
        <div className="card-body p-0">
          {currentLoading ? (
            <div className="loading-container">
              <div className="spinner-border text-success" />
              <p>{t('common.loading')}</p>
            </div>
          ) : filteredData.length === 0 ? (
            <div className="empty-state">
              <i className={`${activeTabDef?.icon} empty-icon`} />
              <p>{t('common.noData')}</p>
              <button className="btn btn-rv-primary btn-sm" onClick={() => setShowForm(true)}>
                <i className="fas fa-plus me-1" />{t('common.add')}
              </button>
            </div>
          ) : (
            <RefTable
              tab={activeTab}
              data={paginatedData}
              speciesFilter={breedSpeciesFilter}
              onSpeciesFilterChange={(v) => { setBreedSpeciesFilter(v); setCurrentPage(1); }}
              speciesList={speciesList}
              onEdit={(item) => { setEditItem(item); setShowForm(true); }}
              onDelete={(id) => handleDelete(activeTab, id)}
            />
          )}
        </div>
        {totalItems > 0 && (
          <div className="card-footer">
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              totalItems={totalItems}
              itemsPerPage={itemsPerPage}
              onPageChange={setCurrentPage}
              onItemsPerPageChange={(v) => { setItemsPerPage(v); setCurrentPage(1); }}
              itemName={activeTabDef ? t(`settings.referenceData.tabs.${activeTab}`).toLowerCase() : t('settings.referenceData.items')}
            />
          </div>
        )}
      </div>
      <ConfirmModal
        show={!!pendingDelete}
        title={t('settings.referenceData.deleteTitle')}
        message={t('settings.referenceData.deleteMessage')}
        confirmLabel={t('common.delete')}
        busy={deleting}
        error={deleteError}
        onConfirm={confirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  )
}

// ── Dynamic form by tab type ──
function RefForm({ tab, item, speciesList, onSave, onCancel }) {
  const { t } = useTranslation()
  const [form, setForm] = useState(item || {})

  useEffect(() => { setForm(item || {}) }, [item])

  const handleChange = (e) => {
    const { name, value, type, checked } = e.target
    setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
  }

  const handleSubmit = (e) => {
    e.preventDefault()
    onSave(form)
  }

  const categoryOptions = (values) => values.map(v => <option key={v} value={v}>{t(`settings.referenceData.categories.${v}`)}</option>)

  const fields = {
    species: (
      <div className="row g-3">
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.codeRequired')}</label><input className="form-control" name="code" value={form.code || ''} onChange={handleChange} required /></div>
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.category')}</label>
          <select className="form-select" name="category" value={form.category || ''} onChange={handleChange}>
            {categoryOptions(SPECIES_CATEGORIES)}
          </select>
        </div>
      </div>
    ),
    breeds: (
      <div className="row g-3">
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.speciesRequired')}</label>
          <select className="form-select" name="species_id" value={form.species_id || ''} onChange={handleChange} required>
            <option value="">--</option>
            {speciesList.map(s => <option key={s.id} value={s.id}>{s.name || s.name_fr}</option>)}
          </select>
        </div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.codeRequired')}</label><input className="form-control" name="code" value={form.code || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
      </div>
    ),
    diseases: (
      <div className="row g-3">
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.codeRequired')}</label><input className="form-control" name="code" value={form.code || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.category')}</label>
          <select className="form-select" name="category" value={form.category || ''} onChange={handleChange}>
            {categoryOptions(DISEASE_CATEGORIES)}
          </select>
        </div>
        <div className="col-md-2 d-flex align-items-end">
          <div className="form-check"><input type="checkbox" className="form-check-input" name="is_notifiable" checked={!!form.is_notifiable} onChange={handleChange} /><label className="form-check-label">{t('settings.referenceData.notifiable')}</label></div>
        </div>
      </div>
    ),
    signs: (
      <div className="row g-3">
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.category')}</label>
          <select className="form-select" name="category" value={form.category || ''} onChange={handleChange}>
            {categoryOptions(SIGN_CATEGORIES)}
          </select>
        </div>
      </div>
    ),
    vaccines: (
      <div className="row g-3">
        <div className="col-md-5"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-5"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.protocol')}</label><input className="form-control" name="protocol" value={form.protocol || ''} onChange={handleChange} placeholder={t('settings.referenceData.protocolPlaceholder')} /></div>
      </div>
    ),
    diagnoses: (
      <div className="row g-3">
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.codeRequired')}</label><input className="form-control" name="code" value={form.code || ''} onChange={handleChange} required /></div>
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-4"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.category')}</label><input className="form-control" name="category" value={form.category || ''} onChange={handleChange} placeholder={t('settings.referenceData.categoryPlaceholder')} /></div>
      </div>
    ),
    units: (
      <div className="row g-3">
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.codeRequired')}</label><input className="form-control" name="code" value={form.code || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameFrRequired')}</label><input className="form-control" name="name_fr" value={form.name_fr || ''} onChange={handleChange} required /></div>
        <div className="col-md-3"><label className="form-label">{t('settings.referenceData.nameEn')}</label><input className="form-control" name="name_en" value={form.name_en || ''} onChange={handleChange} /></div>
        <div className="col-md-2"><label className="form-label">{t('settings.referenceData.category')}</label>
          <select className="form-select" name="category" value={form.category || ''} onChange={handleChange}>
            {categoryOptions(UNIT_CATEGORIES)}
          </select>
        </div>
      </div>
    ),
  }

  return (
    <form onSubmit={handleSubmit}>
      {fields[tab] || <p>{t('settings.referenceData.formUnavailable')}</p>}
      <div className="d-flex gap-2 mt-3">
        <button type="submit" className="btn btn-rv-primary btn-sm"><i className="fas fa-save me-1" />{t('common.save')}</button>
        <button type="button" className="btn btn-outline-secondary btn-sm" onClick={onCancel}>{t('common.cancel')}</button>
      </div>
    </form>
  )
}

// ── Dynamic table by tab type ──
function RefTable({ tab, data, speciesFilter, onSpeciesFilterChange, speciesList, onEdit, onDelete }) {
  const { t } = useTranslation()
  const categoryLabel = (category) => (ALL_CATEGORIES.has(category) ? t(`settings.referenceData.categories.${category}`) : category)

  // data is already filtered and paginated by parent
  const isGlobal = (item) => item.tenant_id === null || item.tenant_id === undefined

  const thCode = <th>{t('settings.referenceData.code')}</th>
  const thName = <th>{t('settings.referenceData.name')}</th>
  const thCategory = <th>{t('settings.referenceData.category')}</th>
  const thSource = <th>{t('settings.referenceData.source')}</th>
  const thActions = <th>{t('common.actions')}</th>

  return (
    <>
      {tab === 'breeds' && (
        <div className="p-2 border-bottom" style={{ background: '#f8fafb' }}>
          <select className="form-select form-select-sm" style={{ maxWidth: 250 }}
            value={speciesFilter} onChange={e => onSpeciesFilterChange(e.target.value)}>
            <option value="">{t('settings.referenceData.allSpecies')}</option>
            {speciesList.map(s => <option key={s.id} value={s.id}>{s.name || s.name_fr}</option>)}
          </select>
        </div>
      )}
      <div className="table-responsive">
        <table className="table table-hover mb-0">
          <thead className="table-light">
            <tr>
              {tab === 'species' && <>{thCode}{thName}{thCategory}{thSource}{thActions}</>}
              {tab === 'breeds' && <>{thCode}{thName}<th>{t('settings.referenceData.species')}</th>{thSource}{thActions}</>}
              {tab === 'diseases' && <>{thCode}{thName}{thCategory}<th>{t('settings.referenceData.notifiableShort')}</th>{thSource}{thActions}</>}
              {tab === 'signs' && <>{thName}{thCategory}{thSource}{thActions}</>}
              {tab === 'vaccines' && <>{thName}<th>{t('settings.referenceData.tabs.species')}</th>{thSource}{thActions}</>}
              {tab === 'diagnoses' && <>{thCode}{thName}{thCategory}{thSource}{thActions}</>}
              {tab === 'units' && <>{thCode}{thName}{thCategory}{thSource}{thActions}</>}
            </tr>
          </thead>
          <tbody>
            {data.map(item => (
              <tr key={item.id}>
                {/* Species */}
                {tab === 'species' && <>
                  <td><code>{item.code}</code></td>
                  <td><strong>{item.name || item.name_fr}</strong>{item.name && item.name !== item.name_fr && <small className="text-muted ms-1">({item.name_fr})</small>}</td>
                  <td><span className="badge bg-light text-dark">{categoryLabel(item.category)}</span></td>
                </>}
                {/* Breeds */}
                {tab === 'breeds' && <>
                  <td><code>{item.code}</code></td>
                  <td><strong>{item.name || item.name_fr}</strong>{item.name && item.name !== item.name_fr && <small className="text-muted ms-1">({item.name_fr})</small>}</td>
                  <td>{speciesList.find(s => s.id === item.species_id)?.name || '-'}</td>
                </>}
                {/* Diseases */}
                {tab === 'diseases' && <>
                  <td><code>{item.code}</code></td>
                  <td><strong>{item.name || item.name_fr}</strong></td>
                  <td><span className="badge bg-light text-dark">{categoryLabel(item.category)}</span></td>
                  <td>{item.is_notifiable ? <i className="fas fa-exclamation-triangle text-warning" title={t('settings.referenceData.notifiableTitle')} /> : '-'}</td>
                </>}
                {/* Signs */}
                {tab === 'signs' && <>
                  <td><strong>{item.name || item.name_fr}</strong>{item.name && item.name !== item.name_fr && <small className="text-muted ms-1">({item.name_fr})</small>}</td>
                  <td><span className="badge bg-light text-dark">{categoryLabel(item.category)}</span></td>
                </>}
                {/* Vaccines */}
                {tab === 'vaccines' && <>
                  <td><strong>{item.name || item.name_fr}</strong></td>
                  <td><small className="text-muted">{item.species_applicable ? (typeof item.species_applicable === 'string' ? JSON.parse(item.species_applicable) : item.species_applicable).join(', ') : t('settings.referenceData.allSpeciesShort')}</small></td>
                </>}
                {/* Diagnoses */}
                {tab === 'diagnoses' && <>
                  <td><code>{item.code}</code></td>
                  <td><strong>{item.name || item.name_fr}</strong></td>
                  <td><span className="badge bg-light text-dark">{categoryLabel(item.category) || '-'}</span></td>
                </>}
                {/* Units */}
                {tab === 'units' && <>
                  <td><code>{item.code}</code></td>
                  <td><strong>{item.name || item.name_fr}</strong></td>
                  <td><span className="badge bg-light text-dark">{categoryLabel(item.category)}</span></td>
                </>}

                {/* Source badge — same for all tabs */}
                <td>
                  {isGlobal(item)
                    ? <span className="badge bg-light text-dark"><i className="fas fa-globe me-1" />{t('settings.referenceData.system')}</span>
                    : <span className="badge-status trialing"><i className="fas fa-user me-1" />{t('settings.referenceData.custom')}</span>
                  }
                </td>

                {/* Actions — same for all tabs */}
                <td>
                  {!isGlobal(item) ? (
                    <div className="btn-group-actions">
                      <button className="btn btn-sm btn-outline-primary" onClick={() => onEdit(item)} title={t('common.edit')}>
                        <i className="fas fa-edit" />
                      </button>
                      <button className="btn btn-sm btn-outline-danger" onClick={() => onDelete(item.id)} title={t('common.delete')}>
                        <i className="fas fa-trash" />
                      </button>
                    </div>
                  ) : (
                    <span className="text-muted" style={{ fontSize: '0.75rem' }}><i className="fas fa-lock me-1" />{t('settings.referenceData.protected')}</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  )
}
