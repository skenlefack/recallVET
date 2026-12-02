import React, { useState, useEffect } from 'react';
import { Link, useParams } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import DownloadButton from '../../components/DownloadButton';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import HeadcountModal from './HeadcountModal';

// Enum values (backend/validators/enums.js), labels in enums.*
const FARM_TYPES = ['livestock', 'mixed', 'poultry', 'dairy', 'aquaculture', 'apiculture'];
const PURPOSES = ['breeding', 'fattening', 'dairy', 'layer', 'mixed', 'other'];
const VISIT_TYPES = ['routine', 'emergency', 'vaccination_campaign', 'inspection', 'follow_up', 'advisory'];
const VISIT_STATUSES = ['planned', 'in_progress', 'completed', 'report_sent'];
const EVENT_TYPES = ['disease_outbreak', 'mortality', 'abortion', 'treatment', 'vaccination_mass', 'quarantine', 'test_result', 'observation'];
const EVENT_STATUSES = ['active', 'monitoring', 'resolved', 'escalated'];

const FarmView = () => {
    const { t, i18n } = useTranslation();
    const enumLabel = (group, values, v) => (values.includes(v) ? t(`enums.${group}.${v}`) : v);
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
        if (!res.success) { setCloseError(apiErrorMessage(res, t('farm.common.closeVisitFailed'))); return; }
        setVisits(prev => prev.map(v => v.id === closeTarget.id ? { ...v, status: 'completed' } : v));
        setCloseTarget(null);
        setToast({ type: 'success', message: t('farm.common.visitClosed') });
    };

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>;
    if (!farm) return <div className="text-center py-5 text-muted">{t('farm.farmView.notFound')}</div>;

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/farm/farms">{t('nav.farm')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('farm.common.farm')}</span>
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
                        {farm.farm_type && <span><i className="fas fa-tag" />{enumLabel('farmType', FARM_TYPES, farm.farm_type)}</span>}
                        {farm.owner_name && <span><i className="fas fa-user" />{farm.owner_name}</span>}
                        {farm.total_area_ha && <span><i className="fas fa-ruler-combined" />{farm.total_area_ha} ha</span>}
                        {farm.region && <span><i className="fas fa-map-marker-alt" />{farm.region}</span>}
                    </div>
                </div>
                <div className="detail-actions">
                    <Link to={`/farm/farms/${id}/edit`} className="btn btn-outline-primary btn-sm">
                        <i className="fas fa-edit me-1"></i>{t('common.edit')}
                    </Link>
                    <Link to="/farm/farms" className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-arrow-left me-1" />{t('common.back')}
                    </Link>
                </div>
            </div>

            {/* Extra Info Grid */}
            <div className="info-grid">
                {farm.registration_number && (
                    <div className="info-item">
                        <div className="info-label">{t('farm.common.registrationNumber')}</div>
                        <div className="info-value">{farm.registration_number}</div>
                    </div>
                )}
                {farm.address && (
                    <div className="info-item">
                        <div className="info-label">{t('farm.common.address')}</div>
                        <div className="info-value">{farm.address}</div>
                    </div>
                )}
                {farm.notes && (
                    <div className="info-item">
                        <div className="info-label">{t('common.notes')}</div>
                        <div className="info-value">{farm.notes}</div>
                    </div>
                )}
            </div>

            {/* Tabs */}
            <div className="rv-tabs">
                <button className={`rv-tab ${activeTab === 'herds' ? 'active' : ''}`} onClick={() => setActiveTab('herds')}>
                    <i className="fas fa-horse"></i>{t('nav.herds')} <span className="tab-count">{herds.length}</span>
                </button>
                <button className={`rv-tab ${activeTab === 'visits' ? 'active' : ''}`} onClick={() => setActiveTab('visits')}>
                    <i className="fas fa-clipboard-check"></i>{t('nav.visits')} <span className="tab-count">{visits.length}</span>
                </button>
                <button className={`rv-tab ${activeTab === 'events' ? 'active' : ''}`} onClick={() => setActiveTab('events')}>
                    <i className="fas fa-exclamation-triangle"></i>{t('farm.common.events')} <span className="tab-count">{events.length}</span>
                </button>
            </div>

            {/* Herds Tab */}
            {activeTab === 'herds' && (
                <div className="card">
                    <div className="card-header d-flex justify-content-between align-items-center">
                        <h6 className="mb-0">{t('nav.herds')}</h6>
                        <Link to={`/farm/herds/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>{t('common.add')}
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {herds.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-horse empty-icon" />
                                <p>{t('farm.farmView.noHerds')}</p>
                                <Link to={`/farm/herds/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />{t('farm.farmView.addHerd')}
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>{t('farm.common.name')}</th><th>{t('farm.common.species')}</th><th>{t('farm.common.breed')}</th><th>{t('farm.common.headCount')}</th><th>{t('farm.common.purpose')}</th><th>{t('common.actions')}</th></tr>
                                    </thead>
                                    <tbody>
                                        {herds.map(h => (
                                            <tr key={h.id}>
                                                <td><strong>{h.name}</strong></td>
                                                <td>{h.species_name || '-'}</td>
                                                <td>{h.breed_name || '-'}</td>
                                                <td>{h.head_count || 0}</td>
                                                <td>{h.purpose ? enumLabel('herdPurpose', PURPOSES, h.purpose) : '-'}</td>
                                                <td>
                                                    <div className="btn-group-actions">
                                                    <Link to={`/farm/herds/${h.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                        <i className="fas fa-edit"></i>
                                                    </Link>
                                                    <button className="btn btn-sm btn-outline-success" title={t('farm.common.adjustHeadcount')}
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
                        <h6 className="mb-0">{t('nav.visits')}</h6>
                        <Link to={`/farm/visits/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>{t('common.add')}
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {visits.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-clipboard-check empty-icon" />
                                <p>{t('farm.farmView.noVisits')}</p>
                                <Link to={`/farm/visits/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />{t('farm.farmView.planVisit')}
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>{t('common.date')}</th><th>{t('farm.common.type')}</th><th>{t('common.status')}</th><th>{t('common.actions')}</th></tr>
                                    </thead>
                                    <tbody>
                                        {visits.map(v => (
                                            <tr key={v.id}>
                                                <td>{v.visit_date ? new Date(v.visit_date).toLocaleDateString(i18n.language) : '-'}</td>
                                                <td>{v.visit_type ? enumLabel('visitType', VISIT_TYPES, v.visit_type) : '-'}</td>
                                                <td><span className={`badge bg-${['completed', 'report_sent'].includes(v.status) ? 'success' : v.status === 'in_progress' ? 'info' : 'secondary'}`}>{v.status ? enumLabel('visitStatus', VISIT_STATUSES, v.status) : '-'}</span></td>
                                                <td>
                                                    <div className="btn-group-actions">
                                                    <Link to={`/farm/visits/${v.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                        <i className="fas fa-edit"></i>
                                                    </Link>
                                                    {['planned', 'in_progress'].includes(v.status) && (
                                                        <button className="btn btn-sm btn-outline-success" title={t('farm.common.close')}
                                                            onClick={() => { setCloseError(null); setCloseTarget(v); }}>
                                                            <i className="fas fa-check-double"></i>
                                                        </button>
                                                    )}
                                                    <DownloadButton endpoint={`/v1/farm/exports/visits/${v.id}/pdf`} inline
                                                        className="btn btn-sm btn-outline-secondary" title={t('farm.common.pdfReport')}>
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
                        <h6 className="mb-0">{t('nav.healthEvents')}</h6>
                        <Link to={`/farm/health-events/new?farm_id=${id}`} className="btn btn-sm btn-primary">
                            <i className="fas fa-plus me-1"></i>{t('common.add')}
                        </Link>
                    </div>
                    <div className="card-body p-0">
                        {events.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-shield-alt empty-icon" />
                                <p>{t('farm.farmView.noEvents')}</p>
                                <Link to={`/farm/health-events/new?farm_id=${id}`} className="btn btn-sm btn-rv-primary">
                                    <i className="fas fa-plus me-1" />{t('farm.farmView.reportEvent')}
                                </Link>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr><th>{t('common.date')}</th><th>{t('farm.common.type')}</th><th>{t('farm.common.suspectedDisease')}</th><th>{t('farm.common.affected')}</th><th>{t('farm.common.dead')}</th><th>{t('common.status')}</th><th>{t('common.actions')}</th></tr>
                                    </thead>
                                    <tbody>
                                        {events.map(ev => (
                                            <tr key={ev.id}>
                                                <td>{ev.event_date ? new Date(ev.event_date).toLocaleDateString(i18n.language) : '-'}</td>
                                                <td>{ev.event_type ? enumLabel('healthEventType', EVENT_TYPES, ev.event_type) : '-'}</td>
                                                <td>{ev.disease_suspected || '-'}</td>
                                                <td>{ev.animals_affected || 0}</td>
                                                <td className={ev.animals_dead > 0 ? 'text-danger fw-bold' : ''}>{ev.animals_dead || 0}</td>
                                                <td><span className={`badge bg-${ev.status === 'resolved' ? 'success' : ev.status === 'escalated' ? 'danger' : 'warning'}`}>{ev.status ? enumLabel('healthEventStatus', EVENT_STATUSES, ev.status) : '-'}</span></td>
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
                    setToast({ type: 'success', message: t('farm.common.headcountUpdated', { n: count }) });
                }}
            />
            <ConfirmModal
                show={!!closeTarget}
                title={t('farm.common.closeVisit')}
                message={closeTarget ? t('farm.farmView.closeMessage', { date: closeTarget.visit_date ? new Date(closeTarget.visit_date).toLocaleDateString(i18n.language) : '' }) : ''}
                confirmLabel={t('farm.common.close')}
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
