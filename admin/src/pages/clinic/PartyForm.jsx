import React, { useState, useEffect } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { validateRequired, validateEmail, validatePhone, validateForm } from '../../utils/validation';
import LocationPicker from '../../components/map/LocationPicker';
import { useTranslation } from 'react-i18next';

const PartyForm = () => {
    const { t, i18n } = useTranslation();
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
    // Address as loaded: the "not delivered" notice disappears as soon as it is edited
    const [savedEmail, setSavedEmail] = useState(null);

    useEffect(() => {
        if (isEdit) loadParty();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadParty = async () => {
        setLoading(true);
        const res = await api.get(`/v1/clinic/parties/${id}`, token);
        if (res.success && res.data) {
            setForm(prev => ({ ...prev, ...res.data }));
            setSavedEmail(res.data.email || null);
        }
        setLoading(false);
    };

    const bounced = !!form.email_bounced_at && (form.email || null) === savedEmail;

    const handleChange = (e) => {
        const { name, value, type, checked } = e.target;
        setForm(prev => ({ ...prev, [name]: type === 'checkbox' ? checked : value }));
        setErrors(prev => ({ ...prev, [name]: null }));
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        const validationErrors = validateForm(form, {
            display_name: [(v) => validateRequired(v, t('clinic.common.name'))],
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
            setToast({ type: 'success', message: isEdit ? t('clinic.partyForm.updated') : t('clinic.partyForm.created') });
            setTimeout(() => navigate('/clinic/parties'), 1000);
        } else {
            setToast({ type: 'danger', message: res.message || t('common.saveError') });
        }
        setSaving(false);
    };

    const isIndividual = form.party_type === 'individual';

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
                <Link to="/clinic/parties">{t('nav.parties')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{isEdit ? t('common.edit') : t('common.new')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-user-plus me-2" />{isEdit ? t('clinic.partyForm.editTitle') : t('clinic.partyForm.newTitle')}</h4>
                <Link to="/clinic/parties" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-arrow-left me-1" />{t('common.backToList')}
                </Link>
            </div>

            <form onSubmit={handleSubmit}>
                {/* Identité */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-id-card me-2"></i>{t('clinic.partyForm.identity')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.partyType')} *</label>
                                <select className="form-select" name="party_type" value={form.party_type} onChange={handleChange} required>
                                    <option value="individual">{t('clinic.partyForm.partyTypes.individual')}</option>
                                    <option value="organization">{t('clinic.partyForm.partyTypes.organization')}</option>
                                    <option value="institution">{t('clinic.partyForm.partyTypes.institution')}</option>
                                    <option value="association">{t('clinic.partyForm.partyTypes.association')}</option>
                                </select>
                            </div>
                            <div className="col-md-8">
                                <label className="form-label">{t('clinic.partyForm.displayName')} *</label>
                                <input type="text" className={`form-control ${errors.display_name ? 'is-invalid' : ''}`} name="display_name" value={form.display_name} onChange={handleChange} />
                                {errors.display_name && <div className="invalid-feedback">{errors.display_name}</div>}
                            </div>
                            {isIndividual ? (
                                <>
                                    <div className="col-md-6">
                                        <label className="form-label">{t('clinic.partyForm.firstName')}</label>
                                        <input type="text" className="form-control" name="first_name" value={form.first_name} onChange={handleChange} />
                                    </div>
                                    <div className="col-md-6">
                                        <label className="form-label">{t('clinic.partyForm.lastName')}</label>
                                        <input type="text" className="form-control" name="last_name" value={form.last_name} onChange={handleChange} />
                                    </div>
                                </>
                            ) : (
                                <div className="col-md-12">
                                    <label className="form-label">{t('clinic.partyForm.legalName')}</label>
                                    <input type="text" className="form-control" name="legal_name" value={form.legal_name} onChange={handleChange} />
                                </div>
                            )}
                        </div>
                    </div>
                </div>

                {/* Contact */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-phone me-2"></i>{t('clinic.partyForm.contact')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            {/* E-mail first: it is the main reminder channel */}
                            <div className="col-md-8">
                                <label className="form-label fw-semibold"><i className="fas fa-envelope me-1 text-success" />{t('clinic.partyForm.email')}</label>
                                <input type="email" className={`form-control ${errors.email ? 'is-invalid' : ''}`} name="email" value={form.email || ''} onChange={handleChange} />
                                {errors.email && <div className="invalid-feedback">{errors.email}</div>}
                                {!form.email?.trim() ? (
                                    <div className="alert alert-warning small py-2 mt-2 mb-0">
                                        <i className="fas fa-exclamation-triangle me-1" />{t('clinic.partyForm.noEmailWarning')}
                                    </div>
                                ) : bounced ? (
                                    <div className="alert alert-danger small py-2 mt-2 mb-0">
                                        <i className="fas fa-times-circle me-1" />
                                        {t('clinic.partyForm.emailBounced', {
                                            date: new Date(form.email_bounced_at).toLocaleDateString(i18n.language),
                                            reason: form.email_bounce_reason || '-'
                                        })}
                                    </div>
                                ) : (
                                    <small className="text-muted">{t('clinic.partyForm.emailHint')}</small>
                                )}
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.phonePrimary')}</label>
                                <input type="text" className={`form-control ${errors.phone_primary ? 'is-invalid' : ''}`} name="phone_primary" value={form.phone_primary} onChange={handleChange} />
                                {errors.phone_primary && <div className="invalid-feedback">{errors.phone_primary}</div>}
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.phoneSecondary')}</label>
                                <input type="text" className="form-control" name="phone_secondary" value={form.phone_secondary} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.whatsapp')}</label>
                                <input type="text" className="form-control" name="whatsapp_number" value={form.whatsapp_number} onChange={handleChange} />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Adresse */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-map-marker-alt me-2"></i>{t('clinic.partyForm.address')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.country')}</label>
                                <input type="text" className="form-control" name="country_code" value={form.country_code} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.region')}</label>
                                <input type="text" className="form-control" name="region" value={form.region} onChange={handleChange} />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.city')}</label>
                                <input type="text" className="form-control" name="city" value={form.city} onChange={handleChange} />
                            </div>
                            <div className="col-12">
                                <label className="form-label fw-semibold"><i className="fas fa-map-pin me-1" />{t('clinic.partyForm.gps')}</label>
                                <LocationPicker lat={form.geo_lat} lng={form.geo_lng}
                                    onChange={(geo_lat, geo_lng) => setForm(prev => ({ ...prev, geo_lat: geo_lat ?? '', geo_lng: geo_lng ?? '' }))} />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Commercial */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-briefcase me-2"></i>{t('clinic.partyForm.commercial')}</h6></div>
                    <div className="card-body">
                        <div className="row g-3">
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.segment')}</label>
                                <select className="form-select" name="customer_segment" value={form.customer_segment} onChange={handleChange}>
                                    <option value="private">{t('enums.customerSegment.private')}</option>
                                    <option value="farm">{t('enums.customerSegment.farm')}</option>
                                    <option value="institution">{t('enums.customerSegment.institution')}</option>
                                    <option value="association">{t('enums.customerSegment.association')}</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.preferredCurrency')}</label>
                                <select className="form-select" name="preferred_currency" value={form.preferred_currency} onChange={handleChange}>
                                    <option value="XAF">XAF (FCFA)</option>
                                    <option value="EUR">EUR</option>
                                    <option value="USD">USD</option>
                                </select>
                            </div>
                            <div className="col-md-4">
                                <label className="form-label">{t('clinic.partyForm.creditLimit')}</label>
                                <input type="number" className="form-control" name="credit_limit" value={form.credit_limit} onChange={handleChange} min="0" />
                            </div>
                        </div>
                    </div>
                </div>

                {/* Consentement */}
                <div className="card form-card mb-3">
                    <div className="card-header"><h6 className="mb-0"><i className="fas fa-shield-alt me-2"></i>{t('clinic.partyForm.consentTitle')}</h6></div>
                    <div className="card-body">
                        <div className="form-check">
                            <input type="checkbox" className="form-check-input" id="data_processing_consent"
                                name="data_processing_consent" checked={!!form.data_processing_consent} onChange={handleChange} />
                            <label className="form-check-label" htmlFor="data_processing_consent">
                                {t('clinic.partyForm.consentLabel')}
                            </label>
                        </div>
                    </div>
                </div>

                <div className="d-flex gap-2">
                    <button type="submit" className="btn btn-rv-primary" disabled={saving}>
                        {saving ? <><span className="spinner-border spinner-border-sm me-1"></span>{t('common.saving')}</> : <><i className="fas fa-save me-1"></i>{t('common.save')}</>}
                    </button>
                    <Link to="/clinic/parties" className="btn btn-outline-secondary">{t('common.cancel')}</Link>
                </div>
            </form>
        </div>
    );
};

export default PartyForm;
