import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import Can from '../../components/Can';

// HEALTH_EVENT_TYPE (backend/validators/enums.js), labels in enums.healthEventType
const ENUM_EVENT_TYPES = ['disease_outbreak', 'mortality', 'abortion', 'treatment', 'vaccination_mass', 'quarantine', 'test_result', 'observation'];

const HealthEventList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [events, setEvents] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [typeFilter, setTypeFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { active: 'warning', monitoring: 'info', escalated: 'danger', resolved: 'success' };
    const statuses = ['active', 'monitoring', 'escalated', 'resolved'];
    const types = ENUM_EVENT_TYPES;
    const statusLabel = (s) => (statuses.includes(s) ? t(`enums.healthEventStatus.${s}`) : s);
    const typeLabel = (k) => (ENUM_EVENT_TYPES.includes(k) ? t(`enums.healthEventType.${k}`) : k);

    useEffect(() => {
        fetchEvents();
    }, [statusFilter, typeFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchEvents = async () => {
        setLoading(true);
        let endpoint = `/v1/farm/health-events?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        if (typeFilter) endpoint += `&event_type=${typeFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setEvents(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const quickAction = async (id, action) => {
        const res = await api.post(`/v1/farm/health-events/${id}/${action}`, {}, token);
        if (res.success) fetchEvents();
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.farm')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.healthEvents')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-exclamation-triangle" />{t('nav.healthEvents')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/farm/health-events/new">
                    <Link to="/farm/health-events/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('common.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('farm.common.allStatuses')}</option>
                            {statuses.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={typeFilter} onChange={e => { setTypeFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('farm.common.allTypes')}</option>
                            {types.map(k => <option key={k} value={k}>{typeLabel(k)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : events.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-exclamation-triangle empty-icon" />
                            <p>{t('farm.healthEventList.empty')}</p>
                            <Can to="/farm/health-events/new">
                                <Link to="/farm/health-events/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('farm.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('common.date')}</th>
                                        <th>{t('farm.common.farm')}</th>
                                        <th>{t('farm.common.type')}</th>
                                        <th>{t('farm.common.disease')}</th>
                                        <th>{t('farm.common.affected')}</th>
                                        <th>{t('farm.common.dead')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {events.map(ev => (
                                        <tr key={ev.id}>
                                            <td>{ev.event_date ? new Date(ev.event_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><strong>{ev.farm_name || '-'}</strong></td>
                                            <td>{typeLabel(ev.event_type)}</td>
                                            <td>{ev.disease_suspected || '-'}</td>
                                            <td>{ev.animals_affected || 0}</td>
                                            <td className={ev.animals_dead > 0 ? 'text-danger fw-bold' : ''}>{ev.animals_dead || 0}</td>
                                            <td><span className={`badge-status ${ev.status}`}>{statusLabel(ev.status)}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                {ev.status === 'active' && (
                                                    <button className="btn btn-sm btn-outline-danger" onClick={() => quickAction(ev.id, 'escalate')} title={t('farm.healthEventList.escalate')}>
                                                        <i className="fas fa-arrow-up"></i>
                                                    </button>
                                                )}
                                                {ev.status !== 'resolved' && (
                                                    <button className="btn btn-sm btn-outline-success" onClick={() => quickAction(ev.id, 'resolve')} title={t('farm.healthEventList.resolve')}>
                                                        <i className="fas fa-check"></i>
                                                    </button>
                                                )}
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(ev.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/farm/health-events/${ev.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                    <i className="fas fa-edit"></i>
                                                </Link>
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
                {totalItems > 0 && (
                    <div className="card-footer">
                        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
                            totalItems={totalItems} itemsPerPage={itemsPerPage}
                            onPageChange={setCurrentPage} onItemsPerPageChange={v => { setItemsPerPage(v); setCurrentPage(1); }}
                            itemName={t('farm.healthEventList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="healthEvent"
                entityId={detailId}
                editUrl={detailId ? `/farm/health-events/${detailId}` : null}
            />
        </div>
    );
};

export default HealthEventList;
