import React, { useState, useEffect, useRef } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { validateRequired, validateForm } from '../../utils/validation';
import { useTranslation } from 'react-i18next';
import RecordAction from '../../components/RecordAction';

const AnimalForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const searchTimeout = useRef(null);

    const [form, setForm] = useState({
        owner_id: '', name: '', species_id: '', breed_id: '', sex: '', date_of_birth: '',
        color_markings: '', weight_kg: '', microchip_number: '', notes: ''
    });
    const [ownerSearch, setOwnerSearch] = useState('');
    const [ownerResults, setOwnerResults] = useState([]);
    const [selectedOwner, setSelectedOwner] = useState(null);
    const [showOwnerDropdown, setShowOwnerDropdown] = useState(false);
    const [speciesList, setSpeciesList] = useState([]);
    const [breedList, setBreedList] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [errors, setErrors] = useState({});
    const [archivedAt, setArchivedAt] = useState(null);

    useEffect(() => {
        fetchSpecies();
        if (isEdit) loadAnimal();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (form.species_id) fetchBreeds(form.species_id);
        else setBreedList([]);
    }, [form.species_id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchSpecies = async () => {
        const res = await api.get('/v1/clinic/ref/species', token);
        if (res.success) setSpeciesList(res.data || []);
    };

    const fetchBreeds = async (speciesId) => {
        const res = await api.get(`/v1/clinic/ref/breeds?species_id=${speciesId}`, token);
        if (res.success) setBreedList(res.data || []);
    };

    const loadAnimal = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/animals/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setArchivedAt(d.archived_at || null);
            setForm({
                owner_id: d.owner_id || '', name: d.name || '', species_id: d.species_id || '',
                breed_id: d.breed_id || '', sex: d.sex || '', date_of_birth: d.date_of_birth ? d.date_of_birth.substring(0, 10) : '',
                color_markings: d.color_markings || '', weight_kg: d.weight_kg || '',
                microchip_number: d.microchip_number || '', notes: d.notes || ''
            });
            if (d.owner_name) {
                setSelectedOwner({ id: d.owner_id, display_name: d.owner_name });
                setOwnerSearch(d.owner_name);
            }
        }
        setLoading(false);
    };

    const searchOwners = (value) => {
        setOwnerSearch(value);
        setShowOwnerDropdown(true);
        if (searchTimeout.current) clearTimeout(searchTimeout.current);
        if (value.length < 2) { setOwnerResults([]); return; }
        searchTimeout.current = setTimeout(async () => {
            const res = await api.get(`/v1/clinic/parties?search=${encodeURIComponent(value)}`, token);
            if (res.success) setOwnerResults(res.data || []);
        }, 300);
    };

    const selectOwner = (owner) => {
        setSelectedOwner(owner);
        setOwnerSearch(owner.display_name);
        setForm(prev => ({ ...prev, owner_id: owner.id }));
        setShowOwnerDropdown(false);
    };

    const handleChange = (e) => {
        const { name, value } = e.target;
        setForm(prev => ({ ...prev, [name]: value }));
        setErrors(prev => ({ ...prev, [name]: null }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validationErrors = validateForm(form, {
            name: [(v) => validateRequired(v, t('clinic.common.name'))],
            species_id: [(v) => validateRequired(v, t('clinic.common.species'))],
            owner_id: [(v) => validateRequired(v, t('clinic.common.owner'))],
        });
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }
        setSaving(true);
        const payload = { ...form, owner_party_id: form.owner_id };
        delete payload.owner_id;
        const res = isEdit
            ? await api.put(`/v1/clinic/animals/${id}`, payload, token)
            : await api.post('/v1/clinic/animals', payload, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('clinic.animalForm.updated') : t('clinic.animalForm.created') });
            setTimeout(() => navigate('/clinic/animals'), 1000);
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
                <Link to="/clinic/animals">{t('nav.animals')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-paw me-2" />{isEdit ? t('clinic.animalForm.editTitle') : t('clinic.animalForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && (archivedAt ? (
                        <RecordAction endpoint={`/v1/clinic/animals/${id}/restore`} method="post" variant="outline-success" icon="fas fa-box-open"
                            label={t('ui.records.restore')} title={t('ui.records.restore')} message={form.name}
                            onDone={() => setArchivedAt(null)} />
                    ) : (
                        <RecordAction endpoint={`/v1/clinic/animals/${id}`} icon="fas fa-box-archive" label={t('ui.records.archive')}
                            title={t('ui.records.archiveAnimal.title')} message={t('ui.records.archiveAnimal.message', { name: form.name })}
                            onDone={() => navigate('/clinic/animals')} />
                    ))}
                    <Link to="/clinic/animals" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>
            {archivedAt && <div className="alert alert-secondary"><i className="fas fa-box-archive me-2" />{t('ui.records.archivedBanner')}</div>}

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-user me-2"></i>{t('clinic.common.owner')}</h6></div>
                    <div className="card-body">
                        <div className="position-relative">
                            <label className="form-label">{t('clinic.animalForm.searchOwner')} *</label>
                            <input type="text" className={`form-control ${errors.owner_id ? 'is-invalid' : ''}`} value={ownerSearch}
                                onChange={e => { searchOwners(e.target.value); setErrors(prev => ({ ...prev, owner_id: null })); }}
                                onFocus={() => ownerResults.length > 0 && setShowOwnerDropdown(true)}
                                placeholder={t('clinic.animalForm.ownerPlaceholder')} />
                            {errors.owner_id && <div className="invalid-feedback">{errors.owner_id}</div>}
                            {selectedOwner && <small className="text-success"><i className="fas fa-check me-1"></i>{selectedOwner.display_name}</small>}
                            {showOwnerDropdown && ownerResults.length > 0 && (
                                <ul className="list-group position-absolute w-100" style={{ zIndex: 1000, maxHeight: 200, overflowY: 'auto' }}>
                                    {ownerResults.map(o => (
                                        <li key={o.id} className="list-group-item list-group-item-action" style={{ cursor: 'pointer' }}
                                            onClick={() => selectOwner(o)}>
                                            {o.display_name} <small className="text-muted">- {o.phone_primary || o.email || ''}</small>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    </div>
                </div>

                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-paw me-2"></i>{t('clinic.animalForm.information')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6">
                                <label className="form-label">{t('clinic.common.name')} *</label>
                                <input type="text" className={`form-control ${errors.name ? 'is-invalid' : ''}`} name="name" value={form.name} onChange={handleChange} />
                                {errors.name && <div className="invalid-feedback">{errors.name}</div>}
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.species')} *</label>
                                <select className={`form-select ${errors.species_id ? 'is-invalid' : ''}`} name="species_id" value={form.species_id} onChange={handleChange}>
                                    <option value="">{t('clinic.common.selectPlaceholder')}</option>
                                    {speciesList.map(s => <option key={s.id} value={s.id}>{s.name || s.name_fr}</option>)}
                                </select>
                                {errors.species_id && <div className="invalid-feedback">{errors.species_id}</div>}
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.breed')}</label>
                                <select className="form-select" name="breed_id" value={form.breed_id} onChange={handleChange}>
                                    <option value="">{t('clinic.common.selectPlaceholder')}</option>
                                    {breedList.map(b => <option key={b.id} value={b.id}>{b.name || b.name_fr}</option>)}
                                </select>
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.sex')}</label>
                                <select className="form-select" name="sex" value={form.sex} onChange={handleChange}>
                                    <option value="">{t('clinic.common.selectPlaceholder')}</option>
                                    <option value="M">{t('enums.animalSex.M')}</option>
                                    <option value="F">{t('enums.animalSex.F')}</option>
                                </select>
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.animalForm.dateOfBirth')}</label>
                                <input type="date" className="form-control" name="date_of_birth" value={form.date_of_birth} onChange={handleChange} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.common.weightKg')}</label>
                                <input type="number" className="form-control" name="weight_kg" value={form.weight_kg} onChange={handleChange} step="0.1" min="0" />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('clinic.animalForm.colorMarkings')}</label>
                                <input type="text" className="form-control" name="color_markings" value={form.color_markings} onChange={handleChange} />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">{t('clinic.animalForm.microchip')}</label>
                                <input type="text" className="form-control" name="microchip_number" value={form.microchip_number} onChange={handleChange} />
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
                    <Link to="/clinic/animals" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default AnimalForm;
