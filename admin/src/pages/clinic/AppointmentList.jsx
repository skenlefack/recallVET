import React, { useState, useEffect } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import useConfirm from '../../hooks/useConfirm';
import { apiErrorMessage } from '../../components/ConfirmModal';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const AppointmentList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const navigate = useNavigate();
    const [appointments, setAppointments] = useState([]);
    const [loading, setLoading] = useState(true);
    const [dateFilter, setDateFilter] = useState('');
    const [statusFilter, setStatusFilter] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);
    const { confirm, alert, dialog } = useConfirm();

    const statusColors = {
        scheduled: 'secondary', confirmed: 'primary', checked_in: 'info',
        completed: 'success', cancelled: 'danger'
    };
    // Statuses offered in the filter, labels in enums.appointmentStatus
    const statuses = ['scheduled', 'confirmed', 'checked_in', 'completed', 'cancelled'];

    useEffect(() => {
        fetchAppointments();
    }, [dateFilter, statusFilter, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchAppointments = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/appointments?page=${currentPage}&limit=${itemsPerPage}`;
        if (dateFilter) endpoint += `&date=${dateFilter}`;
        if (statusFilter) endpoint += `&status=${statusFilter}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setAppointments(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    // Status transitions are dedicated backend actions
    const statusActions = { checked_in: 'check-in', cancelled: 'cancel', no_show: 'no-show' };

    const updateStatus = async (id, status) => {
        if (status === 'cancelled' && !(await confirm({ title: t('clinic.appointmentList.cancelTitle'), message: t('clinic.appointmentList.cancelMessage'), confirmLabel: t('clinic.appointmentList.cancelConfirm'), cancelLabel: t('common.back') }))) return;
        const res = await api.post(`/v1/clinic/appointments/${id}/${statusActions[status]}`, {}, token);
        if (res.success) fetchAppointments();
        else alert(apiErrorMessage(res, t('clinic.appointmentList.actionFailed')));
    };

    const convertToEncounter = async (id) => {
        const res = await api.post(`/v1/clinic/appointments/${id}/convert`, {}, token);
        if (res.success && res.data?.encounter_id) navigate(`/clinic/encounters/${res.data.encounter_id}`);
        else alert(apiErrorMessage(res, t('clinic.appointmentList.conversionFailed')));
    };

    return (
        <div className="container-fluid">
            {dialog}
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.clinic')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.appointments')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-calendar-alt" />{t('nav.appointments')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/clinic/appointments/new">
                    <Link to="/clinic/appointments/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('clinic.appointmentList.newButton')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-4">
                        <input type="date" className="form-control" value={dateFilter}
                            onChange={e => { setDateFilter(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={statusFilter} onChange={e => { setStatusFilter(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('clinic.common.allStatuses')}</option>
                            {statuses.map(k => <option key={k} value={k}>{t(`enums.appointmentStatus.${k}`)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : appointments.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-calendar empty-icon" />
                            <p>{t('clinic.appointmentList.empty')}</p>
                            <Can to="/clinic/appointments/new">
                                <Link to="/clinic/appointments/new" className="btn btn-rv-primary btn-sm">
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
                                        <th>{t('clinic.common.time')}</th>
                                        <th>{t('clinic.common.patient')}</th>
                                        <th>{t('clinic.common.owner')}</th>
                                        <th>{t('clinic.common.type')}</th>
                                        <th>{t('clinic.common.urgency')}</th>
                                        <th>{t('common.status')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {appointments.map(a => (
                                        <tr key={a.id}>
                                            <td>{a.appointment_date ? new Date(a.appointment_date).toLocaleDateString(i18n.language) : '-'}</td>
                                            <td>{a.start_time || '-'}</td>
                                            <td><strong>{a.animal_name || '-'}</strong></td>
                                            <td>{a.owner_name || '-'}</td>
                                            <td>{a.appointment_type ? t(`enums.appointmentType.${a.appointment_type}`, { defaultValue: a.appointment_type }) : '-'}</td>
                                            <td>{a.urgency === 'urgent' ? <span className="badge bg-danger">{t('enums.urgency.urgent')}</span> : a.urgency ? t(`enums.urgency.${a.urgency}`, { defaultValue: a.urgency }) : '-'}</td>
                                            <td><span className={`badge-status ${a.status}`}>{a.status ? t(`enums.appointmentStatus.${a.status}`, { defaultValue: a.status }) : a.status}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                {a.status === 'scheduled' && (
                                                    <button className="btn btn-sm btn-outline-info" onClick={() => updateStatus(a.id, 'checked_in')} title={t('clinic.appointmentList.checkIn')}>
                                                        <i className="fas fa-sign-in-alt"></i>
                                                    </button>
                                                )}
                                                {(a.status === 'checked_in' || a.status === 'confirmed') && (
                                                    <button className="btn btn-sm btn-outline-success" onClick={() => convertToEncounter(a.id)} title={t('clinic.appointmentList.convert')}>
                                                        <i className="fas fa-notes-medical"></i>
                                                    </button>
                                                )}
                                                {(a.status === 'scheduled' || a.status === 'confirmed') && (
                                                    <button className="btn btn-sm btn-outline-warning" onClick={() => updateStatus(a.id, 'no_show')} title={t('enums.appointmentStatus.no_show')}>
                                                        <i className="fas fa-user-slash"></i>
                                                    </button>
                                                )}
                                                {a.status !== 'cancelled' && a.status !== 'completed' && (
                                                    <button className="btn btn-sm btn-outline-danger" onClick={() => updateStatus(a.id, 'cancelled')} title={t('common.cancel')}>
                                                        <i className="fas fa-times"></i>
                                                    </button>
                                                )}
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(a.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/appointments/${a.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('clinic.appointmentList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="appointment"
                entityId={detailId}
                editUrl={detailId ? `/clinic/appointments/${detailId}` : null}
            />
        </div>
    );
};

export default AppointmentList;
