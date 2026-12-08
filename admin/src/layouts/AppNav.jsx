import { useState, useEffect } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { groupsFor, activeItem } from './navigation'

const gradient = (group) => ({ '--app-c1': group.colors[0], '--app-c2': group.colors[1] })

function AppIcon({ group, size = '' }) {
  return (
    <span className={`rv-app-icon ${size}`} style={gradient(group)}>
      <i className={group.icon} />
    </span>
  )
}

/** Banner + links of one app, shared by the desktop panel and the mobile launcher */
function AppPanel({ group, current, onClose, onBack }) {
  const { t } = useTranslation()
  return (
    <>
      <div className="rv-panel-banner" style={gradient(group)}>
        {onBack && (
          <button type="button" className="rv-panel-back" onClick={onBack} aria-label={t('dock.back')}>
            <i className="fas fa-chevron-left" />
          </button>
        )}
        <AppIcon group={group} size="lg" />
        <div className="rv-panel-title">
          <h2>{t(`dock.groups.${group.key}.label`)}</h2>
          <p>{t(`dock.groups.${group.key}.hint`)}</p>
        </div>
        <button type="button" className="rv-panel-close" onClick={onClose} aria-label={t('dock.close')}>
          <i className="fas fa-xmark" />
        </button>
      </div>
      <div className="rv-panel-links" style={gradient(group)}>
        {group.items.map(item => {
          const active = current?.item.to === item.to
          return (
            <Link key={item.to} to={item.to} onClick={onClose}
              className={`rv-panel-link ${active ? 'active' : ''}`} aria-current={active ? 'page' : undefined}>
              <span className="rv-panel-link-icon"><i className={item.icon} /></span>
              <span className="rv-panel-link-label">{t(item.title)}</span>
              <i className="fas fa-chevron-right rv-panel-link-arrow" />
            </Link>
          )
        })}
      </div>
    </>
  )
}

// Escape closes whichever menu is open
function useEscape(active, close) {
  useEffect(() => {
    if (!active) return
    const onKey = (e) => { if (e.key === 'Escape') close() }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [active, close])
}

/** Desktop: icon dock on the side, the chosen app's links in a floating panel next to it */
export function AppDock() {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const groups = groupsFor(user)
  const current = activeItem(pathname, groups)
  const [openKey, setOpenKey] = useState(null)
  const open = groups.find(g => g.key === openKey)
  const close = () => setOpenKey(null)

  useEffect(close, [pathname])
  useEscape(!!open, close)

  return (
    <>
      <nav className="rv-dock" aria-label={t('dock.apps')}>
        <Link to="/dashboard" className="rv-dock-brand" title="RecallVET">
          <i className="fas fa-paw" />
        </Link>
        <div className="rv-dock-apps">
          {groups.map(group => {
            const isCurrent = current?.group.key === group.key
            const isOpen = openKey === group.key
            return (
              <button key={group.key} type="button"
                className={`rv-dock-app ${isCurrent ? 'current' : ''} ${isOpen ? 'open' : ''}`}
                onClick={() => setOpenKey(isOpen ? null : group.key)}
                aria-expanded={isOpen} aria-controls="rv-app-panel">
                <AppIcon group={group} />
                <span className="rv-dock-label">{t(`dock.groups.${group.key}.label`)}</span>
              </button>
            )
          })}
        </div>
      </nav>

      {open && (
        <>
          <div className="rv-panel-backdrop" onClick={close} />
          <aside id="rv-app-panel" className="rv-panel" key={open.key} role="dialog" aria-label={t(`dock.groups.${open.key}.label`)}>
            <AppPanel group={open} current={current} onClose={close} />
          </aside>
        </>
      )}
    </>
  )
}

/** Mobile: full-screen grid of app icons; tapping one shows its links */
export function AppLauncher({ onClose }) {
  const { t } = useTranslation()
  const { user } = useAuth()
  const { pathname } = useLocation()
  const groups = groupsFor(user)
  const current = activeItem(pathname, groups)
  const [openKey, setOpenKey] = useState(null)
  const open = groups.find(g => g.key === openKey)

  useEscape(true, onClose)

  return (
    <div className="rv-launcher" role="dialog" aria-label={t('dock.apps')}>
      {open ? (
        <div className="rv-launcher-panel" key={open.key}>
          <AppPanel group={open} current={current} onClose={onClose} onBack={() => setOpenKey(null)} />
        </div>
      ) : (
        <>
          <div className="rv-launcher-head">
            <span className="rv-dock-brand"><i className="fas fa-paw" /></span>
            <strong>RecallVET</strong>
            <button type="button" className="rv-launcher-close" onClick={onClose} aria-label={t('dock.close')}>
              <i className="fas fa-xmark" />
            </button>
          </div>
          <div className="rv-launcher-grid">
            {groups.map(group => (
              <button key={group.key} type="button"
                className={`rv-launcher-app ${current?.group.key === group.key ? 'current' : ''}`}
                onClick={() => setOpenKey(group.key)}>
                <AppIcon group={group} size="xl" />
                <span>{t(`dock.groups.${group.key}.label`)}</span>
              </button>
            ))}
          </div>
        </>
      )}
    </div>
  )
}
