import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const InvoiceList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [invoices, setInvoices] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { draft: 'secondary', sent: 'primary', paid: 'success', partially_paid: 'warning', overdue: 'danger', cancelled: 'dark', refunded: 'info' };
    // INVOICE_STATUS (backend/validators/enums.js), labels in enums.invoiceStatus
    const INVOICE_STATUSES = ['draft', 'sent', 'paid', 'partially_paid', 'overdue', 'cancelled', 'refunded'];
    const statusLabel = (s) => (INVOICE_STATUSES.includes(s) ? t(`enums.invoiceStatus.${s}`) : s);

    const formatAmount = (amount, currency = 'XAF') => {
        return new Intl.NumberFormat(i18n.language, { style: 'currency', currency }).format(amount || 0);
    };

    useEffect(() => {
        fetchInvoices();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchInvoices = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/invoices?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setInvoices(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.clinic')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.invoices')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-file-invoice" />{t('nav.invoices')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <div className="d-flex gap-2">
                    <DownloadButton endpoint={`/v1/exports/invoices`} filename="factures.csv"
                       className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-download me-1" />{t('common.export')}
                    </DownloadButton>
                    <Can to="/clinic/invoices/new">
                        <Link to="/clinic/invoices/new" className="btn btn-rv-primary">
                            <i className="fas fa-plus me-1"></i>{t('care.invoiceList.new')}
                        </Link>
                    </Can>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.common.allStatuses')}</option>
                            {INVOICE_STATUSES.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : invoices.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-file-invoice empty-icon" />
                            <p>{t('care.invoiceList.empty')}</p>
                            <Can to="/clinic/invoices/new">
                                <Link to="/clinic/invoices/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('care.common.createFirstMasculine')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('care.common.number')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('care.invoiceList.client')}</th>
                                        <th>{t('care.invoiceList.amount')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {invoices.map(inv => (
                                        <tr key={inv.id}>
                                            <td><code>{inv.invoice_number || inv.id}</code></td>
                                            <td>{inv.invoice_date ? new Date(inv.invoice_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><strong>{inv.party_name || '-'}</strong></td>
                                            <td className="fw-bold">{formatAmount(inv.total_amount, inv.currency)}</td>
                                            <td><span className={`badge-status ${inv.status}`}>{statusLabel(inv.status)}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(inv.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/invoices/${inv.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('care.invoiceList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="invoice"
                entityId={detailId}
                editUrl={detailId ? `/clinic/invoices/${detailId}` : null}
            />
        </div>
    );
};

export default InvoiceList;
