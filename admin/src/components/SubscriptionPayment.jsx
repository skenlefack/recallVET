import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { paySubscription, getSubscriptionPayment } from '../services/billing'
import { formatMoney, formatDate } from '../utils/format'

/**
 * Pay one subscription period by Mobile Money (validated on the phone) or card (NOKASH hosted page),
 * then follow the transaction until it is final. The subscription itself is activated by the backend.
 */

const FINAL = ['success', 'failed', 'cancelled', 'expired']
// Status labels: ui.mobileMoney.status.<status>
const statusColors = { pending: 'warning', success: 'success', failed: 'danger', cancelled: 'secondary', expired: 'secondary' }
const POLL_MS = 5000
const POLL_MAX_MS = 10 * 60 * 1000

export default function SubscriptionPayment({ plan, billingCycle, methods, defaultPhone, onClose, onPaid }) {
  const { t, i18n } = useTranslation()
  const [method, setMethod] = useState(methods[0])
  const [phone, setPhone] = useState(defaultPhone || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [payment, setPayment] = useState(null) // { transaction, invoice }
  const timer = useRef(null)
  const startedAt = useRef(null)

  useEffect(() => () => clearTimeout(timer.current), [])

  const amount = billingCycle === 'yearly' ? plan.price_yearly : plan.price_monthly
  const tx = payment?.transaction

  const follow = (result) => {
    setPayment(result)
    clearTimeout(timer.current)
    if (result.transaction.status !== 'pending') return
    startedAt.current = Date.now()
    const tick = async () => {
      const r = await getSubscriptionPayment(result.transaction.id)
      if (r.ok && r.data) {
        setPayment(prev => ({ ...prev, transaction: r.data }))
        if (FINAL.includes(r.data.status)) {
          if (r.data.status === 'success') onPaid?.()
          return
        }
      }
      if (Date.now() - startedAt.current < POLL_MAX_MS) timer.current = setTimeout(tick, POLL_MS)
    }
    timer.current = setTimeout(tick, POLL_MS)
  }

  const submit = async () => {
    setError(null)
    if (method === 'mobile_money' && !phone.trim()) { setError(t('ui.mobileMoney.phoneRequired')); return }
    setBusy(true)
    const r = await paySubscription({ planCode: plan.code, billingCycle, method, phone: phone.trim() || undefined })
    setBusy(false)
    if (r.ok) { follow(r.data); return }
    // A request already pending: follow it instead of asking twice
    if (r.data?.id && r.data.status === 'pending') { follow({ transaction: r.data, invoice: null }); return }
    setError(r.message)
  }

  const reset = () => { clearTimeout(timer.current); setPayment(null); setError(null) }

  return (
    <div className="card form-card mb-4 border-success">
      <div className="card-header d-flex justify-content-between align-items-center">
        <h6 className="mb-0">
          <i className="fas fa-lock me-2" />
          {t('settings.billing.payTitle', {
            plan: plan.name_fr || plan.name,
            amount: formatMoney(amount, plan.currency, i18n.language),
            cycle: billingCycle === 'yearly' ? t('settings.billing.yearly') : t('settings.billing.monthly')
          })}
        </h6>
        <button type="button" className="btn-close" onClick={onClose} aria-label={t('common.close')} />
      </div>
      <div className="card-body">
        {tx ? (
          <div>
            <div className="d-flex align-items-center gap-3 flex-wrap mb-2">
              <span className={`badge fs-6 bg-${statusColors[tx.status]}`}>
                {tx.status === 'pending' && <span className="spinner-border spinner-border-sm me-2" style={{ width: 12, height: 12 }} />}
                {t(`ui.mobileMoney.status.${tx.status}`)}
              </span>
              <span>{formatMoney(tx.amount, tx.currency, i18n.language)}{tx.phone ? ` — ${tx.phone}` : ''}</span>
              <small className="text-muted font-monospace">{tx.saas_invoice_number || tx.reference}</small>
            </div>
            {tx.status === 'pending' && (
              <>
                {tx.payment_url ? (
                  <div className="mb-2">
                    <a className="btn btn-rv-primary" href={tx.payment_url} target="_blank" rel="noreferrer">
                      <i className="fas fa-external-link-alt me-1" />{t('settings.billing.payOpenCard')}
                    </a>
                    <p className="small text-muted mt-2 mb-0">{t('settings.billing.payCardHint')}</p>
                  </div>
                ) : <p className="mb-2">{t('settings.billing.payConfirmPhone')}</p>}
                <small className="text-muted d-block">{t('ui.mobileMoney.autoUpdate')}</small>
              </>
            )}
            {tx.failure_reason && tx.status !== 'success' && <p className="text-danger small mb-2">{tx.failure_reason}</p>}
            {FINAL.includes(tx.status) && tx.status !== 'success' && (
              <button type="button" className="btn btn-sm btn-outline-primary" onClick={reset}>
                <i className="fas fa-redo me-1" />{t('ui.mobileMoney.newRequest')}
              </button>
            )}
            {tx.status === 'success' && (
              <p className="text-success mb-0">
                <i className="fas fa-check-circle me-1" />
                {t('settings.billing.payDone', { date: formatDate(payment.invoice?.period_end, i18n.language) })}
              </p>
            )}
          </div>
        ) : (
          <div className="row g-3 align-items-end">
            <div className="col-md-5">
              <label className="form-label">{t('settings.billing.payMethod')}</label>
              <div className="d-flex gap-3 flex-wrap">
                {methods.map(m => (
                  <div key={m} className="form-check">
                    <input className="form-check-input" type="radio" id={`pay-${m}`} checked={method === m} onChange={() => setMethod(m)} />
                    <label className="form-check-label" htmlFor={`pay-${m}`}>
                      <i className={`fas ${m === 'card' ? 'fa-credit-card' : 'fa-mobile-alt'} me-1`} />
                      {m === 'card' ? t('settings.billing.methodCard') : t('settings.billing.methodMobileMoney')}
                    </label>
                  </div>
                ))}
              </div>
            </div>
            {method === 'mobile_money' && (
              <div className="col-md-4">
                <label className="form-label">{t('ui.mobileMoney.phone')} <span className="text-danger">*</span></label>
                <input type="tel" className="form-control" value={phone} placeholder="6 90 12 34 56" onChange={e => setPhone(e.target.value)} />
              </div>
            )}
            <div className="col-md-3">
              <button type="button" className="btn btn-rv-primary" onClick={submit} disabled={busy}>
                {busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-lock me-1" />}
                {t('settings.billing.payButton')}
              </button>
            </div>
            <div className="col-12"><small className="text-muted">{t('settings.billing.payPeriodHint')}</small></div>
          </div>
        )}
        {error && <div className="alert alert-danger mt-3 mb-0 py-2">{error}</div>}
      </div>
    </div>
  )
}
