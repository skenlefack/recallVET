import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// Labels in care.common.labStatus / labPriority / labTestType
const LAB_STATUSES = ['requested', 'in_progress', 'completed', 'cancelled'];
const statusColors = { requested: 'warning', in_progress: 'info', completed: 'success', cancelled: 'secondary' };
const PRIORITIES = ['routine', 'urgent'];
// test_type values are stored in French by the API (see LabRequestForm)
const TEST_TYPE_KEYS = { 'Hématologie': 'hematology', 'Biochimie': 'biochemistry', 'Parasitologie': 'parasitology', 'Microbiologie': 'microbiology', 'Imagerie': 'imaging', 'Autre': 'other' };

const LabRequestList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [requests, setRequests] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    useEffect(() => {
        fetchRequests();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchRequests = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/lab/requests?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setRequests(res.data || []);
            setTotalItems(res.pagination?.total || (res.data || []).length);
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
                <span>{t('nav.lab')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-flask" />{t('nav.lab')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/lab/new">
                    <Link to="/clinic/lab/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('care.labRequestList.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-4">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.common.allStatuses')}</option>
                            {LAB_STATUSES.map(k => <option key={k} value={k}>{t(`care.common.labStatus.${k}`)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : requests.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-flask empty-icon" />
                            <p>{t('care.labRequestList.empty')}</p>
                            <Can to="/clinic/lab/new">
                                <Link to="/clinic/lab/new" className="btn btn-rv-primary btn-sm">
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
                                        <th>{t('care.labRequestList.type')}</th>
                                        <th>{t('care.labRequestList.test')}</th>
                                        <th>{t('care.labRequestList.priority')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {requests.map(r => (
                                        <tr key={r.id}>
                                            <td><strong>{r.animal_name || '-'}</strong></td>
                                            <td>{TEST_TYPE_KEYS[r.test_type] ? t(`care.common.labTestType.${TEST_TYPE_KEYS[r.test_type]}`) : (r.test_type || '-')}</td>
                                            <td>{r.test_name || '-'}</td>
                                            <td>
                                                <span className={`badge bg-${r.priority === 'urgent' ? 'danger' : 'secondary'}`}>
                                                    {PRIORITIES.includes(r.priority) ? t(`care.common.labPriority.${r.priority}`) : r.priority}
                                                </span>
                                            </td>
                                            <td>
                                                <span className={`badge bg-${statusColors[r.status] || 'secondary'}`}>
                                                    {LAB_STATUSES.includes(r.status) ? t(`care.common.labStatus.${r.status}`) : r.status}
                                                </span>
                                            </td>
                                            <td>{r.requested_at ? new Date(r.requested_at).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                    <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(r.id)}>
                                                        <i className="fas fa-eye"></i>
                                                    </button>
                                                    <Link to={`/clinic/lab/${r.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('care.labRequestList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="lab_request"
                entityId={detailId}
                editUrl={detailId ? `/clinic/lab/${detailId}` : null}
            />
        </div>
    );
};

export default LabRequestList;
