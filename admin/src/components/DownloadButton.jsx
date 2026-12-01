import React, { useState } from 'react'
import { api } from '../services/api'
import useConfirm from '../hooks/useConfirm'

/**
 * Button that downloads an authenticated API resource (CSV/PDF/attachment).
 * Use instead of <a href={apiUrl}>, which cannot send the Authorization header.
 */
export default function DownloadButton({ endpoint, filename, inline = false, className = 'btn btn-outline-secondary btn-sm', title, children }) {
  const [busy, setBusy] = useState(false)
  const { alert, dialog } = useConfirm()

  const handleClick = async () => {
    // Open the tab now (inside the click handler) so it is not treated as a popup
    const targetWindow = inline ? window.open('', '_blank') : null
    setBusy(true)
    const res = await api.download(endpoint, { filename, inline, targetWindow })
    setBusy(false)
    if (!res.success) {
      if (targetWindow) targetWindow.close()
      alert({ title: 'Téléchargement', message: res.message || 'Téléchargement impossible' })
    }
  }

  return (
    <>
    {dialog}
    <button type="button" className={className} onClick={handleClick} disabled={busy} title={title}>
      {busy ? <span className="spinner-border spinner-border-sm me-1" /> : null}
      {children}
    </button>
    </>
  )
}
