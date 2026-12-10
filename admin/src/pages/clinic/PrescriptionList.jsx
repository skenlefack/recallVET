import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';
import RecordAction from '../../components/RecordAction';

const PrescriptionList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [prescriptions, setPrescriptions] = useState([]);
    const [loading, setLoading] = useState(true);
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { draft: 'secondary', active: 'primary', dispensed: 'success', expired: 'danger', cancelled: 'warning' };
    // labels in enums.prescriptionStatus
    const PRESCRIPTION_STATUSES = ['draft', 'active', 'partially_dispensed', 'dispensed', 'expired', 'cancelled'];
    const statusLabel = (s) => (PRESCRIPTION_STATUSES.includes(s) ? t(`enums.prescriptionStatus.${s}`) : s);

    useEffect(() => {
        fetchPrescriptions();
    }, [statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchPrescriptions = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/prescriptions?page=${currentPage}&limit=${itemsPerPage}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setPrescriptions(res.data || []);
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
                <span>{t('nav.prescriptions')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-prescription" />{t('nav.prescriptions')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/prescriptions/new">
                    <Link to="/clinic/prescriptions/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('care.prescriptionList.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('care.common.allStatuses')}</option>
                            {PRESCRIPTION_STATUSES.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : prescriptions.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-prescription empty-icon" />
                            <p>{t('care.prescriptionList.empty')}</p>
                            <Can to="/clinic/prescriptions/new">
                                <Link to="/clinic/prescriptions/new" className="btn btn-rv-primary btn-sm">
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
                                        <th>{t('care.common.patient')}</th>
                                        <th>{t('care.prescriptionList.prescriber')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {prescriptions.map(p => (
                                        <tr key={p.id}>
                                            <td><code>{p.prescription_number || p.id}</code></td>
                                            <td>{p.prescription_date ? new Date(p.prescription_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><strong>{p.animal_name || '-'}</strong></td>
                                            <td>{p.prescriber_name || '-'}</td>
                                            <td><span className={`badge-status ${p.status}`}>{statusLabel(p.status)}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(p.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/prescriptions/${p.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                    <i className="fas fa-edit"></i>
                                                </Link>
                                                {!['cancelled', 'dispensed', 'expired'].includes(p.status) && (
                                                    <RecordAction endpoint={`/v1/clinic/prescriptions/${p.id}/void`} method="post" perm="prescribe"
                                                        icon="fas fa-ban" label={t('ui.records.voidPrescription.label')}
                                                        title={t('ui.records.voidPrescription.title')} message={t('ui.records.voidPrescription.message')}
                                                        onDone={fetchPrescriptions} />
                                                )}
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
                            itemName={t('care.prescriptionList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="prescription"
                entityId={detailId}
                editUrl={detailId ? `/clinic/prescriptions/${detailId}` : null}
            />
        </div>
    );
};

export default PrescriptionList;
