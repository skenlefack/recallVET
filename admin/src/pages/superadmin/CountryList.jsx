import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { api, getToken } from '../../services/api'
import { useTranslation } from 'react-i18next'

const LANGUAGES = ['fr', 'en', 'pt', 'es', 'ar', 'sw']
const EDITABLE = ['name_fr', 'name_en', 'currency', 'tax_label', 'default_tax_rate', 'phone_prefix', 'timezone',
  'default_language', 'tax_id_label', 'business_register_label', 'mobile_money_operators', 'is_active']

// Settings of each country: currency, VAT, phone prefix, legal numbers... taken by the clinics of that country
export default function CountryList() {
  const { t, i18n } = useTranslation()
  const [countries, setCountries] = useState([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [onlyMissingRate, setOnlyMissingRate] = useState(false)
  const [editing, setEditing] = useState(null)
  const [saving, setSaving] = useState(false)
  const [toast, setToast] = useState(null)

  useEffect(() => { load() }, [])

  const load = async () => {
    setLoading(true)
    const res = await api.get('/admin/countries', getToken())
    if (res.success) setCountries(res.data || [])
    setLoading(false)
  }

  const name = (c) => (i18n.language === 'fr' ? c.name_fr : c.name_en)
  const term = search.trim().toLowerCase()
  const shown = countries.filter(c =>
    (!term || [c.code, c.name_fr, c.name_en, c.currency].some(v => (v || '').toLowerCase().includes(term))) &&
    (!onlyMissingRate || c.default_tax_rate === null))

  const open = (c) => setEditing(Object.fromEntries(['code', ...EDITABLE].map(k => [k, c[k] ?? ''])))
  const change = (e) => {
    const { name: field, value, type, checked } = e.target
    setEditing(prev => ({ ...prev, [field]: type === 'checkbox' ? checked : value }))
  }

  const save = async (e) => {
    e.preventDefault()
    setSaving(true)
    const rate = String(editing.default_tax_rate).trim().replace(',', '.')
    const payload = Object.fromEntries(EDITABLE.map(k => [k, editing[k]]))
    payload.default_tax_rate = rate === '' ? null : parseFloat(rate)
    payload.is_active = !!editing.is_active
    const res = await api.put(`/admin/countries/${editing.code}`, payload, getToken())
    setSaving(false)
    if (res.success) {
      setToast({ type: 'success', message: t('admin.countries.saved') })
      setEditing(null)
      load()
    } else {
      setToast({ type: 'danger', message: res.message || t('common.saveError') })
    }
  }

  const field = (key, label, props = {}) => (
    <div className={props.col || 'col-md-6'}>
      <label className="form-label">{label}</label>
      <input className="form-control" name={key} value={editing[key]} onChange={change} {...props.input} />
      {props.hint && <div className="form-text">{props.hint}</div>}
    </div>
  )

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
        <Link to="/superadmin/dashboard">{t('nav.platform')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('admin.countries.title')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-earth-africa" />{t('admin.countries.title')} <span className="badge bg-light text-dark ms-2" style={{ fontSize: '0.75rem' }}>{countries.length}</span></h4>
      </div>
      <p className="text-muted small">{t('admin.countries.subtitle')}</p>

      <div className="card mb-3">
        <div className="card-body row g-2 align-items-center">
          <div className="col-md-6">
            <input type="search" className="form-control" value={search} onChange={e => setSearch(e.target.value)}
              placeholder={t('admin.countries.searchPlaceholder')} />
          </div>
          <div className="col-md-6">
            <div className="form-check">
              <input type="checkbox" className="form-check-input" id="missingRate" checked={onlyMissingRate}
                onChange={e => setOnlyMissingRate(e.target.checked)} />
              <label className="form-check-label" htmlFor="missingRate">{t('admin.countries.onlyMissingRate')}</label>
            </div>
          </div>
        </div>
      </div>

      <div className="card">
        <div className="card-body p-0">
          {loading ? (
            <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
          ) : (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{t('admin.countries.country')}</th>
                    <th>{t('admin.countries.currency')}</th>
                    <th className="text-end">{t('admin.countries.vat')}</th>
                    <th>{t('admin.countries.phonePrefix')}</th>
                    <th>{t('admin.countries.legalNumbers')}</th>
                    <th className="text-end">{t('admin.countries.clinics')}</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map(c => (
                    <tr key={c.code} className={c.is_active ? '' : 'text-muted'}>
                      <td>
                        <strong>{name(c)}</strong> <span className="text-muted small">{c.code}</span>
                        {!c.is_active && <span className="badge bg-secondary ms-2">{t('admin.countries.inactive')}</span>}
                      </td>
                      <td>{c.currency}</td>
                      <td className="text-end">
                        {c.default_tax_rate === null
                          ? <span className="badge bg-warning text-dark">{t('admin.countries.rateMissing')}</span>
                          : `${c.tax_label} ${Number(c.default_tax_rate).toLocaleString(i18n.language)} %`}
                      </td>
                      <td>{c.phone_prefix}</td>
                      <td className="small">{[c.tax_id_label, c.business_register_label].filter(Boolean).join(' · ') || '-'}</td>
                      <td className="text-end">{c.tenant_count}</td>
                      <td>
                        <button className="btn btn-sm btn-outline-primary" title={t('common.edit')} onClick={() => open(c)}>
                          <i className="fas fa-edit"></i>
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {editing && (
        <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
          <div className="modal-dialog modal-lg">
            <div className="modal-content">
              <form onSubmit={save}>
                <div className="modal-header">
                  <h5 className="modal-title">{t('admin.countries.editTitle', { name: editing.name_fr, code: editing.code })}</h5>
                  <button type="button" className="btn-close" onClick={() => setEditing(null)}></button>
                </div>
                <div className="modal-body row g-3">
                  {field('name_fr', t('admin.countries.nameFr'), { input: { required: true } })}
                  {field('name_en', t('admin.countries.nameEn'), { input: { required: true } })}
                  {field('currency', t('admin.countries.currency'), { col: 'col-md-3', input: { required: true, maxLength: 3, pattern: '[A-Za-z]{3}' } })}
                  {field('tax_label', t('admin.countries.taxLabel'), { col: 'col-md-3', input: { required: true, maxLength: 20 } })}
                  {field('default_tax_rate', t('admin.countries.vat'), {
                    col: 'col-md-3', hint: t('admin.countries.rateHint'),
                    input: { type: 'number', min: 0, max: 100, step: 'any', inputMode: 'decimal' }
                  })}
                  {field('phone_prefix', t('admin.countries.phonePrefix'), { col: 'col-md-3', input: { required: true, pattern: '\\+\\d{1,4}' } })}
                  {field('timezone', t('admin.countries.timezone'), { input: { required: true } })}
                  <div className="col-md-6">
                    <label className="form-label">{t('admin.countries.language')}</label>
                    <select className="form-select" name="default_language" value={editing.default_language} onChange={change}>
                      {LANGUAGES.map(l => <option key={l} value={l}>{l}</option>)}
                    </select>
                  </div>
                  {field('tax_id_label', t('admin.countries.taxIdLabel'), { hint: t('admin.countries.taxIdHint') })}
                  {field('business_register_label', t('admin.countries.businessRegisterLabel'), { hint: t('admin.countries.businessRegisterHint') })}
                  {field('mobile_money_operators', t('admin.countries.mobileMoney'), { col: 'col-12' })}
                  <div className="col-12 form-check ms-2">
                    <input type="checkbox" className="form-check-input" id="countryActive" name="is_active" checked={!!editing.is_active} onChange={change} />
                    <label className="form-check-label" htmlFor="countryActive">{t('admin.countries.active')}</label>
                  </div>
                </div>
                <div className="modal-footer">
                  <button type="button" className="btn btn-outline-secondary" onClick={() => setEditing(null)}>{t('common.cancel')}</button>
                  <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                    {saving ? <span className="spinner-border spinner-border-sm"></span> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                  </button>
                </div>
              </form>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
