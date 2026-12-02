import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';

const StockMovementForm = () => {
    const { t, i18n } = useTranslation();
    const navigate = useNavigate();
    const token = getToken();

    const [form, setForm] = useState({
        movement_type: 'adjustment_out', product_id: '', lot_id: '',
        to_location_id: '', quantity: 1, reason: ''
    });
    const [products, setProducts] = useState([]);
    const [locations, setLocations] = useState([]);
    const [lots, setLots] = useState([]);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchProducts();
        api.get('/v1/pharmacy/stock/locations', token).then(res => { if (res.success) setLocations(res.data || []); });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (form.product_id) fetchLots(form.product_id);
        else setLots([]);
    }, [form.product_id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchProducts = async () => {
        const res = await api.get('/v1/pharmacy/products?limit=1000', token);
        if (res.success) setProducts(res.data || []);
    };

    const fetchLots = async (productId) => {
        const res = await api.get(`/v1/pharmacy/stock/lots?product_id=${productId}`, token);
        if (res.success) setLots(res.data || []);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        // Without a lot the backend records the movement but cannot change any quantity
        if (!form.lot_id) {
            setToast({ type: 'danger', message: t('pharmacy.stockMovementForm.selectLot') });
            return;
        }
        if (form.movement_type === 'transfer' && !form.to_location_id) {
            setToast({ type: 'danger', message: t('pharmacy.stockMovementForm.selectDestination') });
            return;
        }
        const lot = lots.find(l => String(l.id) === String(form.lot_id));
        const payload = {
            movement_type: form.movement_type,
            product_id: form.product_id,
            lot_id: form.lot_id,
            quantity: Number(form.quantity),
            reason: form.reason,
            from_location_id: lot?.location_id || null,
            to_location_id: form.movement_type === 'transfer' ? form.to_location_id : null
        };
        setSaving(true);
        const res = await api.post('/v1/pharmacy/stock/movements', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: t('pharmacy.stockMovementForm.saved') });
            setTimeout(() => navigate('/pharmacy/stock'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
        setSaving(false);
    };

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
                <Link to="/pharmacy/stock">{t('nav.stock')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('pharmacy.common.movement')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-exchange-alt me-2" />{t('pharmacy.stockMovementForm.title')}</h4>
                <Link to="/pharmacy/stock" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-arrow-left me-1" />{t('common.back')}
                </Link>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-info-circle me-2"></i>{t('pharmacy.stockMovementForm.details')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.stockMovementForm.movementType')}</label>
                                <select className="form-select" name="movement_type" value={form.movement_type} onChange={handleChange} required>
                                    <option value="adjustment_out">{t('pharmacy.stockMovementForm.types.adjustment_out')}</option>
                                    <option value="adjustment_in">{t('pharmacy.stockMovementForm.types.adjustment_in')}</option>
                                    <option value="transfer">{t('pharmacy.stockMovementForm.types.transfer')}</option>
                                    <option value="damaged">{t('pharmacy.stockMovementForm.types.damaged')}</option>
                                    <option value="return">{t('pharmacy.stockMovementForm.types.return')}</option>
                                    <option value="expired">{t('pharmacy.stockMovementForm.types.expired')}</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.productRequired')}</label>
                                <select className="form-select" name="product_id" value={form.product_id} onChange={handleChange} required>
                                    <option value="">{t('common.select')}</option>
                                    {products.map(p => <option key={p.id} value={p.id}>{p.name} ({p.sku})</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.stockMovementForm.lotRequired')}</label>
                                <select className="form-select" name="lot_id" value={form.lot_id} onChange={handleChange} required>
                                    <option value="">{t('common.select')}</option>
                                    {lots.map(l => (
                                        <option key={l.id} value={l.id}>
                                            {l.expiry_date
                                                ? t('pharmacy.common.lotLocationOptionExpiry', { lot: l.lot_number || t('pharmacy.common.na'), location: l.location_name || '-', qty: l.quantity_on_hand, date: new Date(l.expiry_date).toLocaleDateString(i18n.language) })
                                                : t('pharmacy.common.lotLocationOption', { lot: l.lot_number || t('pharmacy.common.na'), location: l.location_name || '-', qty: l.quantity_on_hand })}
                                        </option>
                                    ))}
                                </select>
                            </div>
                            {form.movement_type === 'transfer' && (
                                <>
                                    <div className="col-md-4">
                                        <label className="form-label">{t('pharmacy.stockMovementForm.destination')}</label>
                                        <select className="form-select" name="to_location_id" value={form.to_location_id} onChange={handleChange} required>
                                            <option value="">{t('common.select')}</option>
                                            {locations.map(loc => <option key={loc.id} value={loc.id}>{loc.name}</option>)}
                                        </select>
                                    </div>
                                </>
                            )}
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.common.quantityRequired')}</label>
                                <input type="number" className="form-control" name="quantity" value={form.quantity} onChange={handleChange} min="1" required />
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('pharmacy.stockMovementForm.reasonRequired')}</label>
                                <textarea className="form-control" name="reason" value={form.reason} onChange={handleChange} rows="3" required></textarea>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/pharmacy/stock" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default StockMovementForm;
