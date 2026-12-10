import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import { ActiveToggle } from '../../components/RecordAction';

// Units offered in the form, labels in enums.productUnit
const FORM_UNITS = ['unit', 'box', 'bottle', 'vial', 'sachet', 'kg', 'l', 'ml'];

const ProductForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;

    const [form, setForm] = useState({
        name: '', generic_name: '', category_id: '', sku: '', barcode: '',
        unit: 'unit', unit_price: 0, vat_rate: 19.25,
        is_prescription_only: false, is_vaccine: false,
        storage_conditions: '', reorder_level: 10
    });
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const [categories, setCategories] = useState([]);

    useEffect(() => {
        api.get('/v1/pharmacy/products/categories', token).then(res => { if (res.success) setCategories(res.data || []); });
        if (isEdit) loadProduct();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadProduct = async () => {
        setLoading(true);
        const res = await api.get(`/v1/pharmacy/products/${id}`, token);
        if (res.success && res.data) {
            // Drop read-only / joined columns the update endpoint does not accept
            const { species_applicable, category_name, created_at, updated_at, tenant_id, ...data } = res.data;
            setForm(prev => ({ ...prev, ...data, category_id: data.category_id || '' }));
        }
        setLoading(false);
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        const res = isEdit
            ? await api.put(`/v1/pharmacy/products/${id}`, form, token)
            : await api.post('/v1/pharmacy/products', form, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('pharmacy.productForm.updated') : t('pharmacy.productForm.created') });
            setTimeout(() => navigate('/pharmacy/products'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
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
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/pharmacy/products">{t('nav.products')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-pills me-2" />{isEdit ? t('pharmacy.productForm.titleEdit') : t('pharmacy.productList.newProduct')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && <ActiveToggle endpoint={`/v1/pharmacy/products/${id}`} perm="manageStock" name={form.name}
                        active={form.is_active === undefined || !!Number(form.is_active)}
                        onChange={active => setForm(prev => ({ ...prev, is_active: active ? 1 : 0 }))} />}
                    <Link to="/pharmacy/products" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-info-circle me-2"></i>{t('pharmacy.common.information')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6">
                                <label className="form-label">{t('pharmacy.productForm.name')}</label>
                                <input type="text" className="form-control" name="name" value={form.name} onChange={handleChange} required />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">{t('pharmacy.productForm.genericName')}</label>
                                <input type="text" className="form-control" name="generic_name" value={form.generic_name} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.category')}</label>
                                <select className="form-select" name="category_id" value={form.category_id} onChange={handleChange}>
                                    <option value="">{t('common.select')}</option>
                                    {categories.map(c => <option key={c.id} value={c.id}>{c.name || c.name_fr}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">SKU</label>
                                <input type="text" className="form-control" name="sku" value={form.sku} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.productForm.barcode')}</label>
                                <input type="text" className="form-control" name="barcode" value={form.barcode} onChange={handleChange} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-money-bill me-2"></i>{t('pharmacy.productForm.pricing')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.common.unit')}</label>
                                <select className="form-select" name="unit" value={form.unit} onChange={handleChange}>
                                    {FORM_UNITS.map(u => <option key={u} value={u}>{t(`enums.productUnit.${u}`)}</option>)}
                                </select>
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.productForm.unitPrice')}</label>
                                <input type="number" className="form-control" name="unit_price" value={form.unit_price} onChange={handleChange} min="0" />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.productForm.vatRate')}</label>
                                <input type="number" className="form-control" name="vat_rate" value={form.vat_rate} onChange={handleChange} min="0" step="0.01" />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('pharmacy.productForm.reorderLevel')}</label>
                                <input type="number" className="form-control" name="reorder_level" value={form.reorder_level} onChange={handleChange} min="0" />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-cog me-2"></i>{t('pharmacy.productForm.properties')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <div className="form-check">
                                    <input className="form-check-input" type="checkbox" name="is_prescription_only" checked={form.is_prescription_only} onChange={handleChange} id="prescOnly" />
                                    <label className="form-check-label" htmlFor="prescOnly">{t('pharmacy.productForm.prescriptionOnly')}</label>
                                </div>
                            </div>
                            <div className="col-md-4">
                                <div className="form-check">
                                    <input className="form-check-input" type="checkbox" name="is_vaccine" checked={form.is_vaccine} onChange={handleChange} id="isVaccine" />
                                    <label className="form-check-label" htmlFor="isVaccine">{t('pharmacy.productForm.isVaccine')}</label>
                                </div>
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('pharmacy.productForm.storageConditions')}</label>
                                <input type="text" className="form-control" name="storage_conditions" value={form.storage_conditions} onChange={handleChange}
                                    placeholder={t('pharmacy.productForm.storagePlaceholder')} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/pharmacy/products" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default ProductForm;
