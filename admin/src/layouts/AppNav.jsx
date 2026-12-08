import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'

export const appColors = (group) => group ? { '--app-c1': group.colors[0], '--app-c2': group.colors[1] } : undefined

// iOS / Android style app icon in the group's colors
export function AppIcon({ group, icon, size = '' }) {
  return (
    <span className={`rv-app-icon ${size}`} style={appColors(group)}>
      <i className={icon || group.icon} />
    </span>
  )
}

/** Desktop: links of the app the current page belongs to, plus a way back to every app */
export function ContextSidebar({ group, current, groups }) {
  const { t } = useTranslation()
  const others = groups.filter(g => g.key !== group.key)
  return (
    <aside className="rv-context" style={appColors(group)} aria-label={t(`dock.groups.${group.key}.label`)}>
      <Link to="/home" className="rv-context-home">
        <span className="rv-context-home-icon"><i className="fas fa-grip" /></span>
        {t('dock.allApps')}
      </Link>

      <div className="rv-context-banner">
        <AppIcon group={group} size="lg" />
        <div>
          <h2>{t(`dock.groups.${group.key}.label`)}</h2>
          <p>{t(`dock.groups.${group.key}.hint`)}</p>
        </div>
      </div>

      <nav className="rv-context-links">
        {group.items.map(item => {
          const active = current?.item.to === item.to
          return (
            <Link key={item.to} to={item.to} className={`rv-context-link ${active ? 'active' : ''}`}
              aria-current={active ? 'page' : undefined}>
              <span className="rv-context-link-icon"><i className={item.icon} /></span>
              <span className="rv-context-link-label">{t(item.title)}</span>
            </Link>
          )
        })}
      </nav>

      <div className="rv-context-others">
        <div className="rv-context-others-title">{t('dock.otherApps')}</div>
        <div className="rv-context-others-grid">
          {others.map(g => (
            <Link key={g.key} to={g.items[0].to} className="rv-context-other" title={t(`dock.groups.${g.key}.label`)}>
              <AppIcon group={g} size="sm" />
            </Link>
          ))}
        </div>
      </div>
    </aside>
  )
}

/** Mobile: the current app's links as a scrollable strip under the header */
export function ContextChips({ group, current }) {
  const { t } = useTranslation()
  return (
    <nav className="rv-context-chips" style={appColors(group)}>
      <Link to="/home" className="rv-chip rv-chip-home" aria-label={t('dock.allApps')}><i className="fas fa-grip" /></Link>
      {group.items.map(item => (
        <Link key={item.to} to={item.to} className={`rv-chip ${current?.item.to === item.to ? 'active' : ''}`}>
          <i className={item.icon} />{t(item.title)}
        </Link>
      ))}
    </nav>
  )
}
