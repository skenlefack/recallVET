import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import AttachmentPanel from '../../components/AttachmentPanel';
import { useTranslation } from 'react-i18next';

// Administration routes, labels in care.prescriptionForm.route
const ROUTES = ['oral', 'injectable', 'topical', 'ophthalmic', 'otic'];

const emptyLine = () => ({ product_name: '', product_id: null, dosage: '', frequency: '', duration_days: '', quantity: '', route: 'oral', instructions: '' });

const PrescriptionForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        animal_id: '', prescription_date: new Date().toISOString().substring(0, 10), valid_until: '',
        lines: [emptyLine()]
    });
    const [animalSearch, setAnimalSearch] = useState('');
    const [animalResults, setAnimalResults] = useState([]);
    const [selectedAnimal, setSelectedAnimal] = useState(null);
    const [showAnimalDropdown, setShowAnimalDropdown] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [products, setProducts] = useState([]);

    useEffect(() => {
        // Pharmacy catalogue (if the plan includes it): linking a product lets the pharmacy dispense from stock
        api.get('/v1/pharmacy/products?limit=100', token).then(res => { if (res.success) setProducts(res.data || []); });
        if (isEdit) loadPrescription();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const handleProductName = (index, value) => {
        const match = products.find(p => p.name.toLowerCase() === value.trim().toLowerCase());
        setForm(prev => {
            const lines = [...prev.lines];
            lines[index] = { ...lines[index], product_name: value, product_id: match ? match.id : null };
            return { ...prev, lines };
        });
    };

    const loadPrescription = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/prescriptions/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                animal_id: d.animal_id || '',
                prescription_date: d.prescription_date ? d.prescription_date.substring(0, 10) : '',
                valid_until: d.valid_until ? d.valid_until.substring(0, 10) : '',
                lines: d.lines && d.lines.length > 0 ? d.lines : [emptyLine()]
            });
            if (d.animal_name) {
                setSelectedAnimal({ id: d.animal_id, name: d.animal_name });
                setAnimalSearch(d.animal_name);
            }
        }
        setLoading(false);
    };

    const searchAnimals = (value) => {
        setAnimalSearch(value);
        setShowAnimalDropdown(true);
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        if (value.length < 2) { setAnimalResults([]); return; }
        searchTimeout.current = setTimeout(async () => {
            const res = await api.get(`/v1/clinic/animals?search=${encodeURIComponent(value)}`, token);
            if (res.success) setAnimalResults(res.data || []);
        }, 300);
    };

    const selectAnimal = (animal) => {
        setSelectedAnimal(animal);
        setAnimalSearch(animal.name);
        setForm(prev => ({ ...prev, animal_id: animal.id, party_id: animal.owner_party_id || animal.owner_id }));
        setShowAnimalDropdown(false);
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
        setSaving(true);
        const res = isEdit
            ? await api.put(`/v1/clinic/prescriptions/${id}`, form, token)
            : await api.post('/v1/clinic/prescriptions', form, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('care.prescriptionForm.updated') : t('care.prescriptionForm.created') });
            setTimeout(() => navigate('/clinic/prescriptions'), 1000);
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
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/clinic/prescriptions">{t('nav.prescriptions')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('care.common.newFeminine')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-prescription me-2" />{isEdit ? t('care.prescriptionForm.editTitle') : t('care.prescriptionForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (
                        <DownloadButton endpoint={`/v1/clinic/exports/prescriptions/${id}/pdf`} inline
                           className="btn btn-outline-secondary btn-sm">
                            <i className="fas fa-file-pdf me-1" />PDF
                        </DownloadButton>
                    )}
                    <Link to="/clinic/prescriptions" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-paw me-2"></i>{t('care.prescriptionForm.patientAndDates')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6 position-relative">
                                <label className="form-label">{t('care.common.searchAnimal')}</label>
                                <input type="text" className="form-control" value={animalSearch}
                                    onChange={e => searchAnimals(e.target.value)}
                                    onFocus={() => animalResults.length > 0 && setShowAnimalDropdown(true)}
                                    placeholder={t('care.common.animalPlaceholder')} required={!form.animal_id} />
                                {selectedAnimal && <small className="text-success"><i className="fas fa-check me-1"></i>{selectedAnimal.name}</small>}
                                {showAnimalDropdown && animalResults.length > 0 && (
                                    <ul className="list-group position-absolute w-100" style={{ zIndex: 1000, maxHeight: 200, overflowY: 'auto' }}>
                                        {animalResults.map(a => (
                                            <li key={a.id} className="list-group-item list-group-item-action" style={{ cursor: 'pointer' }}
                                                onClick={() => selectAnimal(a)}>
                                                {a.name} <small className="text-muted">({a.species_name || ''}) - {a.owner_name || ''}</small>
                                            </li>
                                        ))}
                                    </ul>
                                )}
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('care.prescriptionForm.prescriptionDate')}</label>
                                <input type="date" className="form-control" name="prescription_date" value={form.prescription_date} onChange={handleChange} required />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('care.prescriptionForm.validUntil')}</label>
                                <input type="date" className="form-control" name="valid_until" value={form.valid_until} onChange={handleChange} />
                            </div>
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0"><i className="fas fa-pills me-2"></i>{t('care.prescriptionForm.lines')}</h6>
                        <button type="button" className="btn btn-sm btn-outline-primary" onClick={addLine}>
                            <i className="fas fa-plus me-1"></i>{t('care.prescriptionForm.addLine')}
                        </button>
                    </div>
                    <div className="card-body">
                        {form.lines.map((line, idx) => (
                            <div key={idx} className="border rounded p-3 mb-3 position-relative">
                                <div className="d-flex justify-content-between mb-2">
                                    <strong>{t('care.prescriptionForm.line', { number: idx + 1 })}</strong>
                                    {form.lines.length > 1 && (
                                        <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => removeLine(idx)}>
                                            <i className="fas fa-trash"></i>
                                        </button>
                                    )}
                                </div>
                                <datalist id="rx-products">
                                    {products.map(p => <option key={p.id} value={p.name} />)}
                                </datalist>
                                <div className="row g-2">
                                    <div className="col-md-4">
                                        <div className="input-group">
                                            <input type="text" className="form-control" placeholder={t('care.prescriptionForm.product')} value={line.product_name}
                                                list="rx-products" onChange={e => handleProductName(idx, e.target.value)} required />
                                            {line.product_id && (
                                                <span className="input-group-text text-success" title={t('care.prescriptionForm.linkedToStock')}><i className="fas fa-link" /></span>
                                            )}
                                        </div>
                                    </div>
                                    <div className="col-md-2">
                                        <input type="text" className="form-control" placeholder={t('care.prescriptionForm.dosage')} value={line.dosage}
                                            onChange={e => handleLineChange(idx, 'dosage', e.target.value)} />
                                    </div>
                                    <div className="col-md-2">
                                        <input type="text" className="form-control" placeholder={t('care.prescriptionForm.frequency')} value={line.frequency}
                                            onChange={e => handleLineChange(idx, 'frequency', e.target.value)} />
                                    </div>
                                    <div className="col-md-2">
                                        <input type="number" className="form-control" placeholder={t('care.prescriptionForm.durationDays')} value={line.duration_days}
                                            onChange={e => handleLineChange(idx, 'duration_days', e.target.value)} />
                                    </div>
                                    <div className="col-md-2">
                                        <input type="number" className="form-control" placeholder={t('care.prescriptionForm.quantity')} value={line.quantity}
                                            onChange={e => handleLineChange(idx, 'quantity', e.target.value)} />
                                    </div>
                                    <div className="col-md-3">
                                        <select className="form-select" value={line.route} onChange={e => handleLineChange(idx, 'route', e.target.value)}>
                                            {ROUTES.map(r => <option key={r} value={r}>{t(`care.prescriptionForm.route.${r}`)}</option>)}
                                        </select>
                                    </div>
                                    <div className="col-md-9">
                                        <input type="text" className="form-control" placeholder={t('care.prescriptionForm.instructions')} value={line.instructions}
                                            onChange={e => handleLineChange(idx, 'instructions', e.target.value)} />
                                    </div>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/clinic/prescriptions" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>

            {isEdit && <AttachmentPanel entityType="prescription" entityId={Number(id)} />}
        </div>
    );
};

export default PrescriptionForm;
