import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { postAuthPath } from '../utils/checkout'

const LANGUAGES = [
  { code: 'fr', label: 'Français' },
  { code: 'en', label: 'English' },
  { code: 'pt', label: 'Português' },
  { code: 'ar', label: 'العربية' },
  { code: 'es', label: 'Español' },
  { code: 'sw', label: 'Kiswahili' }
]

const FEATURES = [
  { icon: 'fa-stethoscope', key: 'f1' },
  { icon: 'fa-pills', key: 'f2' },
  { icon: 'fa-cow', key: 'f3' },
  { icon: 'fa-file-invoice-dollar', key: 'f4' }
]

export default function AuthLayout() {
  const { t, i18n } = useTranslation()
  const { isAuthenticated, loading } = useAuth()
  const location = useLocation()
  const currentLang = (i18n.resolvedLanguage || i18n.language || 'fr').slice(0, 2)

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
            {FEATURES.map(f => (
              <div key={f.key} className="auth-feature">
                <span className="auth-feature-icon"><i className={`fas ${f.icon}`} /></span>
                {t(`auth.brand.${f.key}`)}
              </div>
            ))}
          </div>

          {/* What a client receives: the reminder is the heart of the product */}
          <div className="auth-preview" aria-hidden="true">
            <div className="auth-preview-head">
              <span className="auth-preview-avatar"><i className="fas fa-envelope" /></span>
              <div>
                <strong>{t('auth.brand.previewTitle')}</strong>
                <small>{t('auth.brand.previewFrom')}</small>
              </div>
            </div>
            <p>{t('auth.brand.previewText')}</p>
            <span className="auth-preview-btn"><i className="fas fa-check me-1" />{t('auth.brand.previewButton')}</span>
          </div>
        </div>
        <div className="auth-brand-footer">© {new Date().getFullYear()} RecallVET</div>
      </div>

      {/* Right form panel */}
      <div className="auth-form-panel d-flex flex-column flex-grow-1">
        <div className="auth-topbar">
          <div className="auth-mobile-logo d-lg-none">
            <i className="fas fa-paw" /><span>RecallVET</span>
          </div>
          <div className="auth-lang ms-auto">
            <i className="fas fa-globe" />
            <select value={currentLang} onChange={e => i18n.changeLanguage(e.target.value)} aria-label={t('header.language')}>
              {LANGUAGES.map(l => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </div>
        </div>
        <div className="d-flex align-items-center justify-content-center flex-grow-1 py-4">
          <div className="auth-form-container">
            <Outlet />
          </div>
        </div>
        <div className="auth-form-footer">
          <i className="fas fa-lock me-1" />{t('auth.secureNote')}
        </div>
      </div>
    </div>
  )
}
