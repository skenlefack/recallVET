import { useState, useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useLocation, useSearchParams } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { api } from '../../services/api'
import { readCheckout, postAuthPath } from '../../utils/checkout'
import { formatMoney } from '../../utils/format'
import { AuthField, PasswordInput, PasswordStrength } from '../../components/auth/AuthFields'

const PRACTICE_TYPES = [
  { value: 'clinic', icon: 'fa-clinic-medical' },
  { value: 'pharmacy', icon: 'fa-prescription-bottle-alt' },
  { value: 'farm_practice', icon: 'fa-tractor' },
  { value: 'mixed', icon: 'fa-layer-group' }
]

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
  const mismatch = form.confirm_password && form.password !== form.confirm_password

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
      <div className="auth-heading">
        <h1>{t('auth.register')}</h1>
        <p>{t('auth.registerSubtitle')}</p>
      </div>
      {checkout && plan ? (
        <div className="auth-checkout">
          <div className="auth-checkout-title"><i className="fas fa-shopping-cart me-1" />{t('auth.checkout.title')}</div>
          <div className="d-flex justify-content-between align-items-center flex-wrap gap-2">
            <strong>{(i18n.language?.startsWith('fr') ? plan.name_fr : plan.name_en) || plan.code}</strong>
            <div className="auth-cycle" role="group" aria-label={t('auth.checkout.cycle')}>
              <button type="button" className={checkout.cycle === 'monthly' ? 'active' : ''}
                onClick={() => setCycle('monthly')}>{t('auth.checkout.monthly')}</button>
              <button type="button" className={checkout.cycle === 'yearly' ? 'active' : ''}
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
        <div className="auth-trial-badge"><i className="fas fa-gift me-2" />{t('auth.trialInfo')}</div>
      )}
      {error && <div className="alert alert-danger auth-alert"><i className="fas fa-exclamation-circle me-2" />{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="auth-section-title"><span>1</span>{t('auth.sectionYou')}</div>
        <div className="row g-2">
          <div className="col-sm-6">
            <AuthField icon="fa-user" label={t('auth.firstName')} required>
              <input type="text" className="form-control" name="first_name" value={form.first_name} onChange={handleChange} autoComplete="given-name" required autoFocus />
            </AuthField>
          </div>
          <div className="col-sm-6">
            <AuthField icon="fa-user" label={t('auth.lastName')} required>
              <input type="text" className="form-control" name="last_name" value={form.last_name} onChange={handleChange} autoComplete="family-name" required />
            </AuthField>
          </div>
        </div>
        <AuthField icon="fa-envelope" label={t('auth.email')} required>
          <input type="email" className="form-control" name="email" value={form.email} onChange={handleChange} placeholder="nom@clinique.com" autoComplete="email" required />
        </AuthField>
        <AuthField icon="fa-phone" label={t('auth.phone')}>
          <input type="tel" className="form-control" name="phone" value={form.phone} onChange={handleChange} placeholder="6 90 12 34 56" autoComplete="tel" />
        </AuthField>

        <div className="auth-section-title"><span>2</span>{t('auth.sectionPractice')}</div>
        <AuthField icon="fa-hospital" label={t('auth.practiceName')}>
          <input type="text" className="form-control" name="practice_name" value={form.practice_name} onChange={handleChange} placeholder={t('auth.practiceNamePlaceholder')} autoComplete="organization" />
        </AuthField>
        <div className="auth-field">
          <label className="auth-label">{t('auth.practiceType')}</label>
          <div className="auth-type-grid" role="radiogroup" aria-label={t('auth.practiceType')}>
            {PRACTICE_TYPES.map(pt => (
              <button key={pt.value} type="button" role="radio" aria-checked={form.practice_type === pt.value}
                className={`auth-type-card ${form.practice_type === pt.value ? 'active' : ''}`}
                onClick={() => setForm({ ...form, practice_type: pt.value })}>
                <i className={`fas ${pt.icon}`} />
                <span>{t(`auth.practiceTypes.${pt.value}`)}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="auth-section-title"><span>3</span>{t('auth.sectionSecurity')}</div>
        <AuthField icon="fa-lock" label={t('auth.password')} required hint={<PasswordStrength password={form.password} />}>
          <PasswordInput name="password" value={form.password} onChange={handleChange} autoComplete="new-password" required />
        </AuthField>
        <AuthField icon="fa-lock" label={t('auth.confirmPassword')} required
          hint={mismatch && <small className="text-danger"><i className="fas fa-times-circle me-1" />{t('auth.passwordMismatch')}</small>}>
          <PasswordInput name="confirm_password" value={form.confirm_password} onChange={handleChange} autoComplete="new-password" required />
        </AuthField>

        <button type="submit" className="btn btn-rv-primary auth-submit" disabled={loading}>
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : <i className={`fas ${checkout && plan ? 'fa-lock' : 'fa-rocket'} me-2`} />}
          {checkout && plan ? t('auth.checkout.submit') : t('auth.startTrial')}
        </button>
      </form>
      <div className="auth-switch">
        {t('auth.hasAccount')} <Link to={`/login${location.search}`}>{t('auth.signIn')}</Link>
      </div>
    </>
  )
}
