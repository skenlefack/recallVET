import { Modal, Button, Spinner, Alert } from 'react-bootstrap'
import { useTranslation } from 'react-i18next'
import i18n from '../i18n'

/**
 * In-page confirmation dialog (replaces window.confirm).
 * The caller owns the async action: pass `busy` while it runs and `error` to show a failure
 * (e.g. the 403 message returned when the user's role is not allowed) without closing the dialog.
 */
export default function ConfirmModal({
  show,
  title,
  message,
  confirmLabel,
  cancelLabel,
  variant = 'danger',
  icon = 'fas fa-exclamation-triangle',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
  children
}) {
  const { t } = useTranslation()
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      <Modal.Header closeButton={!busy}>
        <Modal.Title as="h5"><i className={`${icon} me-2 text-${variant}`} />{title ?? t('ui.confirm.title')}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {message && <p className="mb-2">{message}</p>}
        {children}
        {error && <Alert variant="danger" className="mb-0 mt-2"><i className="fas fa-exclamation-circle me-2" />{error}</Alert>}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel ?? t('common.cancel')}</Button>
        <Button variant={variant} onClick={onConfirm} disabled={busy}>
          {busy ? <Spinner size="sm" animation="border" className="me-1" /> : null}
          {confirmLabel ?? t('common.confirm')}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}

/** Map an API error response to a message, highlighting permission refusals (translated at call time). */
export function apiErrorMessage(res, fallback) {
  if (fallback === undefined) fallback = i18n.t('ui.confirm.genericError')
  if (!res) return fallback
  if (res.status === 403 || /required RecallVET role|Access denied|permission/i.test(res.message || '')) {
    return res.message ? i18n.t('ui.confirm.notAllowed', { message: res.message }) : i18n.t('ui.confirm.notAllowedNoDetail')
  }
  return res.message || fallback
}
