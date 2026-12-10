import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import useConfirm from '../../hooks/useConfirm';
import { useTranslation } from 'react-i18next';

const emptyLine = () => ({ product_id: '', product_name: '', quantity: 1, unit_cost: 0 });

const PurchaseOrderForm = () => {
    const { t, i18n } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;

    const [form, setForm] = useState({
        supplier_id: '', order_date: new Date().toISOString().substring(0, 10),
        expected_date: '', notes: '', lines: [emptyLine()]
    });
    const [suppliers, setSuppliers] = useState([]);
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const { confirm, dialog } = useConfirm();
    const [poStatus, setPoStatus] = useState('draft');

    useEffect(() => {
        fetchSuppliers();
        fetchProducts();
        if (isEdit) loadOrder();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchSuppliers = async () => {
        const res = await api.get('/v1/pharmacy/suppliers?limit=1000', token);
        if (res.success) setSuppliers(res.data || []);
    };

    const fetchProducts = async () => {
        const res = await api.get('/v1/pharmacy/products?limit=1000', token);
        if (res.success) setProducts(res.data || []);
    };

    const loadOrder = async () => {
        setLoading(true);
        const res = await api.get(`/v1/pharmacy/purchase-orders/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                supplier_id: d.supplier_id || '', order_date: d.order_date ? d.order_date.substring(0, 10) : '',
                expected_date: d.expected_delivery_date ? d.expected_delivery_date.substring(0, 10) : '',
                notes: d.notes || '',
                lines: d.lines && d.lines.length > 0
                    ? d.lines.map(l => ({ product_id: l.product_id, product_name: l.product_name || '', quantity: Number(l.quantity_ordered) || 0, unit_cost: Number(l.unit_cost) || 0 }))
                    : [emptyLine()]
            });
            setPoStatus(d.status || 'draft');
        }
        setLoading(false);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleLineChange = (index, field, value) => {
        setForm(prev => {
            const lines = [...prev.lines];
            if (field === 'product_id') {
                const prod = products.find(p => p.id === parseInt(value));
                lines[index] = { ...lines[index], product_id: value, product_name: prod ? prod.name : '' };
            } else {
                lines[index] = { ...lines[index], [field]: field === 'product_name' ? value : parseFloat(value) || 0 };
            }
            return { ...prev, lines };
        });
    };

    const addLine = () => setForm(prev => ({ ...prev, lines: [...prev.lines, emptyLine()] }));
    const removeLine = (index) => {
        if (form.lines.length <= 1) return;
        setForm(prev => ({ ...prev, lines: prev.lines.filter((_, i) => i !== index) }));
    };

    const total = form.lines.reduce((sum, l) => sum + l.quantity * l.unit_cost, 0);
    const formatAmount = (amount) => new Intl.NumberFormat(i18n.language).format(Math.round(amount));

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        // Map form state to the API contract
        const payload = {
            supplier_id: form.supplier_id,
            order_date: form.order_date || undefined,
            expected_delivery_date: form.expected_date || null,
            notes: form.notes,
            lines: form.lines
                .filter(l => l.product_id)
                .map(l => ({ product_id: l.product_id, quantity_ordered: Number(l.quantity), unit_cost: Number(l.unit_cost) || 0 }))
        };
        const res = isEdit
            ? await api.put(`/v1/pharmacy/purchase-orders/${id}`, payload, token)
            : await api.post('/v1/pharmacy/purchase-orders', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('pharmacy.purchaseOrderForm.updated') : t('pharmacy.purchaseOrderForm.created') });
            setTimeout(() => navigate('/pharmacy/purchase-orders'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
        setSaving(false);
    };

    const handleApprove = async () => {
        if (!id) return;
        const res = await api.post(`/v1/pharmacy/purchase-orders/${id}/submit`, {}, token);
        if (res.success) {
            setToast({ type: 'success', message: t('pharmacy.purchaseOrderForm.submitted') });
            setTimeout(() => navigate('/pharmacy/purchase-orders'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
    };

    const handleCancelPo = async () => {
        if (!id || !(await confirm({ title: t('pharmacy.purchaseOrderForm.cancelTitle'), message: t('pharmacy.purchaseOrderForm.cancelMessage'), confirmLabel: t('pharmacy.purchaseOrderForm.cancelPo'), cancelLabel: t('common.back') }))) return;
        const res = await api.post(`/v1/pharmacy/purchase-orders/${id}/cancel`, {}, token);
        if (res.success) {
            setToast({ type: 'success', message: t('pharmacy.purchaseOrderForm.cancelled') });
            setTimeout(() => navigate('/pharmacy/purchase-orders'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
    };

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>;

    return (
        <div className="container-fluid">
            {dialog}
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
                <Link to="/pharmacy/purchase-orders">{t('pharmacy.common.orders')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('pharmacy.common.newFeminine')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-file-alt me-2" />{isEdit ? t('pharmacy.purchaseOrderForm.titleEdit') : t('pharmacy.purchaseOrderForm.titleNew')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (
                        <DownloadButton endpoint={`/v1/clinic/exports/purchase-orders/${id}/pdf`} inline className="btn btn-outline-secondary btn-sm">
                            <i className="fas fa-file-pdf me-1" />PDF
                        </DownloadButton>
                    )}
                    <Link to="/pharmacy/purchase-orders" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-truck me-2"></i>{t('pharmacy.purchaseOrderForm.supplierAndDates')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.supplierRequired')}</label>
                                <select className="form-select" name="supplier_id" value={form.supplier_id} onChange={handleChange} required>
                                    <option value="">{t('common.select')}</option>
                                    {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                                </select>
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.purchaseOrderForm.orderDate')}</label>
                                <input type="date" className="form-control" name="order_date" value={form.order_date} onChange={handleChange} required />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.purchaseOrderForm.expectedDate')}</label>
                                <input type="date" className="form-control" name="expected_date" value={form.expected_date} onChange={handleChange} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0"><i className="fas fa-list me-2"></i>{t('pharmacy.common.lines')}</h6>
                        <button type="button" className="btn btn-sm btn-outline-primary" onClick={addLine}>
                            <i className="fas fa-plus me-1"></i>{t('common.add')}
                        </button>
                    </div>
                    <div className="card-body p-0">
                        <div className="table-responsive">
                            <table className="table mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th style={{ minWidth: 250 }}>{t('pharmacy.common.product')}</th>
                                        <th style={{ width: 100 }}>{t('pharmacy.common.quantity')}</th>
                                        <th style={{ width: 130 }}>{t('pharmacy.common.unitCost')}</th>
                                        <th style={{ width: 130 }}>{t('common.total')}</th>
                                        <th style={{ width: 50 }}></th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {form.lines.map((line, idx) => (
                                        <tr key={idx}>
                                            <td>
                                                <select className="form-select form-select-sm" value={line.product_id}
                                                    onChange={e => handleLineChange(idx, 'product_id', e.target.value)}>
                                                    <option value="">{t('common.select')}</option>
                                                    {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                                                </select>
                                            </td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.quantity} onChange={e => handleLineChange(idx, 'quantity', e.target.value)} min="1" /></td>
                                            <td><input type="number" className="form-control form-control-sm" value={line.unit_cost} onChange={e => handleLineChange(idx, 'unit_cost', e.target.value)} min="0" /></td>
                                            <td className="text-end fw-bold">{formatAmount(line.quantity * line.unit_cost)}</td>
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
                                    <tr><td colSpan="3" className="text-end fs-5">{t('common.total')}</td><td className="text-end fs-5 fw-bold">{formatAmount(total)} XAF</td><td></td></tr>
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
                    {isEdit && poStatus === 'draft' && (
                        <button type="button" className="btn btn-success" onClick={handleApprove}>
                            <i className="fas fa-paper-plane me-1"></i>{t('pharmacy.purchaseOrderForm.submit')}
                        </button>
                    )}
                    {isEdit && (poStatus === 'draft' || poStatus === 'submitted') && (
                        <button type="button" className="btn btn-outline-danger" onClick={handleCancelPo}>
                            <i className="fas fa-ban me-1"></i>{t('pharmacy.purchaseOrderForm.cancelPo')}
                        </button>
                    )}
                    {isEdit && (poStatus === 'submitted' || poStatus === 'partially_received') && (
                        <Link to={`/pharmacy/goods-receipts/new?po_id=${id}`} className="btn btn-outline-primary">
                            <i className="fas fa-truck-loading me-1"></i>{t('pharmacy.purchaseOrderForm.receive')}
                        </Link>
                    )}
                    <Link to="/pharmacy/purchase-orders" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default PurchaseOrderForm;
