import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, getToken } from '../services/api';

/**
 * "Encaisser par Mobile Money" panel of an invoice: sends the payment request through the
 * tenant's aggregator connector, then follows the transaction until it is final.
 * The invoice payment itself is recorded by the backend (webhook / status check), never here.
 */

const FINAL = ['success', 'failed', 'cancelled', 'expired'];
const statusLabels = { pending: 'En attente de validation', success: 'Paiement reçu', failed: 'Échec', cancelled: 'Annulé', expired: 'Expiré' };
const statusColors = { pending: 'warning', success: 'success', failed: 'danger', cancelled: 'secondary', expired: 'secondary' };
const POLL_MS = 5000;
const POLL_MAX_MS = 10 * 60 * 1000;

const MobileMoneyPayment = ({ invoiceId, balanceDue, currency, defaultPhone, onClose, onPaid }) => {
    const token = getToken();
    const [providers, setProviders] = useState(null);
    const [form, setForm] = useState({ integration_id: '', phone: defaultPhone || '', amount: balanceDue || '' });
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const [tx, setTx] = useState(null);
    const timer = useRef(null);
    const startedAt = useRef(0);

    useEffect(() => {
        api.get('/v1/payments/providers', token).then(res => {
            const list = res.success ? res.data || [] : [];
            setProviders(list);
            if (list.length) setForm(prev => ({ ...prev, integration_id: String(list[0].id) }));
        });
        // Resume a request already pending for this invoice (page reloaded, other user...)
        api.get(`/v1/payments/transactions?invoice_id=${invoiceId}&status=pending&limit=1`, token).then(res => {
            if (res.success && res.data?.[0]) follow(res.data[0]);
        });
        return () => clearTimeout(timer.current);
    }, [invoiceId]); // eslint-disable-line react-hooks/exhaustive-deps

    const provider = providers?.find(p => String(p.id) === String(form.integration_id));

    const follow = (transaction) => {
        setTx(transaction);
        clearTimeout(timer.current);
        if (transaction.status !== 'pending') return;
        startedAt.current = startedAt.current || Date.now();
        const tick = async () => {
            const res = await api.get(`/v1/payments/transactions/${transaction.id}?refresh=1`, token);
            if (res.success && res.data) {
                setTx(res.data);
                if (FINAL.includes(res.data.status)) {
                    if (res.data.status === 'success') onPaid?.(res.data);
                    return;
                }
            }
            if (Date.now() - startedAt.current < POLL_MAX_MS) timer.current = setTimeout(tick, POLL_MS);
        };
        timer.current = setTimeout(tick, POLL_MS);
    };

    const submit = async () => {
        const amount = parseFloat(form.amount);
        if (!amount || amount <= 0) { setError('Montant invalide'); return; }
        if (amount > balanceDue + 0.001) { setError('Le montant dépasse le reste à payer'); return; }
        if (provider?.flow === 'push' && !form.phone.trim()) { setError('Numéro Mobile Money obligatoire'); return; }
        setBusy(true);
        setError(null);
        startedAt.current = 0;
        const res = await api.send('/v1/payments/mobile-money', 'POST', {
            invoice_id: Number(invoiceId), integration_id: Number(form.integration_id) || undefined,
            phone: form.phone.trim() || undefined, amount
        }, token);
        setBusy(false);
        if (res.success) follow(res.data);
        else {
            setError(res.message || 'Erreur');
            if (res.data?.id && res.data.status === 'pending') follow(res.data); // request already in progress
        }
    };

    const cancel = async () => {
        if (!tx) return;
        setBusy(true);
        const res = await api.send(`/v1/payments/transactions/${tx.id}/cancel`, 'POST', {}, token);
        setBusy(false);
        if (res.success && res.data) {
            clearTimeout(timer.current);
            setTx(res.data);
            if (res.data.status === 'success') onPaid?.(res.data);
        } else setError(res.message || 'Erreur');
    };

    const reset = () => { clearTimeout(timer.current); setTx(null); setError(null); };

    return (
        <div className="card form-card mt-3 border-warning">
            <div className="card-header d-flex justify-content-between align-items-center">
                <h6 className="mb-0"><i className="fas fa-mobile-alt me-2"></i>Paiement Mobile Money (reste à payer : {balanceDue.toLocaleString('fr-FR')} {currency})</h6>
                <button type="button" className="btn-close" onClick={onClose} aria-label="Fermer" />
            </div>
            <div className="card-body">
                {providers === null ? (
                    <div className="text-muted small"><span className="spinner-border spinner-border-sm me-2" />Chargement…</div>
                ) : providers.length === 0 ? (
                    <div className="alert alert-warning mb-0">
                        Aucun agrégateur de paiement n'est actif.{' '}
                        <Link to="/settings/integrations">Configurer un agrégateur</Link> (accès propriétaire / administrateur).
                    </div>
                ) : tx ? (
                    <div>
                        <div className="d-flex align-items-center gap-3 mb-2">
                            <span className={`badge fs-6 bg-${statusColors[tx.status]}`}>
                                {tx.status === 'pending' && <span className="spinner-border spinner-border-sm me-2" style={{ width: 12, height: 12 }} />}
                                {statusLabels[tx.status]}
                            </span>
                            <span>{Number(tx.amount).toLocaleString('fr-FR')} {tx.currency}{tx.phone ? ` — ${tx.phone}` : ''}</span>
                            <small className="text-muted font-monospace">{tx.reference}</small>
                        </div>
                        {tx.status === 'pending' && (
                            <>
                                {tx.message && <p className="mb-2">{tx.message}</p>}
                                {tx.payment_url ? (
                                    <div className="mb-2">
                                        <p className="small text-muted mb-1">Ouvrez la page de paiement avec le client, ou envoyez-lui le lien :</p>
                                        <div className="input-group input-group-sm" style={{ maxWidth: 640 }}>
                                            <input className="form-control font-monospace" readOnly value={tx.payment_url} />
                                            <button type="button" className="btn btn-outline-secondary" onClick={() => navigator.clipboard?.writeText(tx.payment_url)}>
                                                <i className="fas fa-copy" />
                                            </button>
                                            <a className="btn btn-outline-primary" href={tx.payment_url} target="_blank" rel="noreferrer">
                                                <i className="fas fa-external-link-alt me-1" />Ouvrir
                                            </a>
                                        </div>
                                    </div>
                                ) : !tx.message && <p className="mb-2">Le client doit confirmer le paiement sur son téléphone (code PIN Mobile Money).</p>}
                                <small className="text-muted d-block mb-2">Le statut se met à jour automatiquement ; vous pouvez quitter cette page, le paiement sera enregistré dès sa confirmation.</small>
                                <button type="button" className="btn btn-sm btn-outline-danger" onClick={cancel} disabled={busy}>
                                    <i className="fas fa-ban me-1" />Annuler la demande
                                </button>
                            </>
                        )}
                        {tx.failure_reason && tx.status !== 'success' && <p className="text-danger small mb-2">{tx.failure_reason}</p>}
                        {FINAL.includes(tx.status) && tx.status !== 'success' && (
                            <button type="button" className="btn btn-sm btn-outline-primary" onClick={reset}>
                                <i className="fas fa-redo me-1" />Nouvelle demande
                            </button>
                        )}
                        {tx.status === 'success' && <p className="text-success mb-0"><i className="fas fa-check-circle me-1" />Paiement enregistré sur la facture.</p>}
                    </div>
                ) : (
                    <div className="row g-3 align-items-end">
                        {providers.length > 1 && (
                            <div className="col-md-3">
                                <label className="form-label">Agrégateur</label>
                                <select className="form-select" value={form.integration_id} onChange={e => setForm(prev => ({ ...prev, integration_id: e.target.value }))}>
                                    {providers.map(p => <option key={p.id} value={p.id}>{p.name}{p.environment === 'sandbox' ? ' (test)' : ''}</option>)}
                                </select>
                            </div>
                        )}
                        <div className="col-md-3">
                            <label className="form-label">Numéro Mobile Money{provider?.flow === 'push' && <span className="text-danger"> *</span>}</label>
                            <input type="tel" className="form-control" value={form.phone} placeholder="6 90 12 34 56"
                                onChange={e => setForm(prev => ({ ...prev, phone: e.target.value }))} />
                        </div>
                        <div className="col-md-3">
                            <label className="form-label">Montant</label>
                            <input type="number" min="1" step="any" className="form-control" value={form.amount}
                                onChange={e => setForm(prev => ({ ...prev, amount: e.target.value }))} />
                        </div>
                        <div className="col-md-3">
                            <button type="button" className="btn btn-warning" onClick={submit} disabled={busy}>
                                {busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-paper-plane me-1" />}
                                Envoyer la demande
                            </button>
                        </div>
                        {provider?.environment === 'sandbox' && (
                            <div className="col-12"><small className="text-muted"><i className="fas fa-flask me-1" />Agrégateur en mode test : aucun argent réel ne sera encaissé.</small></div>
                        )}
                    </div>
                )}
                {error && <div className="alert alert-danger mt-3 mb-0 py-2">{error}</div>}
            </div>
        </div>
    );
};

export default MobileMoneyPayment;
