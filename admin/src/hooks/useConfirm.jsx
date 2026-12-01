import React, { useCallback, useRef, useState } from 'react'
import { Modal, Button } from 'react-bootstrap'
import ConfirmModal from '../components/ConfirmModal'

/**
 * Promise-based replacement for window.confirm / window.alert.
 *   const { confirm, alert, dialog } = useConfirm()
 *   if (!(await confirm({ message: 'Annuler ce rendez-vous ?' }))) return
 *   ...
 *   return <>{dialog}...</>
 */
export default function useConfirm() {
  const [state, setState] = useState(null)
  const resolver = useRef(null)

  const close = (value) => {
    resolver.current?.(value)
    resolver.current = null
    setState(null)
  }

  const open = useCallback((kind, opts) => new Promise(resolve => {
    resolver.current?.(false) // a dialog already open counts as refused
    resolver.current = resolve
    setState({ kind, ...(typeof opts === 'string' ? { message: opts } : opts) })
  }), [])

  const confirm = useCallback(opts => open('confirm', opts), [open])
  const alert = useCallback(opts => open('alert', opts), [open])

  let dialog = null
  if (state?.kind === 'confirm') {
    dialog = (
      <ConfirmModal
        show
        title={state.title}
        message={state.message}
        confirmLabel={state.confirmLabel || 'Confirmer'}
        cancelLabel={state.cancelLabel}
        variant={state.variant || 'danger'}
        icon={state.icon}
        onConfirm={() => close(true)}
        onCancel={() => close(false)}
      />
    )
  } else if (state?.kind === 'alert') {
    dialog = (
      <Modal show onHide={() => close(true)} centered>
        <Modal.Header closeButton>
          <Modal.Title as="h5"><i className={`${state.icon || 'fas fa-exclamation-circle'} me-2 text-${state.variant || 'danger'}`} />{state.title || 'Information'}</Modal.Title>
        </Modal.Header>
        <Modal.Body><p className="mb-0">{state.message}</p></Modal.Body>
        <Modal.Footer><Button variant="primary" onClick={() => close(true)}>OK</Button></Modal.Footer>
      </Modal>
    )
  }

  return { confirm, alert, dialog }
}
