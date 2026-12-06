import { useState, useEffect } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../../services/api'
import { cancelSubscription, getPaymentMethods } from '../../services/billing'
import SubscriptionPayment from '../../components/SubscriptionPayment'
import ConfirmModal from '../../components/ConfirmModal'
import Toast from '../../components/Toast'
import { formatMoney, isUnlimited } from '../../utils/format'

const SUB_STATUSES = ['trialing', 'active', 'past_due', 'cancelled', 'expired']

export default function Billing() {
  const { t, i18n } = useTranslation()
  const [currentSub, setCurrentSub] = useState(null)
  const [plans, setPlans] = useState([])
  const [invoices, setInvoices] = useState([])
  const [loading, setLoading] = useState(true)
  const [billingCycle, setBillingCycle] = useState('monthly')
  const [busy, setBusy] = useState(null) // 'cancel'
  const [methods, setMethods] = useState([])
  const [paying, setPaying] = useState(null) // plan being paid
  const [toast, setToast] = useState(null)
  const [notice, setNotice] = useState(null) // persistent alert (card payment return / not configured)
  const [showCancel, setShowCancel] = useState(false)
  const [cancelError, setCancelError] = useState(null)
  const [searchParams, setSearchParams] = useSearchParams()

  useEffect(() => { loadAll() }, [])

  // The card payment page sends the payer back here with ?payment=<reference>
  useEffect(() => {
    if (searchParams.get('payment') || searchParams.get('success')) {
      setNotice({ type: 'success', text: t('settings.billing.paymentConfirmed') })
      // The aggregator notification may land just after the redirect: reload once more shortly
      const timer = setTimeout(loadAll, 4000)
      setSearchParams({}, { replace: true })
      return () => clearTimeout(timer)
    }
    if (searchParams.get('canceled') || searchParams.get('cancelled')) {
      setNotice({ type: 'warning', text: t('settings.billing.paymentCancelled') })
      setSearchParams({}, { replace: true })
    }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  // Plan picked on the public pricing page (sent here after sign-up / login): open its payment directly
  useEffect(() => {
    if (loading) return
    const code = searchParams.get('plan')
    if (!code) return
    const plan = plans.find(p => p.code === code)
    setSearchParams({}, { replace: true })
    if (!plan) return
    setBillingCycle(searchParams.get('cycle') === 'yearly' ? 'yearly' : 'monthly')
    if (!methods.length) {
      setNotice({ type: 'warning', text: t('settings.billing.checkoutUnavailable', { plan: plan.name_fr || plan.code }) })
      return
    }
    choosePlan(plan)
  }, [loading]) // eslint-disable-line react-hooks/exhaustive-deps

  const choosePlan = (plan) => {
    if (!methods.length) { setNotice({ type: 'info', text: t('settings.billing.payUnavailable') }); return }
    setPaying(plan)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  const handleCancel = async () => {
    setBusy('cancel')
    setCancelError(null)
    const r = await cancelSubscription()
    setBusy(null)
    if (!r.ok) {
      setCancelError(r.message)
      return
    }
    setShowCancel(false)
    setToast({ type: 'success', message: t('settings.common.cancelDone') })
    loadAll()
  }

  const isPaidActive = currentSub && ['active', 'past_due'].includes(currentSub.status)
  const cancelScheduled = currentSub && !!Number(currentSub.cancel_at_period_end)

  const loadAll = async () => {
    const [subRes, plansRes, invoicesRes, methodList] = await Promise.all([
      api.get('/account/subscription', getToken()),
      api.get('/public/plans'),
      api.get('/account/invoices', getToken()),
      getPaymentMethods()
    ])
    setMethods(methodList)
    if (subRes.success) setCurrentSub(subRes.data)
    if (plansRes.success) setPlans(plansRes.data || [])
    if (invoicesRes.success) setInvoices(invoicesRes.data || [])
    setLoading(false)
  }

  const statusBadge = (status) => {
    const colors = { trialing: 'info', active: 'success', past_due: 'warning', cancelled: 'secondary', expired: 'danger' }
    return <span className={`badge bg-${colors[status] || 'secondary'}`}>{SUB_STATUSES.includes(status) ? t(`settings.common.subscriptionStatus.${status}`) : status}</span>
  }

  const formatDate = (date) => {
    if (!date) return '-'
    return new Date(date).toLocaleDateString(i18n.language, { day: '2-digit', month: '2-digit', year: 'numeric' })
  }

  const formatPrice = (price, currency) => {
    if (price == null) return '-'
    return formatMoney(price, currency, i18n.language)
  }

  const isCurrentPlan = (plan) => {
    if (!currentSub) return false
    return plan.code === currentSub.plan_code || plan.id === currentSub.plan_id
  }

  const planColor = (index) => {
    const colors = ['#6c757d', '#1a8b3f', '#2196F3', '#FF9800']
    return colors[index % colors.length]
  }

  if (loading) return (
    <div className="loading-container">
      <div className="spinner-border text-success" />
      <p>{t('common.loading')}</p>
    </div>
  )

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/dashboard">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/settings/subscription">{t('nav.settings')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.billing')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-file-invoice-dollar me-2" />{t('nav.billing')}</h4>
      </div>

      {/* Plan actuel */}
      {currentSub && (
        <div className="card form-card mb-4">
          <div className="card-header"><i className="fas fa-box-open me-2" />{t('settings.common.currentPlan')}</div>
          <div className="card-body">
            <div className="d-flex align-items-center gap-3 flex-wrap">
              <span className="badge bg-primary px-3 py-2" style={{ fontSize: '1.1rem' }}>
                {currentSub.plan_name_fr || currentSub.plan_name || currentSub.plan_code}
              </span>
              {statusBadge(currentSub.status)}
              {currentSub.price_monthly != null && (
                <span className="text-muted">{formatPrice(currentSub.price_monthly, currentSub.currency)}{t('settings.common.perMonth')}</span>
              )}
              {currentSub.current_period_end && (
                <span className="text-muted ms-auto">
                  <i className="fas fa-calendar me-1" />{t('settings.billing.nextDueDate', { date: formatDate(currentSub.current_period_end) })}
                </span>
              )}
            </div>
            {cancelScheduled && (
              <div className="alert alert-warning mt-3 mb-0 py-2">
                <i className="fas fa-hourglass-end me-2" />
                {t('settings.billing.cancelScheduled', { date: formatDate(currentSub.current_period_end) })}
              </div>
            )}
            {currentSub.status === 'past_due' && (
              <div className="alert alert-danger mt-3 mb-0 py-2">
                <i className="fas fa-exclamation-triangle me-2" />{t('settings.billing.pastDueNotice')}
              </div>
            )}
            <div className="d-flex gap-2 flex-wrap mt-3">
              {isPaidActive && plans.some(isCurrentPlan) && (
                <button className="btn btn-rv-primary btn-sm" onClick={() => {
                  setBillingCycle(currentSub.billing_cycle || 'monthly')
                  choosePlan(plans.find(isCurrentPlan))
                }} disabled={!!busy}>
                  <i className="fas fa-redo me-1" />{t('settings.billing.renew')}
                </button>
              )}
              {isPaidActive && !cancelScheduled && (
                <button className="btn btn-outline-danger btn-sm" onClick={() => { setCancelError(null); setShowCancel(true) }} disabled={!!busy}>
                  <i className="fas fa-ban me-1" />{t('settings.common.cancelTitle')}
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {notice && (
        <div className={`alert alert-${notice.type} alert-dismissible mb-4`}>
          <i className={`fas ${notice.type === 'success' ? 'fa-check-circle' : notice.type === 'warning' ? 'fa-exclamation-triangle' : 'fa-info-circle'} me-2`} />
          {notice.text}
          <button type="button" className="btn-close" aria-label={t('common.close')} onClick={() => setNotice(null)} />
        </div>
      )}

      {paying && (
        <SubscriptionPayment
          key={`${paying.code}-${billingCycle}`}
          plan={paying}
          billingCycle={billingCycle}
          methods={methods}
          onClose={() => setPaying(null)}
          onPaid={() => { loadAll(); setTimeout(loadAll, 3000) }}
        />
      )}

      {/* Plans disponibles */}
      <div className="d-flex align-items-center justify-content-between flex-wrap gap-2 mb-3">
        <h5 className="mb-0"><i className="fas fa-th-large me-2" />{t('settings.billing.availablePlans')}</h5>
        <div className="btn-group btn-group-sm" role="group" aria-label={t('settings.billing.billingCycle')}>
          <button type="button" className={`btn ${billingCycle === 'monthly' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
            onClick={() => setBillingCycle('monthly')}>{t('settings.billing.monthly')}</button>
          <button type="button" className={`btn ${billingCycle === 'yearly' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
            onClick={() => setBillingCycle('yearly')}>{t('settings.billing.yearly')}</button>
        </div>
      </div>
      {plans.length > 0 ? (
        <div className="row g-3 mb-4">
          {plans.map((plan, idx) => {
            const isCurrent = isCurrentPlan(plan)
            const features = plan.features
              ? (typeof plan.features === 'string' ? JSON.parse(plan.features) : plan.features)
              : {}

            return (
              <div key={plan.id || idx} className="col-md-6 col-xl-3">
                <div className={`card form-card h-100 ${isCurrent ? 'border-success' : ''}`}
                  style={isCurrent ? { borderWidth: '2px' } : {}}>
                  <div className="card-header text-center" style={{ background: planColor(idx), color: '#fff' }}>
                    <h5 className="mb-0">{plan.name_fr || plan.name}</h5>
                  </div>
                  <div className="card-body d-flex flex-column">
                    <div className="text-center mb-3">
                      {billingCycle === 'yearly' && plan.price_yearly != null ? (
                        <>
                          <span style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>
                            {Number(plan.price_yearly) > 0 ? formatPrice(plan.price_yearly, plan.currency) : t('settings.billing.free')}
                          </span>
                          {Number(plan.price_yearly) > 0 && <span className="text-muted"> {t('settings.common.perYear')}</span>}
                        </>
                      ) : (
                        <>
                          <span style={{ fontSize: '1.5rem', fontWeight: 'bold' }}>
                            {plan.price_monthly != null && Number(plan.price_monthly) > 0 ? formatPrice(plan.price_monthly, plan.currency) : t('settings.billing.free')}
                          </span>
                          {Number(plan.price_monthly) > 0 && <span className="text-muted"> {t('settings.common.perMonth')}</span>}
                        </>
                      )}
                    </div>

                    {isCurrent && (
                      <div className="text-center mb-3">
                        <span className="badge bg-success px-3 py-1">
                          <i className="fas fa-check me-1" />{t('settings.common.currentPlan')}
                        </span>
                      </div>
                    )}

                    <ul className="list-unstyled flex-grow-1">
                      {plan.max_users != null && (
                        <li className="py-1 border-bottom">
                          <i className="fas fa-users me-2 text-muted" style={{ width: '20px' }} />
                          {isUnlimited(plan.max_users) ? t('settings.billing.unlimitedUsers') : t('settings.billing.usersCount', { n: plan.max_users })}
                        </li>
                      )}
                      <li className="py-1 border-bottom">
                        <i className="fas fa-paw me-2 text-muted" style={{ width: '20px' }} />
                        {isUnlimited(plan.max_animals) ? t('settings.billing.unlimitedAnimals') : t('settings.billing.animalsCount', { n: plan.max_animals })}
                      </li>
                      {Object.entries(features).map(([key, val]) => (
                        <li key={key} className="py-1 border-bottom d-flex justify-content-between">
                          <span>{key.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase())}</span>
                          {val
                            ? <i className="fas fa-check-circle text-success" />
                            : <i className="fas fa-times-circle text-danger" />
                          }
                        </li>
                      ))}
                    </ul>

                    <div className="text-center mt-3">
                      {isCurrent && isPaidActive && currentSub.billing_cycle === billingCycle ? (
                        <button className="btn btn-outline-success w-100" onClick={() => choosePlan(plan)} disabled={!!busy}>
                          <i className="fas fa-redo me-1" />{t('settings.billing.renew')}
                        </button>
                      ) : (
                        <button className="btn btn-rv-primary w-100" onClick={() => choosePlan(plan)} disabled={!!busy || !(Number(billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly) > 0)}>
                          <i className="fas fa-arrow-up me-1" />{t('settings.billing.choosePlan')}
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      ) : (
        <div className="card form-card mb-4">
          <div className="card-body text-center text-muted py-4">
            <i className="fas fa-th-large fa-2x mb-2 d-block" />
            {t('settings.billing.noPlans')}
          </div>
        </div>
      )}

      {/* Upgrade message */}
      <div className="alert alert-light border mb-4">
        <i className="fas fa-lock me-2" />
        {t('settings.billing.onlineNotice')}
      </div>

      {/* Historique de facturation */}
      <div className="card form-card">
        <div className="card-header">
          <i className="fas fa-receipt me-2" />{t('settings.billing.history')}
        </div>
        <div className="card-body p-0">
          {invoices.length > 0 ? (
            <div className="table-responsive">
              <table className="table table-hover mb-0">
                <thead className="table-light">
                  <tr>
                    <th>{t('common.date')}</th>
                    <th>{t('settings.billing.description')}</th>
                    <th>{t('settings.billing.amount')}</th>
                    <th>{t('common.status')}</th>
                  </tr>
                </thead>
                <tbody>
                  {invoices.map(inv => (
                    <tr key={inv.id}>
                      <td><small>{formatDate(inv.created_at || inv.date)}</small></td>
                      <td>{inv.description || inv.plan_name || '-'}</td>
                      <td>{formatPrice(inv.amount, inv.currency)}</td>
                      <td>
                        <span className={`badge bg-${inv.status === 'paid' ? 'success' : inv.status === 'pending' ? 'warning' : 'secondary'}`}>
                          {inv.status === 'paid' ? t('enums.invoiceStatus.paid') : inv.status === 'pending' ? t('settings.billing.pending') : inv.status || '-'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="text-center text-muted py-4">
              <i className="fas fa-receipt fa-2x mb-2 d-block" />
              {t('settings.billing.noInvoices')}
            </div>
          )}
        </div>
      </div>

      <ConfirmModal
        show={showCancel}
        title={t('settings.common.cancelTitle')}
        message={t('settings.billing.cancelMessage', { date: formatDate(currentSub?.current_period_end) })}
        confirmLabel={t('settings.common.confirmCancel')}
        busy={busy === 'cancel'}
        error={cancelError}
        onConfirm={handleCancel}
        onCancel={() => setShowCancel(false)}
      />
      {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
    </div>
  )
}
