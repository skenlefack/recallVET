import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import { ActiveToggle } from '../../components/RecordAction';

// HERD_PURPOSE enum (backend/validators/enums.js), labels in enums.herdPurpose
const PURPOSES = ['dairy', 'fattening', 'breeding', 'layer', 'mixed', 'other'];
const HOUSING_TYPES = ['open_range', 'semi_intensive', 'intensive', 'stable', 'barn'];

const HerdForm = () => {
    const { t } = useTranslation();
    const { id } = useParams();
    const [searchParams] = useSearchParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;
    const [active, setActive] = useState(true);

    const [form, setForm] = useState({
        farm_id: searchParams.get('farm_id') || '', name: '', species_id: '', breed_id: '',
        purpose: '', head_count: '', housing_type: '', notes: ''
    });
    const [farms, setFarms] = useState([]);
    const [speciesList, setSpeciesList] = useState([]);
    const [breedList, setBreedList] = useState([]);
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchFarms();
        fetchSpecies();
        if (isEdit) loadHerd();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (form.species_id) fetchBreeds(form.species_id);
        else setBreedList([]);
    }, [form.species_id]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchFarms = async () => {
        const res = await api.get('/v1/farm/farms?limit=1000', token);
        if (res.success) setFarms(res.data || []);
    };

    const fetchSpecies = async () => {
        const res = await api.get('/v1/clinic/ref/species', token);
        if (res.success) setSpeciesList(res.data || []);
    };

    const fetchBreeds = async (speciesId) => {
        const res = await api.get(`/v1/clinic/ref/breeds?species_id=${speciesId}`, token);
        if (res.success) setBreedList(res.data || []);
    };

    const loadHerd = async () => {
        setLoading(true);
        const res = await api.get(`/v1/farm/herds/${id}`, token);
        if (res.success && res.data) {
            const d = res.data;
            setActive(d.is_active === undefined || !!Number(d.is_active));
            setForm({
                farm_id: d.farm_id || '', name: d.name || '', species_id: d.species_id || '',
                breed_id: d.breed_id || '', purpose: d.purpose || '', head_count: d.head_count ?? '',
                housing_type: d.housing_type || '', notes: d.notes || ''
            });
        }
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
            ? await api.put(`/v1/farm/herds/${id}`, form, token)
            : await api.post('/v1/farm/herds', form, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? t('farm.herdForm.updated') : t('farm.herdForm.created') });
            setTimeout(() => navigate(form.farm_id ? `/farm/farms/${form.farm_id}` : '/farm/farms'), 1000);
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
                <Link to="/farm/herds">{t('nav.herds')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-horse me-2" />{isEdit ? t('farm.herdForm.editTitle') : t('farm.herdForm.newTitle')}</h4>
                <div className="d-flex gap-2">
                    {isEdit && <ActiveToggle endpoint={`/v1/farm/herds/${id}`} perm="farmWork" name={form.name}
                        active={active} onChange={setActive} />}
                    <Link to="/farm/herds" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                    </Link>
                </div>
            </div>

            <form onSubmit={handleSubmit}>
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-info-circle me-2"></i>{t('farm.common.information')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-6">
                                <label className="form-label">{t('farm.common.farm')} *</label>
                                <select className="form-select" name="farm_id" value={form.farm_id} onChange={handleChange} required>
                                    <option value="">{t('farm.common.selectPlaceholder')}</option>
                                    {farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                                </select>
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">{t('farm.herdForm.herdName')} *</label>
                                <input type="text" className="form-control" name="name" value={form.name} onChange={handleChange} required />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('farm.common.species')} *</label>
                                <select className="form-select" name="species_id" value={form.species_id} onChange={handleChange} required>
                                    <option value="">{t('farm.common.selectPlaceholder')}</option>
                                    {speciesList.map(s => <option key={s.id} value={s.id}>{s.name || s.name_fr}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('farm.common.breed')}</label>
                                <select className="form-select" name="breed_id" value={form.breed_id} onChange={handleChange}>
                                    <option value="">{t('farm.common.selectPlaceholder')}</option>
                                    {breedList.map(b => <option key={b.id} value={b.id}>{b.name || b.name_fr}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('farm.common.purpose')}</label>
                                <select className="form-select" name="purpose" value={form.purpose} onChange={handleChange}>
                                    <option value="">{t('farm.common.selectPlaceholder')}</option>
                                    {PURPOSES.map(k => <option key={k} value={k}>{t(`enums.herdPurpose.${k}`)}</option>)}
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('farm.common.headCount')}</label>
                                <input type="number" className="form-control" name="head_count" value={form.head_count} onChange={handleChange} min="0" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('farm.herdForm.housingType')}</label>
                                <select className="form-select" name="housing_type" value={form.housing_type} onChange={handleChange}>
                                    <option value="">{t('farm.common.selectPlaceholder')}</option>
                                    {HOUSING_TYPES.map(k => <option key={k} value={k}>{t(`farm.herdForm.housing.${k}`)}</option>)}
                                </select>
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
                    <Link to="/farm/herds" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default HerdForm;
