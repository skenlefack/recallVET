import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import { ActiveToggle } from '../../components/RecordAction';

const SupplierForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;

    const [form, setForm] = useState({
        name: '', contact_person: '', email: '', phone: '', address_line: '',
        city: '', country_code: 'CM', tax_id: '', payment_terms_days: 30, notes: ''
    });
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        if (isEdit) loadSupplier();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadSupplier = async () => {
        setLoading(true);
        const res = await api.get(`/v1/pharmacy/suppliers/${id}`, token);
        if (res.success && res.data) setForm(prev => ({ ...prev, ...res.data }));
        setLoading(false);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        const res = isEdit
            ? await api.put(`/v1/pharmacy/suppliers/${id}`, form, token)
            : await api.post('/v1/pharmacy/suppliers', form, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('pharmacy.supplierForm.updated') : t('pharmacy.supplierForm.created') });
            setTimeout(() => navigate('/pharmacy/suppliers'), 1000);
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
                <Link to="/pharmacy/suppliers">{t('nav.suppliers')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-truck me-2" />{isEdit ? t('pharmacy.supplierForm.titleEdit') : t('pharmacy.supplierList.newSupplier')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && <ActiveToggle endpoint={`/v1/pharmacy/suppliers/${id}`} perm="manageStock" name={form.name}
                        active={form.is_active === undefined || !!Number(form.is_active)}
                        onChange={active => setForm(prev => ({ ...prev, is_active: active ? 1 : 0 }))} />}
                    <Link to="/pharmacy/suppliers" className="btn btn-outline-secondary btn-sm">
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
                                <label className="form-label">{t('pharmacy.common.nameRequired')}</label>
                                <input type="text" className="form-control" name="name" value={form.name} onChange={handleChange} required />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">{t('pharmacy.supplierForm.contactPerson')}</label>
                                <input type="text" className="form-control" name="contact_person" value={form.contact_person} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.email')}</label>
                                <input type="email" className="form-control" name="email" value={form.email} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.phone')}</label>
                                <input type="text" className="form-control" name="phone" value={form.phone} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.supplierForm.taxId')}</label>
                                <input type="text" className="form-control" name="tax_id" value={form.tax_id} onChange={handleChange} />
                            </div>
                            <div className="col-md-12">
                                <label className="form-label">{t('pharmacy.supplierForm.address')}</label>
                                <input type="text" className="form-control" name="address_line" value={form.address_line} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.common.city')}</label>
                                <input type="text" className="form-control" name="city" value={form.city} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.supplierForm.country')}</label>
                                <input type="text" className="form-control" name="country_code" value={form.country_code} onChange={e => handleChange({ target: { name: 'country_code', value: e.target.value.toUpperCase().slice(0, 2) } })} maxLength={2} placeholder="CM" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('pharmacy.supplierForm.paymentTerms')}</label>
                                <input type="number" className="form-control" name="payment_terms_days" value={form.payment_terms_days} onChange={handleChange} min="0" />
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('common.notes')}</label>
                                <textarea className="form-control" name="notes" value={form.notes} onChange={handleChange} rows="3"></textarea>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/pharmacy/suppliers" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default SupplierForm;
