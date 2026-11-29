import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';

const statusLabels = { pending: 'En cours', sent: 'Envoyé', failed: 'Échec', skipped: 'Non envoyé', confirmed: 'Confirmé' };
const statusColors = { pending: 'secondary', sent: 'info', failed: 'danger', skipped: 'warning', confirmed: 'success' };
const channelIcons = { sms: 'fas fa-sms', whatsapp: 'fab fa-whatsapp', email: 'fas fa-envelope', push: 'fas fa-bell' };
const stageLabels = { 'D-7': 'J-7', 'D-1': 'J-1', D0: 'Jour J', 'OVERDUE-7': 'Retard' };

const formatDate = (d) => (d ? new Date(d).toLocaleDateString('fr-FR') : '-');
const formatDateTime = (d) => (d ? new Date(d).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '-');

const ReminderList = () => {
    const token = getToken();
    const [tab, setTab] = useState('upcoming');
    const [stats, setStats] = useState(null);
    const [upcoming, setUpcoming] = useState([]);
    const [history, setHistory] = useState([]);
    const [statusFilter, setStatusFilter] = useState('');
    const [loading, setLoading] = useState(true);
    const [sendingId, setSendingId] = useState(null);
    const [toast, setToast] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);

    useEffect(() => {
        api.get('/v1/reminders/stats', token).then(res => { if (res.success) setStats(res.data); });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        if (tab === 'upcoming') fetchUpcoming();
        else fetchHistory();
    }, [tab, statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchUpcoming = async () => {
        setLoading(true);
        const res = await api.get('/v1/reminders/upcoming?days=30', token);
        if (res.success) setUpcoming(res.data || []);
        setLoading(false);
    };

    const fetchHistory = async () => {
        setLoading(true);
        let endpoint = `/v1/reminders?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter === 'replied') endpoint += '&replied=true';
        else if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setHistory(res.data || []);
            setTotalItems(res.pagination?.total || 0);
        }
        setLoading(false);
    };

    const sendNow = async (vaccinationId) => {
        setSendingId(vaccinationId);
        const res = await api.post(`/v1/reminders/vaccinations/${vaccinationId}/send`, {}, token);
        setToast({ type: res.success ? 'success' : 'warning', message: res.message || 'Erreur' });
        setSendingId(null);
        if (res.success) fetchUpcoming();
    };

    const counts = stats?.last_30_days || {};
    const channels = stats?.channels || {};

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
                <span>Clinique</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Rappels</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-bell" />Rappels clients</h4>
            </div>

            {stats && !channels.sms && !channels.whatsapp && (
                <div className="alert alert-warning">
                    <i className="fas fa-exclamation-triangle me-2" />
                    Aucun canal SMS ou WhatsApp n'est configuré : les rappels partent uniquement par email aux clients qui en ont un.
                </div>
            )}

            <div className="row g-3 mb-3">
                {[
                    { label: 'Envoyés (30 j)', value: (counts.sent || 0) + (counts.confirmed || 0), icon: 'fas fa-paper-plane', color: 'info' },
                    { label: 'Confirmés « OUI »', value: counts.confirmed || 0, icon: 'fas fa-check-circle', color: 'success' },
                    { label: 'Échecs', value: counts.failed || 0, icon: 'fas fa-times-circle', color: 'danger' },
                    { label: 'Sans contact', value: counts.skipped || 0, icon: 'fas fa-user-slash', color: 'warning' }
                ].map(s => (
                    <div className="col-6 col-md-3" key={s.label}>
                        <div className="card h-100">
                            <div className="card-body d-flex align-items-center gap-3">
                                <i className={`${s.icon} fa-2x text-${s.color}`} />
                                <div>
                                    <div className="fs-4 fw-bold">{s.value}</div>
                                    <small className="text-muted">{s.label}</small>
                                </div>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <ul className="nav nav-tabs mb-0">
                <li className="nav-item">
                    <button className={`nav-link ${tab === 'upcoming' ? 'active' : ''}`} onClick={() => setTab('upcoming')}>
                        <i className="fas fa-syringe me-1" />Vaccins à rappeler
                    </button>
                </li>
                <li className="nav-item">
                    <button className={`nav-link ${tab === 'history' ? 'active' : ''}`} onClick={() => { setTab('history'); setCurrentPage(1); }}>
                        <i className="fas fa-history me-1" />Historique des envois
                    </button>
                </li>
            </ul>

            <div className="card" style={{ borderTopLeftRadius: 0 }}>
                {tab === 'history' && (
                    <div className="card-header bg-white">
                        <select className="form-select form-select-sm" style={{ maxWidth: 250 }} value={statusFilter}
                            onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">Tous les statuts</option>
                            {Object.entries(statusLabels).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                            <option value="replied">Avec réponse du client</option>
                        </select>
                    </div>
                )}
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>
                    ) : tab === 'upcoming' ? (
                        upcoming.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-syringe empty-icon" />
                                <p>Aucun vaccin à rappeler dans les 30 prochains jours</p>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>Échéance</th>
                                            <th>Patient</th>
                                            <th>Propriétaire</th>
                                            <th>Vaccin</th>
                                            <th>Dernier rappel</th>
                                            <th>Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {upcoming.map(v => {
                                            const overdue = new Date(v.next_due_date) < new Date(new Date().toDateString());
                                            return (
                                                <tr key={v.id}>
                                                    <td className={overdue ? 'text-danger fw-bold' : ''}>
                                                        {formatDate(v.next_due_date)}{overdue && <span className="badge bg-danger ms-2">En retard</span>}
                                                    </td>
                                                    <td><strong>{v.animal_name}</strong></td>
                                                    <td>{v.owner_name}<br /><small className="text-muted">{v.phone_primary || v.email || 'Aucun contact'}</small></td>
                                                    <td>{v.product_name}</td>
                                                    <td>
                                                        {Number(v.confirmed) > 0
                                                            ? <span className="badge bg-success">Confirmé</span>
                                                            : v.last_reminder_at ? formatDateTime(v.last_reminder_at) : <span className="text-muted">Jamais</span>}
                                                    </td>
                                                    <td>
                                                        <div className="btn-group-actions">
                                                            <button className="btn btn-sm btn-outline-success" title="Envoyer un rappel maintenant"
                                                                disabled={sendingId === v.id} onClick={() => sendNow(v.id)}>
                                                                {sendingId === v.id ? <span className="spinner-border spinner-border-sm" /> : <i className="fas fa-paper-plane" />}
                                                            </button>
                                                            <Link to={`/clinic/appointments/new`} className="btn btn-sm btn-outline-primary" title="Planifier un RDV">
                                                                <i className="fas fa-calendar-plus" />
                                                            </Link>
                                                        </div>
                                                    </td>
                                                </tr>
                                            );
                                        })}
                                    </tbody>
                                </table>
                            </div>
                        )
                    ) : history.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-history empty-icon" />
                            <p>Aucun rappel envoyé pour le moment</p>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>Date</th>
                                        <th>Type</th>
                                        <th>Patient / Propriétaire</th>
                                        <th>Canal</th>
                                        <th>Statut</th>
                                        <th>Réponse</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.map(r => (
                                        <tr key={r.id}>
                                            <td>{formatDateTime(r.sent_at || r.created_at)}</td>
                                            <td>
                                                {r.reminder_type === 'vaccination' ? 'Vaccin' : 'RDV'}
                                                <small className="text-muted ms-1">({stageLabels[r.stage] || (r.stage.startsWith('MANUAL') ? 'Manuel' : r.stage)})</small>
                                            </td>
                                            <td><strong>{r.animal_name || '-'}</strong><br /><small className="text-muted">{r.owner_name || '-'}</small></td>
                                            <td><i className={`${channelIcons[r.channel] || 'fas fa-comment'} me-1`} />{r.recipient || '-'}</td>
                                            <td>
                                                <span className={`badge bg-${statusColors[r.status] || 'secondary'}`}>{statusLabels[r.status] || r.status}</span>
                                                {r.error && <><br /><small className="text-danger">{r.error}</small></>}
                                            </td>
                                            <td>{r.reply_text ? <em>« {r.reply_text} »</em> : '-'}</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
                {tab === 'history' && totalItems > 0 && (
                    <div className="card-footer">
                        <Pagination currentPage={currentPage} totalPages={Math.ceil(totalItems / itemsPerPage)}
                            totalItems={totalItems} itemsPerPage={itemsPerPage}
                            onPageChange={setCurrentPage} onItemsPerPageChange={v => { setItemsPerPage(v); setCurrentPage(1); }}
                            itemName="rappels" />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ReminderList;
