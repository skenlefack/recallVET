import React, { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../../services/api';
import DownloadButton from '../../components/DownloadButton';
import Pagination from '../../components/Pagination';
import DetailOffcanvas from '../../components/DetailOffcanvas';
import BulkImportModal from '../../components/BulkImportModal';
import { useTranslation } from 'react-i18next';
import Can from '../../components/Can';

const AnimalList = () => {
    const { t } = useTranslation();
    const [showImport, setShowImport] = useState(false);
    const token = getToken();
    const [animals, setAnimals] = useState([]);
    const [loading, setLoading] = useState(true);
    const [search, setSearch] = useState('');
    const [species, setSpecies] = useState('');
    const [archived, setArchived] = useState(false);
    const [speciesList, setSpeciesList] = useState([]);
    const [currentPage, setCurrentPage] = useState(1);
    const [itemsPerPage, setItemsPerPage] = useState(10);
    const [totalItems, setTotalItems] = useState(0);
    const [detailId, setDetailId] = useState(null);

    useEffect(() => {
        fetchSpecies();
    }, []);

    useEffect(() => {
        fetchAnimals();
    }, [search, species, archived, currentPage, itemsPerPage]); // eslint-disable-line react-hooks/exhaustive-deps

    const fetchSpecies = async () => {
        const res = await api.get('/v1/clinic/ref/species', token);
        if (res.success) setSpeciesList(res.data || []);
    };

    const fetchAnimals = async () => {
        setLoading(true);
        let endpoint = `/v1/clinic/animals?page=${currentPage}&limit=${itemsPerPage}`;
        if (search) endpoint += `&search=${encodeURIComponent(search)}`;
        if (species) endpoint += `&species_id=${species}`;
        if (archived) endpoint += '&archived=true';
        const res = await api.get(endpoint, token);
        if (res.success) {
            setAnimals(res.data || []);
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
                <span>{t('nav.animals')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-paw" />{t('nav.animals')} <span className="badge bg-light text-dark ms-2" style={{fontSize:'0.75rem'}}>{totalItems}</span></h4>
                <div className="d-flex gap-2">
                    <button className="btn btn-outline-secondary btn-sm" onClick={() => setShowImport(true)}>
                        <i className="fas fa-file-import me-1" />{t('common.import')}
                    </button>
                    <DownloadButton endpoint={`/v1/exports/animals`} filename="animaux.csv"
                       className="btn btn-outline-secondary btn-sm">
                        <i className="fas fa-download me-1" />{t('common.export')}
                    </DownloadButton>
                    <Can to="/clinic/animals/new">
                        <Link to="/clinic/animals/new" className="btn btn-rv-primary">
                            <i className="fas fa-plus me-1"></i>{t('common.new')}
                        </Link>
                    </Can>
                </div>
            </div>

            <div className="filter-bar">
                <div className="row g-2">
                    <div className="col-md-6">
                        <input type="text" className="form-control" placeholder={t('clinic.animalList.searchPlaceholder')}
                            value={search} onChange={e => { setSearch(e.target.value); setCurrentPage(1); }} />
                    </div>
                    <div className="col-md-3">
                        <select className="form-select" value={species} onChange={e => { setSpecies(e.target.value); setCurrentPage(1); }}>
                            <option value="">{t('clinic.animalList.allSpecies')}</option>
                            {speciesList.map(s => <option key={s.id} value={s.id}>{s.name || s.name_fr}</option>)}
                        </select>
                    </div>
                    <div className="col-md-3 d-flex align-items-center">
                        <div className="form-check form-switch">
                            <input className="form-check-input" type="checkbox" id="showArchived" checked={archived}
                                onChange={e => { setArchived(e.target.checked); setCurrentPage(1); }} />
                            <label className="form-check-label" htmlFor="showArchived">{t('ui.records.showArchived')}</label>
                        </div>
                    </div>
                </div>
            </div>

            <div className="card">
                <div className="card-body p-0">
                    {loading ? (
                        <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
                    ) : animals.length === 0 ? (
                        <div className="empty-state">
                            <i className="fas fa-paw empty-icon" />
                            <p>{t('clinic.animalList.empty')}</p>
                            <Can to="/clinic/animals/new">
                                <Link to="/clinic/animals/new" className="btn btn-rv-primary btn-sm">
                                    <i className="fas fa-plus me-1" />{t('clinic.common.createFirst')}
                                </Link>
                            </Can>
                        </div>
                    ) : (
                        <div className="table-responsive">
                            <table className="table table-hover mb-0">
                                <thead className="table-light">
                                    <tr>
                                        <th>{t('clinic.common.code')}</th>
                                        <th>{t('clinic.common.name')}</th>
                                        <th>{t('clinic.common.species')}</th>
                                        <th>{t('clinic.common.breed')}</th>
                                        <th>{t('clinic.common.sex')}</th>
                                        <th>{t('clinic.common.owner')}</th>
                                        <th>{t('common.actions')}</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {animals.map(a => (
                                        <tr key={a.id}>
                                            <td><code>{a.animal_code}</code></td>
                                            <td><strong>{a.name}</strong>{a.archived_at && <span className="badge bg-secondary ms-2">{t('ui.records.archived')}</span>}</td>
                                            <td>{a.species_name || a.species || '-'}</td>
                                            <td>{a.breed_name || a.breed || '-'}</td>
                                            <td>{a.sex ? t(`enums.animalSex.${a.sex}`, { defaultValue: a.sex }) : '-'}</td>
                                            <td>{a.owner_name || '-'}</td>
                                            <td>
                                                <div className="btn-group-actions">
                                                <button className="btn btn-sm btn-outline-info" title={t('common.view')} onClick={() => setDetailId(a.id)}>
                                                    <i className="fas fa-eye"></i>
                                                </button>
                                                <Link to={`/clinic/animals/${a.id}`} className="btn btn-sm btn-outline-primary" title={t('common.edit')}>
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
                            itemName={t('clinic.animalList.itemName')} />
                    </div>
                )}
            </div>
            <DetailOffcanvas
                show={!!detailId}
                onClose={() => setDetailId(null)}
                entityType="animal"
                entityId={detailId}
                editUrl={detailId ? `/clinic/animals/${detailId}` : null}
            />
            <BulkImportModal
                type="animals"
                show={showImport}
                onClose={() => setShowImport(false)}
                onImported={() => fetchAnimals()}
            />
        </div>
    );
};

export default AnimalList;
