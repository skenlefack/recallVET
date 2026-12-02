import { useState, useEffect } from 'react'
import { Modal, Button, Spinner, Alert } from 'react-bootstrap'
import { api, getToken } from '../../services/api'
import { apiErrorMessage } from '../../components/ConfirmModal'
import { useTranslation } from 'react-i18next'

// The French label is what gets stored as the audit reason (sent to the API, kept as is);
// the select shows farm.headcountModal.reasons.<value> in the user's language.
const REASONS = [
  { value: 'census', label: 'Recensement / comptage' },
  { value: 'birth', label: 'Naissances' },
  { value: 'purchase', label: 'Achat / entrée' },
  { value: 'sale', label: 'Vente / sortie' },
  { value: 'death', label: 'Mortalité' },
  { value: 'transfer', label: 'Transfert vers un autre lot' },
  { value: 'other', label: 'Autre' }
]

/**
 * Adjust a herd/lot head count (POST /v1/farm/herds/:id/adjust-headcount).
 * The user enters either a variation (+/-) or the new total; the API stores the absolute value
 * and keeps the previous count + reason in the audit log.
 */
export default function HeadcountModal({ herd, onClose, onSaved }) {
  const { t } = useTranslation()
  const current = Number(herd?.head_count || 0)
  const [mode, setMode] = useState('delta')
  const [value, setValue] = useState('')
  const [reason, setReason] = useState('census')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  useEffect(() => {
    // Reset when another herd is opened
    setMode('delta'); setValue(''); setReason('census'); setNote(''); setError(null)
  }, [herd?.id])

  const parsed = value === '' ? null : parseInt(value, 10)
  const newCount = parsed == null || Number.isNaN(parsed) ? null : (mode === 'delta' ? current + parsed : parsed)
  const invalid = newCount == null || newCount < 0

  const submit = async () => {
    if (invalid) return
    setBusy(true)
    setError(null)
    const reasonLabel = REASONS.find(r => r.value === reason)?.label || reason
    const res = await api.post(`/v1/farm/herds/${herd.id}/adjust-headcount`, {
      head_count: newCount,
      reason: note ? `${reasonLabel} — ${note}`.slice(0, 255) : reasonLabel
    }, getToken())
    setBusy(false)
    if (!res.success) { setError(apiErrorMessage(res, t('farm.headcountModal.adjustFailed'))); return }
    onSaved?.(newCount, res)
  }

  return (
    <Modal show={!!herd} onHide={busy ? undefined : onClose} centered>
      <Modal.Header closeButton={!busy}>
        <Modal.Title as="h5"><i className="fas fa-sort-numeric-up me-2" />{t('farm.common.adjustHeadcount')}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {herd && (
          <>
            <p className="mb-3">
              <strong>{herd.name}</strong>{herd.farm_name ? <span className="text-muted"> — {herd.farm_name}</span> : null}
              <br />{t('farm.headcountModal.currentCount')} <span className="badge bg-light text-dark">{current}</span>
            </p>
            <div className="btn-group btn-group-sm mb-3" role="group">
              <button type="button" className={`btn ${mode === 'delta' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
                onClick={() => { setMode('delta'); setValue('') }}>{t('farm.headcountModal.deltaMode')}</button>
              <button type="button" className={`btn ${mode === 'absolute' ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
                onClick={() => { setMode('absolute'); setValue(String(current)) }}>{t('farm.headcountModal.newCount')}</button>
            </div>
            <div className="row g-3">
              <div className="col-md-6">
                <label className="form-label">{mode === 'delta' ? t('farm.headcountModal.deltaLabel') : t('farm.headcountModal.newCount')}</label>
                <input type="number" className="form-control" value={value} autoFocus
                  min={mode === 'absolute' ? 0 : undefined} step="1"
                  onChange={e => setValue(e.target.value)} />
              </div>
              <div className="col-md-6">
                <label className="form-label">{t('farm.headcountModal.reason')}</label>
                <select className="form-select" value={reason} onChange={e => setReason(e.target.value)}>
                  {REASONS.map(r => <option key={r.value} value={r.value}>{t(`farm.headcountModal.reasons.${r.value}`)}</option>)}
                </select>
              </div>
              <div className="col-12">
                <label className="form-label">{t('farm.headcountModal.comment')}</label>
                <input type="text" className="form-control" maxLength={150} value={note} onChange={e => setNote(e.target.value)} />
              </div>
            </div>
            {newCount != null && (
              <div className={`mt-3 small ${newCount < 0 ? 'text-danger' : 'text-muted'}`}>
                {newCount < 0
                  ? t('farm.headcountModal.negative')
                  : <>{t('farm.headcountModal.newCountPreview')} <strong>{newCount}</strong> ({newCount - current >= 0 ? '+' : ''}{newCount - current})</>}
              </div>
            )}
            {error && <Alert variant="danger" className="mt-3 mb-0">{error}</Alert>}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onClose} disabled={busy}>{t('common.cancel')}</Button>
        <Button variant="primary" onClick={submit} disabled={busy || invalid}>
          {busy ? <Spinner size="sm" animation="border" className="me-1" /> : null}{t('common.save')}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}
