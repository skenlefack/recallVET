import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';

const emptyLine = () => ({ product_id: '', po_line_id: null, lot_number: '', batch: '', expiry_date: '', quantity: 1, unit_cost: 0, location: '' });

const GoodsReceiptForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const [searchParams] = useSearchParams();

    const [form, setForm] = useState({
        po_id: '', supplier_id: '', receipt_date: new Date().toISOString().substring(0, 10),
        notes: '', lines: [emptyLine()]
    });
    const [purchaseOrders, setPurchaseOrders] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [products, setProducts] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchPOs();
        fetchSuppliers();
        fetchProducts();
        api.get('/v1/pharmacy/stock/locations', token).then(res => { if (res.success) setLocations(res.data || []); });
        if (isEdit) loadReceipt();
        else if (searchParams.get('po_id')) handlePOChange(searchParams.get('po_id'));
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchPOs = async () => {
        // Only orders sent to the supplier can be received
        const [submitted, partial] = await Promise.all([
            api.get('/v1/pharmacy/purchase-orders?status=submitted&limit=100', token),
            api.get('/v1/pharmacy/purchase-orders?status=partially_received&limit=100', token)
        ]);
        const res = { success: submitted.success || partial.success, data: [...(submitted.data || []), ...(partial.data || [])] };
        if (res.success) setPurchaseOrders(res.data || []);
    };

    const fetchSuppliers = async () => {
        const res = await api.get('/v1/pharmacy/suppliers?limit=1000', token);
        if (res.success) setSuppliers(res.data || []);
    };

    const fetchProducts = async () => {
        const res = await api.get('/v1/pharmacy/products?limit=1000', token);
        if (res.success) setProducts(res.data || []);
    };

    const loadReceipt = async () => {
        setLoading(true);
        const res = await api.get(`/v1/pharmacy/goods-receipts/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                po_id: d.po_id || '', supplier_id: d.supplier_id || '',
                receipt_date: d.receipt_date ? d.receipt_date.substring(0, 10) : '',
                notes: d.notes || '', lines: d.lines && d.lines.length > 0 ? d.lines.map(l => ({
                    ...l, batch: l.batch_number || '', quantity: l.quantity_received, location: l.location_id || '',
                    expiry_date: l.expiry_date ? l.expiry_date.substring(0, 10) : ''
                })) : [emptyLine()]
            });
        }
        setLoading(false);
    };

    const handlePOChange = async (poId) => {
        setForm(prev => ({ ...prev, po_id: poId }));
        if (!poId) return;
        const res = await api.get(`/v1/pharmacy/purchase-orders/${poId}`, token);
        if (res.success && res.data) {
            const po = res.data;
            setForm(prev => ({
                ...prev,
                supplier_id: po.supplier_id || '',
                lines: (po.lines || [])
                    .map(l => ({
                        product_id: l.product_id || '', po_line_id: l.id, lot_number: '', batch: '', expiry_date: '',
                        // Propose the quantity still to be received on this order line
                        quantity: Math.max((Number(l.quantity_ordered) || 0) - (Number(l.quantity_received) || 0), 0),
                        unit_cost: l.unit_cost || 0, location: ''
                    }))
                    .filter(l => l.quantity > 0)
            }));
        }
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

    const addLine = () => setForm(prev => ({ ...prev, lines: [...prev.lines, emptyLine()] }));
    const removeLine = (index) => {
        if (form.lines.length <= 1) return;
        setForm(prev => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        // A recorded receipt has already created stock lots and movements: it is read-only
        if (isEdit) return;
        if (form.lines.some(l => !l.location)) {
            setToast({ type: 'danger', message: t('pharmacy.goodsReceiptForm.locationRequired') });
            return;
        }
        // Map form state to the API contract
        const payload = {
            po_id: form.po_id || null,
            supplier_id: form.supplier_id || null,
            receipt_date: form.receipt_date,
            notes: form.notes,
            lines: form.lines.filter(l => l.product_id).map(l => ({
                product_id: l.product_id,
                po_line_id: form.po_id ? l.po_line_id : null,
                lot_number: l.lot_number || null,
                batch_number: l.batch || null,
                expiry_date: l.expiry_date || null,
                quantity_received: Number(l.quantity),
                unit_cost: Number(l.unit_cost) || 0,
                location_id: l.location
            }))
        };
        setSaving(true);
        const res = await api.post('/v1/pharmacy/goods-receipts', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: t('pharmacy.goodsReceiptForm.saved') });
            setTimeout(() => navigate('/pharmacy/goods-receipts'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
        setSaving(false);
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
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/pharmacy/stock">{t('nav.pharmacy')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/pharmacy/goods-receipts">{t('nav.goodsReceipts')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('pharmacy.common.newFeminine')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-box-open me-2" />{isEdit ? t('pharmacy.goodsReceiptForm.titleEdit') : t('pharmacy.goodsReceiptList.title')}</h4>
                <Link to="/pharmacy/goods-receipts" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-arrow-left me-1" />{t('common.back')}
                </Link>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-file-alt me-2"></i>{t('pharmacy.goodsReceiptForm.reference')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.goodsReceiptForm.purchaseOrderOptional')}</label>
                                <select className="form-select" value={form.po_id} onChange={e => handlePOChange(e.target.value)}>
                                    <option value="">{t('pharmacy.goodsReceiptForm.noPo')}</option>
                                    {purchaseOrders.map(po => <option key={po.id} value={po.id}>{po.po_number || po.id} - {po.supplier_name}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.supplierRequired')}</label>
                                <select className="form-select" name="supplier_id" value={form.supplier_id} onChange={handleChange} required>
                                    <option value="">{t('common.select')}</option>
                                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.goodsReceiptForm.receiptDate')}</label>
                                <input type="date" className="form-control" name="receipt_date" value={form.receipt_date} onChange={handleChange} required />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0"><i className="fas fa-list me-2"></i>{t('pharmacy.goodsReceiptForm.lines')}</h6>
                        <button type="button" className="btn btn-sm btn-outline-primary" onClick={addLine}>
                            <i className="fas fa-plus me-1"></i>{t('common.add')}
                        </button>
                    </div>
                    <div className="card-body">
                        {form.lines.map((line, idx) => (
                            <div key={idx} className="border rounded p-3 mb-3">
                                <div className="d-flex justify-content-between mb-2">
                                    <strong>{t('pharmacy.goodsReceiptForm.line', { n: idx + 1 })}</strong>
                                    {form.lines.length > 1 && (
                                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeLine(idx)}>
                                            <i className="fas fa-trash"></i>
                                        </button>
                                    )}
                                </div>
                                <div className="row g-2">
                                    <div className="col-md-4">
                                        <select className="form-select form-select-sm" value={line.product_id}
                                            onChange={e => handleLineChange(idx, 'product_id', e.target.value)} required>
                                            <option value="">{t('pharmacy.common.productRequired')}</option>
                                            {products.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
                                        </select>
                                    </div>
                                    <div className="col-md-2">
                                        <input type="text" className="form-control form-control-sm" placeholder={t('pharmacy.common.lotNumber')} value={line.lot_number}
                                            onChange={e => handleLineChange(idx, 'lot_number', e.target.value)} />
                                    </div>
                                    <div className="col-md-2">
                                        <input type="text" className="form-control form-control-sm" placeholder={t('pharmacy.common.batch')} value={line.batch}
                                            onChange={e => handleLineChange(idx, 'batch', e.target.value)} />
                                    </div>
                                    <div className="col-md-2">
                                        <input type="date" className="form-control form-control-sm" placeholder={t('pharmacy.common.expiration')} value={line.expiry_date}
                                            onChange={e => handleLineChange(idx, 'expiry_date', e.target.value)} title={t('pharmacy.common.expiryDate')} />
                                    </div>
                                    <div className="col-md-1">
                                        <input type="number" className="form-control form-control-sm" placeholder={t('pharmacy.common.qtyShort')} value={line.quantity}
                                            onChange={e => handleLineChange(idx, 'quantity', e.target.value)} min="1" />
                                    </div>
                                    <div className="col-md-1">
                                        <input type="number" className="form-control form-control-sm" placeholder={t('pharmacy.goodsReceiptForm.cost')} value={line.unit_cost}
                                            onChange={e => handleLineChange(idx, 'unit_cost', e.target.value)} min="0" />
                                    </div>
                                    <div className="col-md-3">
                                        <select className="form-select form-select-sm" value={line.location} required
                                            onChange={e => handleLineChange(idx, 'location', e.target.value)}>
                                            <option value="">{t('pharmacy.goodsReceiptForm.locationPlaceholder')}</option>
                                            {locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                                        </select>
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-body">
                        <label className="form-label">{t('common.notes')}</label>
                        <textarea className="form-control" name="notes" value={form.notes} onChange={handleChange} rows="2"></textarea>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    {!isEdit && (
                        <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                            {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                        </button>
                    )}
                    {isEdit && <span className="text-muted align-self-center"><i className="fas fa-lock me-1"></i>{t('pharmacy.goodsReceiptForm.readOnly')}</span>}
                    <Link to="/pharmacy/goods-receipts" className="btn btn-outline-secondary">{isEdit ? t('common.back') : t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default GoodsReceiptForm;
