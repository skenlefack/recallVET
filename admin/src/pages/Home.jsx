import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { useAuth } from '../context/AuthContext'
import { useTenant } from '../context/TenantContext'
import { groupsFor } from '../layouts/navigation'
import { AppIcon, appColors } from '../layouts/AppNav'

// Home screen: every page of the application as an app icon, one block per feature
export default function Home() {
  const { t, i18n } = useTranslation()
  const { user } = useAuth()
  const { tenant } = useTenant()
  const groups = groupsFor(user)
  const hour = new Date().getHours()
  const greeting = hour < 12 ? 'morning' : hour < 18 ? 'afternoon' : 'evening'
  const today = new Date().toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })

  return (
    <div className="rv-home">
      <div className="rv-home-hero">
        <div>
          <div className="rv-home-date">{today}</div>
          <h1>{t(`home.greeting.${greeting}`, { name: user?.first_name || '' })}</h1>
          <p>{tenant?.name ? t('home.subtitleTenant', { name: tenant.name }) : t('home.subtitle')}</p>
        </div>
      </div>

      <div className="rv-home-groups">
        {groups.map((group, gi) => (
          <section key={group.key} className="rv-home-group" style={{ ...appColors(group), animationDelay: `${gi * 0.04}s` }}>
            <header className="rv-home-group-head">
              <AppIcon group={group} size="sm" />
              <div>
                <h2>{t(`dock.groups.${group.key}.label`)}</h2>
                <p>{t(`dock.groups.${group.key}.hint`)}</p>
              </div>
            </header>
            <div className="rv-home-apps">
              {group.items.map(item => (
                <Link key={item.to} to={item.to} className="rv-home-app">
                  <AppIcon group={group} icon={item.icon} size="xl" />
                  <span>{t(item.title)}</span>
                </Link>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  )
}
