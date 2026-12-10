import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import DownloadButton from '../../components/DownloadButton';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import Toast from '../../components/Toast';
import Can from '../../components/Can';

// VISIT_TYPE / VISIT_STATUS enums (backend/validators/enums.js), labels in enums.visitType / enums.visitStatus
const VISIT_TYPES = ['routine', 'emergency', 'vaccination_campaign', 'inspection', 'follow_up', 'advisory'];
const VISIT_STATUSES = ['planned', 'in_progress', 'completed', 'report_sent'];

const VisitList = () => {
    const { t, i18n } = useTranslation();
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

    const statusBadge = (s) => <span className={`badge-status ${s}`}>{VISIT_STATUSES.includes(s) ? t(`enums.visitStatus.${s}`) : s}</span>;

    const closeVisit = async () => {
        setClosing(true);
        setCloseError(null);
        const res = await api.post(`/v1/farm/visits/${closeTarget.id}/close`, {}, token);
        setClosing(false);
        if (!res.success) { setCloseError(apiErrorMessage(res, t('farm.common.closeVisitFailed'))); return; }
        setCloseTarget(null);
        setToast({ type: 'success', message: t('farm.common.visitClosed') });
        fetchVisits();
    };

    const formatDate = (d) => d ? new Date(d).toLocaleDateString(i18n.language) : '-';

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.farm')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.visits')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-clipboard-list" />{t('nav.visits')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/farm/visits/new">
                    <Link to="/farm/visits/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('farm.visitList.newVisit')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={status} onChange={e => { setStatus(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('farm.common.allStatuses')}</option>
                            {VISIT_STATUSES.map(k => <option key={k} value={k}>{t(`enums.visitStatus.${k}`)}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('farm.visitList.dateFrom')}
                            value={dateFrom} onChange={e => { setDateFrom(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('farm.visitList.dateTo')}
                            value={dateTo} onChange={e => { setDateTo(e.target.value); setCurrentPage(1); }} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : visits.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-clipboard-list empty-icon" />
                            <p>{t('farm.visitList.empty')}</p>
                            <Can to="/farm/visits/new">
                                <Link to="/farm/visits/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('farm.visitList.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('farm.common.farmShort')}</th>
                                        <th>{t('farm.common.vet')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('farm.common.type')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {visits.map(v => (
                                        <tr key={v.id}>
                                            <td><strong>{v.farm_name || '-'}</strong></td>
                                            <td>{v.vet_name || '-'}</td>
                                            <td>{formatDate(v.visit_date || v.date)}</td>
                                            <td>{v.visit_type ? (VISIT_TYPES.includes(v.visit_type) ? t(`enums.visitType.${v.visit_type}`) : v.visit_type) : '-'}</td>
                                            <td>{statusBadge(v.status)}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(v.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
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
                {totalItems > 0 && (
                    <div className="card-footer">
                        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
                            totalItems={totalItems} itemsPerPage={itemsPerPage}
                            onPageChange={setCurrentPage} onItemsPerPageChange={v => { setItemsPerPage(v); setCurrentPage(1); }}
                            itemName={t('farm.visitList.itemName')} />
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
                title={t('farm.common.closeVisit')}
                message={closeTarget ? t('farm.visitList.closeMessage', { date: formatDate(closeTarget.visit_date), farm: closeTarget.farm_name || t('farm.visitList.defaultFarm') }) : ''}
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

export default VisitList;
