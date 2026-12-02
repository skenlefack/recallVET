import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { validateRequired, validateEmail, validatePhone, validateForm } from '../../utils/validation';
import LocationPicker from '../../components/map/LocationPicker';

const PartyForm = () => {
    const { id } = useParams();
    const navigate = useNavigate();
    const token = getToken();
    const isEdit = !!id;

    const [form, setForm] = useState({
        party_type: 'individual', display_name: '', first_name: '', last_name: '', legal_name: '',
        phone_primary: '', phone_secondary: '', whatsapp_number: '', email: '',
        country_code: 'CM', region: '', city: '', geo_lat: '', geo_lng: '',
        customer_segment: 'private', preferred_currency: 'XAF', credit_limit: 0,
        data_processing_consent: false
    });
    const [loading, setLoading] = useState(false);
    const [saving, setSaving] = useState(false);
    const [toast, setToast] = useState(null);
    const [errors, setErrors] = useState({});

    useEffect(() => {
        if (isEdit) loadParty();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadParty = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/parties/${id}`, token);
        if (res.success && res.data) setForm(prev => ({ ...prev, ...res.data }));
        setLoading(false);
    };

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
        setErrors(prev => ({ ...prev, [name]: null }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validationErrors = validateForm(form, {
            display_name: [(v) => validateRequired(v, 'Nom')],
            email: [validateEmail],
            phone_primary: [validatePhone],
        });
        if (Object.keys(validationErrors).length > 0) {
            setErrors(validationErrors);
            return;
        }
        setSaving(true);
        const res = isEdit
            ? await api.put(`/v1/clinic/parties/${id}`, form, token)
            : await api.post('/v1/clinic/parties', form, token);
        if (res.success) {
            setToast({ type: 'success', message: isEdit ? 'Client mis à jour' : 'Client créé avec succès' });
            setTimeout(() => navigate('/clinic/parties'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || 'Erreur lors de la sauvegarde' });
        }
        setSaving(false);
    };

    const isIndividual = form.party_type === 'individual';

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>;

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
                <Link to="/dashboard">Accueil</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/clinic/parties">Clients</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? 'Modifier' : 'Nouveau'}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-user-plus me-2" />{isEdit ? 'Modifier le client' : 'Nouveau client'}</h4>
                <Link to="/clinic/parties" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-arrow-left me-1" />Retour à la liste
                </Link>
            </div>

            <form onSubmit={handleSubmit}>
                {/* Identité */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-id-card me-2"></i>Identité</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">Type de client *</label>
                                <select className="form-select" name="party_type" value={form.party_type} onChange={handleChange} required>
                                    <option value="individual">Individu</option>
                                    <option value="organization">Entreprise / Organisation</option>
                                    <option value="institution">Institution</option>
                                    <option value="association">Association / Coopérative</option>
                                </select>
                            </div>
                            <div className="col-md-8">
                                <label className="form-label">Nom d'affichage *</label>
                                <input type="text" className={`form-control ${errors.display_name ? 'is-invalid' : ''}`} name="display_name" value={form.display_name} onChange={handleChange} />
                                {errors.display_name && <div className="invalid-feedback">{errors.display_name}</div>}
                            </div>
                            {isIndividual ? (
                                <>
                                    <div className="col-md-6">
                                        <label className="form-label">Prénom</label>
                                        <input type="text" className="form-control" name="first_name" value={form.first_name} onChange={handleChange} />
                                    </div>
                                    <div className="col-md-6">
                                        <label className="form-label">Nom de famille</label>
                                        <input type="text" className="form-control" name="last_name" value={form.last_name} onChange={handleChange} />
                                    </div>
                                </>
                            ) : (
                                <div className="col-md-12">
                                    <label className="form-label">Raison sociale</label>
                                    <input type="text" className="form-control" name="legal_name" value={form.legal_name} onChange={handleChange} />
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Contact */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-phone me-2"></i>Contact</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">Téléphone principal</label>
                                <input type="text" className={`form-control ${errors.phone_primary ? 'is-invalid' : ''}`} name="phone_primary" value={form.phone_primary} onChange={handleChange} />
                                {errors.phone_primary && <div className="invalid-feedback">{errors.phone_primary}</div>}
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Téléphone secondaire</label>
                                <input type="text" className="form-control" name="phone_secondary" value={form.phone_secondary} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">WhatsApp</label>
                                <input type="text" className="form-control" name="whatsapp_number" value={form.whatsapp_number} onChange={handleChange} />
                            </div>
                            <div className="col-md-6">
                                <label className="form-label">Email</label>
                                <input type="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} name="email" value={form.email} onChange={handleChange} />
                                {errors.email && <div className="invalid-feedback">{errors.email}</div>}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Adresse */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-map-marker-alt me-2"></i>Adresse</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">Pays</label>
                                <input type="text" className="form-control" name="country_code" value={form.country_code} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Région</label>
                                <input type="text" className="form-control" name="region" value={form.region} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Ville</label>
                                <input type="text" className="form-control" name="city" value={form.city} onChange={handleChange} />
                            </div>
                            <div className="col-12">
                                <label className="form-label fw-semibold"><i className="fas fa-map-pin me-1" />Localisation GPS</label>
                                <LocationPicker lat={form.geo_lat} lng={form.geo_lng}
                                    onChange={(geo_lat, geo_lng) => setForm(prev => ({ ...prev, geo_lat: geo_lat ?? '', geo_lng: geo_lng ?? '' }))} />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Commercial */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-briefcase me-2"></i>Commercial</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">Segment client</label>
                                <select className="form-select" name="customer_segment" value={form.customer_segment} onChange={handleChange}>
                                    <option value="private">Particulier</option>
                                    <option value="farm">Éleveur / Ferme</option>
                                    <option value="institution">Institution</option>
                                    <option value="association">Association</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Devise préférée</label>
                                <select className="form-select" name="preferred_currency" value={form.preferred_currency} onChange={handleChange}>
                                    <option value="XAF">XAF (FCFA)</option>
                                    <option value="EUR">EUR</option>
                                    <option value="USD">USD</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">Limite de crédit</label>
                                <input type="number" className="form-control" name="credit_limit" value={form.credit_limit} onChange={handleChange} min="0" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Consentement */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-shield-alt me-2"></i>Consentement au traitement des données personnelles</h6></div>
                    <div className="card-body">
                        <div className="form-check">
                            <input type="checkbox" className="form-check-input" id="data_processing_consent"
                                name="data_processing_consent" checked={!!form.data_processing_consent} onChange={handleChange} />
                            <label className="form-check-label" htmlFor="data_processing_consent">
                                Le client consent au traitement de ses données personnelles conformément à notre politique de confidentialité
                            </label>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>Enregistrement...</> : <><i className="fas fa-save me-1"></i>Enregistrer</>}
                    </button>
                    <Link to="/clinic/parties" className="btn btn-outline-secondary">Annuler</Link>
                </div>
            </form>
        </div>
    );
};

export default PartyForm;
