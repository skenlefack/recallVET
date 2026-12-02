import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useSearchParams } from 'react-router-dom'
import { api } from '../../services/api'

export default function ResetPassword() {
  const { t } = useTranslation()
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token')

  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [success, setSuccess] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')

    if (password.length < 8) {
      setError(t('auth.passwordTooShort'))
      return
    }

    if (password !== confirmPassword) {
      setError(t('auth.passwordMismatch'))
      return
    }

    setLoading(true)
    const res = await api.post('/auth/reset-password', { token, password })
    setLoading(false)

    if (res.success) setSuccess(true)
    else setError(res.message || t('auth.resetFailed'))
  }

  if (!token) {
    return (
      <div className="text-center">
        <i className="fas fa-exclamation-triangle text-warning fs-1 mb-3"></i>
        <h5>{t('auth.invalidLink')}</h5>
        <p className="text-muted">{t('auth.invalidLinkText')}</p>
        <Link to="/forgot-password" className="btn btn-outline-success">{t('auth.requestNewLink')}</Link>
      </div>
    )
  }

  if (success) {
    return (
      <div className="text-center">
        <i className="fas fa-check-circle text-success fs-1 mb-3"></i>
        <h5>{t('auth.resetDone')}</h5>
        <p className="text-muted">{t('auth.resetDoneText')}</p>
        <Link to="/login" className="btn btn-outline-success">{t('auth.signIn')}</Link>
      </div>
    )
  }

  return (
    <>
      <h4 className="mb-3 text-center">{t('auth.newPassword')}</h4>
      <p className="text-muted text-center small mb-3">{t('auth.newPasswordHint')}</p>
      {error && <div className="alert alert-danger py-2">{error}</div>}
      <form onSubmit={handleSubmit}>
        <div className="mb-3">
          <input type="password" className="form-control" placeholder={t('auth.newPassword')} value={password} onChange={e => setPassword(e.target.value)} required autoFocus />
        </div>
        <div className="mb-3">
          <input type="password" className="form-control" placeholder={t('auth.confirmPassword')} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required />
        </div>
        <button type="submit" className="btn btn-rv-primary w-100 py-2" disabled={loading}>
          {loading ? <span className="spinner-border spinner-border-sm me-2" /> : null}
          {t('auth.resetSubmit')}
        </button>
      </form>
      <div className="text-center mt-3">
        <Link to="/login" className="text-decoration-none small">{t('auth.backToLogin')}</Link>
      </div>
    </>
  )
}
