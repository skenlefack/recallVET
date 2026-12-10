import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const GoodsReceiptList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [receipts, setReceipts] = useState([]);
    const [suppliers, setSuppliers] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [supplierId, setSupplierId] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);

    const formatAmount = (amount) => new Intl.NumberFormat(i18n.language).format(amount || 0);

    useEffect(() => {
        api.get('/v1/pharmacy/suppliers?limit=1000', token).then(res => {
            if (res.success) setSuppliers(res.data || []);
        });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        fetchReceipts();
    }, [search, supplierId, dateFrom, dateTo, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchReceipts = async () => {
        setLoading(true);
        let endpoint = `/v1/pharmacy/goods-receipts?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        if (supplierId) endpoint += `&supplier_id=${supplierId}`;
        if (dateFrom) endpoint += `&date_from=${dateFrom}`;
        if (dateTo) endpoint += `&date_to=${dateTo}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setReceipts(res.data || []);
            setTotalItems(res.pagination?.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const resetFilters = () => {
        setSearch(''); setSupplierId(''); setDateFrom(''); setDateTo(''); setCurrentPage(1);
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.goodsReceipts')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-truck-loading" />{t('pharmacy.goodsReceiptList.title')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <div className="d-flex gap-2">
                    <Link to="/pharmacy/purchase-orders" className="btn btn-outline-primary">
                        <i className="fas fa-shopping-cart me-1"></i>{t('nav.purchaseOrders')}
                    </Link>
                    <Can to="/pharmacy/goods-receipts/new">
                        <Link to="/pharmacy/goods-receipts/new" className="btn btn-rv-primary">
                            <i className="fas fa-plus me-1"></i>{t('pharmacy.goodsReceiptList.newReceipt')}
                        </Link>
                    </Can>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <input type="text" className="form-control" placeholder={t('pharmacy.goodsReceiptList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={supplierId} onChange={e => { setSupplierId(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('pharmacy.goodsReceiptList.allSuppliers')}</option>
                            {suppliers.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                        </select>
                    </div>
                    <div className="col-md-2">
                        <input type="date" className="form-control" title={t('pharmacy.common.dateFrom')} value={dateFrom}
                            onChange={e => { setDateFrom(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-2">
                        <input type="date" className="form-control" title={t('pharmacy.common.dateTo')} value={dateTo}
                            onChange={e => { setDateTo(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-2">
                        <button className="btn btn-outline-secondary w-100" onClick={resetFilters}>
                            <i className="fas fa-undo me-1" />{t('common.reset')}
                        </button>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : receipts.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-truck-loading empty-icon" />
                            <p>{t('pharmacy.goodsReceiptList.empty')}</p>
                            <Can to="/pharmacy/goods-receipts/new">
                                <Link to="/pharmacy/goods-receipts/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('pharmacy.goodsReceiptList.recordFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('pharmacy.common.number')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('pharmacy.common.supplier')}</th>
                                        <th>{t('pharmacy.goodsReceiptList.purchaseOrder')}</th>
                                        <th>{t('pharmacy.common.lines')}</th>
                                        <th>{t('pharmacy.common.value')}</th>
                                        <th>{t('common.notes')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {receipts.map(r => (
                                        <tr key={r.id}>
                                            <td><code>{r.receipt_number || r.id}</code></td>
                                            <td>{r.receipt_date ? new Date(r.receipt_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td>{r.supplier_name || '-'}</td>
                                            <td>
                                                {r.po_id ? (
                                                    <Link to={`/pharmacy/purchase-orders/${r.po_id}`}>{r.po_number || `#${r.po_id}`}</Link>
                                                ) : <span className="text-muted">{t('pharmacy.goodsReceiptList.noOrder')}</span>}
                                            </td>
                                            <td><span className="badge bg-light text-dark">{r.line_count ?? '-'}</span></td>
                                            <td className="fw-bold">{formatAmount(r.total_cost)} XAF</td>
                                            <td className="text-truncate" style={{ maxWidth: 200 }} title={r.notes || ''}>{r.notes || '-'}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                    <Link to={`/pharmacy/goods-receipts/${r.id}`} className="btn btn-sm btn-outline-info" title={t('common.view')}>
                                                        <i className="fas fa-eye"></i>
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
                            itemName={t('pharmacy.goodsReceiptList.itemName')} />
                    </div>
                )}
            </div>
        </div>
    );
};

export default GoodsReceiptList;
