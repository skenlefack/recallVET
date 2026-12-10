import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const SurgeryList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { planned: 'secondary', in_progress: 'info', completed: 'success', cancelled: 'danger' };
    // labels in care.common.surgeryStatus
    const SURGERY_STATUSES = ['planned', 'in_progress', 'completed', 'cancelled'];
    const statusLabel = (s) => (SURGERY_STATUSES.includes(s) ? t(`care.common.surgeryStatus.${s}`) : s);

    useEffect(() => {
        fetchItems();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchItems = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/surgeries?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setItems(res.data || []);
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
                <span>{t('nav.surgeries')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-cut" />{t('nav.surgeries')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/surgeries/new">
                    <Link to="/clinic/surgeries/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('care.surgeryList.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.common.allStatuses')}</option>
                            {SURGERY_STATUSES.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : items.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-cut empty-icon" />
                            <p>{t('care.surgeryList.empty')}</p>
                            <Can to="/clinic/surgeries/new">
                                <Link to="/clinic/surgeries/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('care.common.createFirstFeminine')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('care.common.animal')}</th>
                                        <th>{t('care.surgeryList.procedure')}</th>
                                        <th>{t('care.surgeryList.surgeon')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map(s => (
                                        <tr key={s.id}>
                                            <td><strong>{s.animal_name || '-'}</strong></td>
                                            <td>{s.procedure_name || '-'}</td>
                                            <td>{s.surgeon_name || '-'}</td>
                                            <td>{s.scheduled_date ? new Date(s.scheduled_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><span className={`badge-status ${s.status}`}>{statusLabel(s.status)}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(s.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/surgeries/${s.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('care.surgeryList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="surgery"
                entityId={detailId}
                editUrl={detailId ? `/clinic/surgeries/${detailId}` : null}
            />
        </div>
    );
};

export default SurgeryList;
