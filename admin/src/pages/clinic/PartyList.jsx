import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import BulkImportModal from '../../components/BulkImportModal';
import Toast from '../../components/Toast';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// PARTY_TYPE enum (backend/validators/enums.js), labels in enums.partyType
const PARTY_TYPES = ['individual', 'organization', 'institution', 'association'];
const PARTY_TYPE_COLORS = { individual: 'info', organization: 'primary', institution: 'warning', association: 'secondary' };

const PartyList = () => {
    const { t } = useTranslation();
    const token = getToken();
    const [parties, setParties] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [partyType, setPartyType] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);
    const [showArchived, setShowArchived] = useState(false);
    const [deleteTarget, setDeleteTarget] = useState(null);
    const [deleting, setDeleting] = useState(false);
    const [deleteError, setDeleteError] = useState(null);
    const [showImport, setShowImport] = useState(false);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchParties();
    }, [search, partyType, showArchived, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchParties = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/parties?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        if (partyType) endpoint += `&party_type=${partyType}`;
        if (showArchived) endpoint += '&status=archived';
        const res = await api.get(endpoint, token);
        if (res.success) {
            setParties(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const typeBadge = (type) => (
        <span className={`badge bg-${PARTY_TYPE_COLORS[type] || 'secondary'}`}>{PARTY_TYPES.includes(type) ? t(`enums.partyType.${type}`) : type}</span>
    );

    // DELETE archives the party (soft delete, owner/admin only — the API answers 403 otherwise)
    const confirmDelete = async () => {
        setDeleting(true);
        setDeleteError(null);
        const res = await api.delete(`/v1/clinic/parties/${deleteTarget.id}`, token);
        setDeleting(false);
        if (!res.success) { setDeleteError(apiErrorMessage(res, t('clinic.partyList.deleteFailed'))); return; }
        setDeleteTarget(null);
        setToast({ type: 'success', message: res._queued ? t('clinic.partyList.archivedOffline') : t('clinic.partyList.archived') });
        fetchParties();
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.clinic')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.parties')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-users" />{t('clinic.partyList.title')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <div className="d-flex gap-2">
                    <button className="btn btn-outline-secondary btn-sm" onClick={() => setShowImport(true)}>
                        <i className="fas fa-file-import me-1" />{t('common.import')}
                    </button>
                    <DownloadButton endpoint={`/v1/exports/parties`} filename="clients.csv"
                       className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-download me-1" />{t('common.export')}
                    </DownloadButton>
                    <Can to="/clinic/parties/new">
                        <Link to="/clinic/parties/new" className="btn btn-rv-primary">
                            <i className="fas fa-plus me-1"></i>{t('common.new')}
                        </Link>
                    </Can>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder={t('clinic.partyList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={partyType} onChange={e => { setPartyType(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('clinic.partyList.allTypes')}</option>
                            {PARTY_TYPES.map(k => <option key={k} value={k}>{t(`enums.partyType.${k}`)}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3 d-flex align-items-center">
                        <div className="form-check">
                            <input className="form-check-input" type="checkbox" id="showArchivedParties" checked={showArchived}
                                onChange={e => { setShowArchived(e.target.checked); setCurrentPage(1); }} />
                            <label className="form-check-label" htmlFor="showArchivedParties">{t('clinic.partyList.showArchived')}</label>
                        </div>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : parties.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-users empty-icon" />
                            <p>{t('clinic.partyList.empty')}</p>
                            <Can to="/clinic/parties/new">
                                <Link to="/clinic/parties/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('clinic.partyList.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('clinic.partyList.code')}</th>
                                        <th>{t('clinic.partyList.name')}</th>
                                        <th>{t('clinic.partyList.type')}</th>
                                        <th>{t('clinic.partyList.phone')}</th>
                                        <th>{t('clinic.partyList.email')}</th>
                                        <th>{t('clinic.partyList.city')}</th>
                                        <th>{t('nav.animals')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {parties.map(p => (
                                        <tr key={p.id}>
                                            <td><code>{p.client_code || p.party_code}</code></td>
                                            <td><strong>{p.display_name}</strong></td>
                                            <td>{typeBadge(p.party_type)}</td>
                                            <td>{p.phone_primary || '-'}</td>
                                            <td>
                                                {!p.email ? (
                                                    <span className="text-warning" title={t('clinic.partyList.noEmail')}>
                                                        <i className="fas fa-exclamation-triangle me-1" />-
                                                    </span>
                                                ) : p.email_bounced_at ? (
                                                    <span className="text-danger" title={t('clinic.partyList.emailBounced')}>
                                                        <i className="fas fa-times-circle me-1" /><s>{p.email}</s>
                                                    </span>
                                                ) : p.email}
                                            </td>
                                            <td>{p.city || '-'}</td>
                                            <td><span className="badge bg-light text-dark">{p.animal_count || 0}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(p.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/parties/${p.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                    <i className="fas fa-edit"></i>
                                                </Link>
                                                {p.status !== 'archived' && (
                                                    <button className="btn btn-sm btn-outline-danger" title={t('common.delete')}
                                                        onClick={() => { setDeleteError(null); setDeleteTarget(p); }}>
                                                        <i className="fas fa-trash"></i>
                                                    </button>
                                                )}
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
                            itemName={t('clinic.partyList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="party"
                entityId={detailId}
                editUrl={detailId ? `/clinic/parties/${detailId}` : null}
            />
            <ConfirmModal
                show={!!deleteTarget}
                title={t('clinic.partyList.deleteTitle')}
                message={deleteTarget ? t('clinic.partyList.deleteMessage', { name: deleteTarget.display_name }) : ''}
                confirmLabel={t('common.delete')}
                busy={deleting}
                error={deleteError}
                onConfirm={confirmDelete}
                onCancel={() => setDeleteTarget(null)}
            />
            <BulkImportModal
                type="parties"
                show={showImport}
                onClose={() => setShowImport(false)}
                onImported={() => { setCurrentPage(1); fetchParties(); }}
            />
            {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
        </div>
    );
};

export default PartyList;
