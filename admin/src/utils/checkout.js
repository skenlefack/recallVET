// Plan picked on the public pricing page: /register?plan=<code>&cycle=<monthly|yearly>
export function readCheckout(search) {
  const params = new URLSearchParams(search)
  const plan = params.get('plan')
  if (!plan || !/^[a-z_]+$/.test(plan)) return null
  return { plan, cycle: params.get('cycle') === 'yearly' ? 'yearly' : 'monthly' }
}

// Where to land after login / sign-up: the billing page opens the payment directly when a plan was picked
export function postAuthPath(search, cycle) {
  const checkout = readCheckout(search)
  if (!checkout) return '/dashboard'
  return `/settings/billing?plan=${checkout.plan}&cycle=${cycle || checkout.cycle}`
}
