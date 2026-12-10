import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import { useTranslation } from 'react-i18next';

// value is what the API stores (French), labelKey the translation in care.common.labTestType
const testTypes = [
    { value: 'Hématologie', labelKey: 'hematology' },
    { value: 'Biochimie', labelKey: 'biochemistry' },
    { value: 'Parasitologie', labelKey: 'parasitology' },
    { value: 'Microbiologie', labelKey: 'microbiology' },
    { value: 'Imagerie', labelKey: 'imaging' },
    { value: 'Autre', labelKey: 'other' }
];
const LAB_STATUSES = ['requested', 'in_progress', 'completed', 'cancelled'];
const PRIORITIES = ['routine', 'urgent'];

const LabRequestForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        animal_id: '', test_type: 'Hématologie', test_name: '', priority: 'routine', notes: '', status: 'requested'
    });
    const [animalSearch, setAnimalSearch] = useState('');
    const [animalResults, setAnimalResults] = useState([]);
    const [selectedAnimal, setSelectedAnimal] = useState(null);
    const [showAnimalDropdown, setShowAnimalDropdown] = useState(false);
    const [results, setResults] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        if (isEdit) loadRequest();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadRequest = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/lab/requests/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                animal_id: d.animal_id || '', test_type: d.test_type || 'Hématologie',
                test_name: d.test_name || '', priority: d.priority || 'routine',
                notes: d.notes || '', status: d.status || 'requested'
            });
            if (d.animal_name) {
                setSelectedAnimal({ id: d.animal_id, name: d.animal_name });
                setAnimalSearch(d.animal_name);
            }
            if (d.results) setResults(d.results);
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
        setForm(prev => ({ ...prev, animal_id: animal.id }));
        setShowAnimalDropdown(false);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setSaving(true);
        const payload = isEdit ? { test_type: form.test_type, test_name: form.test_name, priority: form.priority, notes: form.notes, status: form.status } : form;
        const res = isEdit
            ? await api.put(`/v1/clinic/lab/requests/${id}`, payload, token)
            : await api.post('/v1/clinic/lab/requests', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('care.labRequestForm.updated') : t('care.labRequestForm.created') });
            setTimeout(() => navigate('/clinic/lab'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
        setSaving(false);
    };

    // --- Results management ---
    const [newResult, setNewResult] = useState({ parameter_name: '', result_value: '', unit: '', reference_range: '', is_abnormal: false });
    const [savingResult, setSavingResult] = useState(false);

    const handleResultChange = (e) => {
        const { name, value, type, checked } = e.target;
        setNewResult(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const addResult = async () => {
        if (!newResult.parameter_name) return;
        setSavingResult(true);
        const res = await api.post(`/v1/clinic/lab/requests/${id}/results`, { results: [newResult] }, token);
        if (res.success) {
            setNewResult({ parameter_name: '', result_value: '', unit: '', reference_range: '', is_abnormal: false });
            // Reload results
            const rr = await api.get(`/v1/clinic/lab/requests/${id}/results`, token);
            if (rr.success) setResults(rr.data || []);
            setToast({ type: 'success', message: t('care.labRequestForm.resultAdded') });
        } else {
            setToast({ type: 'danger', message: res.message || t('common.error') });
        }
        setSavingResult(false);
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
                <Link to="/clinic/lab">{t('nav.lab')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('care.labRequestForm.breadcrumbNew')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-flask me-2" />{isEdit ? t('care.labRequestForm.editTitle') : t('care.labRequestForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (
                        <DownloadButton endpoint={`/v1/clinic/exports/lab/${id}/pdf`} inline className="btn btn-outline-secondary btn-sm">
                            <i className="fas fa-file-pdf me-1" />PDF
                        </DownloadButton>
                    )}
                    <Link to="/clinic/lab" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-paw me-2"></i>{t('care.common.patient')}</h6></div>
                    <div className="card-body">
                        <div className="position-relative">
                            <label className="form-label">{t('care.common.searchAnimal')}</label>
                            <input type="text" className="form-control" value={animalSearch}
                                onChange={e => searchAnimals(e.target.value)}
                                onFocus={() => animalResults.length > 0 && setShowAnimalDropdown(true)}
                                placeholder={t('care.common.animalPlaceholder')} required={!form.animal_id}
                                disabled={isEdit} />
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
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-vial me-2"></i>{t('care.labRequestForm.analysis')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('care.labRequestForm.testType')}</label>
                                <select className="form-select" name="test_type" value={form.test_type} onChange={handleChange} required>
                                    {testTypes.map(tt => <option key={tt.value} value={tt.value}>{t(`care.common.labTestType.${tt.labelKey}`)}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('care.labRequestForm.testName')}</label>
                                <input type="text" className="form-control" name="test_name" value={form.test_name} onChange={handleChange} required />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('care.labRequestForm.priority')}</label>
                                <select className="form-select" name="priority" value={form.priority} onChange={handleChange}>
                                    {PRIORITIES.map(k => <option key={k} value={k}>{t(`care.common.labPriority.${k}`)}</option>)}
                                </select>
                            </div>
                            {isEdit && (
                                <div className="col-md-4">
                                    <label className="form-label">{t('common.status')}</label>
                                    <select className="form-select" name="status" value={form.status} onChange={handleChange}>
                                        {LAB_STATUSES.map(k => <option key={k} value={k}>{t(`care.common.labStatus.${k}`)}</option>)}
                                    </select>
                                </div>
                            )}
                            <div className="col-12">
                                <label className="form-label">{t('common.notes')}</label>
                                <textarea className="form-control" name="notes" value={form.notes} onChange={handleChange} rows="3"></textarea>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2 mb-3">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/clinic/lab" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>

            {isEdit && (
                <div className="card form-card mb-3">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0"><i className="fas fa-poll me-2"></i>{t('care.labRequestForm.results')}</h6>
                    </div>
                    <div className="card-body">
                        {results.length > 0 && (
                            <div className="table-responsive mb-3">
                                <table className="table table-sm table-bordered mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>{t('care.labRequestForm.parameter')}</th>
                                            <th>{t('care.labRequestForm.value')}</th>
                                            <th>{t('care.labRequestForm.unit')}</th>
                                            <th>{t('care.labRequestForm.reference')}</th>
                                            <th>{t('care.labRequestForm.abnormal')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {results.map(r => (
                                            <tr key={r.id} className={r.is_abnormal ? 'table-danger' : ''}>
                                                <td>{r.parameter_name}</td>
                                                <td><strong>{r.result_value || '-'}</strong></td>
                                                <td>{r.unit || '-'}</td>
                                                <td>{r.reference_range || '-'}</td>
                                                <td>{r.is_abnormal ? <i className="fas fa-exclamation-triangle text-danger"></i> : <i className="fas fa-check text-success"></i>}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}

                        <h6 className="mt-3 mb-2">{t('care.labRequestForm.addResult')}</h6>
                        <div className="row g-2 align-items-end">
                            <div className="col-md-3">
                                <label className="form-label">{t('care.labRequestForm.parameterRequired')}</label>
                                <input type="text" className="form-control form-control-sm" name="parameter_name" value={newResult.parameter_name} onChange={handleResultChange} />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.labRequestForm.value')}</label>
                                <input type="text" className="form-control form-control-sm" name="result_value" value={newResult.result_value} onChange={handleResultChange} />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.labRequestForm.unit')}</label>
                                <input type="text" className="form-control form-control-sm" name="unit" value={newResult.unit} onChange={handleResultChange} />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label">{t('care.labRequestForm.reference')}</label>
                                <input type="text" className="form-control form-control-sm" name="reference_range" value={newResult.reference_range} onChange={handleResultChange} />
                            </div>
                            <div className="col-md-1">
                                <div className="form-check mt-4">
                                    <input className="form-check-input" type="checkbox" name="is_abnormal" checked={newResult.is_abnormal} onChange={handleResultChange} id="isAbnormal" />
                                    <label className="form-check-label" htmlFor="isAbnormal">{t('care.labRequestForm.abnormal')}</label>
                                </div>
                            </div>
                            <div className="col-md-2">
                                <button type="button" className="btn btn-sm btn-rv-primary w-100" onClick={addResult} disabled={savingResult || !newResult.parameter_name}>
                                    {savingResult ? <span className="spinner-border spinner-border-sm"></span> : <><i className="fas fa-plus me-1"></i>{t('common.add')}</>}
                                </button>
                            </div>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
};

export default LabRequestForm;
