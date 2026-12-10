import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const PurchaseOrderList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [orders, setOrders] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { draft: 'secondary', submitted: 'primary', partially_received: 'info', received: 'success', cancelled: 'danger' };
    // Labels in pharmacy.common.poStatus
    const statuses = ['draft', 'submitted', 'partially_received', 'received', 'cancelled'];

    const formatAmount = (amount) => new Intl.NumberFormat(i18n.language).format(amount || 0);

    useEffect(() => {
        fetchOrders();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchOrders = async () => {
        setLoading(true);
        let endpoint = `/v1/pharmacy/purchase-orders?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setOrders(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('pharmacy.common.orders')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-file-alt" />{t('nav.purchaseOrders')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/pharmacy/purchase-orders/new">
                    <Link to="/pharmacy/purchase-orders/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('pharmacy.purchaseOrderList.newPo')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('pharmacy.purchaseOrderList.allStatuses')}</option>
                            {statuses.map(k => <option key={k} value={k}>{t(`pharmacy.common.poStatus.${k}`)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : orders.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-file-alt empty-icon" />
                            <p>{t('pharmacy.purchaseOrderList.empty')}</p>
                            <Can to="/pharmacy/purchase-orders/new">
                                <Link to="/pharmacy/purchase-orders/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('pharmacy.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('pharmacy.purchaseOrderList.poNumber')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('pharmacy.common.supplier')}</th>
                                        <th>{t('pharmacy.common.amount')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {orders.map(o => (
                                        <tr key={o.id}>
                                            <td><code>{o.po_number || o.id}</code></td>
                                            <td>{o.order_date ? new Date(o.order_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><strong>{o.supplier_name || '-'}</strong></td>
                                            <td>{formatAmount(o.total_amount)} XAF</td>
                                            <td><span className={`badge-status ${o.status}`}>{statuses.includes(o.status) ? t(`pharmacy.common.poStatus.${o.status}`) : o.status}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(o.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/pharmacy/purchase-orders/${o.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('pharmacy.purchaseOrderList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="purchaseOrder"
                entityId={detailId}
                editUrl={detailId ? `/pharmacy/purchase-orders/${detailId}` : null}
            />
        </div>
    );
};

export default PurchaseOrderList;
