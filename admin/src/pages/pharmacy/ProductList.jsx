import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

// PRODUCT_UNIT enum (backend/validators/enums.js), labels in enums.productUnit
const PRODUCT_UNITS = ['unit', 'box', 'bottle', 'vial', 'kg', 'g', 'ml', 'l', 'dose', 'tablet', 'sachet'];

const ProductList = () => {
    const { t, i18n } = useTranslation();
    const token = getToken();
    const [products, setProducts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [category, setCategory] = useState('');
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    // Categories are rows of rv_product_category (global or per clinic)
    const [categories, setCategories] = useState([]);
    const categoryLabel = (c) => c.name || c.name_fr;

    useEffect(() => {
        api.get('/v1/pharmacy/products/categories', token).then(res => { if (res.success) setCategories(res.data || []); });
    }, []); // eslint-disable-line react-hooks/exhaustive-deps

    useEffect(() => {
        fetchProducts();
    }, [search, category, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchProducts = async () => {
        setLoading(true);
        let endpoint = `/v1/pharmacy/products?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        if (category) endpoint += `&category_id=${category}`;
        const res = await api.get(endpoint, token);
        if (res.success) {
            setProducts(res.data || []);
            setTotalItems(res.pagination?.total || res.total || (res.data || []).length);
        }
        setLoading(false);
    };

    const formatPrice = (price) => new Intl.NumberFormat(i18n.language).format(price || 0);

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/home">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.pharmacy')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.products')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-pills" />{t('nav.products')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <Can to="/pharmacy/products/new">
                    <Link to="/pharmacy/products/new" className="btn btn-rv-primary">
                        <i className="fas fa-plus me-1"></i>{t('pharmacy.productList.newProduct')}
                    </Link>
                </Can>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder={t('pharmacy.productList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={category} onChange={e => { setCategory(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('pharmacy.productList.allCategories')}</option>
                            {categories.map(c => <option key={c.id} value={c.id}>{categoryLabel(c)}</option>)}
                        </select>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : products.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-pills empty-icon" />
                            <p>{t('pharmacy.productList.empty')}</p>
                            <Can to="/pharmacy/products/new">
                                <Link to="/pharmacy/products/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('pharmacy.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>SKU</th>
                                        <th>{t('pharmacy.common.name')}</th>
                                        <th>{t('pharmacy.common.category')}</th>
                                        <th>{t('pharmacy.common.unit')}</th>
                                        <th>{t('pharmacy.common.price')}</th>
                                        <th>{t('nav.stock')}</th>
                                        <th>{t('pharmacy.productList.prescriptionOnly')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {products.map(p => (
                                        <tr key={p.id}>
                                            <td><code>{p.sku}</code></td>
                                            <td><strong>{p.name}</strong>{p.is_active === 0 && <span className="badge bg-secondary ms-2">{t('ui.records.inactive')}</span>}{p.generic_name && <><br /><small className="text-muted">{p.generic_name}</small></>}</td>
                                            <td>{p.category_name || '-'}</td>
                                            <td>{PRODUCT_UNITS.includes(p.unit) ? t(`enums.productUnit.${p.unit}`) : (p.unit || '-')}</td>
                                            <td>{formatPrice(p.unit_price)} {p.currency}</td>
                                            <td>
                                                <span className={`badge ${Number(p.total_stock) <= (p.reorder_level || 0) ? 'bg-danger' : 'bg-success'}`}>
                                                    {Number(p.total_stock || 0)}
                                                </span>
                                            </td>
                                            <td>
                                                {p.is_prescription_only ? <span className="badge bg-warning">{t('common.yes')}</span> : <span className="badge bg-light text-dark">{t('common.no')}</span>}
                                            </td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(p.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/pharmacy/products/${p.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('pharmacy.productList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="product"
                entityId={detailId}
                editUrl={detailId ? `/pharmacy/products/${detailId}` : null}
            />
        </div>
    );
};

export default ProductList;
