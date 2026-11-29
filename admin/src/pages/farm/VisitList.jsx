import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import DownloadButton from '../../components/DownloadButton';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import Toast from '../../components/Toast';

// VISIT_TYPE / VISIT_STATUS enums (backend/validators/enums.js)
const VISIT_TYPE_LABELS = {
    routine: 'Routine', emergency: 'Urgence', vaccination_campaign: 'Campagne de vaccination',
    inspection: 'Inspection', follow_up: 'Suivi', advisory: 'Conseil'
};
const VISIT_STATUS_LABELS = { planned: 'Planifiée', in_progress: 'En cours', completed: 'Terminée', report_sent: 'Rapport envoyé' };

const VisitList = () => {
    const token = getToken();
    const [visits, setVisits] = useState([]);
    const [loading, setLoading] = useState(true);
    const [status, setStatus] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);
    const [closeTarget, setCloseTarget] = useState(null);
    const [closing, setClosing] = useState(false);
    const [closeError, setCloseError] = useState(null);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchVisits();
    }, [status, dateFrom, dateTo, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchVisits = async () => {
        setLoading(true);
        let endpoint = `/v1/farm/visits?page=${currentPage}&limit=${itemsPerPage}`;
        if (status) endpoint += `&status=${status}`;
        if (dateFrom) endpoint += `&date_from=${dateFrom}`;
        if (dateTo) endpoint += `&date_to=${dateTo}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setVisits(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const statusBadge = (s) => <span className={`badge-status ${s}`}>{VISIT_STATUS_LABELS[s] || s}</span>;

    const closeVisit = async () => {
        setClosing(true);
        setCloseError(null);
        const res = await api.post(`/v1/farm/visits/${closeTarget.id}/close`, {}, token);
        setClosing(false);
        if (!res.success) { setCloseError(apiErrorMessage(res, 'Impossible de clôturer la visite')); return; }
        setCloseTarget(null);
        setToast({ type: 'success', message: 'Visite clôturée' });
        fetchVisits();
    };

    const formatDate = (d) => d ? new Date(d).toLocaleDateString('fr-FR') : '-';

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">Accueil</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Elevage</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Visites</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-clipboard-list" />Visites <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Link to="/farm/visits/new" className="btn btn-rv-primary">
                    <i className="fas fa-plus me-1"></i>Nouvelle visite
                </Link>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setCurrentPage(1); }}>
                            <option value="">Tous les statuts</option>
                            {Object.entries(VISIT_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder="Date debut"
                            value={dateFrom} onChange={e => { setDateFrom(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder="Date fin"
                            value={dateTo} onChange={e => { setDateTo(e.target.value); setCurrentPage(1); }} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>
                    ) : visits.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-clipboard-list empty-icon" />
                            <p>Aucune visite trouvee</p>
                            <Link to="/farm/visits/new" className="btn btn-rv-primary btn-sm">
                                <i className="fas fa-plus me-1" />Creer la premiere
                            </Link>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>Ferme</th>
                                        <th>Veterinaire</th>
                                        <th>Date</th>
                                        <th>Type</th>
                                        <th>Statut</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visits.map(v => (
                                        <tr key={v.id}>
                                            <td><strong>{v.farm_name || '-'}</strong></td>
                                            <td>{v.vet_name || '-'}</td>
                                            <td>{formatDate(v.visit_date || v.date)}</td>
                                            <td>{VISIT_TYPE_LABELS[v.visit_type] || v.visit_type || '-'}</td>
                                            <td>{statusBadge(v.status)}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title="Voir" onClick={() => setDetailId(v.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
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
                {totalItems > 0 && (
                    <div className="card-footer">
                        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
                            totalItems={totalItems} itemsPerPage={itemsPerPage}
                            onPageChange={setCurrentPage} onItemsPerPageChange={v => { setItemsPerPage(v); setCurrentPage(1); }}
                            itemName="visites" />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="visit"
                entityId={detailId}
                editUrl={detailId ? `/farm/visits/${detailId}` : null}
            />
            <ConfirmModal
                show={!!closeTarget}
                title="Clôturer la visite"
                message={closeTarget ? `Marquer la visite du ${formatDate(closeTarget.visit_date)} à « ${closeTarget.farm_name || 'exploitation'} » comme terminée ? Les constatations peuvent être complétées depuis la fiche de la visite.` : ''}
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

export default VisitList;
