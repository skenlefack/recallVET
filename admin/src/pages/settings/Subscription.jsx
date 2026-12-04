import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../../services/api'
import { openBillingPortal, cancelSubscription } from '../../services/billing'
import ConfirmModal from '../../components/ConfirmModal'
import Toast from '../../components/Toast'
import { formatMoney, formatDate, isUnlimited } from '../../utils/format'

const SUB_STATUSES = ['trialing', 'active', 'past_due', 'cancelled', 'expired']

export default function Subscription() {
  const { t, i18n } = useTranslation()
  const [sub, setSub] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState(null)
  const [message, setMessage] = useState(null)
  const [showCancel, setShowCancel] = useState(false)
  const [cancelError, setCancelError] = useState(null)

  useEffect(() => {
    loadSubscription()
  }, [])

  const loadSubscription = async () => {
    const res = await api.get('/account/subscription', getToken())
    if (res.success) setSub(res.data)
    setLoading(false)
  }

  const statusBadge = (status) => {
    const colors = { trialing: 'info', active: 'success', past_due: 'warning', cancelled: 'secondary', expired: 'danger' }
    return <span className={`badge bg-${colors[status] || 'secondary'}`}>{SUB_STATUSES.includes(status) ? t(`settings.common.subscriptionStatus.${status}`) : status}</span>
  }

  const handlePortal = async () => {
    setBusy('portal')
    setMessage(null)
    const r = await openBillingPortal()
    // On success the browser is redirected to Stripe
    if (r && !r.ok) {
      setBusy(null)
      setMessage({ type: r.notConfigured ? 'info' : 'danger', text: r.message })
    }
  }

  const handleCancel = async () => {
    setBusy('cancel')
    setCancelError(null)
    const r = await cancelSubscription()
    setBusy(null)
    if (!r.ok) { setCancelError(r.message); return }
    setShowCancel(false)
    setMessage({ type: 'success', text: t('settings.common.cancelDone'), toast: true })
    loadSubscription()
  }

  const cancelScheduled = sub && !!Number(sub.cancel_at_period_end)

  const isStarterOrTrial = sub && (sub.status === 'trialing' || sub.plan_code === 'starter' || sub.plan_code === 'free')

  if (loading) return <div className="text-center py-5"><div className="spinner-border text-success" /></div>

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/settings">{t('nav.settings')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.subscription')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-crown me-2" />{t('nav.subscription')}</h4>
      </div>

      {sub ? (
        <div className="row g-4">
          <div className="col-lg-6">
            <div className="card form-card">
              <div className="card-header"><i className="fas fa-box-open me-2"></i>{t('settings.common.currentPlan')}</div>
              <div className="card-body">
                <div className="text-center mb-4">
                  <span className="badge bg-primary px-4 py-2" style={{ fontSize: '1.25rem' }}>
                    {sub.plan_name_fr || sub.plan_code}
                  </span>
                  <div className="mt-2">{statusBadge(sub.status)}</div>
                </div>
                <table className="table table-sm">
                  <tbody>
                    <tr><td className="text-muted">{t('settings.subscription.billing')}</td><td>{sub.billing_cycle === 'yearly' ? t('settings.subscription.yearly') : t('settings.subscription.monthly')}</td></tr>
                    <tr><td className="text-muted">{t('settings.subscription.price')}</td><td>{sub.billing_cycle === 'yearly'
                      ? `${formatMoney(sub.price_yearly, sub.currency, i18n.language)}${t('settings.common.perYear')}`
                      : `${formatMoney(sub.price_monthly, sub.currency, i18n.language)}${t('settings.common.perMonth')}`}</td></tr>
                    {sub.status === 'trialing' && <tr><td className="text-muted">{t('settings.subscription.trialEnd')}</td><td>{formatDate(sub.trial_ends_at, i18n.language)}</td></tr>}
                    {sub.current_period_end && <tr><td className="text-muted">{t('settings.subscription.nextDueDate')}</td><td>{formatDate(sub.current_period_end, i18n.language)}</td></tr>}
                    <tr><td className="text-muted">{t('settings.subscription.maxUsers')}</td><td>{isUnlimited(sub.max_users) ? t('settings.subscription.unlimited') : sub.max_users}</td></tr>
                    <tr><td className="text-muted">{t('settings.subscription.maxAnimals')}</td><td>{isUnlimited(sub.max_animals) ? t('settings.subscription.unlimited') : sub.max_animals}</td></tr>
                  </tbody>
                </table>
                {cancelScheduled && (
                  <div className="alert alert-warning py-2">
                    <i className="fas fa-hourglass-end me-2" />{t('settings.subscription.cancelScheduled')}
                  </div>
                )}
                {message && !message.toast && (
                  <div className={`alert alert-${message.type} py-2`}>{message.text}</div>
                )}
                <div className="d-flex justify-content-center gap-2 flex-wrap mt-3">
                  {isStarterOrTrial ? (
                    <Link to="/settings/billing" className="btn btn-rv-primary">
                      <i className="fas fa-arrow-up me-2"></i>{t('settings.subscription.upgrade')}
                    </Link>
                  ) : (
                    <Link to="/settings/billing" className="btn btn-outline-primary">
                      <i className="fas fa-exchange-alt me-2"></i>{t('settings.subscription.changePlan')}
                    </Link>
                  )}
                  {sub.status === 'active' && (
                    <button className="btn btn-outline-secondary" onClick={handlePortal} disabled={!!busy}>
                      {busy === 'portal' ? <span className="spinner-border spinner-border-sm me-2" /> : <i className="fas fa-credit-card me-2"></i>}
                      {t('settings.subscription.managePayment')}
                    </button>
                  )}
                  {sub.status === 'active' && !cancelScheduled && (
                    <button className="btn btn-outline-danger" onClick={() => { setCancelError(null); setShowCancel(true) }} disabled={!!busy}>
                      <i className="fas fa-ban me-2"></i>{t('settings.subscription.cancel')}
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          <div className="col-lg-6">
            <div className="card form-card">
              <div className="card-header"><i className="fas fa-list-check me-2"></i>{t('settings.subscription.includedFeatures')}</div>
              <div className="card-body">
                {sub.features && (() => {
                  const f = typeof sub.features === 'string' ? JSON.parse(sub.features) : sub.features
                  return Object.entries(f).map(([k, v]) => (
                    <div key={k} className="d-flex justify-content-between py-1 border-bottom">
                      <span>{k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())}</span>
                      {v ? <i className="fas fa-check-circle text-success"></i> : <i className="fas fa-times-circle text-danger"></i>}
                    </div>
                  ))
                })()}
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="card form-card">
          <div className="card-body text-center py-5">
            <i className="fas fa-box-open fa-3x text-muted mb-3"></i>
            <h5 className="text-muted mb-3">{t('settings.subscription.noSubscription')}</h5>
            <p className="text-muted mb-4">{t('settings.subscription.noSubscriptionText')}</p>
            <Link to="/settings/billing" className="btn btn-rv-primary btn-lg">
              <i className="fas fa-crown me-2"></i>{t('settings.subscription.choosePlan')}
            </Link>
          </div>
        </div>
      )}
      <ConfirmModal
        show={showCancel}
        title={t('settings.common.cancelTitle')}
        message={t('settings.subscription.cancelMessage')}
        confirmLabel={t('settings.common.confirmCancel')}
        busy={busy === 'cancel'}
        error={cancelError}
        onConfirm={handleCancel}
        onCancel={() => setShowCancel(false)}
      />
      {message?.toast && <Toast type={message.type} message={message.text} onClose={() => setMessage(null)} />}
    </div>
  )
}
