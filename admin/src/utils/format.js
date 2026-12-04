// Amount in its currency for the UI language, e.g. "15 000 FCFA" in French
export function formatMoney(amount, currency, lang) {
  const n = Number(amount || 0)
  try {
    return new Intl.NumberFormat(lang, { style: 'currency', currency: currency || 'XAF', maximumFractionDigits: 0 }).format(n)
  } catch {
    return `${new Intl.NumberFormat(lang).format(n)} ${currency || ''}`.trim()
  }
}

// Date (DATE column or ISO timestamp) in the UI language; date-only values are read as local dates
export function formatDate(value, lang) {
  if (!value) return '-'
  const s = String(value)
  // The API serializes DATE columns as UTC midnight
  const day = s.match(/^(\d{4}-\d{2}-\d{2})(T00:00:00(\.000)?Z)?$/)
  const d = day ? new Date(`${day[1]}T00:00:00`) : new Date(s)
  if (isNaN(d)) return s
  return d.toLocaleDateString(lang, { day: '2-digit', month: '2-digit', year: 'numeric' })
}

// Plan limits: NULL or a negative value means unlimited
export function isUnlimited(limit) {
  return limit == null || Number(limit) < 0
}
