import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const HospitalizationList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [items, setItems] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { admitted: 'info', discharged: 'success', transferred: 'warning', deceased: 'danger' };
    // labels in care.common.hospitalizationStatus
    const HOSPITALIZATION_STATUSES = ['admitted', 'discharged', 'transferred', 'deceased'];
    const statusLabel = (s) => (HOSPITALIZATION_STATUSES.includes(s) ? t(`care.common.hospitalizationStatus.${s}`) : s);

    useEffect(() => {
        fetchItems();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchItems = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/hospitalizations?page=${currentPage}&limit=${itemsPerPage}`;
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
                <span>{t('nav.hospitalizations')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-procedures" />{t('nav.hospitalizations')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/hospitalizations/new">
                    <Link to="/clinic/hospitalizations/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('care.hospitalizationList.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.common.allStatuses')}</option>
                            {HOSPITALIZATION_STATUSES.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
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
                            <i className="fas fa-procedures empty-icon" />
                            <p>{t('care.hospitalizationList.empty')}</p>
                            <Can to="/clinic/hospitalizations/new">
                                <Link to="/clinic/hospitalizations/new" className="btn btn-rv-primary btn-sm">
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
                                        <th>{t('care.hospitalizationList.cage')}</th>
                                        <th>{t('care.hospitalizationList.admissionDate')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {items.map(h => (
                                        <tr key={h.id}>
                                            <td><strong>{h.animal_name || '-'}</strong></td>
                                            <td>{h.cage_number || '-'}</td>
                                            <td>{h.admission_date ? new Date(h.admission_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><span className={`badge-status ${h.status}`}>{statusLabel(h.status)}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(h.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/hospitalizations/${h.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('care.hospitalizationList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="hospitalization"
                entityId={detailId}
                editUrl={detailId ? `/clinic/hospitalizations/${detailId}` : null}
            />
        </div>
    );
};

export default HospitalizationList;
