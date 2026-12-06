import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { postAuthPath } from '../../utils/checkout'

export default function Login() {
  const { t } = useTranslation()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const { login } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    const res = await login(email, password)
    setLoading(false)
    if (res.success) {
      navigate(postAuthPath(location.search))
    } else {
      setError(res.message || t('auth.loginFailed'))
    }
  }

  return (
    <>
      <h4 className="mb-4 text-center">{t('auth.login')}</h4>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <label className="form-label">{t('auth.email')}</label>
          <input type="email" className="form-control" value={email} onChange={e => setEmail(e.target.value)} required autoFocus />
        </div>
        <div className="mb-3">
          <label className="form-label">{t('auth.password')}</label>
          <input type="password" className="form-control" value={password} onChange={e => setPassword(e.target.value)} required />
        </div>
        <div className="d-flex justify-content-between align-items-center mb-3">
          <Link to="/forgot-password" className="text-decoration-none small">{t('auth.forgotPassword')}</Link>
        </div>
        <button type="submit" className="btn btn-rv-primary w-100 py-2" disabled={loading}>
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="fas fa-sign-in-alt me-2" />}
          {t('auth.signIn')}
        </button>
      </form>
      <div className="text-center mt-3">
        <small>{t('auth.noAccount')} <Link to={`/register${location.search}`} className="text-decoration-none fw-bold" style={{ color: 'var(--rv-primary)' }}>{t('auth.signUp')}</Link></small>
      </div>
    </>
  )
}
