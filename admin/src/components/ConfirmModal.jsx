import { Modal, Button, Spinner, Alert } from 'react-bootstrap'

/**
 * In-page confirmation dialog (replaces window.confirm).
 * The caller owns the async action: pass `busy` while it runs and `error` to show a failure
 * (e.g. the 403 message returned when the user's role is not allowed) without closing the dialog.
 */
export default function ConfirmModal({
  show,
  title = 'Confirmation',
  message,
  confirmLabel = 'Confirmer',
  cancelLabel = 'Annuler',
  variant = 'danger',
  icon = 'fas fa-exclamation-triangle',
  busy = false,
  error = null,
  onConfirm,
  onCancel,
  children
}) {
  return (
    <Modal show={show} onHide={busy ? undefined : onCancel} centered>
      <Modal.Header closeButton={!busy}>
        <Modal.Title as="h5"><i className={`${icon} me-2 text-${variant}`} />{title}</Modal.Title>
      </Modal.Header>
      <Modal.Body>
        {message && <p className="mb-2">{message}</p>}
        {children}
        {error && <Alert variant="danger" className="mb-0 mt-2"><i className="fas fa-exclamation-circle me-2" />{error}</Alert>}
      </Modal.Body>
      <Modal.Footer>
        <Button variant="secondary" onClick={onCancel} disabled={busy}>{cancelLabel}</Button>
        <Button variant={variant} onClick={onConfirm} disabled={busy}>
          {busy ? <Spinner size="sm" animation="border" className="me-1" /> : null}
          {confirmLabel}
        </Button>
      </Modal.Footer>
    </Modal>
  )
}

/** Map an API error response to a French message, highlighting permission refusals. */
export function apiErrorMessage(res, fallback = 'Une erreur est survenue.') {
  if (!res) return fallback
  if (res.status === 403 || /required RecallVET role|Access denied|permission/i.test(res.message || '')) {
    return `Action non autorisée pour votre rôle. (${res.message})`
  }
  return res.message || fallback
}
