import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useLocation } from 'react-router-dom'
import { useAuth } from '../../context/AuthContext'
import { postAuthPath } from '../../utils/checkout'
import { AuthField, PasswordInput } from '../../components/auth/AuthFields'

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
      <div className="auth-heading">
        <h1>{t('auth.welcomeBack')}</h1>
        <p>{t('auth.loginSubtitle')}</p>
      </div>
      {error && <div className="alert alert-danger auth-alert"><i className="fas fa-exclamation-circle me-2" />{error}</div>}
      <form onSubmit={handleSubmit}>
        <AuthField icon="fa-envelope" label={t('auth.email')}>
          <input type="email" className="form-control" value={email} onChange={e => setEmail(e.target.value)}
            placeholder="nom@clinique.com" autoComplete="email" required autoFocus />
        </AuthField>
        <AuthField icon="fa-lock" label={
          <span className="d-flex justify-content-between w-100">
            {t('auth.password')}
            <Link to="/forgot-password" className="auth-link-small">{t('auth.forgotPassword')}</Link>
          </span>
        }>
          <PasswordInput value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
        </AuthField>
        <button type="submit" className="btn btn-rv-primary auth-submit" disabled={loading}>
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="fas fa-sign-in-alt me-2" />}
          {t('auth.signIn')}
        </button>
      </form>
      <div className="auth-switch">
        {t('auth.noAccount')} <Link to={`/register${location.search}`}>{t('auth.signUp')}</Link>
      </div>
    </>
  )
}
