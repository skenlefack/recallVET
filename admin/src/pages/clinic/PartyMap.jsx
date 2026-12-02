import React, { useState, useEffect, useMemo } from 'react';
import { Link } from 'react-router-dom';
import { MapContainer, TileLayer, CircleMarker, Circle, Popup, useMap, useMapEvents } from 'react-leaflet';
import { api } from '../../services/api';
import { TILE_URL, TILE_ATTRIBUTION, DEFAULT_CENTER } from '../../components/map/LocationPicker';
import { useTranslation } from 'react-i18next';

const LAYERS = {
    parties: { labelKey: 'nav.parties', singularKey: 'clinic.partyMap.partySingular', color: '#1a8b3f', icon: 'fas fa-user' },
    farms: { labelKey: 'nav.farms', singularKey: 'clinic.partyMap.farmSingular', color: '#e67e22', icon: 'fas fa-tractor' }
};

// Great-circle distance in km
export function distanceKm(a, b) {
    const rad = (d) => d * Math.PI / 180;
    const dLat = rad(b[0] - a[0]);
    const dLng = rad(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a[0])) * Math.cos(rad(b[0])) * Math.sin(dLng / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}

function FitToPoints({ points, center, radiusKm }) {
    const map = useMap();
    const key = center ? `${center[0]},${center[1]},${radiusKm}` : points.map(p => p.id).join(',');
    useEffect(() => {
        if (center) {
            map.fitBounds([[center[0] - radiusKm / 111, center[1] - radiusKm / 111], [center[0] + radiusKm / 111, center[1] + radiusKm / 111]]);
        } else if (points.length === 1) {
            map.setView([points[0].lat, points[0].lng], 13);
        } else if (points.length > 1) {
            map.fitBounds(points.map(p => [p.lat, p.lng]), { padding: [30, 30], maxZoom: 14 });
        }
    }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
    return null;
}

function PickCenter({ enabled, onPick }) {
    useMapEvents({ click: (e) => { if (enabled) onPick([e.latlng.lat, e.latlng.lng]); } });
    return null;
}

const PartyMap = () => {
    const { t } = useTranslation();
    const [data, setData] = useState({ parties: [], farms: [] });
    const [farmEnabled, setFarmEnabled] = useState(true);
    const [truncated, setTruncated] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState('');
    const [search, setSearch] = useState('');
    const [debounced, setDebounced] = useState('');
    const [visible, setVisible] = useState({ parties: true, farms: true });
    const [center, setCenter] = useState(null);
    const [radiusKm, setRadiusKm] = useState(10);
    const [picking, setPicking] = useState(false);
    const [locating, setLocating] = useState(false);

    useEffect(() => {
        const timer = setTimeout(() => setDebounced(search.trim()), 300);
        return () => clearTimeout(timer);
    }, [search]);

    useEffect(() => {
        let cancelled = false;
        (async () => {
            setLoading(true);
            setError('');
            const res = await api.get(`/v1/map/points?layers=parties,farms${debounced ? `&search=${encodeURIComponent(debounced)}` : ''}`);
            if (cancelled) return;
            if (res.success) {
                setData(res.data);
                setTruncated(!!res.truncated);
                setFarmEnabled(res.farm_enabled !== false);
            } else {
                setError(res.message || t('clinic.partyMap.loadError'));
            }
            setLoading(false);
        })();
        return () => { cancelled = true; };
    }, [debounced]);

    const points = useMemo(() => {
        const all = Object.keys(LAYERS).flatMap(layer =>
            visible[layer] ? (data[layer] || []).map(p => ({ ...p, layer, key: `${layer}-${p.id}` })) : []);
        if (!center) return all;
        return all
            .map(p => ({ ...p, distance: distanceKm(center, [p.lat, p.lng]) }))
            .filter(p => p.distance <= radiusKm)
            .sort((a, b) => a.distance - b.distance);
    }, [data, visible, center, radiusKm]);

    const locate = () => {
        if (!navigator.geolocation) { setError(t('clinic.partyMap.geoUnsupported')); return; }
        setLocating(true);
        navigator.geolocation.getCurrentPosition(
            (pos) => { setLocating(false); setCenter([pos.coords.latitude, pos.coords.longitude]); },
            () => { setLocating(false); setError(t('clinic.partyMap.positionUnavailable')); },
            { enableHighAccuracy: true, timeout: 10000 }
        );
    };

    const totalLocated = (data.parties?.length || 0) + (data.farms?.length || 0);
    const detailLink = (p) => (p.layer === 'farms' ? `/farm/farms/${p.id}` : `/clinic/parties/${p.id}`);

    return (
        <div className="container-fluid">
            <div className="rv-breadcrumb">
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <Link to="/clinic/parties">{t('nav.parties')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('clinic.partyMap.map')}</span>
            </div>

            <div className="page-title-bar">
                <h4><i className="fas fa-map-marked-alt me-2" />{t('clinic.partyMap.title')}</h4>
                <Link to="/clinic/parties" className="btn btn-outline-secondary btn-sm">
                    <i className="fas fa-table me-1" />{t('clinic.partyMap.listView')}
                </Link>
            </div>

            <div className="card mb-3">
                <div className="card-body py-2">
                    <div className="row g-2 align-items-center">
                        <div className="col-md-4">
                            <div className="input-group input-group-sm">
                                <span className="input-group-text"><i className="fas fa-search" /></span>
                                <input type="text" className="form-control" placeholder={t('clinic.partyMap.searchPlaceholder')}
                                    value={search} onChange={e => setSearch(e.target.value)} />
                            </div>
                        </div>
                        <div className="col-md-3 d-flex gap-3">
                            {Object.entries(LAYERS).filter(([layer]) => layer !== 'farms' || farmEnabled).map(([layer, cfg]) => (
                                <div key={layer} className="form-check mb-0">
                                    <input className="form-check-input" type="checkbox" id={`layer-${layer}`} checked={visible[layer]}
                                        onChange={e => setVisible(v => ({ ...v, [layer]: e.target.checked }))} />
                                    <label className="form-check-label small" htmlFor={`layer-${layer}`}>
                                        <span className="d-inline-block rounded-circle me-1" style={{ width: 10, height: 10, background: cfg.color }} />
                                        {t(cfg.labelKey)} ({data[layer]?.length || 0})
                                    </label>
                                </div>
                            ))}
                        </div>
                        <div className="col-md-5 d-flex gap-2 justify-content-md-end flex-wrap">
                            <button type="button" className="btn btn-sm btn-outline-secondary" onClick={locate} disabled={locating}>
                                <i className={`fas ${locating ? 'fa-spinner fa-spin' : 'fa-crosshairs'} me-1`} />{t('clinic.partyMap.aroundMe')}
                            </button>
                            <button type="button" className={`btn btn-sm ${picking ? 'btn-primary' : 'btn-outline-secondary'}`} onClick={() => setPicking(p => !p)}>
                                <i className="fas fa-map-pin me-1" />{picking ? t('clinic.partyMap.clickMap') : t('clinic.partyMap.pickPoint')}
                            </button>
                            {center && (
                                <>
                                    <select className="form-select form-select-sm" style={{ width: 'auto' }} value={radiusKm} onChange={e => setRadiusKm(Number(e.target.value))}>
                                        {[2, 5, 10, 25, 50, 100].map(r => <option key={r} value={r}>{r} km</option>)}
                                    </select>
                                    <button type="button" className="btn btn-sm btn-outline-danger" onClick={() => setCenter(null)}>
                                        <i className="fas fa-times me-1" />{t('clinic.partyMap.showAll')}
                                    </button>
                                </>
                            )}
                        </div>
                    </div>
                </div>
            </div>

            {error && <div className="alert alert-danger py-2">{error}</div>}
            {truncated && <div className="alert alert-warning py-2">{t('clinic.partyMap.truncated')}</div>}

            <div className="row g-3">
                <div className="col-lg-8">
                    <div className="card overflow-hidden" style={{ height: '65vh', minHeight: 380 }}>
                        <MapContainer center={DEFAULT_CENTER} zoom={6} style={{ height: '100%', cursor: picking ? 'crosshair' : undefined }}>
                            <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
                            <FitToPoints points={points} center={center} radiusKm={radiusKm} />
                            <PickCenter enabled={picking} onPick={(c) => { setCenter(c); setPicking(false); }} />
                            {center && <Circle center={center} radius={radiusKm * 1000} pathOptions={{ color: '#2196F3', weight: 1, fillOpacity: 0.06 }} />}
                            {points.map(p => (
                                <CircleMarker key={p.key} center={[p.lat, p.lng]} radius={8}
                                    pathOptions={{ color: '#fff', weight: 2, fillColor: LAYERS[p.layer].color, fillOpacity: 0.9 }}>
                                    <Popup>
                                        <strong>{p.name}</strong>
                                        <div className="small text-muted">{t(LAYERS[p.layer].singularKey)}{p.code ? ` · ${p.code}` : ''}</div>
                                        {p.owner_name && <div className="small">{t('clinic.partyMap.ownerLine', { name: p.owner_name })}</div>}
                                        {p.city && <div className="small">{p.city}</div>}
                                        {p.phone && <div className="small"><a href={`tel:${p.phone}`}>{p.phone}</a></div>}
                                        {p.layer === 'parties' && <div className="small">{t('clinic.partyMap.animalCount', { count: p.animal_count })}</div>}
                                        {p.distance != null && <div className="small">{t('clinic.partyMap.distance', { distance: p.distance.toFixed(1) })}</div>}
                                        <div className="mt-1 d-flex gap-2">
                                            <Link to={detailLink(p)}>{t('clinic.partyMap.openRecord')}</Link>
                                            <a href={`https://www.google.com/maps/dir/?api=1&destination=${p.lat},${p.lng}`} target="_blank" rel="noopener noreferrer">{t('clinic.partyMap.directions')}</a>
                                        </div>
                                    </Popup>
                                </CircleMarker>
                            ))}
                        </MapContainer>
                    </div>
                </div>

                <div className="col-lg-4">
                    <div className="card" style={{ height: '65vh', minHeight: 380 }}>
                        <div className="card-header small fw-semibold">
                            {loading ? t('common.loading') : center
                                ? t('clinic.partyMap.resultsInRadius', { count: points.length, radius: radiusKm })
                                : t('clinic.partyMap.geolocatedPoints', { count: points.length })}
                        </div>
                        <div className="card-body p-0 overflow-auto">
                            {!loading && totalLocated === 0 ? (
                                <div className="text-center text-muted p-4 small">
                                    <i className="fas fa-map-marker-alt fa-2x mb-2 d-block opacity-50" />
                                    {debounced
                                        ? t('clinic.partyMap.noMatch')
                                        : t('clinic.partyMap.noGps')}
                                </div>
                            ) : !loading && points.length === 0 ? (
                                <div className="text-center text-muted p-4 small">{t('clinic.partyMap.noneInRadius')}</div>
                            ) : (
                                <div className="list-group list-group-flush">
                                    {points.slice(0, 300).map(p => (
                                        <Link key={p.key} to={detailLink(p)} className="list-group-item list-group-item-action py-2">
                                            <div className="d-flex align-items-center gap-2">
                                                <i className={LAYERS[p.layer].icon} style={{ color: LAYERS[p.layer].color, width: 16 }} />
                                                <div className="flex-grow-1" style={{ minWidth: 0 }}>
                                                    <div className="small fw-semibold text-truncate">{p.name}</div>
                                                    <div className="text-muted text-truncate" style={{ fontSize: '0.75rem' }}>
                                                        {[p.city, p.owner_name, p.phone].filter(Boolean).join(' · ')}
                                                    </div>
                                                </div>
                                                {p.distance != null && <span className="badge bg-light text-dark">{p.distance.toFixed(1)} km</span>}
                                            </div>
                                        </Link>
                                    ))}
                                </div>
                            )}
                        </div>
                    </div>
                </div>
            </div>
        </div>
    );
};

export default PartyMap;
