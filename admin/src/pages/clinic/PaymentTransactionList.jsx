import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import { useTranslation } from 'react-i18next';

// Labels in care.paymentTransactionList.status
const STATUSES = ['pending', 'success', 'failed', 'cancelled', 'expired'];
const statusColors = { pending: 'warning', success: 'success', failed: 'danger', cancelled: 'secondary', expired: 'secondary' };
const formatDateTime = (d, locale) => (d ? new Date(d).toLocaleString(locale, { dateStyle: 'short', timeStyle: 'short' }) : '-');
const money = (n, c, locale) => `${Number(n || 0).toLocaleString(locale)} ${c || ''}`.trim();

const PaymentTransactionList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [rows, setRows] = useState([]);
    const [summary, setSummary] = useState({});
    const [status, setStatus] = useState('');
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState(null);
    const [toast, setToast] = useState(null);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(25);
    const [totalItems, setTotalItems] = useState(0);
    const statusLabel = (s) => (STATUSES.includes(s) ? t(`care.paymentTransactionList.status.${s}`) : s);

    const load = async () => {
        setLoading(true);
        let endpoint = `/v1/payments/transactions?page=${currentPage}&limit=${itemsPerPage}`;
        if (status) endpoint += `&status=${status}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setRows(res.data || []);
            setSummary(res.summary || {});
            setTotalItems(res.pagination?.total || 0);
        }
        setLoading(false);
    };

    useEffect(() => { load(); }, [status, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const refresh = async (tx) => {
        setBusyId(tx.id);
        const res = await api.get(`/v1/payments/transactions/${tx.id}?refresh=1`, token);
        setBusyId(null);
        if (res.success) {
            setRows(prev => prev.map(r => (r.id === tx.id ? { ...r, ...res.data } : r)));
            setToast({ type: 'info', message: res.data.provider_status
                ? t('care.paymentTransactionList.statusToastProvider', { status: statusLabel(res.data.status), providerStatus: res.data.provider_status })
                : t('care.paymentTransactionList.statusToast', { status: statusLabel(res.data.status) }) });
        } else setToast({ type: 'danger', message: res.message || t('common.error') });
    };

    const cancel = async (tx) => {
        setBusyId(tx.id);
        const res = await api.send(`/v1/payments/transactions/${tx.id}/cancel`, 'POST', {}, token);
        setBusyId(null);
        if (res.success) { setToast({ type: 'success', message: res.message }); load(); }
        else setToast({ type: 'danger', message: res.message || t('common.error') });
    };

    return (
        <div className="container-fluid">
            {toast && (
                <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`} style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
                    {toast.message}
                    <button className="btn-close" onClick={() => setToast(null)}></button>
                </div>
            )}
            <div className="rv-breadcrumb">
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.clinic')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.mobilePayments')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-mobile-alt" />{t('nav.mobilePayments')}</h4>
                <Link to="/settings/integrations" className="btn btn-outline-secondary"><i className="fas fa-plug me-1" />{t('care.paymentTransactionList.aggregators')}</Link>
            </div>

            <div className="row g-3 mb-3">
                {['success', 'pending', 'failed'].map(s => (
                    <div className="col-md-4" key={s}>
                        <div className="card h-100">
                            <div className="card-body">
                                <small className="text-muted">{t('care.paymentTransactionList.last30Days', { status: statusLabel(s) })}</small>
                                <div className={`fs-4 fw-bold text-${statusColors[s]}`}>{money(summary[s]?.amount, undefined, i18n.language)}</div>
                                <small className="text-muted">{t('care.paymentTransactionList.transactionsCount', { total: summary[s]?.count || 0 })}</small>
                            </div>
                        </div>
                    </div>
                ))}
            </div>

            <div className="card">
                <div className="card-header bg-white">
                    <select className="form-select form-select-sm" style={{ maxWidth: 220 }} value={status}
                        onChange={e => { setStatus(e.target.value); setCurrentPage(1); }}>
                        <option value="">{t('care.common.allStatuses')}</option>
                        {STATUSES.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                    </select>
                </div>
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : rows.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-mobile-alt empty-icon" />
                            <p>{t('care.paymentTransactionList.empty')}</p>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0 align-middle">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('common.date')}</th>
                                        <th>{t('care.paymentTransactionList.reference')}</th>
                                        <th>{t('care.paymentTransactionList.invoice')}</th>
                                        <th>{t('care.paymentTransactionList.amount')}</th>
                                        <th>{t('care.paymentTransactionList.phone')}</th>
                                        <th>{t('care.paymentTransactionList.aggregator')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {rows.map(tx => (
                                        <tr key={tx.id}>
                                            <td>{formatDateTime(tx.created_at, i18n.language)}<br /><small className="text-muted">{tx.created_by_name || ''}</small></td>
                                            <td className="font-monospace small">
                                                {tx.reference}
                                                {tx.provider_reference && <div className="text-muted">{tx.provider_reference}</div>}
                                            </td>
                                            <td>
                                                {tx.invoice_id
                                                    ? <Link to={`/clinic/invoices/${tx.invoice_id}`}>{tx.invoice_number || `#${tx.invoice_id}`}</Link>
                                                    : tx.is_test ? <span className="badge bg-light text-dark border">{t('care.paymentTransactionList.test')}</span> : '-'}
                                            </td>
                                            <td>{money(tx.amount, tx.currency, i18n.language)}</td>
                                            <td>{tx.phone || '-'}</td>
                                            <td>{tx.integration_name || <span className="text-muted">{t('care.paymentTransactionList.deleted')}</span>}</td>
                                            <td>
                                                <span className={`badge bg-${statusColors[tx.status]}`}>{statusLabel(tx.status)}</span>
                                                {tx.failure_reason && <div className="small text-danger text-truncate" style={{ maxWidth: 220 }} title={tx.failure_reason}>{tx.failure_reason}</div>}
                                            </td>
                                            <td className="text-nowrap">
                                                {tx.status === 'pending' && (
                                                    <>
                                                        <button className="btn btn-sm btn-outline-primary me-1" title={t('care.paymentTransactionList.checkWithAggregator')}
                                                            disabled={busyId === tx.id} onClick={() => refresh(tx)}>
                                                            {busyId === tx.id ? <span className="spinner-border spinner-border-sm" /> : <i className="fas fa-sync-alt" />}
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-danger" title={t('common.cancel')} disabled={busyId === tx.id} onClick={() => cancel(tx)}>
                                                            <i className="fas fa-ban" />
                                                        </button>
                                                    </>
                                                )}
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
                            itemName={t('care.paymentTransactionList.itemName')} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default PaymentTransactionList;
