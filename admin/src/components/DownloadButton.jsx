import React, { useState } from 'react'
import { api } from '../services/api'

/**
 * Button that downloads an authenticated API resource (CSV/PDF/attachment).
 * Use instead of <a href={apiUrl}>, which cannot send the Authorization header.
 */
export default function DownloadButton({ endpoint, filename, inline = false, className = 'btn btn-outline-secondary btn-sm', title, children }) {
  const [busy, setBusy] = useState(false)

  const handleClick = async () => {
    // Open the tab now (inside the click handler) so it is not treated as a popup
    const targetWindow = inline ? window.open('', '_blank') : null
    setBusy(true)
    const res = await api.download(endpoint, { filename, inline, targetWindow })
    setBusy(false)
    if (!res.success) {
      if (targetWindow) targetWindow.close()
      window.alert(res.message || 'Téléchargement impossible')
    }
  }

  return (
    <button type="button" className={className} onClick={handleClick} disabled={busy} title={title}>
      {busy ? <span className="spinner-border spinner-border-sm me-1" /> : null}
      {children}
    </button>
  )
}
