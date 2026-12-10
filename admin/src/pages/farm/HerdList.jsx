import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import { useTranslation } from 'react-i18next';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import Toast from '../../components/Toast';
import HeadcountModal from './HeadcountModal';
import Can from '../../components/Can';

// HERD_PURPOSE enum (backend/validators/enums.js), labels in enums.herdPurpose
const PURPOSES = ['breeding', 'fattening', 'dairy', 'layer', 'mixed', 'other'];

const HerdList = () => {
    const { t } = useTranslation();
    const token = getToken();
    const [herds, setHerds] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [farmId, setFarmId] = useState('');
    const [farms, setFarms] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);
    const [adjustHerd, setAdjustHerd] = useState(null);
    const [toast, setToast] = useState(null);

    useEffect(() => {
        fetchFarms();
    }, []);

    useEffect(() => {
        fetchHerds();
    }, [search, farmId, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchFarms = async () => {
        const res = await api.get('/v1/farm/farms?limit=200', token);
        if (res.success) setFarms(res.data || []);
    };

    const fetchHerds = async () => {
        setLoading(true);
        let endpoint = `/v1/farm/herds?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        if (farmId) endpoint += `&farm_id=${farmId}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setHerds(res.data || []);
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
                <span>{t('nav.herds')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-horse" />{t('nav.herds')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/farm/herds/new">
                    <Link to="/farm/herds/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('common.new')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder={t('farm.herdList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={farmId} onChange={e => { setFarmId(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('farm.herdList.allFarms')}</option>
                            {farms.map(f => <option key={f.id} value={f.id}>{f.name}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : herds.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-horse empty-icon" />
                            <p>{t('farm.herdList.empty')}</p>
                            <Can to="/farm/herds/new">
                                <Link to="/farm/herds/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('farm.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('farm.common.name')}</th>
                                        <th>{t('farm.common.farmShort')}</th>
                                        <th>{t('farm.common.species')}</th>
                                        <th>{t('farm.common.breed')}</th>
                                        <th>{t('farm.common.headCount')}</th>
                                        <th>{t('farm.common.objective')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {herds.map(h => (
                                        <tr key={h.id}>
                                            <td><strong>{h.name}</strong>{h.is_active === 0 && <span className="badge bg-secondary ms-2">{t('ui.records.inactive')}</span>}</td>
                                            <td>{h.farm_name || '-'}</td>
                                            <td>{h.species_name || h.species || '-'}</td>
                                            <td>{h.breed_name || h.breed || '-'}</td>
                                            <td><span className="badge bg-light text-dark">{h.head_count || 0}</span></td>
                                            <td>{h.purpose ? (PURPOSES.includes(h.purpose) ? t(`enums.herdPurpose.${h.purpose}`) : h.purpose) : '-'}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(h.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/farm/herds/${h.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
                                                    <i className="fas fa-edit"></i>
                                                </Link>
                                                <button className="btn btn-sm btn-outline-success" title={t('farm.common.adjustHeadcount')} onClick={() => setAdjustHerd(h)}>
                                                    <i className="fas fa-sort-numeric-up"></i>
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
                            itemName={t('farm.herdList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="herd"
                entityId={detailId}
                editUrl={detailId ? `/farm/herds/${detailId}` : null}
            />
            <HeadcountModal
                herd={adjustHerd}
                onClose={() => setAdjustHerd(null)}
                onSaved={(count) => {
                    setHerds(prev => prev.map(h => h.id === adjustHerd.id ? { ...h, head_count: count } : h));
                    setAdjustHerd(null);
                    setToast({ type: 'success', message: t('farm.common.headcountUpdated', { n: count }) });
                }}
            />
            {toast && <Toast type={toast.type} message={toast.message} onClose={() => setToast(null)} />}
        </div>
    );
};

export default HerdList;
