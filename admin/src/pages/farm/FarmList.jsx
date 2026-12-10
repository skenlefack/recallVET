import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import Can from '../../components/Can';

// FARM_TYPE enum (backend/validators/enums.js), labels in enums.farmType
const FARM_TYPES = ['livestock', 'mixed', 'poultry', 'dairy', 'aquaculture', 'apiculture'];

const FarmList = () => {
    const { t } = useTranslation();
    const token = getToken();
    const [farms, setFarms] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    useEffect(() => {
        fetchFarms();
    }, [search, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchFarms = async () => {
        setLoading(true);
        let endpoint = `/v1/farm/farms?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setFarms(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.farm')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.farms')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-tractor" />{t('nav.farms')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/farm/farms/new">
                    <Link to="/farm/farms/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('farm.farmList.newFarm')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder={t('farm.farmList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : farms.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-tractor empty-icon" />
                            <p>{t('farm.farmList.empty')}</p>
                            <Can to="/farm/farms/new">
                                <Link to="/farm/farms/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('farm.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('farm.common.code')}</th>
                                        <th>{t('farm.common.name')}</th>
                                        <th>{t('farm.common.type')}</th>
                                        <th>{t('farm.common.owner')}</th>
                                        <th>{t('farm.common.region')}</th>
                                        <th>{t('nav.herds')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {farms.map(f => (
                                        <tr key={f.id}>
                                            <td><code>{f.farm_code}</code></td>
                                            <td><strong>{f.name}</strong>{f.is_active === 0 && <span className="badge bg-secondary ms-2">{t('ui.records.inactive')}</span>}</td>
                                            <td>{f.farm_type ? (FARM_TYPES.includes(f.farm_type) ? t(`enums.farmType.${f.farm_type}`) : f.farm_type) : '-'}</td>
                                            <td>{f.owner_name || '-'}</td>
                                            <td>{f.region || '-'}</td>
                                            <td><span className="badge bg-light text-dark">{f.herd_count || 0}</span></td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(f.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/farm/farms/${f.id}/edit`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('farm.farmList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="farm"
                entityId={detailId}
                editUrl={detailId ? `/farm/farms/${detailId}/edit` : null}
            />
        </div>
    );
};

export default FarmList;
