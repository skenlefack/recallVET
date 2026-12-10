import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import MobileMoneyPayment from '../../components/MobileMoneyPayment';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// PAYMENT_METHOD enum (backend/validators/enums.js), labels in enums.paymentMethod
const PAYMENT_METHODS = ['cash', 'mobile_money', 'card', 'bank_transfer', 'cheque', 'credit'];

// taxRate: the clinic's VAT rate (its own, or its country's), from GET /v1/tenant
const emptyLine = (taxRate = 0) => ({ description: '', quantity: 1, unit_price: 0, discount_percent: 0, tax_rate: taxRate });

// Line fields keep what is typed ("19." while typing 19.25); amounts are computed from numbers
const num = (v) => parseFloat(String(v ?? '').replace(',', '.')) || 0;

// Decimal places of a currency (XAF: 0, EUR: 2), rounded like the server does
const currencyDecimals = (currency) => {
    try { return new Intl.NumberFormat('en', { style: 'currency', currency }).resolvedOptions().maximumFractionDigits; } catch { return 2; }
};
const roundTo = (amount, decimals) => Math.round((amount + Number.EPSILON) * 10 ** decimals) / 10 ** decimals;

// Invoice line type (INVOICE_LINE_TYPE) for a catalogue service category; products are 'product'
const LINE_TYPES = ['consultation', 'vaccination', 'surgery', 'hospitalization', 'lab'];
const lineTypeOf = (item) => item.item_type === 'product' ? 'product' : (LINE_TYPES.includes(item.category) ? item.category : 'service');

// Description field of a line: free text, or a service / pharmacy item picked from the catalogue
const CatalogLineInput = ({ value, onChange, onPick, token }) => {
    const { t, i18n } = useTranslation();
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);
    const [searched, setSearched] = useState(false);
    const timer = useRef(null);

    const search = (text) => {
        onChange(text);
        if (timer.current) clearTimeout(timer.current);
        if (text.trim().length < 2) { setItems([]); setOpen(false); return; }
        timer.current = setTimeout(async () => {
            const res = await api.get(`/v1/clinic/catalog/items?search=${encodeURIComponent(text.trim())}`, token);
            setItems(res.success ? res.data || [] : []);
            setSearched(true);
            setOpen(true);
        }, 250);
    };

    const pick = (item) => { onPick(item); setOpen(false); };

    return (
        <div className="position-relative">
            <input type="text" className="form-control form-control-sm" value={value} required
                placeholder={t('care.invoiceForm.searchCatalog')}
                onChange={e => search(e.target.value)}
                onFocus={() => items.length > 0 && setOpen(true)}
                onBlur={() => setTimeout(() => setOpen(false), 150)} />
            {open && searched && (
                <ul className="list-group position-absolute w-100 shadow-sm" style={{ zIndex: 1000, maxHeight: 260, overflowY: 'auto', minWidth: 320 }}>
                    {items.length === 0 && <li className="list-group-item small text-muted">{t('care.invoiceForm.noCatalogMatch')}</li>}
                    {items.map(item => (
                        <li key={`${item.item_type}-${item.id}`} className="list-group-item list-group-item-action small" style={{ cursor: 'pointer' }}
                            onMouseDown={e => { e.preventDefault(); pick(item); }}>
                            <div className="d-flex justify-content-between gap-2">
                                <span>
                                    <i className={`fas ${item.item_type === 'product' ? 'fa-pills text-info' : 'fa-tags text-success'} me-2`} />
                                    <strong>{item.name}</strong>{item.code && <span className="text-muted ms-1">({item.code})</span>}
                                </span>
                                <span className="text-nowrap">
                                    {new Intl.NumberFormat(i18n.language).format(Number(item.unit_price) || 0)}
                                    <span className="text-muted ms-1">· {Number(item.tax_rate).toLocaleString(i18n.language)} %</span>
                                </span>
                            </div>
                            {item.item_type === 'product' && (
                                <div className={Number(item.total_stock) > 0 ? 'text-muted' : 'text-danger'}>{t('care.invoiceForm.stock', { n: Number(item.total_stock) })}</div>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    );
};

const InvoiceForm = () => {
    const { t, i18n } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        party_id: '', animal_id: '', invoice_date: new Date().toISOString().substring(0, 10),
        due_date: '', currency: 'XAF', notes: '',
        lines: [emptyLine()]
    });
    const [partySearch, setPartySearch] = useState('');
    const [partyResults, setPartyResults] = useState([]);
    const [selectedParty, setSelectedParty] = useState(null);
    const [showPartyDropdown, setShowPartyDropdown] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [invoiceMeta, setInvoiceMeta] = useState({ total_amount: 0, status: '', payments: [] });
    const [payment, setPayment] = useState(null); // { amount, payment_method, payment_reference } while the payment panel is open
    const [mobileMoney, setMobileMoney] = useState(false);
    const [taxRate, setTaxRate] = useState(0);

    useEffect(() => {
        if (isEdit) loadInvoice();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    // New invoice: the clinic's currency and VAT rate (lines whose rate was not set yet take it)
    useEffect(() => {
        if (isEdit) return;
        api.get('/v1/tenant', token).then(res => {
            if (!res.success || !res.data) return;
            const rate = Number(res.data.effective_tax_rate) || 0;
            setTaxRate(rate);
            setForm(prev => ({
                ...prev,
                currency: res.data.default_currency || prev.currency,
                lines: prev.lines.map(l => (!l.reference_id && num(l.tax_rate) === 0 ? { ...l, tax_rate: rate } : l))
            }));
        });
    }, [isEdit]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadInvoice = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/invoices/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                party_id: d.party_id || '', animal_id: d.animal_id || '',
                invoice_date: d.invoice_date ? d.invoice_date.substring(0, 10) : '',
                due_date: d.due_date ? d.due_date.substring(0, 10) : '',
                currency: d.currency || 'XAF', notes: d.notes || '',
                lines: d.lines && d.lines.length > 0 ? d.lines : [emptyLine(taxRate)]
            });
            setInvoiceMeta({ total_amount: Number(d.total_amount) || 0, status: d.status, payments: d.payments || [], phone: d.phone_primary || '' });
            if (d.party_name) {
                setSelectedParty({ id: d.party_id, display_name: d.party_name });
                setPartySearch(d.party_name);
            }
        }
        setLoading(false);
    };

    const searchParties = (value) => {
        setPartySearch(value);
        setShowPartyDropdown(true);
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        if (value.length < 2) { setPartyResults([]); return; }
        searchTimeout.current = setTimeout(async () => {
            const res = await api.get(`/v1/clinic/parties?search=${encodeURIComponent(value)}`, token);
            if (res.success) setPartyResults(res.data || []);
        }, 300);
    };

    const selectParty = (party) => {
        setSelectedParty(party);
        setPartySearch(party.display_name);
        setForm(prev => ({ ...prev, party_id: party.id }));
        setShowPartyDropdown(false);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleLineChange = (index, field, value) => {
        setForm(prev => {
            const lines = [...prev.lines];
            lines[index] = { ...lines[index], [field]: value };
            return { ...prev, lines };
        });
    };

    const pickCatalogItem = (index, item) => {
        setForm(prev => {
            const lines = [...prev.lines];
            lines[index] = {
                ...lines[index], description: item.name, unit_price: Number(item.unit_price) || 0, tax_rate: Number(item.tax_rate) || 0,
                reference_type: lineTypeOf(item), reference_id: item.id
            };
            return { ...prev, lines };
        });
    };

    // Saves a free-text line as a new catalogue service, so it can be picked next time
    const addToCatalog = async (index) => {
        const line = form.lines[index];
        const name = line.description.trim();
        const res = await api.post('/v1/clinic/catalog', { name, category: 'other', unit_price: num(line.unit_price), tax_rate: num(line.tax_rate) }, token);
        if (res.success) {
            pickCatalogItem(index, { item_type: 'service', id: res.data.id, category: 'other', name, unit_price: num(line.unit_price), tax_rate: num(line.tax_rate) });
            setToast({ type: 'success', message: t('care.invoiceForm.addedToCatalog', { name }) });
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
    };

    const addLine = () => setForm(prev => ({ ...prev, lines: [...prev.lines, emptyLine(taxRate)] }));

    const removeLine = (index) => {
        if (form.lines.length <= 1) return;
        setForm(prev => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }));
    };

    const decimals = currencyDecimals(form.currency);
    // Discount (%) applied before tax (%), each amount rounded to the currency
    const lineAmounts = (line) => {
        const gross = num(line.quantity) * num(line.unit_price);
        const net = roundTo(gross * (1 - num(line.discount_percent) / 100), decimals);
        const tax = roundTo(net * num(line.tax_rate) / 100, decimals);
        return { gross, net, tax, total: net + tax };
    };
    const amounts = form.lines.map(lineAmounts);
    const subtotal = amounts.reduce((sum, a) => sum + a.gross, 0);
    const netTotal = amounts.reduce((sum, a) => sum + a.net, 0);
    const totalDiscount = subtotal - netTotal;
    const totalTax = amounts.reduce((sum, a) => sum + a.tax, 0);
    const grandTotal = netTotal + totalTax;

    const formatAmount = (amount) => new Intl.NumberFormat(i18n.language, { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(amount);

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        // Lines are frozen once the invoice has left the draft state
        const payload = isEdit && invoiceMeta.status && invoiceMeta.status !== 'draft'
            ? { due_date: form.due_date, notes: form.notes }
            : {
                ...form,
                lines: form.lines.map(l => ({
                    ...l, quantity: num(l.quantity), unit_price: num(l.unit_price),
                    discount_percent: num(l.discount_percent), tax_rate: num(l.tax_rate)
                }))
            };
        const res = isEdit
            ? await api.put(`/v1/clinic/invoices/${id}`, payload, token)
            : await api.post('/v1/clinic/invoices', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('care.invoiceForm.updated') : t('care.invoiceForm.created') });
            setTimeout(() => navigate('/clinic/invoices'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
        setSaving(false);
    };

    const totalPaid = invoiceMeta.payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0);
    const balanceDue = Math.max(invoiceMeta.total_amount - totalPaid, 0);

    const openPayment = () => setPayment({ amount: balanceDue || '', payment_method: 'cash', payment_reference: '' });

    const handlePay = async () => {
        if (!id || !payment) return;
        const amount = parseFloat(payment.amount);
        if (!amount || amount <= 0) {
            setToast({ type: 'danger', message: t('care.invoiceForm.invalidAmount') });
            return;
        }
        const res = await api.post(`/v1/clinic/invoices/${id}/pay`, { ...payment, amount }, token);
        if (res.success) {
            setToast({ type: 'success', message: res.data?.status === 'paid' ? t('care.invoiceForm.paidInFull') : t('care.invoiceForm.partialPayment') });
            setPayment(null);
            loadInvoice();
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
    };

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>;

    return (
        <div className="container-fluid">
            {toast && (
                <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`}
                    style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
                    {toast.message}
                    <button className="btn-close" onClick={() => setToast(null)}></button>
                </div>
            )}

            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/clinic/invoices">{t('nav.invoices')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('care.common.newFeminine')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-file-invoice me-2" />{isEdit ? t('care.invoiceForm.editTitle') : t('care.invoiceForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (
                        <DownloadButton endpoint={`/v1/clinic/exports/invoices/${id}/pdf`} inline
                           className="btn btn-outline-secondary btn-sm">
                            <i className="fas fa-file-pdf me-1" />PDF
                        </DownloadButton>
                    )}
                    <Link to="/clinic/invoices" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-user me-2"></i>{t('care.invoiceForm.clientAndDates')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-5 position-relative">
                                <label className="form-label">{t('care.invoiceForm.client')}</label>
                                <input type="text" className="form-control" value={partySearch}
                                    onChange={e => searchParties(e.target.value)}
                                    onFocus={() => partyResults.length > 0 && setShowPartyDropdown(true)}
                                    placeholder={t('care.invoiceForm.clientPlaceholder')} required={!form.party_id} />
                                {selectedParty && <small className="text-success"><i className="fas fa-check me-1"></i>{selectedParty.display_name}</small>}
                                {showPartyDropdown && partyResults.length > 0 && (
                                    <ul className="list-group position-absolute w-100" style={{ zIndex: 1000, maxHeight: 200, overflowY: 'auto' }}>
                                        {partyResults.map(p => (
                                            <li key={p.id} className="list-group-item list-group-item-action" style={{ cursor: 'pointer' }}
                                                onClick={() => selectParty(p)}>
                                                {p.display_name} <small className="text-muted">- {p.phone_primary || ''}</small>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.invoiceForm.animalRef')}</label>
                                <input type="text" className="form-control" name="animal_id" value={form.animal_id} onChange={handleChange} placeholder="ID" />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.invoiceForm.invoiceDate')}</label>
                                <input type="date" className="form-control" name="invoice_date" value={form.invoice_date} onChange={handleChange} required />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.invoiceForm.dueDate')}</label>
                                <input type="date" className="form-control" name="due_date" value={form.due_date} onChange={handleChange} />
                            </div>
                            <div className="col-md-1">
                                <label className="form-label">{t('care.invoiceForm.currency')}</label>
                                <select className="form-select" name="currency" value={form.currency} onChange={handleChange}>
                                    {[...new Set([form.currency, 'XAF', 'XOF', 'EUR', 'USD'])].map(c => <option key={c} value={c}>{c}</option>)}
                                </select>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0"><i className="fas fa-list me-2"></i>{t('care.invoiceForm.lines')}</h6>
                        <div className="d-flex gap-2">
                            <Link to="/clinic/catalog" className="btn btn-sm btn-outline-secondary">
                                <i className="fas fa-tags me-1"></i>{t('care.invoiceForm.manageCatalog')}
                            </Link>
                            <button type="button" className="btn btn-sm btn-outline-primary" onClick={addLine}>
                                <i className="fas fa-plus me-1"></i>{t('common.add')}
                            </button>
                        </div>
                    </div>
                    <div className="card-body p-0">
                        <div className="table-responsive">
                            <table className="table mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th style={{ minWidth: 200 }}>{t('care.invoiceForm.description')}</th>
                                        <th style={{ width: 90 }}>{t('care.invoiceForm.qty')}</th>
                                        <th style={{ width: 120 }}>{t('care.invoiceForm.unitPrice')}</th>
                                        <th style={{ width: 90 }}>{t('care.invoiceForm.discountPercent')}</th>
                                        <th style={{ width: 90 }}>{t('care.invoiceForm.vatPercent')}</th>
                                        <th style={{ width: 120 }}>{t('common.total')}</th>
                                        <th style={{ width: 50 }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {form.lines.map((line, idx) => (
                                        <tr key={idx}>
                                            <td>
                                                <CatalogLineInput value={line.description} token={token}
                                                    onChange={v => handleLineChange(idx, 'description', v)}
                                                    onPick={item => pickCatalogItem(idx, item)} />
                                                {line.reference_id ? (
                                                    <small className="text-success">
                                                        <i className={`fas ${line.reference_type === 'product' ? 'fa-pills' : 'fa-tags'} me-1`} />
                                                        {line.reference_type === 'product' ? t('care.invoiceForm.fromProduct') : t('care.invoiceForm.fromCatalog')}
                                                    </small>
                                                ) : line.description.trim().length > 1 && (
                                                    <Can perm="manageCatalog">
                                                        <button type="button" className="btn btn-link btn-sm p-0 small" onClick={() => addToCatalog(idx)}>
                                                            <i className="fas fa-plus me-1" />{t('care.invoiceForm.addToCatalog')}
                                                        </button>
                                                    </Can>
                                                )}
                                            </td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.quantity} onChange={e => handleLineChange(idx, 'quantity', e.target.value)} min="0" step="any" inputMode="decimal" /></td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.unit_price} onChange={e => handleLineChange(idx, 'unit_price', e.target.value)} min="0" step="any" inputMode="decimal" /></td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.discount_percent} onChange={e => handleLineChange(idx, 'discount_percent', e.target.value)} min="0" max="100" step="any" inputMode="decimal" /></td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.tax_rate} onChange={e => handleLineChange(idx, 'tax_rate', e.target.value)} min="0" max="100" step="any" inputMode="decimal" /></td>
                                            <td className="fw-bold text-end">{formatAmount(amounts[idx].total)}</td>
                                            <td>
                                                {form.lines.length > 1 && (
                                                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeLine(idx)}>
                                                        <i className="fas fa-trash"></i>
                                                    </button>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                                <tfoot className="table-light">
                                    <tr><td colSpan="5" className="text-end">{t('care.invoiceForm.subtotal')}</td><td className="text-end fw-bold">{formatAmount(subtotal)}</td><td></td></tr>
                                    <tr><td colSpan="5" className="text-end">{t('care.invoiceForm.discount')}</td><td className="text-end text-danger">-{formatAmount(totalDiscount)}</td><td></td></tr>
                                    <tr><td colSpan="5" className="text-end">{t('care.invoiceForm.vat')}</td><td className="text-end">{formatAmount(totalTax)}</td><td></td></tr>
                                    <tr><td colSpan="5" className="text-end fs-5">{t('care.invoiceForm.totalInclTax')}</td><td className="text-end fs-5 fw-bold">{formatAmount(grandTotal)} {form.currency}</td><td></td></tr>
                                </tfoot>
                            </table>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-body">
                        <label className="form-label">{t('common.notes')}</label>
                        <textarea className="form-control" name="notes" value={form.notes} onChange={handleChange} rows="2"></textarea>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    {isEdit && !['paid', 'cancelled', 'refunded'].includes(invoiceMeta.status) && !payment && !mobileMoney && (
                        <>
                            <button type="button" className="btn btn-success" onClick={openPayment}>
                                <i className="fas fa-money-bill-wave me-1"></i>{t('care.invoiceForm.recordPayment')}
                            </button>
                            <button type="button" className="btn btn-warning" onClick={() => setMobileMoney(true)} disabled={balanceDue <= 0}>
                                <i className="fas fa-mobile-alt me-1"></i>Mobile Money
                            </button>
                        </>
                    )}
                    <Link to="/clinic/invoices" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>

                {isEdit && mobileMoney && (
                    <MobileMoneyPayment
                        invoiceId={id}
                        balanceDue={balanceDue}
                        currency={form.currency}
                        defaultPhone={invoiceMeta.phone}
                        onClose={() => setMobileMoney(false)}
                        onPaid={() => { setToast({ type: 'success', message: t('care.invoiceForm.mobileMoneyReceived') }); setMobileMoney(false); loadInvoice(); }}
                    />
                )}

                {isEdit && payment && (
                    <div className="card form-card mt-3">
                        <div className="card-header"><h6 className="mb-0"><i className="fas fa-money-bill-wave me-2"></i>{t('care.invoiceForm.paymentBalance', { amount: balanceDue.toLocaleString(i18n.language), currency: form.currency })}</h6></div>
                        <div className="card-body">
                            <div className="row g-3 align-items-end">
                                <div className="col-md-3">
                                    <label className="form-label">{t('care.invoiceForm.amountRequired')}</label>
                                    <input type="number" min="0" step="any" className="form-control" value={payment.amount}
                                        onChange={e => setPayment(prev => ({ ...prev, amount: e.target.value }))} />
                                </div>
                                <div className="col-md-3">
                                    <label className="form-label">{t('care.invoiceForm.paymentMethod')}</label>
                                    <select className="form-select" value={payment.payment_method}
                                        onChange={e => setPayment(prev => ({ ...prev, payment_method: e.target.value }))}>
                                        {PAYMENT_METHODS.map(m => <option key={m} value={m}>{t(`enums.paymentMethod.${m}`)}</option>)}
                                    </select>
                                </div>
                                <div className="col-md-3">
                                    <label className="form-label">{t('care.invoiceForm.reference')}</label>
                                    <input type="text" className="form-control" value={payment.payment_reference}
                                        onChange={e => setPayment(prev => ({ ...prev, payment_reference: e.target.value }))}
                                        placeholder={t('care.invoiceForm.referencePlaceholder')} />
                                </div>
                                <div className="col-md-3 d-flex gap-2">
                                    <button type="button" className="btn btn-success" onClick={handlePay}><i className="fas fa-check me-1"></i>{t('care.invoiceForm.validate')}</button>
                                    <button type="button" className="btn btn-outline-secondary" onClick={() => setPayment(null)}>{t('common.close')}</button>
                                </div>
                            </div>
                        </div>
                    </div>
                )}

                {isEdit && invoiceMeta.payments.length > 0 && (
                    <div className="card form-card mt-3">
                        <div className="card-header"><h6 className="mb-0"><i className="fas fa-receipt me-2"></i>{t('care.invoiceForm.paymentsReceived', { amount: totalPaid.toLocaleString(i18n.language), currency: form.currency })}</h6></div>
                        <div className="card-body p-0">
                            <table className="table table-sm mb-0">
                                <thead><tr><th>{t('common.date')}</th><th>{t('care.invoiceForm.mode')}</th><th>{t('care.invoiceForm.reference')}</th><th className="text-end">{t('care.invoiceForm.amount')}</th></tr></thead>
                                <tbody>
                                    {invoiceMeta.payments.map(p => (
                                        <tr key={p.id}>
                                            <td>{p.payment_date ? new Date(p.payment_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td>{PAYMENT_METHODS.includes(p.payment_method) ? t(`enums.paymentMethod.${p.payment_method}`) : p.payment_method}</td>
                                            <td>{p.payment_reference || '-'}</td>
                                            <td className="text-end">{Number(p.amount).toLocaleString(i18n.language)}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </div>
                )}
            </form>
        </div>
    );
};

export default InvoiceForm;
