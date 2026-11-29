import { useState, useEffect, useRef } from 'react'
import { Modal, Button, Spinner, Alert } from 'react-bootstrap'
import { api, getToken } from '../services/api'
import { apiErrorMessage } from './ConfirmModal'

// Column layout expected by backend/routes/v1/clinic/bulk.js (header names are case-insensitive)
const TEMPLATES = {
  parties: {
    title: 'Importer des clients',
    filename: 'modele_import_clients.csv',
    columns: ['display_name', 'first_name', 'last_name', 'party_type', 'phone_primary', 'email', 'city', 'country_code'],
    sample: ['Jean Dupont', 'Jean', 'Dupont', 'individual', '+237690000000', 'jean.dupont@example.com', 'Douala', 'CM'],
    help: [
      ['display_name', 'Nom affiché (obligatoire)'],
      ['party_type', 'individual, organization, institution ou association (défaut : individual)'],
      ['country_code', 'Code pays ISO à 2 lettres (défaut : CM)']
    ]
  },
  animals: {
    title: 'Importer des animaux',
    filename: 'modele_import_animaux.csv',
    columns: ['name', 'species_code', 'breed_name', 'sex', 'date_of_birth', 'microchip_number', 'owner_code'],
    sample: ['Rex', 'DOG', 'Berger Allemand', 'M', '2021-05-14', '250269812345678', 'CLI-CM-00001'],
    help: [
      ['species_code', "Code de l'espèce (obligatoire, voir la liste ci-dessous)"],
      ['owner_code', 'Code client du propriétaire, ex. CLI-CM-00001 (obligatoire)'],
      ['sex', 'M, F, neutered_M, neutered_F ou unknown'],
      ['date_of_birth', 'Format AAAA-MM-JJ'],
      ['breed_name', 'Nom de la race (ignoré si inconnu)']
    ]
  }
}

function downloadTemplate(tpl) {
  const escape = (v) => (/[",;\n]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v)
  const csv = [tpl.columns, tpl.sample].map(r => r.map(escape).join(',')).join('\r\n') + '\r\n'
  // BOM so that Excel opens the file as UTF-8
  const blob = new Blob(['﻿' + csv], { type: 'text/csv;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = tpl.filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10000)
}

/**
 * CSV bulk import (POST /v1/clinic/bulk/parties | /v1/clinic/bulk/animals, multipart field "file").
 * Shows a downloadable template, then the server's { imported, skipped, errors[] } summary.
 */
export default function BulkImportModal({ type, show, onClose, onImported }) {
  const tpl = TEMPLATES[type]
  const fileRef = useRef(null)
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)
  const [species, setSpecies] = useState([])

  useEffect(() => {
    if (!show) return
    setFile(null); setError(null); setResult(null)
    if (fileRef.current) fileRef.current.value = ''
    if (type === 'animals' && species.length === 0) {
      api.get('/v1/reference/species', getToken()).then(res => { if (res.success) setSpecies(res.data || []) })
    }
  }, [show, type]) // eslint-disable-line react-hooks/exhaustive-deps

  const submit = async () => {
    if (!file) return
    if (file.size > 5 * 1024 * 1024) { setError('Fichier trop volumineux (5 Mo maximum).'); return }
    setBusy(true)
    setError(null)
    const fd = new FormData()
    fd.append('file', file)
    const res = type === 'animals'
      ? await api.upload('/v1/clinic/bulk/animals', fd, getToken())
      : await api.upload('/v1/clinic/bulk/parties', fd, getToken())
    setBusy(false)
    if (!res.success) { setError(apiErrorMessage(res, "L'import a échoué.")); return }
    setResult(res.data)
    if (res.data?.imported > 0) onImported?.(res.data)
  }

  if (!tpl) return null

  return (
    <Modal show={show} onHide={busy ? undefined : onClose} size="lg" centered>
      <Modal.Header closeButton={!busy}>
        <Modal.Title as="h5"><i className="fas fa-file-import me-2" />{tpl.title}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {!result ? (
          <>
            <p className="mb-2">
              Importez un fichier <strong>CSV</strong> (séparateur virgule ou point-virgule, encodage UTF-8, 5 Mo max).
              La première ligne doit contenir les noms de colonnes du modèle.
            </p>
            <button type="button" className="btn btn-outline-secondary btn-sm mb-3" onClick={() => downloadTemplate(tpl)}>
              <i className="fas fa-download me-1" />Télécharger le modèle CSV
            </button>
            <div className="small text-muted mb-3">
              <div className="mb-1">Colonnes : <code>{tpl.columns.join(', ')}</code></div>
              <ul className="mb-0 ps-3">
                {tpl.help.map(([col, txt]) => <li key={col}><code>{col}</code> : {txt}</li>)}
              </ul>
              {type === 'animals' && species.length > 0 && (
                <div className="mt-2">
                  Codes espèces : {species.map(s => <span key={s.id} className="badge bg-light text-dark me-1">{s.code} = {s.name_fr || s.name_en}</span>)}
                </div>
              )}
              <div className="mt-2">Astuce : dans Excel, utilisez « Enregistrer sous &gt; CSV UTF-8 ».</div>
            </div>
            <input ref={fileRef} type="file" className="form-control" accept=".csv,text/csv"
              onChange={e => { setFile(e.target.files[0] || null); setError(null) }} />
            {error && <Alert variant="danger" className="mt-3 mb-0">{error}</Alert>}
          </>
        ) : (
          <>
            <div className="d-flex gap-3 mb-3 flex-wrap">
              <div className="alert alert-success mb-0 py-2 flex-fill text-center">
                <div className="fs-4 fw-bold">{result.imported}</div>ligne(s) importée(s)
              </div>
              <div className={`alert ${result.skipped ? 'alert-warning' : 'alert-light border'} mb-0 py-2 flex-fill text-center`}>
                <div className="fs-4 fw-bold">{result.skipped}</div>ligne(s) ignorée(s)
              </div>
            </div>
            {result.errors?.length > 0 && (
              <div className="table-responsive" style={{ maxHeight: 260 }}>
                <table className="table table-sm table-striped mb-0">
                  <thead className="table-light"><tr><th style={{ width: 90 }}>Ligne</th><th>Erreur</th></tr></thead>
                  <tbody>
                    {result.errors.map((e, i) => <tr key={i}><td>{e.row}</td><td><small>{e.message}</small></td></tr>)}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </Modal.Body>
      <Modal.Footer>
        {!result ? (
          <>
            <Button variant="secondary" onClick={onClose} disabled={busy}>Annuler</Button>
            <Button variant="primary" onClick={submit} disabled={busy || !file}>
              {busy ? <Spinner size="sm" animation="border" className="me-1" /> : <i className="fas fa-upload me-1" />}Importer
            </Button>
          </>
        ) : (
          <>
            <Button variant="outline-secondary" onClick={() => { setResult(null); setFile(null); if (fileRef.current) fileRef.current.value = '' }}>
              Importer un autre fichier
            </Button>
            <Button variant="primary" onClick={onClose}>Fermer</Button>
          </>
        )}
      </Modal.Footer>
    </Modal>
  )
}
