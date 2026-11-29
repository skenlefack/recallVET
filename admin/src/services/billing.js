import { api, getToken } from './api'

// Stripe subscription actions shared by the Billing and Subscription pages.
// They go through api.send (online-only): a payment request must never be queued offline and replayed.

const STRIPE_NOT_CONFIGURED_MSG = "Le paiement en ligne n'est pas encore configuré sur cette plateforme. Contactez-nous pour changer de plan."

const MESSAGES = {
  'No Stripe customer found for this tenant.': "Aucun compte de paiement n'est encore associé à votre structure. Souscrivez d'abord à un plan payant.",
  'No active Stripe subscription found.': 'Aucun abonnement payant actif à annuler.',
  'Stripe price not configured for this plan/cycle.': "Ce plan n'est pas encore disponible au paiement en ligne pour ce cycle de facturation.",
  'Plan not found.': 'Plan introuvable.'
}

function normalize(res, fallback) {
  if (res?.success) return { ok: true, data: res.data, message: res.message }
  if (res?.code === 'STRIPE_NOT_CONFIGURED') return { ok: false, message: STRIPE_NOT_CONFIGURED_MSG, notConfigured: true }
  return { ok: false, message: MESSAGES[res?.message] || res?.message || fallback }
}

function redirectTo(r) {
  if (!r.ok) return r
  if (!r.data?.url) return { ok: false, message: 'Réponse de paiement invalide.' }
  window.location.assign(r.data.url)
  return r
}

/** Create a Stripe Checkout session and redirect the browser to it. */
export async function startCheckout(planCode, billingCycle) {
  const res = await api.send('/account/checkout', 'POST', { plan_code: planCode, billing_cycle: billingCycle }, getToken())
  return redirectTo(normalize(res, 'Impossible de démarrer le paiement.'))
}

/** Open the Stripe customer billing portal (payment method, invoices, plan change). */
export async function openBillingPortal() {
  const res = await api.send('/account/billing-portal', 'POST', {}, getToken())
  return redirectTo(normalize(res, "Impossible d'ouvrir le portail de facturation."))
}

/** Cancel the active Stripe subscription at the end of the current billing period. */
export async function cancelSubscription() {
  const res = await api.send('/account/cancel-subscription', 'POST', {}, getToken())
  return normalize(res, "Impossible d'annuler l'abonnement.")
}
