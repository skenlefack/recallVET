import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../services/api'
import useConfirm from '../hooks/useConfirm'
import Can from './Can'

/**
 * A button that archives, deletes, deactivates or restores a record after confirmation, shown only
 * to the roles allowed to (`perm`). `method` is 'delete' (default), 'post' or 'put' (with `body`); `onDone` runs on success.
 * A refusal from the server (record still used, already signed...) is shown in a dialog.
 */
export default function RecordAction({ endpoint, method = 'delete', body = {}, perm = 'deleteRecords', label, icon = 'fas fa-trash',
  variant = 'outline-danger', title, message, confirmLabel, onDone, className = 'btn-sm' }) {
  const { t } = useTranslation()
  const { confirm, alert, dialog } = useConfirm()
  const [busy, setBusy] = useState(false)

  const run = async () => {
    if (!(await confirm({ title, message, confirmLabel: confirmLabel || label, cancelLabel: t('common.back'),
      variant: variant.replace('outline-', '') }))) return
    setBusy(true)
    const res = method === 'delete' ? await api.delete(endpoint, getToken()) : await api[method](endpoint, body, getToken())
    setBusy(false)
    if (res.success) onDone?.(res)
    else alert({ message: res.message || t('common.saveError') })
  }

  return (
    <Can perm={perm}>
      <button type="button" className={`btn btn-${variant} ${className}`} onClick={run} disabled={busy}>
        {busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className={`${icon} me-1`} />}{label}
      </button>
      {dialog}
    </Can>
  )
}

/**
 * Deactivate / reactivate a product, supplier, farm or herd: DELETE deactivates it (kept for the history),
 * PUT { is_active: true } brings it back. `onChange(active)` runs after the server accepted.
 */
export function ActiveToggle({ endpoint, active, name, perm, onChange }) {
  const { t } = useTranslation()
  return active ? (
    <RecordAction endpoint={endpoint} perm={perm} icon="fas fa-ban" label={t('ui.records.deactivate')}
      title={t('ui.records.deactivateTitle', { name })} message={t('ui.records.deactivateMessage', { name })}
      variant="outline-warning" onDone={() => onChange(false)} />
  ) : (
    <RecordAction endpoint={endpoint} method="put" body={{ is_active: true }} perm={perm} icon="fas fa-rotate-left"
      label={t('ui.records.reactivate')} title={t('ui.records.reactivate')} message={name}
      variant="outline-success" onDone={() => onChange(true)} />
  )
}
