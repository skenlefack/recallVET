import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// SERVICE_CATEGORY enum (backend/validators/enums.js), labels in enums.serviceCategory
export const SERVICE_CATEGORIES = ['consultation', 'vaccination', 'surgery', 'hospitalization', 'lab', 'imaging', 'care', 'other'];

const emptyForm = (taxRate = 0) => ({ code: '', name: '', category: 'consultation', unit_price: '', tax_rate: taxRate });
const num = (v) => parseFloat(String(v ?? '').replace(',', '.')) || 0;

const ServiceCatalog = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [services, setServices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(25);
    const [totalItems, setTotalItems] = useState(0);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [showInactive, setShowInactive] = useState(false);
    const searchTimeout = useRef(null);

    const [showModal, setShowModal] = useState(false);
    const [editId, setEditId] = useState(null);
    const [form, setForm] = useState(emptyForm());
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    const [deactivateId, setDeactivateId] = useState(null);
    const [deactivating, setDeactivating] = useState(false);
    const [deactivateError, setDeactivateError] = useState(null);
    // The clinic's VAT rate (its own, or its country's): proposed for a new service
    const [taxRate, setTaxRate] = useState(0);

    useEffect(() => {
        api.get('/v1/tenant', token).then(res => { if (res.success) setTaxRate(Number(res.data?.effective_tax_rate) || 0); });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        fetchServices();
    }, [currentPage, itemsPerPage, category, showInactive]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchServices = async (term = search) => {
        setLoading(true);
        const params = new URLSearchParams({ page: currentPage, limit: itemsPerPage });
        if (term) params.set('search', term);
        if (category) params.set('category', category);
        if (!showInactive) params.set('active', 'true');
        const res = await api.get(`/v1/clinic/catalog?${params}`, token);
        if (res.success) {
            setServices(res.data || []);
            setTotalItems(res.pagination?.total || 0);
        }
        setLoading(false);
    };

    const onSearch = (value) => {
        setSearch(value);
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        searchTimeout.current = setTimeout(() => { setCurrentPage(1); fetchServices(value); }, 300);
    };

    const openModal = (service = null) => {
        setEditId(service?.id || null);
        setForm(service
            ? { code: service.code || '', name: service.name, category: service.category, unit_price: Number(service.unit_price), tax_rate: Number(service.tax_rate) }
            : emptyForm(taxRate));
        setShowModal(true);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        const payload = { ...form, code: form.code.trim() || null, unit_price: num(form.unit_price), tax_rate: num(form.tax_rate) };
        const res = editId
            ? await api.put(`/v1/clinic/catalog/${editId}`, payload, token)
            : await api.post('/v1/clinic/catalog', payload, token);
        setSaving(false);
        if (res.success) {
            setToast({ type: 'success', message: editId ? t('care.serviceCatalog.updated') : t('care.serviceCatalog.created') });
            setShowModal(false);
            fetchServices();
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
    };

    const confirmDeactivate = async () => {
        setDeactivating(true);
        setDeactivateError(null);
        const res = await api.delete(`/v1/clinic/catalog/${deactivateId}`, token);
        setDeactivating(false);
        if (!res.success) { setDeactivateError(apiErrorMessage(res, t('care.serviceCatalog.deactivateFailed'))); return; }
        setDeactivateId(null);
        setToast({ type: 'success', message: t('care.serviceCatalog.deactivated') });
        fetchServices();
    };

    const reactivate = async (service) => {
        const res = await api.put(`/v1/clinic/catalog/${service.id}`, { is_active: true }, token);
        setToast(res.success
            ? { type: 'success', message: t('care.serviceCatalog.reactivated') }
            : { type: 'danger', message: res.message || t('common.error') });
        if (res.success) fetchServices();
    };

    const money = (v) => new Intl.NumberFormat(i18n.language).format(Number(v) || 0);
    const inclTax = (price, rate) => num(price) * (1 + num(rate) / 100);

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
                <span>{t('care.serviceCatalog.title')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-tags" />{t('care.serviceCatalog.title')} <span className="badge bg-light text-dark ms-2" style={{ fontSize: '0.75rem' }}>{totalItems}</span></h4>
                <Can perm="manageCatalog">
                    <button className="btn btn-rv-primary" onClick={() => openModal()}>
                        <i className="fas fa-plus me-1"></i>{t('care.serviceCatalog.new')}
                    </button>
                </Can>
            </div>
            <p className="text-muted small">{t('care.serviceCatalog.subtitle')}</p>

            <div className="card mb-3">
                <div className="card-body row g-2 align-items-center">
                    <div className="col-md-5">
                        <input type="search" className="form-control" value={search} onChange={e => onSearch(e.target.value)}
                            placeholder={t('care.serviceCatalog.searchPlaceholder')} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={category} onChange={e => { setCategory(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.serviceCatalog.allCategories')}</option>
                            {SERVICE_CATEGORIES.map(c => <option key={c} value={c}>{t(`enums.serviceCategory.${c}`)}</option>)}
                        </select>
                    </div>
                    <div className="col-md-4">
                        <div className="form-check">
                            <input type="checkbox" className="form-check-input" id="showInactive" checked={showInactive}
                                onChange={e => { setShowInactive(e.target.checked); setCurrentPage(1); }} />
                            <label className="form-check-label" htmlFor="showInactive">{t('care.serviceCatalog.showInactive')}</label>
                        </div>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : services.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-tags empty-icon" />
                            <p>{t('care.serviceCatalog.empty')}</p>
                            <button className="btn btn-rv-primary btn-sm" onClick={() => openModal()}>
                                <i className="fas fa-plus me-1" />{t('care.serviceCatalog.new')}
                            </button>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('care.serviceCatalog.code')}</th>
                                        <th>{t('care.serviceCatalog.name')}</th>
                                        <th>{t('care.serviceCatalog.category')}</th>
                                        <th className="text-end">{t('care.serviceCatalog.unitPrice')}</th>
                                        <th className="text-end">{t('care.serviceCatalog.vatPercent')}</th>
                                        <th className="text-end">{t('care.serviceCatalog.priceInclTax')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {services.map(s => (
                                        <tr key={s.id} className={s.is_active ? '' : 'text-muted'}>
                                            <td>{s.code || '-'}</td>
                                            <td>
                                                <strong>{s.name}</strong>
                                                {!s.is_active && <span className="badge bg-secondary ms-2">{t('care.serviceCatalog.inactive')}</span>}
                                            </td>
                                            <td>{t(`enums.serviceCategory.${s.category}`)}</td>
                                            <td className="text-end">{money(s.unit_price)}</td>
                                            <td className="text-end">{Number(s.tax_rate).toLocaleString(i18n.language)}</td>
                                            <td className="text-end fw-bold">{money(Math.round(inclTax(s.unit_price, s.tax_rate)))}</td>
                                            <td>
                                                <Can perm="manageCatalog">
                                                <div className="btn-group-actions">
                                                    <button className="btn btn-sm btn-outline-primary" title={t('common.edit')} onClick={() => openModal(s)}>
                                                        <i className="fas fa-edit"></i>
                                                    </button>
                                                    {s.is_active ? (
                                                        <button className="btn btn-sm btn-outline-danger" title={t('care.serviceCatalog.deactivate')}
                                                            onClick={() => { setDeactivateError(null); setDeactivateId(s.id); }}>
                                                            <i className="fas fa-ban"></i>
                                                        </button>
                                                    ) : (
                                                        <button className="btn btn-sm btn-outline-success" title={t('care.serviceCatalog.reactivate')} onClick={() => reactivate(s)}>
                                                            <i className="fas fa-rotate-left"></i>
                                                        </button>
                                                    )}
                                                </div>
                                                </Can>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
                {totalItems > 0 && (
                    <div className="card-footer">
                        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
                            totalItems={totalItems} itemsPerPage={itemsPerPage}
                            onPageChange={setCurrentPage} onItemsPerPageChange={v => { setItemsPerPage(v); setCurrentPage(1); }}
                            itemName={t('care.serviceCatalog.itemName')} />
                    </div>
                )}
            </div>

            {showModal && (
                <div className="modal show d-block" style={{ backgroundColor: 'rgba(0,0,0,0.5)' }}>
                    <div className="modal-dialog">
                        <div className="modal-content">
                            <form onSubmit={handleSubmit}>
                                <div className="modal-header">
                                    <h5 className="modal-title">{editId ? t('care.serviceCatalog.editTitle') : t('care.serviceCatalog.new')}</h5>
                                    <button type="button" className="btn-close" onClick={() => setShowModal(false)}></button>
                                </div>
                                <div className="modal-body">
                                    <div className="row g-3">
                                        <div className="col-md-8">
                                            <label className="form-label">{t('care.serviceCatalog.nameRequired')}</label>
                                            <input type="text" className="form-control" name="name" value={form.name} onChange={handleChange} required maxLength={255} autoFocus />
                                        </div>
                                        <div className="col-md-4">
                                            <label className="form-label">{t('care.serviceCatalog.code')}</label>
                                            <input type="text" className="form-control" name="code" value={form.code} onChange={handleChange} maxLength={30} />
                                        </div>
                                        <div className="col-12">
                                            <label className="form-label">{t('care.serviceCatalog.category')}</label>
                                            <select className="form-select" name="category" value={form.category} onChange={handleChange}>
                                                {SERVICE_CATEGORIES.map(c => <option key={c} value={c}>{t(`enums.serviceCategory.${c}`)}</option>)}
                                            </select>
                                        </div>
                                        <div className="col-md-4">
                                            <label className="form-label">{t('care.serviceCatalog.unitPrice')}</label>
                                            <input type="number" className="form-control" name="unit_price" value={form.unit_price} onChange={handleChange}
                                                min="0" step="any" inputMode="decimal" required />
                                        </div>
                                        <div className="col-md-4">
                                            <label className="form-label">{t('care.serviceCatalog.vatPercent')}</label>
                                            <input type="number" className="form-control" name="tax_rate" value={form.tax_rate} onChange={handleChange}
                                                min="0" max="100" step="any" inputMode="decimal" />
                                        </div>
                                        <div className="col-md-4">
                                            <label className="form-label">{t('care.serviceCatalog.priceInclTax')}</label>
                                            <input type="text" className="form-control" value={money(Math.round(inclTax(form.unit_price, form.tax_rate)))} readOnly disabled />
                                        </div>
                                    </div>
                                </div>
                                <div className="modal-footer">
                                    <button type="button" className="btn btn-outline-secondary" onClick={() => setShowModal(false)}>{t('common.cancel')}</button>
                                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                                        {saving ? <span className="spinner-border spinner-border-sm"></span> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                                    </button>
                                </div>
                            </form>
                        </div>
                    </div>
                </div>
            )}
            <ConfirmModal
                show={!!deactivateId}
                title={t('care.serviceCatalog.deactivateTitle')}
                message={t('care.serviceCatalog.deactivateMessage')}
                confirmLabel={t('care.serviceCatalog.deactivate')}
                busy={deactivating}
                error={deactivateError}
                onConfirm={confirmDeactivate}
                onCancel={() => setDeactivateId(null)}
            />
        </div>
    );
};

export default ServiceCatalog;
