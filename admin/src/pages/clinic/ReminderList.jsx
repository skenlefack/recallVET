import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import { useTranslation } from 'react-i18next';

// Labels in clinic.reminderList.status
const STATUSES = ['pending', 'sent', 'failed', 'skipped', 'confirmed'];
const statusColors = { pending: 'secondary', sent: 'info', failed: 'danger', skipped: 'warning', confirmed: 'success' };
const channelIcons = { sms: 'fas fa-sms', whatsapp: 'fab fa-whatsapp', email: 'fas fa-envelope', push: 'fas fa-bell' };
// Labels in clinic.reminderList.stage
const STAGE_KEYS = { 'D-7': 'd7', 'D-1': 'd1', D0: 'd0', 'OVERDUE-7': 'overdue' };

const formatDate = (d, lang) => (d ? new Date(d).toLocaleDateString(lang) : '-');
const formatDateTime = (d, lang) => (d ? new Date(d).toLocaleString(lang, { dateStyle: 'short', timeStyle: 'short' }) : '-');

const ReminderList = () => {
    const { t, i18n } = useTranslation();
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
        setToast({ type: res.success ? 'success' : 'warning', message: res.message || t('common.error') });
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
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.clinic')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.reminders')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-bell" />{t('clinic.reminderList.title')}</h4>
            </div>

            {stats && !channels.sms && !channels.whatsapp && (
                <div className="alert alert-warning">
                    <i className="fas fa-exclamation-triangle me-2" />
                    {t('clinic.reminderList.noChannel')}
                </div>
            )}

            <div className="row g-3 mb-3">
                {[
                    { label: t('clinic.reminderList.sent30'), value: (counts.sent || 0) + (counts.confirmed || 0), icon: 'fas fa-paper-plane', color: 'info' },
                    { label: t('clinic.reminderList.confirmedYes'), value: counts.confirmed || 0, icon: 'fas fa-check-circle', color: 'success' },
                    { label: t('clinic.reminderList.failures'), value: counts.failed || 0, icon: 'fas fa-times-circle', color: 'danger' },
                    { label: t('clinic.reminderList.noContactStat'), value: counts.skipped || 0, icon: 'fas fa-user-slash', color: 'warning' }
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
                        <i className="fas fa-syringe me-1" />{t('clinic.reminderList.upcomingTab')}
                    </button>
                </li>
                <li className="nav-item">
                    <button className={`nav-link ${tab === 'history' ? 'active' : ''}`} onClick={() => { setTab('history'); setCurrentPage(1); }}>
                        <i className="fas fa-history me-1" />{t('clinic.reminderList.historyTab')}
                    </button>
                </li>
            </ul>

            <div className="card" style={{ borderTopLeftRadius: 0 }}>
                {tab === 'history' && (
                    <div className="card-header bg-white">
                        <select className="form-select form-select-sm" style={{ maxWidth: 250 }} value={statusFilter}
                            onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('clinic.common.allStatuses')}</option>
                            {STATUSES.map(k => <option key={k} value={k}>{t(`clinic.reminderList.status.${k}`)}</option>)}
                            <option value="replied">{t('clinic.reminderList.replied')}</option>
                        </select>
                    </div>
                )}
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : tab === 'upcoming' ? (
                        upcoming.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-syringe empty-icon" />
                                <p>{t('clinic.reminderList.emptyUpcoming')}</p>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>{t('clinic.reminderList.dueDate')}</th>
                                            <th>{t('clinic.common.patient')}</th>
                                            <th>{t('clinic.common.owner')}</th>
                                            <th>{t('clinic.common.vaccine')}</th>
                                            <th>{t('clinic.reminderList.lastReminder')}</th>
                                            <th>{t('common.actions')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {upcoming.map(v => {
                                            const overdue = new Date(v.next_due_date) < new Date(new Date().toDateString());
                                            return (
                                                <tr key={v.id}>
                                                    <td className={overdue ? 'text-danger fw-bold' : ''}>
                                                        {formatDate(v.next_due_date, i18n.language)}{overdue && <span className="badge bg-danger ms-2">{t('clinic.reminderList.overdue')}</span>}
                                                    </td>
                                                    <td><strong>{v.animal_name}</strong></td>
                                                    <td>{v.owner_name}<br /><small className="text-muted">{v.phone_primary || v.email || t('clinic.reminderList.noContact')}</small></td>
                                                    <td>{v.product_name}</td>
                                                    <td>
                                                        {Number(v.confirmed) > 0
                                                            ? <span className="badge bg-success">{t('clinic.reminderList.status.confirmed')}</span>
                                                            : v.last_reminder_at ? formatDateTime(v.last_reminder_at, i18n.language) : <span className="text-muted">{t('clinic.reminderList.never')}</span>}
                                                    </td>
                                                    <td>
                                                        <div className="btn-group-actions">
                                                            <button className="btn btn-sm btn-outline-success" title={t('clinic.reminderList.sendNow')}
                                                                disabled={sendingId === v.id} onClick={() => sendNow(v.id)}>
                                                                {sendingId === v.id ? <span className="spinner-border spinner-border-sm" /> : <i className="fas fa-paper-plane" />}
                                                            </button>
                                                            <Link to={`/clinic/appointments/new`} className="btn btn-sm btn-outline-primary" title={t('clinic.reminderList.scheduleAppointment')}>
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
                            <p>{t('clinic.reminderList.emptyHistory')}</p>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('common.date')}</th>
                                        <th>{t('clinic.common.type')}</th>
                                        <th>{t('clinic.reminderList.patientOwner')}</th>
                                        <th>{t('clinic.reminderList.channel')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('clinic.reminderList.reply')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {history.map(r => (
                                        <tr key={r.id}>
                                            <td>{formatDateTime(r.sent_at || r.created_at, i18n.language)}</td>
                                            <td>
                                                {r.reminder_type === 'vaccination' ? t('clinic.common.vaccine') : t('nav.appointmentsShort')}
                                                <small className="text-muted ms-1">({STAGE_KEYS[r.stage] ? t(`clinic.reminderList.stage.${STAGE_KEYS[r.stage]}`) : (r.stage.startsWith('MANUAL') ? t('clinic.reminderList.manual') : r.stage)})</small>
                                            </td>
                                            <td><strong>{r.animal_name || '-'}</strong><br /><small className="text-muted">{r.owner_name || '-'}</small></td>
                                            <td><i className={`${channelIcons[r.channel] || 'fas fa-comment'} me-1`} />{r.recipient || '-'}</td>
                                            <td>
                                                <span className={`badge bg-${statusColors[r.status] || 'secondary'}`}>{STATUSES.includes(r.status) ? t(`clinic.reminderList.status.${r.status}`) : r.status}</span>
                                                {r.read_at
                                                    ? <><br /><small className="text-success"><i className="fas fa-check-double me-1" />{t('clinic.reminderList.readAt')}</small></>
                                                    : r.delivered_at && <><br /><small className="text-muted"><i className="fas fa-check-double me-1" />{t('clinic.reminderList.deliveredAt')}</small></>}
                                                {/* After a WhatsApp failure resent by SMS the error is informative, not a failure */}
                                                {r.error && <><br /><small className={r.status === 'failed' ? 'text-danger' : 'text-muted'}>{r.error}</small></>}
                                            </td>
                                            <td>{r.reply_text ? <em>{t('clinic.reminderList.replyQuote', { text: r.reply_text })}</em> : '-'}</td>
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
                            itemName={t('clinic.reminderList.itemName')} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default ReminderList;
