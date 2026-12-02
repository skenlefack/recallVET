import { useEffect, useState } from 'react'
import { MapContainer, TileLayer, CircleMarker, useMap, useMapEvents } from 'react-leaflet'
import 'leaflet/dist/leaflet.css'
import { useTranslation } from 'react-i18next'

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
// Cameroon, the default market
export const DEFAULT_CENTER = [5.5, 12.3]

export const parseCoord = (value, max) => {
  if (value === '' || value === null || value === undefined) return null
  const n = Number(value)
  return Number.isFinite(n) && Math.abs(n) <= max ? n : null
}

function ClickToPlace({ onPick }) {
  useMapEvents({ click: (e) => onPick(e.latlng.lat, e.latlng.lng) })
  return null
}

function Recenter({ position }) {
  const map = useMap()
  useEffect(() => {
    if (position) map.setView(position, Math.max(map.getZoom(), 13))
  }, [position?.[0], position?.[1]]) // eslint-disable-line react-hooks/exhaustive-deps
  return null
}

/**
 * GPS location field: type the coordinates, click on the map, or use the device position.
 * Calls onChange(lat, lng) with numbers rounded to 7 decimals, or (null, null) to clear.
 */
export default function LocationPicker({ lat, lng, onChange }) {
  const { t } = useTranslation()
  const [locating, setLocating] = useState(false)
  const [error, setError] = useState('')
  const latNum = parseCoord(lat, 90)
  const lngNum = parseCoord(lng, 180)
  const position = latNum !== null && lngNum !== null ? [latNum, lngNum] : null

  const pick = (a, b) => {
    setError('')
    onChange(Number(a.toFixed(7)), Number(b.toFixed(7)))
  }

  const locate = () => {
    if (!navigator.geolocation) { setError(t('ui.locationPicker.geoUnavailable')); return }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      (pos) => { setLocating(false); pick(pos.coords.latitude, pos.coords.longitude) },
      () => { setLocating(false); setError(t('ui.locationPicker.positionUnavailable')) },
      { enableHighAccuracy: true, timeout: 10000 }
    )
  }

  return (
    <div>
      <div className="row g-2 align-items-end mb-2">
        <div className="col-6 col-md-3">
          <label className="form-label">{t('ui.locationPicker.latitude')}</label>
          <input type="number" step="any" min="-90" max="90" className="form-control" value={lat ?? ''}
            onChange={e => onChange(e.target.value, lng ?? '')} placeholder={t('ui.locationPicker.example', { value: '4.0511' })} />
        </div>
        <div className="col-6 col-md-3">
          <label className="form-label">{t('ui.locationPicker.longitude')}</label>
          <input type="number" step="any" min="-180" max="180" className="form-control" value={lng ?? ''}
            onChange={e => onChange(lat ?? '', e.target.value)} placeholder={t('ui.locationPicker.example', { value: '9.7679' })} />
        </div>
        <div className="col-md-6 d-flex gap-2">
          <button type="button" className="btn btn-outline-secondary" onClick={locate} disabled={locating}>
            <i className={`fas ${locating ? 'fa-spinner fa-spin' : 'fa-crosshairs'} me-1`} />{t('ui.locationPicker.myPosition')}
          </button>
          {(lat || lng) ? (
            <button type="button" className="btn btn-outline-danger" onClick={() => onChange(null, null)}>
              <i className="fas fa-times me-1" />{t('ui.locationPicker.clear')}
            </button>
          ) : null}
        </div>
      </div>
      {error && <div className="text-danger small mb-2">{error}</div>}
      <div style={{ height: 260, borderRadius: 8, overflow: 'hidden' }}>
        <MapContainer center={position || DEFAULT_CENTER} zoom={position ? 13 : 6} style={{ height: '100%' }} scrollWheelZoom={false}>
          <TileLayer url={TILE_URL} attribution={TILE_ATTRIBUTION} />
          <ClickToPlace onPick={pick} />
          <Recenter position={position} />
          {position && <CircleMarker center={position} radius={9} pathOptions={{ color: '#1a8b3f', fillOpacity: 0.7 }} />}
        </MapContainer>
      </div>
      <small className="text-muted">{t('ui.locationPicker.clickHint')}</small>
    </div>
  )
}
