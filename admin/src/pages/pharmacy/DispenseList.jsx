import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const DispenseList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [dispensings, setDispensings] = useState([]);
    const [loading, setLoading] = useState(true);
    const [prescriptionId, setPrescriptionId] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    useEffect(() => {
        fetchDispensings();
    }, [prescriptionId, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchDispensings = async () => {
        setLoading(true);
        let endpoint = `/v1/pharmacy/dispensing?page=${currentPage}&limit=${itemsPerPage}`;
        if (prescriptionId) endpoint += `&prescription_id=${encodeURIComponent(prescriptionId)}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setDispensings(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const formatDate = (d) => d ? new Date(d).toLocaleDateString(i18n.language) : '-';

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.dispensing')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-prescription-bottle-alt" />{t('nav.dispensing')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/pharmacy/dispensing/new">
                    <Link to="/pharmacy/dispensing/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('pharmacy.dispenseList.newDispense')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-4">
                        <input type="text" className="form-control" placeholder={t('pharmacy.dispenseList.filterPlaceholder')}
                            value={prescriptionId} onChange={e => { setPrescriptionId(e.target.value); setCurrentPage(1); }} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : dispensings.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-prescription-bottle-alt empty-icon" />
                            <p>{t('pharmacy.dispenseList.empty')}</p>
                            <Can to="/pharmacy/dispensing/new">
                                <Link to="/pharmacy/dispensing/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('pharmacy.dispenseList.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('pharmacy.dispenseList.number')}</th>
                                        <th>{t('pharmacy.common.animal')}</th>
                                        <th>{t('pharmacy.common.client')}</th>
                                        <th>{t('pharmacy.dispenseList.dispensedBy')}</th>
                                        <th>{t('common.date')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {dispensings.map(d => (
                                        <tr key={d.id}>
                                            <td><code>{d.dispense_code || d.id}</code></td>
                                            <td>{d.animal_name || '-'}</td>
                                            <td>{d.client_name || d.party_name || '-'}</td>
                                            <td>{d.dispensed_by_name || d.dispensed_by || '-'}</td>
                                            <td>{formatDate(d.dispensed_at || d.created_at)}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(d.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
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
                            itemName={t('pharmacy.dispenseList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="dispense"
                entityId={detailId}
                editUrl={null}
            />
        </div>
    );
};

export default DispenseList;
