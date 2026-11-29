import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import HeadcountModal from './HeadcountModal';

// Enum labels (backend/validators/enums.js)
const PURPOSE_LABELS = { breeding: 'Reproduction', fattening: 'Engraissement', dairy: 'Lait', layer: 'Ponte', mixed: 'Mixte', other: 'Autre' };
const VISIT_TYPE_LABELS = {
    routine: 'Routine', emergency: 'Urgence', vaccination_campaign: 'Campagne de vaccination',
    inspection: 'Inspection', follow_up: 'Suivi', advisory: 'Conseil'
};
const VISIT_STATUS_LABELS = { planned: 'Planifiée', in_progress: 'En cours', completed: 'Terminée', report_sent: 'Rapport envoyé' };

const FarmView = () => {
    const { id } = useParams();
    const token = getToken();
    const [farm, setFarm] = useState(null);
    const [herds, setHerds] = useState([]);
    const [visits, setVisits] = useState([]);
    const [events, setEvents] = useState([]);
    const [activeTab, setActiveTab] = useState('herds');
    const [loading, setLoading] = useState(true);
    const [adjustHerd, setAdjustHerd] = useState(null);
    const [closeTarget, setCloseTarget] = useState(null);
    const [closing, setClosing] = useState(false);
    const [closeError, setCloseError] = useState(null);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        loadAll();
    }, [id]); // eslint-disable-line react-hooks/exhaustive-deps

    const loadAll = async () => {
        setLoading(true);
        const [farmRes, herdsRes, visitsRes, eventsRes] = await Promise.all([
            api.get(`/v1/farm/farms/${id}`, token),
            api.get(`/v1/farm/herds?farm_id=${id}&limit=50`, token),
            api.get(`/v1/farm/visits?farm_id=${id}&limit=50`, token),
            api.get(`/v1/farm/health-events?farm_id=${id}&limit=50`, token)
        ]);
        if (farmRes.success) setFarm(farmRes.data);
        if (herdsRes.success) setHerds(herdsRes.data || []);
        if (visitsRes.success) setVisits(visitsRes.data || []);
        if (eventsRes.success) setEvents(eventsRes.data || []);
        setLoading(false);
    };

    const closeVisit = async () => {
        setClosing(true);
        setCloseError(null);
        const res = await api.post(`/v1/farm/visits/${closeTarget.id}/close`, {}, token);
        setClosing(false);
        if (!res.success) { setCloseError(apiErrorMessage(res, 'Impossible de clôturer la visite')); return; }
        setVisits(prev => prev.map(v => v.id === closeTarget.id ? { ...v, status: 'completed' } : v));
        setCloseTarget(null);
        setToast({ type: 'success', message: 'Visite clôturée' });
    };

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>;
    if (!farm) return <div className="text-center py-5 text-muted">Exploitation non trouvée</div>;

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">Accueil</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/farm/farms">Élevage</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Exploitation</span>
            </div>
            {/* Detail Header */}
            <div className="detail-header">
                <div className="detail-avatar" style={{ background: 'linear-gradient(135deg, #1a8b3f, #0d4f2b)' }}>
                    <i className="fas fa-tractor" />
                </div>
                <div className="detail-info">
                    <h4>{farm.name}</h4>
                    <div className="detail-meta">
                        <span><i className="fas fa-barcode" /><code>{farm.farm_code}</code></span>
                        {farm.farm_type && <span><i className="fas fa-tag" />{farm.farm_type}</span>}
                        {farm.owner_name && <span><i className="fas fa-user" />{farm.owner_name}</span>}
                        {farm.total_area_ha && <span><i className="fas fa-ruler-combined" />{farm.total_area_ha} ha</span>}
                        {farm.region && <span><i className="fas fa-map-marker-alt" />{farm.region}</span>}
                    </div>
                </div>
                <div className="detail-actions">
                    <Link to={`/farm/farms/${id}/edit`} className="btn btn-outline-primary btn-sm">
                        <i className="fas fa-edit me-1"></i>Modifier
                    </Link>
                    <Link to="/farm/farms" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />Retour
                    </Link>
                </div>
            </div>

            {/* Extra Info Grid */}
            <div className="info-grid">
                {farm.registration_number && (
                    <div className="info-item">
                        <div className="info-label">N° enregistrement</div>
                        <div className="info-value">{farm.registration_number}</div>
                    </div>
                )}
                {farm.address && (
                    <div className="info-item">
                        <div className="info-label">Adresse</div>
                        <div className="info-value">{farm.address}</div>
                    </div>
                )}
                {farm.notes && (
                    <div className="info-item">
                        <div className="info-label">Notes</div>
                        <div className="info-value">{farm.notes}</div>
                    </div>
                )}
            </div>

            {/* Tabs */}
            <div className="rv-tabs">
                <button className={`rv-tab ${activeTab === 'herds' ? 'active' : ''}`} onClick={() => setActiveTab('herds')}>
                    <i className="fas fa-horse"></i>Troupeaux <span className="tab-count">{herds.length}</span>
                </button>
                <button className={`rv-tab ${activeTab === 'visits' ? 'active' : ''}`} onClick={() => setActiveTab('visits')}>
                    <i className="fas fa-clipboard-check"></i>Visites <span className="tab-count">{visits.length}</span>
                </button>
                <button className={`rv-tab ${activeTab === 'events' ? 'active' : ''}`} onClick={() => setActiveTab('events')}>
                    <i className="fas fa-exclamation-triangle"></i>Événements <span className="tab-count">{events.length}</span>
                </button>
            </div>

            {/* Herds Tab */}
            {activeTab === 'herds' && (
                <div className="card">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0">Troupeaux</h6>
                        <Link to={`/farm/herds/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>Ajouter
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {herds.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-horse empty-icon" />
                                <p>Aucun troupeau enregistré pour cette exploitation.</p>
                                <Link to={`/farm/herds/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />Ajouter un troupeau
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>Nom</th><th>Espèce</th><th>Race</th><th>Effectif</th><th>Usage</th><th>Actions</th></tr>
                                    </thead>
                                    <tbody>
                                        {herds.map(h => (
                                            <tr key={h.id}>
                                                <td><strong>{h.name}</strong></td>
                                                <td>{h.species_name || '-'}</td>
                                                <td>{h.breed_name || '-'}</td>
                                                <td>{h.head_count || 0}</td>
                                                <td>{PURPOSE_LABELS[h.purpose] || h.purpose || '-'}</td>
                                                <td>
                                                    <div className="btn-group-actions">
                                                    <Link to={`/farm/herds/${h.id}`} className="btn btn-sm btn-outline-primary" title="Modifier">
                                                        <i className="fas fa-edit"></i>
                                                    </Link>
                                                    <button className="btn btn-sm btn-outline-success" title="Ajuster l'effectif"
                                                        onClick={() => setAdjustHerd({ ...h, farm_name: farm.name })}>
                                                        <i className="fas fa-sort-numeric-up"></i>
                                                    </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Visits Tab */}
            {activeTab === 'visits' && (
                <div className="card">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0">Visites</h6>
                        <Link to={`/farm/visits/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>Ajouter
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {visits.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-clipboard-check empty-icon" />
                                <p>Aucune visite enregistrée pour cette exploitation.</p>
                                <Link to={`/farm/visits/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />Planifier une visite
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>Date</th><th>Type</th><th>Statut</th><th>Actions</th></tr>
                                    </thead>
                                    <tbody>
                                        {visits.map(v => (
                                            <tr key={v.id}>
                                                <td>{v.visit_date ? new Date(v.visit_date).toLocaleDateString('fr-FR') : '-'}</td>
                                                <td>{VISIT_TYPE_LABELS[v.visit_type] || v.visit_type || '-'}</td>
                                                <td><span className={`badge bg-${['completed', 'report_sent'].includes(v.status) ? 'success' : v.status === 'in_progress' ? 'info' : 'secondary'}`}>{VISIT_STATUS_LABELS[v.status] || v.status || '-'}</span></td>
                                                <td>
                                                    <div className="btn-group-actions">
                                                    <Link to={`/farm/visits/${v.id}`} className="btn btn-sm btn-outline-primary" title="Modifier">
                                                        <i className="fas fa-edit"></i>
                                                    </Link>
                                                    {['planned', 'in_progress'].includes(v.status) && (
                                                        <button className="btn btn-sm btn-outline-success" title="Clôturer"
                                                            onClick={() => { setCloseError(null); setCloseTarget(v); }}>
                                                            <i className="fas fa-check-double"></i>
                                                        </button>
                                                    )}
                                                    <DownloadButton endpoint={`/v1/farm/exports/visits/${v.id}/pdf`} inline
                                                        className="btn btn-sm btn-outline-secondary" title="Rapport PDF">
                                                        <i className="fas fa-file-pdf"></i>
                                                    </DownloadButton>
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* Health Events Tab */}
            {activeTab === 'events' && (
                <div className="card">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0">Événements sanitaires</h6>
                        <Link to={`/farm/health-events/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>Ajouter
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {events.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-shield-alt empty-icon" />
                                <p>Aucun événement sanitaire signalé.</p>
                                <Link to={`/farm/health-events/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />Signaler un événement
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>Date</th><th>Type</th><th>Maladie suspectée</th><th>Affectés</th><th>Morts</th><th>Statut</th><th>Actions</th></tr>
                                    </thead>
                                    <tbody>
                                        {events.map(ev => (
                                            <tr key={ev.id}>
                                                <td>{ev.event_date ? new Date(ev.event_date).toLocaleDateString('fr-FR') : '-'}</td>
                                                <td>{ev.event_type || '-'}</td>
                                                <td>{ev.disease_suspected || '-'}</td>
                                                <td>{ev.animals_affected || 0}</td>
                                                <td className={ev.animals_dead > 0 ? 'text-danger fw-bold' : ''}>{ev.animals_dead || 0}</td>
                                                <td><span className={`badge bg-${ev.status === 'resolved' ? 'success' : ev.status === 'escalated' ? 'danger' : 'warning'}`}>{ev.status || '-'}</span></td>
                                                <td>
                                                    <Link to={`/farm/health-events/${ev.id}`} className="btn btn-sm btn-outline-primary">
                                                        <i className="fas fa-edit"></i>
                                                    </Link>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            <HeadcountModal
                herd={adjustHerd}
                onClose={() => setAdjustHerd(null)}
                onSaved={(count) => {
                    setHerds(prev => prev.map(h => h.id === adjustHerd.id ? { ...h, head_count: count } : h));
                    setAdjustHerd(null);
                    setToast({ type: 'success', message: `Effectif mis à jour : ${count}` });
                }}
            />
            <ConfirmModal
                show={!!closeTarget}
                title="Clôturer la visite"
                message={closeTarget ? `Marquer la visite du ${closeTarget.visit_date ? new Date(closeTarget.visit_date).toLocaleDateString('fr-FR') : ''} comme terminée ?` : ''}
                confirmLabel="Clôturer"
                variant="success"
                icon="fas fa-check-double"
                busy={closing}
                error={closeError}
                onConfirm={closeVisit}
                onCancel={() => setCloseTarget(null)}
            />
            {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
        </div>
    );
};

export default FarmView;
