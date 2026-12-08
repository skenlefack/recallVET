import { Outlet, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { useMobile } from '../hooks/useMobile'
import { ContextSidebar, ContextChips, appColors } from './AppNav'
import { groupsFor, activeItem } from './navigation'
import Header from './Header'
import MobileBottomNav from './MobileBottomNav'

export default function MainLayout() {
  const { isAuthenticated, loading, user } = useAuth()
  const { isMobile } = useMobile()
  const { pathname } = useLocation()

  if (loading) return <div className="d-flex justify-content-center align-items-center vh-100"><div className="spinner-border text-success" /></div>
  if (!isAuthenticated) return <Navigate to="/login" replace />

  // The home screen shows every app; other pages show the links of the app they belong to
  const groups = groupsFor(user)
  const current = pathname === '/home' ? null : activeItem(pathname, groups)
  const group = current?.group

  return (
    <div className={`app-wrapper app-shell ${isMobile ? 'mobile' : ''} ${group ? 'has-context' : ''}`} style={appColors(group)}>
      <Header />
      {isMobile && group && <ContextChips group={group} current={current} />}
      <div className="app-body">
        {!isMobile && group && <ContextSidebar group={group} current={current} groups={groups} />}
        <main className="main-content">
          <div className={`content-body ${isMobile ? 'mobile-body' : ''}`}>
            <Outlet />
          </div>
        </main>
      </div>
      {isMobile && <MobileBottomNav />}
    </div>
  )
}
