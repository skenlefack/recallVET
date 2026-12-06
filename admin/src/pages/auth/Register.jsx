import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { readCheckout, postAuthPath } from '../../utils/checkout'
import { formatMoney } from '../../utils/format'

export default function Register() {
  const { t, i18n } = useTranslation()
  const [form, setForm] = useState({ email: '', password: '', confirm_password: '', first_name: '', last_name: '', phone: '', practice_name: '', practice_type: 'mixed', country_code: 'CM' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { register } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const [, setSearchParams] = useSearchParams()
  const checkout = readCheckout(location.search)
  const [plan, setPlan] = useState(null)

  useEffect(() => {
    if (!checkout) return
    api.get('/public/plans').then(res => {
      if (res.success) setPlan((res.data || []).find(p => p.code === checkout.plan) || null)
    })
  }, [checkout?.plan]) // eslint-disable-line react-hooks/exhaustive-deps

  // The cycle lives in the URL so the post-sign-up redirect carries it to the billing page
  const setCycle = (cycle) => setSearchParams({ plan: checkout.plan, cycle }, { replace: true })
  const price = plan && Number(checkout.cycle === 'yearly' ? plan.price_yearly : plan.price_monthly)

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password !== form.confirm_password) return setError(t('auth.passwordMismatch'))
    if (form.password.length < 8) return setError(t('auth.passwordTooShort'))
    setLoading(true)
    const res = await register(checkout ? { ...form, plan_code: checkout.plan, billing_cycle: checkout.cycle } : form)
    setLoading(false)
    if (res.success) {
      navigate(postAuthPath(location.search))
    } else {
      setError(res.message || t('auth.registerFailed'))
    }
  }

  return (
    <>
      <h4 className="mb-3 text-center">{t('auth.register')}</h4>
      {checkout && plan ? (
        <div className="border rounded p-3 mb-3" style={{ background: '#f4faf6', borderColor: '#cfe8d8' }}>
          <div className="small text-muted mb-1"><i className="fas fa-shopping-cart me-1" />{t('auth.checkout.title')}</div>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <strong>{(i18n.language?.startsWith('fr') ? plan.name_fr : plan.name_en) || plan.code}</strong>
            <div className="btn-group btn-group-sm" role="group" aria-label={t('auth.checkout.cycle')}>
              <button type="button" className={`btn ${checkout.cycle === 'monthly' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
                onClick={() => setCycle('monthly')}>{t('auth.checkout.monthly')}</button>
              <button type="button" className={`btn ${checkout.cycle === 'yearly' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
                onClick={() => setCycle('yearly')}>{t('auth.checkout.yearly')}</button>
            </div>
          </div>
          <div className="d-flex justify-content-between mt-2">
            <span>{t('auth.checkout.total')}</span>
            <strong>{price > 0 ? formatMoney(price, plan.currency, i18n.language) : '-'}</strong>
          </div>
          <div className="small text-muted mt-2">{t('auth.checkout.howItWorks')}</div>
        </div>
      ) : (
        <p className="text-muted text-center small mb-3">{t('auth.trialInfo')}</p>
      )}
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="row">
          <div className="col-6 mb-2">
            <input type="text" className="form-control form-control-sm" name="first_name" placeholder={`${t('auth.firstName')} *`} value={form.first_name} onChange={handleChange} required />
          </div>
          <div className="col-6 mb-2">
            <input type="text" className="form-control form-control-sm" name="last_name" placeholder={`${t('auth.lastName')} *`} value={form.last_name} onChange={handleChange} required />
          </div>
        </div>
        <div className="mb-2">
          <input type="email" className="form-control form-control-sm" name="email" placeholder={`${t('auth.email')} *`} value={form.email} onChange={handleChange} required />
        </div>
        <div className="mb-2">
          <input type="tel" className="form-control form-control-sm" name="phone" placeholder={t('auth.phone')} value={form.phone} onChange={handleChange} />
        </div>
        <div className="mb-2">
          <input type="text" className="form-control form-control-sm" name="practice_name" placeholder={t('auth.practiceNamePlaceholder')} value={form.practice_name} onChange={handleChange} />
        </div>
        <div className="mb-2">
          <select className="form-select form-select-sm" name="practice_type" value={form.practice_type} onChange={handleChange}>
            <option value="clinic">{t('auth.practiceTypes.clinic')}</option>
            <option value="pharmacy">{t('auth.practiceTypes.pharmacy')}</option>
            <option value="farm_practice">{t('auth.practiceTypes.farm_practice')}</option>
            <option value="mixed">{t('auth.practiceTypes.mixed')}</option>
          </select>
        </div>
        <div className="row mb-2">
          <div className="col-6">
            <input type="password" className="form-control form-control-sm" name="password" placeholder={`${t('auth.password')} *`} value={form.password} onChange={handleChange} required />
          </div>
          <div className="col-6">
            <input type="password" className="form-control form-control-sm" name="confirm_password" placeholder={`${t('auth.confirmShort')} *`} value={form.confirm_password} onChange={handleChange} required />
          </div>
        </div>
        <button type="submit" className="btn btn-rv-primary w-100 py-2 mt-2" disabled={loading}>
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : <i className={`fas ${checkout && plan ? 'fa-lock' : 'fa-rocket'} me-2`} />}
          {checkout && plan ? t('auth.checkout.submit') : t('auth.startTrial')}
        </button>
      </form>
      <div className="text-center mt-3">
        <small>{t('auth.hasAccount')} <Link to={`/login${location.search}`} className="text-decoration-none fw-bold" style={{ color: 'var(--rv-primary)' }}>{t('auth.signIn')}</Link></small>
      </div>
    </>
  )
}
