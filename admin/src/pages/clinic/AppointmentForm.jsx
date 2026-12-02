import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { validateRequired, validateForm } from '../../utils/validation';
import { useTranslation } from 'react-i18next';

const AppointmentForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        animal_id: '', party_id: '', vet_user_id: '', scheduled_date: '', start_time: '', end_time: '',
        appointment_type: 'consultation', urgency: 'normal', reason: '', notes: ''
    });
    const [animalSearch, setAnimalSearch] = useState('');
    const [animalResults, setAnimalResults] = useState([]);
    const [selectedAnimal, setSelectedAnimal] = useState(null);
    const [showAnimalDropdown, setShowAnimalDropdown] = useState(false);
    const [vets, setVets] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [errors, setErrors] = useState({});

    useEffect(() => {
        fetchVets();
        if (isEdit) loadAppointment();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchVets = async () => {
        const res = await api.get('/v1/team?role=vet,owner,admin', token);
        if (res.success) setVets(res.data || []);
    };

    const loadAppointment = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/appointments/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setForm({
                animal_id: d.animal_id || '', party_id: d.party_id || '', vet_user_id: d.vet_user_id || '',
                scheduled_date: d.scheduled_date ? d.scheduled_date.substring(0, 10) : '',
                start_time: d.start_time ? d.start_time.substring(0, 5) : '', end_time: d.end_time ? d.end_time.substring(0, 5) : '',
                appointment_type: d.appointment_type || 'consultation', urgency: d.urgency_level || d.urgency || 'normal',
                reason: d.reason || '', notes: d.notes || ''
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
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
        setErrors(prev => ({ ...prev, [name]: null }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validationErrors = validateForm(form, {
            animal_id: [(v) => validateRequired(v, t('clinic.common.animal'))],
            vet_user_id: [(v) => validateRequired(v, t('clinic.common.vet'))],
            scheduled_date: [(v) => validateRequired(v, t('common.date'))],
        });
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }
        setSaving(true);
        const payload = { ...form, urgency_level: form.urgency };
        delete payload.urgency;
        const res = isEdit
            ? await api.put(`/v1/clinic/appointments/${id}`, payload, token)
            : await api.post('/v1/clinic/appointments', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('clinic.appointmentForm.updated') : t('clinic.appointmentForm.created') });
            setTimeout(() => navigate('/clinic/appointments'), 1000);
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
                <Link to="/clinic/appointments">{t('nav.appointments')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-calendar-plus me-2" />{isEdit ? t('clinic.appointmentForm.editTitle') : t('clinic.appointmentForm.newTitle')}</h4>
                <Link to="/clinic/appointments" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                </Link>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-paw me-2"></i>{t('clinic.common.patient')}</h6></div>
                    <div className="card-body">
                        <div className="position-relative">
                            <label className="form-label">{t('clinic.common.searchAnimal')} *</label>
                            <input type="text" className={`form-control ${errors.animal_id ? 'is-invalid' : ''}`} value={animalSearch}
                                onChange={e => { searchAnimals(e.target.value); setErrors(prev => ({ ...prev, animal_id: null })); }}
                                onFocus={() => animalResults.length > 0 && setShowAnimalDropdown(true)}
                                placeholder={t('clinic.common.animalPlaceholder')} />
                            {errors.animal_id && <div className="invalid-feedback">{errors.animal_id}</div>}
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
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-clock me-2"></i>{t('clinic.appointmentForm.planning')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.vet')} *</label>
                                <select className={`form-select ${errors.vet_user_id ? 'is-invalid' : ''}`} name="vet_user_id" value={form.vet_user_id} onChange={handleChange}>
                                    <option value="">{t('clinic.common.selectPlaceholder')}</option>
                                    {vets.map(v => <option key={v.id} value={v.id}>{v.first_name} {v.last_name}</option>)}
                                </select>
                                {errors.vet_user_id && <div className="invalid-feedback">{errors.vet_user_id}</div>}
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('common.date')} *</label>
                                <input type="date" className={`form-control ${errors.scheduled_date ? 'is-invalid' : ''}`} name="scheduled_date" value={form.scheduled_date} onChange={handleChange} />
                                {errors.scheduled_date && <div className="invalid-feedback">{errors.scheduled_date}</div>}
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.appointmentForm.startTime')}</label>
                                <input type="time" className="form-control" name="start_time" value={form.start_time} onChange={handleChange} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.appointmentForm.endTime')}</label>
                                <input type="time" className="form-control" name="end_time" value={form.end_time} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.appointmentForm.appointmentType')}</label>
                                <select className="form-select" name="appointment_type" value={form.appointment_type} onChange={handleChange}>
                                    <option value="consultation">{t('enums.appointmentType.consultation')}</option>
                                    <option value="vaccination">{t('enums.appointmentType.vaccination')}</option>
                                    <option value="surgery">{t('enums.appointmentType.surgery')}</option>
                                    <option value="follow_up">{t('enums.appointmentType.follow_up')}</option>
                                    <option value="grooming">{t('enums.appointmentType.grooming')}</option>
                                    <option value="other">{t('enums.appointmentType.other')}</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.common.urgency')}</label>
                                <select className="form-select" name="urgency" value={form.urgency} onChange={handleChange}>
                                    <option value="normal">{t('enums.urgency.normal')}</option>
                                    <option value="urgent">{t('enums.urgency.urgent')}</option>
                                    <option value="emergency">{t('enums.urgency.emergency')}</option>
                                </select>
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('clinic.common.reason')}</label>
                                <textarea className="form-control" name="reason" value={form.reason} onChange={handleChange} rows="2"></textarea>
                            </div>
                            <div className="col-12">
                                <label className="form-label">{t('common.notes')}</label>
                                <textarea className="form-control" name="notes" value={form.notes} onChange={handleChange} rows="2"></textarea>
                            </div>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/clinic/appointments" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default AppointmentForm;
