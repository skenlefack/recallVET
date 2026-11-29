import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import ConfirmModal, { apiErrorMessage } from '../../components/ConfirmModal';
import BulkImportModal from '../../components/BulkImportModal';
import Toast from '../../components/Toast';

// PARTY_TYPE enum (backend/validators/enums.js)
const PARTY_TYPE_LABELS = { individual: 'Individu', organization: 'Organisation', institution: 'Institution', association: 'Association' };
const PARTY_TYPE_COLORS = { individual: 'info', organization: 'primary', institution: 'warning', association: 'secondary' };

const PartyList = () => {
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
        <span className={`badge bg-${PARTY_TYPE_COLORS[type] || 'secondary'}`}>{PARTY_TYPE_LABELS[type] || type}</span>
    );

    // DELETE archives the party (soft delete, owner/admin only — the API answers 403 otherwise)
    const confirmDelete = async () => {
        setDeleting(true);
        setDeleteError(null);
        const res = await api.delete(`/v1/clinic/parties/${deleteTarget.id}`, token);
        setDeleting(false);
        if (!res.success) { setDeleteError(apiErrorMessage(res, 'Suppression impossible')); return; }
        setDeleteTarget(null);
        setToast({ type: 'success', message: res._queued ? 'Archivage enregistré hors ligne' : 'Client archivé' });
        fetchParties();
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">Accueil</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Clinique</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Clients</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-users" />Clients & Parties <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <div className="d-flex gap-2">
                    <button className="btn btn-outline-secondary btn-sm" onClick={() => setShowImport(true)}>
                        <i className="fas fa-file-import me-1" />Importer
                    </button>
                    <DownloadButton endpoint={`/v1/exports/parties`} filename="clients.csv"
                       className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-download me-1" />Exporter
                    </DownloadButton>
                    <Link to="/clinic/parties/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>Nouveau
                    </Link>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder="Rechercher par nom, email, téléphone..."
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={partyType} onChange={e => { setPartyType(e.target.value); setCurrentPage(1); }}>
                            <option value="">Tous les types</option>
                            {Object.entries(PARTY_TYPE_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3 d-flex align-items-center">
                        <div className="form-check">
                            <input className="form-check-input" type="checkbox" id="showArchivedParties" checked={showArchived}
                                onChange={e => { setShowArchived(e.target.checked); setCurrentPage(1); }} />
                            <label className="form-check-label" htmlFor="showArchivedParties">Clients archivés</label>
                        </div>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>
                    ) : parties.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-users empty-icon" />
                            <p>Aucun client trouvé</p>
                            <Link to="/clinic/parties/new" className="btn btn-rv-primary btn-sm">
                                <i className="fas fa-plus me-1" />Créer le premier
                            </Link>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>Code</th>
                                        <th>Nom</th>
                                        <th>Type</th>
                                        <th>Téléphone</th>
                                        <th>Email</th>
                                        <th>Ville</th>
                                        <th>Animaux</th>
                                        <th>Actions</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {parties.map(p => (
                                        <tr key={p.id}>
                                            <td><code>{p.client_code || p.party_code}</code></td>
                                            <td><strong>{p.display_name}</strong></td>
                                            <td>{typeBadge(p.party_type)}</td>
                                            <td>{p.phone_primary || '-'}</td>
                                            <td>{p.email || '-'}</td>
                                            <td>{p.city || '-'}</td>
                                            <td><span className="badge bg-light text-dark">{p.animal_count || 0}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title="Voir" onClick={() => setDetailId(p.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/parties/${p.id}`} className="btn btn-sm btn-outline-primary" title="Modifier">
                                                    <i className="fas fa-edit"></i>
                                                </Link>
                                                {p.status !== 'archived' && (
                                                    <button className="btn btn-sm btn-outline-danger" title="Supprimer"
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
                            itemName="clients" />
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
                title="Supprimer le client"
                message={deleteTarget ? `Archiver « ${deleteTarget.display_name} » ? Le client n'apparaîtra plus dans la liste ; son historique (animaux, factures) est conservé.` : ''}
                confirmLabel="Supprimer"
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
