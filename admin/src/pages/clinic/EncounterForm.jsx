import React, { useState, useEffect, useRef, useCallback } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import AttachmentPanel from '../../components/AttachmentPanel';
import DownloadButton from '../../components/DownloadButton';
import RecordAction from '../../components/RecordAction';
import TagInput from '../../components/TagInput';

// procedures_performed / lab_tests_requested: JSON lists of names (older records may hold objects)
const asList = (v) => {
    let list = v;
    if (typeof v === 'string') { try { list = JSON.parse(v); } catch { list = []; } }
    return Array.isArray(list) ? list.map(x => (x && typeof x === 'object' ? (x.name || x.label || x.code || '') : String(x))).filter(Boolean) : [];
};
import { useTranslation } from 'react-i18next';

const EncounterForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        animal_id: '', party_id: '', appointment_id: searchParams.get('appointment_id') || '',
        encounter_date: new Date().toISOString().substring(0, 10), encounter_type: 'consultation',
        temperature: '', heart_rate: '', respiratory_rate: '', weight_kg: '',
        clinical_findings: '', diagnosis: '', plan: '',
        prescription_needed: false, hospitalization_needed: false, surgery_needed: false,
        case_status: 'open', follow_up_date: '', follow_up_notes: '', status: 'draft', vet_user_id: '',
        procedures_performed: [], lab_tests_requested: []
    });
    const [vets, setVets] = useState([]);
    const [animalSearch, setAnimalSearch] = useState('');
    const [animalResults, setAnimalResults] = useState([]);
    const [selectedAnimal, setSelectedAnimal] = useState(null);
    const [showAnimalDropdown, setShowAnimalDropdown] = useState(false);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    // AI Diagnostic state
    const [aiOpen, setAiOpen] = useState(false);
    const [clinicalSigns, setClinicalSigns] = useState([]);
    const [selectedSigns, setSelectedSigns] = useState([]);
    const [suggestions, setSuggestions] = useState([]);
    const [loadingSigns, setLoadingSigns] = useState(false);
    const [loadingSuggestions, setLoadingSuggestions] = useState(false);

    useEffect(() => {
        api.get('/v1/team?role=vet,owner,admin', token).then(res => { if (res.success) setVets(res.data || []); });
        if (isEdit) loadEncounter();
        if (searchParams.get('appointment_id')) loadAppointment(searchParams.get('appointment_id'));
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const isSigned = form.status === 'signed';
    // Status as saved: only a draft or ongoing consultation can be deleted
    const [savedStatus, setSavedStatus] = useState(null);

    const loadAppointment = async (aptId) => {
        const res = await api.get(`/v1/clinic/appointments/${aptId}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm(prev => ({ ...prev, animal_id: d.animal_id, party_id: d.party_id, vet_user_id: d.vet_user_id || prev.vet_user_id }));
            if (d.animal_name) {
                setSelectedAnimal({ id: d.animal_id, name: d.animal_name, owner_name: d.owner_name });
                setAnimalSearch(d.animal_name);
            }
        }
    };

    const loadEncounter = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/encounters/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setSavedStatus(d.status);
            setForm({
                animal_id: d.animal_id || '', party_id: d.party_id || '', appointment_id: d.appointment_id || '',
                encounter_date: d.encounter_date ? d.encounter_date.substring(0, 10) : '',
                encounter_type: d.encounter_type || 'consultation',
                temperature: d.temperature_c || d.temperature || '', heart_rate: d.heart_rate_bpm || d.heart_rate || '',
                respiratory_rate: d.resp_rate_bpm || d.respiratory_rate || '', weight_kg: d.weight_kg || '',
                clinical_findings: d.clinical_findings || '', diagnosis: d.diagnostic_hypotheses || d.diagnosis || '',
                plan: d.clinical_plan || d.plan || '',
                visit_reason: d.visit_reason || '',
                prescription_needed: d.prescription_needed || false,
                hospitalization_needed: d.hospitalization_needed || false,
                surgery_needed: d.surgery_needed || false,
                case_status: d.case_status || 'open',
                follow_up_date: d.follow_up_date ? d.follow_up_date.substring(0, 10) : '',
                follow_up_notes: d.owner_instructions || '', status: d.status || 'draft',
                vet_user_id: d.vet_user_id || '',
                procedures_performed: asList(d.procedures_performed),
                lab_tests_requested: asList(d.lab_tests_requested)
            });
            if (d.animal_name) {
                setSelectedAnimal({ id: d.animal_id, name: d.animal_name, owner_name: d.owner_name });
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
        setForm(prev => ({ ...prev, animal_id: animal.id, party_id: animal.owner_party_id || animal.owner_id || '' }));
        setShowAnimalDropdown(false);
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
    };

    const handleSubmit = async (e, sign = false) => {
        e.preventDefault();
        setSaving(true);
        const payload = {
            ...form,
            temperature_c: form.temperature || null,
            heart_rate_bpm: form.heart_rate || null,
            resp_rate_bpm: form.respiratory_rate || null,
            diagnostic_hypotheses: form.diagnosis || null,
            clinical_plan: form.plan || null,
            visit_reason: form.visit_reason || form.reason || null,
            history_presenting_complaint: form.history || null,
            owner_instructions: form.follow_up_notes || null,
        };
        // Remove frontend-only field names
        delete payload.temperature;
        delete payload.heart_rate;
        delete payload.respiratory_rate;
        delete payload.diagnosis;
        delete payload.plan;
        delete payload.history;
        delete payload.follow_up_notes;
        if (payload.status === 'signed') delete payload.status; // signing goes through POST /:id/sign
        let res = isEdit
            ? await api.put(`/v1/clinic/encounters/${id}`, payload, token)
            : await api.post('/v1/clinic/encounters', payload, token);
        if (res.success && sign) {
            const encounterId = isEdit ? id : res.data?.id;
            res = await api.post(`/v1/clinic/encounters/${encounterId}/sign`, {}, token);
        }
        if (res.success) {
            setToast({ type: 'success', message: sign ? t('clinic.encounterForm.signed') : (isEdit ? t('clinic.encounterForm.updated') : t('clinic.encounterForm.created')) });
            setTimeout(() => navigate('/clinic/encounters'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
        setSaving(false);
    };

    // --- AI Diagnostic Helpers ---

    const loadClinicalSigns = useCallback(async () => {
        if (clinicalSigns.length > 0) return; // already loaded
        setLoadingSigns(true);
        const res = await api.get('/v1/reference/clinical-signs', token);
        if (res.success) {
            setClinicalSigns(res.data || []);
        }
        setLoadingSigns(false);
    }, [clinicalSigns.length, token]);

    const handleAiToggle = () => {
        const next = !aiOpen;
        setAiOpen(next);
        if (next) loadClinicalSigns();
    };

    const handleSignToggle = (signId) => {
        setSelectedSigns(prev => {
            if (prev.includes(signId)) {
                return prev.filter(id => id !== signId);
            }
            return [...prev, signId];
        });
    };

    // Fetch suggestions when selected signs change
    useEffect(() => {
        if (selectedSigns.length === 0) {
            setSuggestions([]);
            return;
        }
        const fetchSuggestions = async () => {
            setLoadingSuggestions(true);
            const res = await api.get(`/v1/reference/suggestions?signs=${selectedSigns.join(',')}`, token);
            if (res.success) {
                setSuggestions(res.data || []);
            }
            setLoadingSuggestions(false);
        };
        const debounce = setTimeout(fetchSuggestions, 300);
        return () => clearTimeout(debounce);
    }, [selectedSigns, token]);

    const useSuggestion = (disease) => {
        const current = form.diagnosis.trim();
        const diseaseName = disease.name || disease.name_fr || '';
        if (current && !current.includes(diseaseName)) {
            setForm(prev => ({ ...prev, diagnosis: current + '\n' + diseaseName }));
        } else if (!current) {
            setForm(prev => ({ ...prev, diagnosis: diseaseName }));
        }
    };

    const getConfidenceLevel = (matchCount, totalSelected) => {
        const ratio = matchCount / totalSelected;
        if (ratio >= 0.8) return { label: 'Elevée', color: 'success', percent: Math.round(ratio * 100) };
        if (ratio >= 0.5) return { label: 'Moyenne', color: 'warning', percent: Math.round(ratio * 100) };
        return { label: 'Faible', color: 'secondary', percent: Math.round(ratio * 100) };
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
                <Link to="/clinic/encounters">{t('nav.encounters')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('clinic.common.newFeminine')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-notes-medical me-2" />{isEdit ? t('clinic.encounterForm.editTitle') : t('clinic.encounterForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (
                        <DownloadButton endpoint={`/v1/clinic/exports/encounters/${id}/pdf`} inline className="btn btn-outline-secondary btn-sm">
                            <i className="fas fa-file-pdf me-1" />PDF
                        </DownloadButton>
                    )}
                    {isEdit && ['draft', 'in_progress'].includes(savedStatus) && (
                        <RecordAction endpoint={`/v1/clinic/encounters/${id}`} label={t('ui.records.delete')}
                            title={t('ui.records.deleteEncounter.title')} message={t('ui.records.deleteEncounter.message')}
                            onDone={() => navigate('/clinic/encounters')} />
                    )}
                    <Link to="/clinic/encounters" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                {/* Patient */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-paw me-2"></i>{t('clinic.common.patient')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6 position-relative">
                                <label className="form-label">{t('clinic.common.searchAnimal')} *</label>
                                <input type="text" className="form-control" value={animalSearch}
                                    onChange={e => searchAnimals(e.target.value)}
                                    onFocus={() => animalResults.length > 0 && setShowAnimalDropdown(true)}
                                    placeholder={t('clinic.common.animalPlaceholder')} required={!form.animal_id} />
                                {selectedAnimal && <small className="text-success"><i className="fas fa-check me-1"></i>{t('clinic.common.selectedAnimalOwner', { name: selectedAnimal.name, owner: selectedAnimal.owner_name || t('clinic.common.notAvailable') })}</small>}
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
                                <label className="form-label">{t('common.date')} *</label>
                                <input type="date" className="form-control" name="encounter_date" value={form.encounter_date} onChange={handleChange} required />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.vet')}</label>
                                <select className="form-select" name="vet_user_id" value={form.vet_user_id} onChange={handleChange}>
                                    <option value="">{t('clinic.encounterForm.myself')}</option>
                                    {vets.map(v => <option key={v.id} value={v.id}>{v.first_name} {v.last_name}</option>)}
                                </select>
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.type')}</label>
                                <select className="form-select" name="encounter_type" value={form.encounter_type} onChange={handleChange}>
                                    <option value="consultation">{t('enums.appointmentType.consultation')}</option>
                                    <option value="emergency">{t('enums.appointmentType.emergency')}</option>
                                    <option value="follow_up">{t('enums.appointmentType.follow_up')}</option>
                                    <option value="surgery">{t('enums.appointmentType.surgery')}</option>
                                    <option value="vaccination">{t('enums.appointmentType.vaccination')}</option>
                                </select>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Signes vitaux */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-heartbeat me-2"></i>{t('clinic.encounterForm.vitals')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.encounterForm.temperature')}</label>
                                <input type="number" className="form-control" name="temperature" value={form.temperature} onChange={handleChange} step="0.1" />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.encounterForm.heartRate')}</label>
                                <input type="number" className="form-control" name="heart_rate" value={form.heart_rate} onChange={handleChange} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.encounterForm.respRate')}</label>
                                <input type="number" className="form-control" name="respiratory_rate" value={form.respiratory_rate} onChange={handleChange} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.weightKg')}</label>
                                <input type="number" className="form-control" name="weight_kg" value={form.weight_kg} onChange={handleChange} step="0.1" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Examen clinique */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-stethoscope me-2"></i>{t('clinic.encounterForm.clinicalExam')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-12">
                                <label className="form-label">{t('clinic.encounterForm.findings')}</label>
                                <textarea className="form-control" name="clinical_findings" value={form.clinical_findings} onChange={handleChange} rows="4"></textarea>
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('clinic.encounterForm.diagnosis')}</label>
                                <textarea className="form-control" name="diagnosis" value={form.diagnosis} onChange={handleChange} rows="3"></textarea>
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('clinic.encounterForm.plan')}</label>
                                <textarea className="form-control" name="plan" value={form.plan} onChange={handleChange} rows="3"></textarea>
                            </div>
                            <div className="col-md-4">
                                <div className="form-check">
                                    <input className="form-check-input" type="checkbox" name="prescription_needed" checked={form.prescription_needed} onChange={handleChange} id="prescNeeded" />
                                    <label className="form-check-label" htmlFor="prescNeeded">{t('clinic.encounterForm.prescriptionNeeded')}</label>
                                </div>
                            </div>
                            <div className="col-md-4">
                                <div className="form-check">
                                    <input className="form-check-input" type="checkbox" name="hospitalization_needed" checked={form.hospitalization_needed} onChange={handleChange} id="hospNeeded" />
                                    <label className="form-check-label" htmlFor="hospNeeded">{t('clinic.encounterForm.hospitalizationNeeded')}</label>
                                </div>
                            </div>
                            <div className="col-md-4">
                                <div className="form-check">
                                    <input className="form-check-input" type="checkbox" name="surgery_needed" checked={form.surgery_needed} onChange={handleChange} id="surgNeeded" />
                                    <label className="form-check-label" htmlFor="surgNeeded">{t('clinic.encounterForm.surgeryNeeded')}</label>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* AI Diagnostic Suggestions */}
                <div className="card form-card mb-3 border-info">
                    <div className="card-header bg-light d-flex justify-content-between align-items-center"
                         style={{ cursor: 'pointer' }}
                         onClick={handleAiToggle}>
                        <h6 className="mb-0 text-info">
                            <i className="fas fa-robot me-2"></i>{t('clinic.encounterForm.aiTitle')}
                        </h6>
                        <i className={`fas fa-chevron-${aiOpen ? 'up' : 'down'} text-muted`}></i>
                    </div>
                    {aiOpen && (
                        <div className="card-body">
                            {/* Clinical signs selector */}
                            <div className="mb-3">
                                <label className="form-label fw-semibold">
                                    <i className="fas fa-search-plus me-1"></i>{t('clinic.encounterForm.observedSigns')}
                                </label>
                                {loadingSigns ? (
                                    <div className="text-center py-2 text-muted">
                                        <i className="fas fa-spinner fa-spin me-1"></i>{t('clinic.encounterForm.loadingSigns')}
                                    </div>
                                ) : (
                                    <div className="border rounded p-2" style={{ maxHeight: 200, overflowY: 'auto' }}>
                                        {clinicalSigns.length === 0 ? (
                                            <div className="text-muted small text-center py-2">{t('clinic.encounterForm.noSigns')}</div>
                                        ) : (
                                            <div className="d-flex flex-wrap gap-1">
                                                {clinicalSigns.map(sign => (
                                                    <button
                                                        key={sign.id}
                                                        type="button"
                                                        className={`btn btn-sm ${selectedSigns.includes(sign.id) ? 'btn-info text-white' : 'btn-outline-secondary'}`}
                                                        onClick={() => handleSignToggle(sign.id)}
                                                    >
                                                        {selectedSigns.includes(sign.id) && <i className="fas fa-check me-1"></i>}
                                                        {sign.name || sign.name_fr}
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                    </div>
                                )}
                                {selectedSigns.length > 0 && (
                                    <small className="text-muted mt-1 d-block">
                                        {t('clinic.encounterForm.selectedSigns', { count: selectedSigns.length })}
                                        <button type="button" className="btn btn-link btn-sm p-0 ms-2 text-decoration-none"
                                                onClick={() => { setSelectedSigns([]); setSuggestions([]); }}>
                                            {t('clinic.encounterForm.clearAll')}
                                        </button>
                                    </small>
                                )}
                            </div>

                            {/* Suggestions */}
                            {selectedSigns.length > 0 && (
                                <div>
                                    <label className="form-label fw-semibold">
                                        <i className="fas fa-lightbulb me-1 text-warning"></i>{t('clinic.encounterForm.suggested')}
                                    </label>
                                    {loadingSuggestions ? (
                                        <div className="text-center py-2 text-muted">
                                            <i className="fas fa-spinner fa-spin me-1"></i>{t('clinic.encounterForm.analyzing')}
                                        </div>
                                    ) : suggestions.length === 0 ? (
                                        <div className="text-muted small border rounded p-3 text-center">
                                            <i className="fas fa-info-circle me-1"></i>
                                            {t('clinic.encounterForm.noSuggestion')}
                                        </div>
                                    ) : (
                                        <div className="list-group">
                                            {suggestions.map(disease => {
                                                const conf = getConfidenceLevel(disease.match_count, selectedSigns.length);
                                                return (
                                                    <div key={disease.id} className="list-group-item d-flex justify-content-between align-items-center">
                                                        <div className="flex-grow-1">
                                                            <div className="fw-semibold">{disease.name || disease.name_fr}</div>
                                                            <div className="d-flex align-items-center gap-2 mt-1">
                                                                <small className="text-muted">
                                                                    {t('clinic.encounterForm.match', { matched: disease.match_count, total: selectedSigns.length })}
                                                                </small>
                                                                <span className={`badge bg-${conf.color}`}>
                                                                    {t('clinic.encounterForm.confidence', { percent: conf.percent })}
                                                                </span>
                                                            </div>
                                                            <div className="progress mt-1" style={{ height: 4 }}>
                                                                <div className={`progress-bar bg-${conf.color}`}
                                                                     style={{ width: `${conf.percent}%` }}></div>
                                                            </div>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            className="btn btn-sm btn-outline-success ms-3"
                                                            onClick={() => useSuggestion(disease)}
                                                            title={t('clinic.encounterForm.useDiagnosis')}
                                                        >
                                                            <i className="fas fa-plus me-1"></i>{t('clinic.encounterForm.use')}
                                                        </button>
                                                    </div>
                                                );
                                            })}
                                        </div>
                                    )}
                                    <small className="text-muted d-block mt-2">
                                        <i className="fas fa-exclamation-circle me-1"></i>
                                        {t('clinic.encounterForm.disclaimer')}
                                    </small>
                                </div>
                            )}
                        </div>
                    )}
                </div>

                {/* Actes et analyses */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-list-check me-2"></i>{t('clinic.encounterForm.actsTitle')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6">
                                <label className="form-label" htmlFor="procedures">{t('clinic.encounterForm.procedures')}</label>
                                <TagInput id="procedures" value={form.procedures_performed || []} disabled={isSigned}
                                    placeholder={t('clinic.encounterForm.proceduresPlaceholder')}
                                    onChange={v => setForm(prev => ({ ...prev, procedures_performed: v }))} />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label" htmlFor="labTests">{t('clinic.encounterForm.labTests')}</label>
                                <TagInput id="labTests" value={form.lab_tests_requested || []} disabled={isSigned}
                                    placeholder={t('clinic.encounterForm.labTestsPlaceholder')}
                                    onChange={v => setForm(prev => ({ ...prev, lab_tests_requested: v }))} />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Suivi */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-redo me-2"></i>{t('clinic.encounterForm.followUp')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.encounterForm.caseStatus')}</label>
                                <select className="form-select" name="case_status" value={form.case_status} onChange={handleChange}>
                                    <option value="open">{t('enums.caseStatus.open')}</option>
                                    <option value="monitoring">{t('enums.caseStatus.monitoring')}</option>
                                    <option value="resolved">{t('enums.caseStatus.resolved')}</option>
                                    <option value="referred">{t('enums.caseStatus.referred')}</option>
                                    <option value="deceased">{t('enums.caseStatus.deceased')}</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.encounterForm.followUpDate')}</label>
                                <input type="date" className="form-control" name="follow_up_date" value={form.follow_up_date} onChange={handleChange} />
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('clinic.encounterForm.followUpNotes')}</label>
                                <textarea className="form-control" name="follow_up_notes" value={form.follow_up_notes} onChange={handleChange} rows="2"></textarea>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    {isSigned ? (
                        <span className="text-success align-self-center"><i className="fas fa-lock me-1"></i>{t('clinic.encounterForm.signedLocked')}</span>
                    ) : (
                        <>
                            <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                                {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                            </button>
                            <button type="button" className="btn btn-success" disabled={saving} onClick={(e) => handleSubmit(e, true)}>
                                <i className="fas fa-signature me-1"></i>{t('clinic.encounterForm.saveAndSign')}
                            </button>
                        </>
                    )}
                    <Link to="/clinic/encounters" className="btn btn-outline-secondary">{isSigned ? t('common.back') : t('common.cancel')}</Link>
                </div>
            </form>

            {isEdit && <AttachmentPanel entityType="encounter" entityId={Number(id)} />}
        </div>
    );
};

export default EncounterForm;
