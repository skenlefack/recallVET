import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { postAuthPath } from '../utils/checkout'

export default function AuthLayout() {
  const { t } = useTranslation()
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()

  if (loading) return <div className="d-flex justify-content-center align-items-center vh-100"><div className="spinner-border text-success" /></div>
  if (isAuthenticated) return <Navigate to={postAuthPath(location.search)} replace />

  return (
    <div className="auth-page d-flex min-vh-100">
      {/* Left branded panel */}
      <div className="auth-brand-panel d-none d-lg-flex">
        <div className="auth-brand-content">
          <div className="auth-brand-logo">
            <i className="fas fa-paw" />
            <span>RecallVET</span>
          </div>
          <h2>{t('auth.brand.headline')}</h2>
          <p>{t('auth.brand.text')}</p>
          <div className="auth-brand-features">
            <div className="auth-feature"><i className="fas fa-check-circle" /> {t('auth.brand.f1')}</div>
            <div className="auth-feature"><i className="fas fa-check-circle" /> {t('auth.brand.f2')}</div>
            <div className="auth-feature"><i className="fas fa-check-circle" /> {t('auth.brand.f3')}</div>
            <div className="auth-feature"><i className="fas fa-check-circle" /> {t('auth.brand.f4')}</div>
          </div>
        </div>
      </div>

      {/* Right form panel */}
      <div className="auth-form-panel d-flex align-items-center justify-content-center flex-grow-1">
        <div className="auth-form-container">
          <Outlet />
        </div>
      </div>
    </div>
  )
}
