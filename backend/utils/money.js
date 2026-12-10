// Decimal places of a currency from the ISO 4217 data built into Node (XAF, XOF: 0; EUR, USD: 2)
function currencyDecimals(currency) {
  try {
    return new Intl.NumberFormat('en', { style: 'currency', currency: currency || 'XAF' }).resolvedOptions().maximumFractionDigits;
  } catch {
    return 2;
  }
}

function roundMoney(amount, decimals) {
  const factor = 10 ** decimals;
  return Math.round((Number(amount) + Number.EPSILON) * factor) / factor;
}

// Invoice lines: discount (%) applied before tax (%); every amount rounded to the currency
function computeInvoiceLines(lines, currency) {
  const decimals = currencyDecimals(currency);
  let subtotal = 0, tax_amount = 0;
  const computed = (lines || []).map(l => {
    const qty = parseFloat(l.quantity) || 1;
    const price = parseFloat(l.unit_price) || 0;
    const disc = parseFloat(l.discount_percent) || 0;
    const tax = parseFloat(l.tax_rate) || 0;
    const net = roundMoney(qty * price * (1 - disc / 100), decimals);
    const taxAmount = roundMoney(net * tax / 100, decimals);
    subtotal += net;
    tax_amount += taxAmount;
    return { ...l, qty, price, disc, tax, net, taxAmount, line_total: roundMoney(net + taxAmount, decimals) };
  });
  return { lines: computed, subtotal: roundMoney(subtotal, decimals), tax_amount: roundMoney(tax_amount, decimals), decimals };
}

module.exports = { currencyDecimals, roundMoney, computeInvoiceLines };
