import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';

// Types offered in the filter, labels in enums.movementType
const FILTER_TYPES = ['adjustment_in', 'adjustment_out', 'transfer', 'damaged', 'expired', 'return', 'receipt', 'sale', 'dispense'];

const StockMovementList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [movements, setMovements] = useState([]);
    const [loading, setLoading] = useState(true);
    const [movementType, setMovementType] = useState('');
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    useEffect(() => {
        fetchMovements();
    }, [movementType, dateFrom, dateTo, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchMovements = async () => {
        setLoading(true);
        let endpoint = `/v1/pharmacy/stock/movements?page=${currentPage}&limit=${itemsPerPage}`;
        if (movementType) endpoint += `&movement_type=${movementType}`;
        if (dateFrom) endpoint += `&date_from=${dateFrom}`;
        if (dateTo) endpoint += `&date_to=${dateTo}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setMovements(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const incomingTypes = ['adjustment_in', 'return', 'receipt'];
    const outgoingTypes = ['adjustment_out', 'transfer', 'damaged', 'expired', 'sale', 'dispense'];

    const movementTypeBadge = (type) => {
        const color = incomingTypes.includes(type) ? 'success' : outgoingTypes.includes(type) ? 'danger' : 'secondary';
        return <span className={`badge bg-${color}`}>{FILTER_TYPES.includes(type) ? t(`enums.movementType.${type}`) : type}</span>;
    };

    const formatDate = (d) => d ? new Date(d).toLocaleDateString(i18n.language) : '-';

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.stockMovements')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-exchange-alt" />{t('pharmacy.stockMovementList.title')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Link to="/pharmacy/stock/movement" className="btn btn-rv-primary">
                    <i className="fas fa-plus me-1"></i>{t('pharmacy.stockMovementList.newMovement')}
                </Link>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={movementType} onChange={e => { setMovementType(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('pharmacy.stockMovementList.allTypes')}</option>
                            {FILTER_TYPES.map(k => <option key={k} value={k}>{t(`enums.movementType.${k}`)}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('pharmacy.common.dateFrom')}
                            value={dateFrom} onChange={e => { setDateFrom(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('pharmacy.common.dateTo')}
                            value={dateTo} onChange={e => { setDateTo(e.target.value); setCurrentPage(1); }} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : movements.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-exchange-alt empty-icon" />
                            <p>{t('pharmacy.stockMovementList.empty')}</p>
                            <Link to="/pharmacy/stock/movement" className="btn btn-rv-primary btn-sm">
                                <i className="fas fa-plus me-1" />{t('pharmacy.common.createFirst')}
                            </Link>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('pharmacy.common.product')}</th>
                                        <th>{t('pharmacy.common.type')}</th>
                                        <th>{t('pharmacy.common.quantity')}</th>
                                        <th>{t('pharmacy.common.lot')}</th>
                                        <th>{t('pharmacy.stockMovementList.reason')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('pharmacy.stockMovementList.by')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {movements.map(m => (
                                        <tr key={m.id}>
                                            <td><strong>{m.product_name || '-'}</strong></td>
                                            <td>{movementTypeBadge(m.movement_type)}</td>
                                            <td>
                                                <span className={incomingTypes.includes(m.movement_type) ? 'text-success' : 'text-danger'}>
                                                    {incomingTypes.includes(m.movement_type) ? '+' : '-'}{m.quantity}
                                                </span>
                                            </td>
                                            <td>{m.batch_number || m.lot_number || '-'}</td>
                                            <td>{m.reason || '-'}</td>
                                            <td>{formatDate(m.created_at || m.movement_date)}</td>
                                            <td>{m.created_by_name || m.user_name || '-'}</td>
                                            <td>
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(m.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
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
                            itemName={t('pharmacy.stockMovementList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="stockMovement"
                entityId={detailId}
                editUrl={null}
            />
        </div>
    );
};

export default StockMovementList;
