import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'

export default function Register() {
  const { t } = useTranslation()
  const [form, setForm] = useState({ email: '', password: '', confirm_password: '', first_name: '', last_name: '', phone: '', practice_name: '', practice_type: 'mixed', country_code: 'CM' })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { register } = useAuth()
  const navigate = useNavigate()

  const handleChange = (e) => setForm({ ...form, [e.target.name]: e.target.value })

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    if (form.password !== form.confirm_password) return setError(t('auth.passwordMismatch'))
    if (form.password.length < 8) return setError(t('auth.passwordTooShort'))
    setLoading(true)
    const res = await register(form)
    setLoading(false)
    if (res.success) {
      navigate('/dashboard')
    } else {
      setError(res.message || t('auth.registerFailed'))
    }
  }

  return (
    <>
      <h4 className="mb-3 text-center">{t('auth.register')}</h4>
      <p className="text-muted text-center small mb-3">{t('auth.trialInfo')}</p>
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
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="fas fa-rocket me-2" />}
          {t('auth.startTrial')}
        </button>
      </form>
      <div className="text-center mt-3">
        <small>{t('auth.hasAccount')} <Link to="/login" className="text-decoration-none fw-bold" style={{ color: 'var(--rv-primary)' }}>{t('auth.signIn')}</Link></small>
      </div>
    </>
  )
}
