import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// LOCATION_TYPE enum (backend/validators/enums.js), labels in pharmacy.common.locationType
const LOCATION_TYPES = ['main_store', 'dispensary', 'fridge', 'quarantine', 'mobile'];

const StockOverview = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [levels, setLevels] = useState([]);
    const [lots, setLots] = useState([]);
    const [locations, setLocations] = useState([]);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('levels');
    const [productFilter, setProductFilter] = useState('');
    const [locationFilter, setLocationFilter] = useState('');
    // Location form state
    const [locForm, setLocForm] = useState({ name: '', location_type: 'main_store', site_id: '' });
    const [editingLocId, setEditingLocId] = useState(null);
    const [savingLoc, setSavingLoc] = useState(false);

    useEffect(() => {
        fetchData();
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchData = async () => {
        setLoading(true);
        const [levelsRes, lotsRes, locsRes] = await Promise.all([
            api.get('/v1/pharmacy/stock/levels', token),
            api.get('/v1/pharmacy/stock/lots', token),
            api.get('/v1/pharmacy/stock/locations', token)
        ]);
        if (levelsRes.success) setLevels(levelsRes.data || []);
        if (lotsRes.success) setLots(lotsRes.data || []);
        if (locsRes.success) setLocations(locsRes.data || []);
        setLoading(false);
    };

    const handleLocSubmit = async (e) => {
        e.preventDefault();
        setSavingLoc(true);
        const payload = { ...locForm };
        if (!payload.site_id) delete payload.site_id;
        let res;
        if (editingLocId) {
            res = await api.put(`/v1/pharmacy/stock/locations/${editingLocId}`, payload, token);
        } else {
            res = await api.post('/v1/pharmacy/stock/locations', payload, token);
        }
        setSavingLoc(false);
        if (res.success) {
            setLocForm({ name: '', location_type: 'main_store', site_id: '' });
            setEditingLocId(null);
            const locsRes = await api.get('/v1/pharmacy/stock/locations', token);
            if (locsRes.success) setLocations(locsRes.data || []);
        }
    };

    const startEditLoc = (loc) => {
        setEditingLocId(loc.id);
        setLocForm({ name: loc.name, location_type: loc.location_type || 'main_store', site_id: loc.site_id || '' });
    };

    const cancelEditLoc = () => {
        setEditingLocId(null);
        setLocForm({ name: '', location_type: 'main_store', site_id: '' });
    };

    const formatAmount = (amount) => new Intl.NumberFormat(i18n.language).format(amount || 0);

    const getExpiryClass = (expiryDate) => {
        if (!expiryDate) return '';
        const days = (new Date(expiryDate) - new Date()) / (1000 * 60 * 60 * 24);
        if (days < 0) return 'table-danger';
        if (days < 30) return 'table-warning';
        if (days < 90) return 'table-info';
        return '';
    };

    const filteredLevels = levels.filter(l =>
        (!productFilter || (l.product_name || '').toLowerCase().includes(productFilter.toLowerCase())) &&
        (!locationFilter || (l.location || '').toLowerCase().includes(locationFilter.toLowerCase()))
    );

    const filteredLots = lots.filter(l =>
        (!productFilter || (l.product_name || '').toLowerCase().includes(productFilter.toLowerCase())) &&
        (!locationFilter || (l.location || '').toLowerCase().includes(locationFilter.toLowerCase()))
    );

    if (loading) return <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>;

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.stock')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-warehouse" />{t('nav.stock')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{levels.length}</span></h4>
                <div className="d-flex gap-2 align-items-center">
                    <DownloadButton endpoint={`/v1/exports/stock`} filename="stock.csv"
                       className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-download me-1" />{t('common.export')}
                    </DownloadButton>
                    <Link to="/pharmacy/goods-receipts" className="btn btn-outline-primary">
                        <i className="fas fa-truck-loading me-1"></i>{t('nav.goodsReceipts')}
                    </Link>
                    <Can to="/pharmacy/goods-receipts/new">
                        <Link to="/pharmacy/goods-receipts/new" className="btn btn-rv-primary">
                            <i className="fas fa-box-open me-1"></i>{t('pharmacy.stockOverview.receipt')}
                        </Link>
                    </Can>
                    <Link to="/pharmacy/stock/movement" className="btn btn-outline-primary">
                        <i className="fas fa-exchange-alt me-1"></i>{t('pharmacy.common.movement')}
                    </Link>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-4">
                        <input type="text" className="form-control" placeholder={t('pharmacy.stockOverview.filterProduct')}
                            value={productFilter} onChange={e => setProductFilter(e.target.value)} />
                    </div>
                    <div className="col-md-3">
                        <input type="text" className="form-control" placeholder={t('pharmacy.stockOverview.filterLocation')}
                            value={locationFilter} onChange={e => setLocationFilter(e.target.value)} />
                    </div>
                </div>
            </div>

            <ul className="nav nav-tabs mb-3">
                <li className="nav-item">
                    <button className={`nav-link ${activeTab === 'levels' ? 'active' : ''}`} onClick={() => setActiveTab('levels')}>
                        <i className="fas fa-chart-bar me-1"></i>{t('pharmacy.stockOverview.tabLevels', { n: filteredLevels.length })}
                    </button>
                </li>
                <li className="nav-item">
                    <button className={`nav-link ${activeTab === 'lots' ? 'active' : ''}`} onClick={() => setActiveTab('lots')}>
                        <i className="fas fa-boxes me-1"></i>{t('pharmacy.stockOverview.tabLots', { n: filteredLots.length })}
                    </button>
                </li>
                <li className="nav-item">
                    <button className={`nav-link ${activeTab === 'locations' ? 'active' : ''}`} onClick={() => setActiveTab('locations')}>
                        <i className="fas fa-map-marker-alt me-1"></i>{t('pharmacy.stockOverview.tabLocations', { n: locations.length })}
                    </button>
                </li>
            </ul>

            {activeTab === 'levels' && (
                <div className="card">
                    <div className="card-body p-0">
                        {filteredLevels.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-warehouse empty-icon" />
                                <p>{t('pharmacy.stockOverview.emptyLevels')}</p>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>{t('pharmacy.common.product')}</th>
                                            <th>SKU</th>
                                            <th>{t('pharmacy.common.location')}</th>
                                            <th>{t('pharmacy.common.quantity')}</th>
                                            <th>{t('pharmacy.stockOverview.threshold')}</th>
                                            <th>{t('common.status')}</th>
                                            <th>{t('pharmacy.common.value')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredLevels.map((l, idx) => (
                                            <tr key={idx} className={(l.quantity || 0) <= (l.reorder_level || 0) ? 'table-warning' : ''}>
                                                <td><strong>{l.product_name}</strong></td>
                                                <td><code>{l.sku || '-'}</code></td>
                                                <td>{l.location || t('pharmacy.stockOverview.defaultLocation')}</td>
                                                <td className="fw-bold">{l.quantity || 0}</td>
                                                <td>{l.reorder_level || '-'}</td>
                                                <td>
                                                    {(l.quantity || 0) <= 0 ? <span className="badge bg-danger">{t('pharmacy.stockOverview.outOfStock')}</span>
                                                        : (l.quantity || 0) <= (l.reorder_level || 0) ? <span className="badge bg-warning">{t('pharmacy.stockOverview.low')}</span>
                                                            : <span className="badge bg-success">{t('pharmacy.stockOverview.ok')}</span>}
                                                </td>
                                                <td>{formatAmount((l.quantity || 0) * (l.unit_cost || l.unit_price || 0))} XAF</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}

            {activeTab === 'lots' && (
                <div className="card">
                    <div className="card-body p-0">
                        {filteredLots.length === 0 ? (
                            <div className="empty-state">
                                <i className="fas fa-boxes empty-icon" />
                                <p>{t('pharmacy.stockOverview.emptyLots')}</p>
                            </div>
                        ) : (
                            <div className="table-responsive">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>{t('pharmacy.common.product')}</th>
                                            <th>{t('pharmacy.common.lotNumber')}</th>
                                            <th>{t('pharmacy.common.batch')}</th>
                                            <th>{t('pharmacy.common.expiration')}</th>
                                            <th>{t('pharmacy.common.location')}</th>
                                            <th>{t('pharmacy.common.quantity')}</th>
                                            <th>{t('pharmacy.common.unitCost')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {filteredLots.map((l, idx) => (
                                            <tr key={idx} className={getExpiryClass(l.expiry_date)}>
                                                <td><strong>{l.product_name}</strong></td>
                                                <td><code>{l.lot_number || '-'}</code></td>
                                                <td>{l.batch || '-'}</td>
                                                <td>
                                                    {l.expiry_date ? (
                                                        <span className={new Date(l.expiry_date) < new Date() ? 'text-danger fw-bold' : ''}>
                                                            {new Date(l.expiry_date).toLocaleDateString(i18n.language)}
                                                        </span>
                                                    ) : '-'}
                                                </td>
                                                <td>{l.location || t('pharmacy.stockOverview.defaultLocation')}</td>
                                                <td className="fw-bold">{l.quantity || 0}</td>
                                                <td>{formatAmount(l.unit_cost || 0)}</td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            )}
            {activeTab === 'locations' && (
                <div className="card">
                    <div className="card-body">
                        {locations.length > 0 && (
                            <div className="table-responsive mb-3">
                                <table className="table table-hover mb-0">
                                    <thead className="table-light">
                                        <tr>
                                            <th>{t('pharmacy.common.name')}</th>
                                            <th>{t('pharmacy.common.type')}</th>
                                            <th>{t('common.actions')}</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {locations.map(loc => (
                                            <tr key={loc.id}>
                                                <td><strong>{loc.name}</strong></td>
                                                <td>
                                                    <span className="badge bg-light text-dark">
                                                        {LOCATION_TYPES.includes(loc.location_type) ? t(`pharmacy.common.locationType.${loc.location_type}`) : loc.location_type}
                                                    </span>
                                                </td>
                                                <td>
                                                    <button className="btn btn-sm btn-outline-primary" onClick={() => startEditLoc(loc)}>
                                                        <i className="fas fa-pen"></i>
                                                    </button>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                        <form onSubmit={handleLocSubmit} className="row g-2 align-items-end">
                            <div className="col-md-4">
                                <label className="form-label small fw-bold">
                                    {editingLocId ? t('pharmacy.stockOverview.editLocation') : t('pharmacy.stockOverview.addLocation')}
                                </label>
                                <input type="text" className="form-control form-control-sm" placeholder={t('pharmacy.common.nameRequired')}
                                    value={locForm.name} onChange={e => setLocForm(p => ({ ...p, name: e.target.value }))} required />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label small">{t('pharmacy.common.type')}</label>
                                <select className="form-select form-select-sm" value={locForm.location_type}
                                    onChange={e => setLocForm(p => ({ ...p, location_type: e.target.value }))}>
                                    {LOCATION_TYPES.map(lt => <option key={lt} value={lt}>{t(`pharmacy.common.locationType.${lt}`)}</option>)}
                                </select>
                            </div>
                            <div className="col-md-3">
                                <div className="d-flex gap-2">
                                    <button type="submit" className="btn btn-sm btn-success" disabled={savingLoc}>
                                        {savingLoc ? <span className="spinner-border spinner-border-sm" /> : (
                                            <><i className="fas fa-save me-1"></i>{editingLocId ? t('common.edit') : t('common.add')}</>
                                        )}
                                    </button>
                                    {editingLocId && (
                                        <button type="button" className="btn btn-sm btn-outline-secondary" onClick={cancelEditLoc}>
                                            {t('common.cancel')}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </form>
                    </div>
                </div>
            )}
        </div>
    );
};

export default StockOverview;
