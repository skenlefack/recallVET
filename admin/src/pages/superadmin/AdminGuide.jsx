import { Link, Navigate } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../../context/AuthContext'
// Self-contained page (own styles and fonts): shown in an iframe so its CSS stays isolated from the app's
import guideHtml from './guide-admin.html?raw'

export default function AdminGuide() {
  const { t } = useTranslation()
  const { user } = useAuth()
  if (user && user.role !== 'superadmin') return <Navigate to="/dashboard" replace />

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('admin.superAdmin')}</span>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.adminGuide')}</span>
      </div>
      <iframe
        title={t('nav.adminGuide')}
        srcDoc={guideHtml}
        style={{ width: '100%', height: 'calc(100vh - 150px)', border: '1px solid #dbe3dd', borderRadius: 12, background: '#fff' }}
      />
    </div>
  )
}
