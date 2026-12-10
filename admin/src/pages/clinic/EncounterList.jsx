import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const EncounterList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [encounters, setEncounters] = useState([]);
    const [loading, setLoading] = useState(true);
    const [dateFrom, setDateFrom] = useState('');
    const [dateTo, setDateTo] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    const statusColors = { draft: 'secondary', in_progress: 'info', signed: 'success', amended: 'warning' };
    // Labels in enums.encounterStatus (amended has its own key)
    const statuses = ['draft', 'in_progress', 'signed', 'amended'];
    const statusLabel = (s) => (s === 'amended' ? t('clinic.encounterList.amended') : t(`enums.encounterStatus.${s}`, { defaultValue: s }));

    useEffect(() => {
        fetchEncounters();
    }, [dateFrom, dateTo, statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchEncounters = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/encounters?page=${currentPage}&limit=${itemsPerPage}`;
        if (dateFrom) endpoint += `&date_from=${dateFrom}`;
        if (dateTo) endpoint += `&date_to=${dateTo}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setEncounters(res.data || []);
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
                <span>{t('nav.encounters')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-notes-medical" />{t('nav.encounters')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/encounters/new">
                    <Link to="/clinic/encounters/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('clinic.encounterList.newButton')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('clinic.encounterList.dateFrom')} value={dateFrom}
                            onChange={e => { setDateFrom(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <input type="date" className="form-control" placeholder={t('clinic.encounterList.dateTo')} value={dateTo}
                            onChange={e => { setDateTo(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('clinic.common.allStatuses')}</option>
                            {statuses.map(k => <option key={k} value={k}>{statusLabel(k)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : encounters.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-notes-medical empty-icon" />
                            <p>{t('clinic.encounterList.empty')}</p>
                            <Can to="/clinic/encounters/new">
                                <Link to="/clinic/encounters/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('clinic.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('common.date')}</th>
                                        <th>{t('clinic.common.patient')}</th>
                                        <th>{t('clinic.common.owner')}</th>
                                        <th>{t('clinic.common.type')}</th>
                                        <th>{t('clinic.encounterList.caseStatus')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {encounters.map(e => (
                                        <tr key={e.id}>
                                            <td>{e.encounter_date ? new Date(e.encounter_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td><strong>{e.animal_name || '-'}</strong></td>
                                            <td>{e.owner_name || '-'}</td>
                                            <td>{e.encounter_type ? t(`enums.appointmentType.${e.encounter_type}`, { defaultValue: e.encounter_type }) : '-'}</td>
                                            <td>{e.case_status ? t(`enums.caseStatus.${e.case_status}`, { defaultValue: e.case_status }) : '-'}</td>
                                            <td><span className={`badge-status ${e.status}`}>{e.status ? statusLabel(e.status) : e.status}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(e.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/encounters/${e.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('clinic.encounterList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="encounter"
                entityId={detailId}
                editUrl={detailId ? `/clinic/encounters/${detailId}` : null}
            />
        </div>
    );
};

export default EncounterList;
