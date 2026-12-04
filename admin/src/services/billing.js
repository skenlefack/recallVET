import { api, getToken } from './api'

// Subscription actions shared by the Billing and Subscription pages. Each period is paid on its own
// by Mobile Money or card through the platform payment connector (NOKASH).
// They go through api.send (online-only): a payment request must never be queued offline and replayed.

const MESSAGES = {
  'No active Stripe subscription found.': 'Aucun abonnement payant actif à annuler.',
  'Plan not found.': 'Plan introuvable.'
}

function normalize(res, fallback) {
  if (res?.success) return { ok: true, data: res.data, message: res.message }
  return { ok: false, message: MESSAGES[res?.message] || res?.message || fallback, data: res?.data || null }
}

/** Payment methods the platform accepts: ['mobile_money', 'card'] or a subset (empty = not configured). */
export async function getPaymentMethods() {
  const res = await api.get('/account/billing/methods', getToken())
  return res?.success ? (res.data?.methods || []) : []
}

/** Pay a plan for one period. Returns { ok, data: { transaction, invoice } }. */
export async function paySubscription({ planCode, billingCycle, method, phone }) {
  const res = await api.send('/account/billing/pay', 'POST', { plan_code: planCode, billing_cycle: billingCycle, method, phone }, getToken())
  return normalize(res, 'Impossible de démarrer le paiement.')
}

/** Current state of a subscription payment, asking the aggregator when still pending. */
export async function getSubscriptionPayment(id) {
  const res = await api.send(`/account/billing/payments/${id}?refresh=1`, 'GET', undefined, getToken())
  return normalize(res, 'Paiement introuvable.')
}

/** Stop the subscription at the end of the current period. */
export async function cancelSubscription() {
  const res = await api.send('/account/cancel-subscription', 'POST', {}, getToken())
  return normalize(res, "Impossible d'annuler l'abonnement.")
}
