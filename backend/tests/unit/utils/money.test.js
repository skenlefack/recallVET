const { currencyDecimals, computeInvoiceLines } = require('../../../utils/money');

describe('money', () => {
  it('knows how many decimals a currency has', () => {
    expect(currencyDecimals('XAF')).toBe(0);
    expect(currencyDecimals('XOF')).toBe(0);
    expect(currencyDecimals('EUR')).toBe(2);
    expect(currencyDecimals('???')).toBe(2);
  });

  it('applies a decimal VAT rate and rounds to the currency', () => {
    const r = computeInvoiceLines([
      { quantity: 1, unit_price: 10000, tax_rate: 19.25 },
      { quantity: 3, unit_price: 333, discount_percent: 5, tax_rate: 19.25 }
    ], 'XAF');
    expect(r.lines.map(l => l.line_total)).toEqual([11925, 1132]);
    expect(r.subtotal).toBe(10949);
    expect(r.tax_amount).toBe(2108);
  });

  it('keeps cents for currencies that have them', () => {
    const r = computeInvoiceLines([{ quantity: 1, unit_price: 10.1, tax_rate: 19.25 }], 'EUR');
    expect(r.tax_amount).toBe(1.94);
    expect(r.lines[0].line_total).toBe(12.04);
  });
});
