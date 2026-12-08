import { Outlet, Navigate } from 'react-router-dom'
import { useState } from 'react'
import { useAuth } from '../context/AuthContext'
import { useMobile } from '../hooks/useMobile'
import { AppDock, AppLauncher } from './AppNav'
import Header from './Header'
import MobileBottomNav from './MobileBottomNav'

export default function MainLayout() {
  const { isAuthenticated, loading } = useAuth()
  const { isMobile } = useMobile()
  const [launcherOpen, setLauncherOpen] = useState(false)

  if (loading) return <div className="d-flex justify-content-center align-items-center vh-100"><div className="spinner-border text-success" /></div>
  if (!isAuthenticated) return <Navigate to="/login" replace />

  return (
    <div className={`app-wrapper ${isMobile ? 'mobile' : 'with-dock'}`}>
      {!isMobile && <AppDock />}
      {isMobile && launcherOpen && <AppLauncher onClose={() => setLauncherOpen(false)} />}

      <div className="main-content">
        <Header onOpenApps={isMobile ? () => setLauncherOpen(true) : null} />
        <div className={`content-body ${isMobile ? 'mobile-body' : ''}`}>
          <Outlet />
        </div>
      </div>

      {isMobile && <MobileBottomNav />}
    </div>
  )
}
