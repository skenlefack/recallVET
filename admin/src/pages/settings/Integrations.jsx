import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from 'react-bootstrap';
import { api, getToken } from '../../services/api';
import ConfirmModal from '../../components/ConfirmModal';
import ConnectorEditor from '../../components/integrations/ConnectorEditor';

/**
 * Configurable connectors (payment aggregators, SMS gateways).
 *   scope="tenant"   → /v1/integrations   (clinic: Mobile Money + its own SMS gateway)
 *   scope="platform" → /admin/integrations (superadmin: default SMS gateway for every clinic)
 */

const CATEGORY_INFO = {
    payment: { label: 'Paiement Mobile Money', icon: 'fas fa-mobile-alt', hint: 'Encaissez les factures par MTN Mobile Money, Orange Money… via votre agrégateur.' },
    sms: { label: 'Passerelle SMS', icon: 'fas fa-sms', hint: 'Envoi des rappels de vaccins et de rendez-vous par SMS.' }
};

const FINAL = ['success', 'failed', 'cancelled', 'expired'];
const txStatusLabels = { pending: 'En attente', success: 'Payé', failed: 'Échec', cancelled: 'Annulé', expired: 'Expiré' };
const txStatusColors = { pending: 'warning', success: 'success', failed: 'danger', cancelled: 'secondary', expired: 'secondary' };

const emptyForm = (preset) => ({
    provider: preset.key,
    category: preset.category,
    name: preset.label,
    environment: (preset.fields || []).find(f => f.key === 'environment')?.default || 'sandbox',
    is_active: true,
    is_default: false,
    settings: Object.fromEntries((preset.fields || []).filter(f => !f.secret && f.default !== undefined).map(f => [f.key, f.default])),
    secrets: {},
    connector: preset.custom ? preset.connector : null,
    extraSettings: {},
    extraSecrets: {}
});

const copy = (text) => navigator.clipboard?.writeText(text);

// ── Create / edit dialog ──
const IntegrationModal = ({ base, presets, initial, onClose, onSaved }) => {
    const token = getToken();
    const isEdit = !!initial?.id;
    const [preset, setPreset] = useState(() => (initial ? presets.find(p => p.key === initial.provider) : null));
    const [category, setCategory] = useState(initial?.category || null);
    const [form, setForm] = useState(() => {
        if (!initial) return null;
        const p = presets.find(x => x.key === initial.provider);
        const fieldKeys = new Set((p?.fields || []).map(f => f.key));
        return {
            ...initial,
            secrets: {},
            connector: initial.connector || (p?.custom ? p.connector : null),
            extraSettings: Object.fromEntries(Object.entries(initial.settings || {}).filter(([k]) => !fieldKeys.has(k))),
            extraSecrets: {}
        };
    });
    const [editorKey, setEditorKey] = useState(0);
    const [saving, setSaving] = useState(false);
    const [errors, setErrors] = useState([]);
    const [removedSecrets, setRemovedSecrets] = useState([]);

    const choose = (p) => { setPreset(p); setForm(emptyForm(p)); };
    const set = (patch) => setForm(prev => ({ ...prev, ...patch }));
    const setSetting = (k, v) => setForm(prev => ({ ...prev, settings: { ...prev.settings, [k]: v } }));
    const setSecret = (k, v) => setForm(prev => ({ ...prev, secrets: { ...prev.secrets, [k]: v } }));

    const fields = (preset?.fields || []).filter(f => f.key !== 'environment');
    const hasEnvField = (preset?.fields || []).some(f => f.key === 'environment');
    const fieldKeys = new Set((preset?.fields || []).map(f => f.key));
    const storedExtraSecrets = Object.keys(initial?.secrets || {}).filter(k => !fieldKeys.has(k) && k !== '_error');

    const save = async () => {
        setSaving(true);
        setErrors([]);
        const settings = { ...form.extraSettings, ...form.settings };
        if (hasEnvField) settings.environment = form.environment;
        const secrets = { ...form.extraSecrets, ...form.secrets };
        for (const k of removedSecrets) secrets[k] = null;
        const payload = {
            name: form.name, environment: form.environment, is_active: form.is_active, is_default: form.is_default,
            settings, secrets, connector: form.connector || null
        };
        const res = isEdit
            ? await api.send(`${base}/${initial.id}`, 'PUT', payload, token)
            : await api.send(base, 'POST', { ...payload, category: form.category, provider: form.provider }, token);
        setSaving(false);
        if (res.success) onSaved(res.data, isEdit);
        else setErrors(res.errors || [res.message || 'Erreur']);
    };

    const categories = [...new Set(presets.map(p => p.category))];

    return (
        <Modal show size="xl" onHide={saving ? undefined : onClose} backdrop="static" scrollable>
            <Modal.Header closeButton={!saving}>
                <Modal.Title as="h5">
                    <i className="fas fa-plug me-2" />{isEdit ? `Modifier « ${initial.name} »` : 'Nouveau connecteur'}
                </Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {!preset ? (
                    <>
                        {categories.length > 1 && (
                            <div className="btn-group mb-3">
                                {categories.map(c => (
                                    <button key={c} type="button" className={`btn btn-sm ${category === c ? 'btn-rv-primary' : 'btn-outline-secondary'}`}
                                        onClick={() => setCategory(c)}>
                                        <i className={`${CATEGORY_INFO[c].icon} me-1`} />{CATEGORY_INFO[c].label}
                                    </button>
                                ))}
                            </div>
                        )}
                        <div className="row g-3">
                            {presets.filter(p => !category || p.category === category || categories.length === 1).map(p => (
                                <div className="col-md-4" key={p.key}>
                                    <button type="button" className="card h-100 w-100 text-start border" onClick={() => choose(p)}>
                                        <div className="card-body">
                                            <h6 className="mb-1">
                                                <i className={`${p.custom ? 'fas fa-code' : CATEGORY_INFO[p.category].icon} me-2 text-success`} />{p.label}
                                            </h6>
                                            <small className="text-muted">{p.description}</small>
                                        </div>
                                    </button>
                                </div>
                            ))}
                        </div>
                    </>
                ) : (
                    <>
                        <div className="d-flex align-items-center justify-content-between mb-3">
                            <div>
                                <span className="badge bg-light text-dark border me-2">{CATEGORY_INFO[preset.category].label}</span>
                                <strong>{preset.label}</strong>
                                {preset.docs_url && (
                                    <a href={preset.docs_url} target="_blank" rel="noreferrer" className="ms-2 small">
                                        Documentation <i className="fas fa-external-link-alt" />
                                    </a>
                                )}
                            </div>
                            {!isEdit && <button type="button" className="btn btn-sm btn-link" onClick={() => setPreset(null)}>Changer de fournisseur</button>}
                        </div>

                        <div className="row g-3 mb-3">
                            <div className="col-md-5">
                                <label className="form-label">Nom</label>
                                <input className="form-control" value={form.name} onChange={e => set({ name: e.target.value })} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">Environnement</label>
                                <select className="form-select" value={form.environment} onChange={e => set({ environment: e.target.value })}>
                                    <option value="sandbox">Test (sandbox)</option>
                                    <option value="live">Production</option>
                                </select>
                            </div>
                            <div className="col-md-4 d-flex align-items-end gap-3">
                                <div className="form-check form-switch">
                                    <input className="form-check-input" type="checkbox" id="int-active" checked={form.is_active}
                                        onChange={e => set({ is_active: e.target.checked })} />
                                    <label className="form-check-label" htmlFor="int-active">Actif</label>
                                </div>
                                <div className="form-check form-switch">
                                    <input className="form-check-input" type="checkbox" id="int-default" checked={form.is_default}
                                        onChange={e => set({ is_default: e.target.checked })} />
                                    <label className="form-check-label" htmlFor="int-default">Par défaut</label>
                                </div>
                            </div>
                        </div>

                        {fields.length > 0 && (
                            <div className="row g-3 mb-3">
                                {fields.map(f => (
                                    <div className="col-md-6" key={f.key}>
                                        <label className="form-label">{f.label}{f.required && <span className="text-danger"> *</span>}</label>
                                        {f.type === 'select' ? (
                                            <select className="form-select" value={form.settings[f.key] ?? ''} onChange={e => setSetting(f.key, e.target.value)}>
                                                {!f.required && <option value="">—</option>}
                                                {f.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
                                            </select>
                                        ) : f.secret ? (
                                            <input type="password" className="form-control" autoComplete="new-password"
                                                value={form.secrets[f.key] || ''}
                                                placeholder={initial?.secrets?.[f.key] ? `${initial.secrets[f.key]} — laisser vide pour conserver` : ''}
                                                onChange={e => setSecret(f.key, e.target.value)} />
                                        ) : (
                                            <input type={f.type === 'url' ? 'url' : f.type === 'number' ? 'number' : 'text'} className="form-control"
                                                value={form.settings[f.key] ?? ''} onChange={e => setSetting(f.key, e.target.value)} />
                                        )}
                                        {f.help && <small className="text-muted">{f.help}</small>}
                                    </div>
                                ))}
                            </div>
                        )}

                        {preset.custom && (
                            <div className="row g-3 mb-3">
                                <div className="col-md-6">
                                    <label className="form-label">Paramètres supplémentaires <small className="text-muted">{'{{settings.nom}}'}</small></label>
                                    <ExtraValues value={form.extraSettings} onChange={v => set({ extraSettings: v })} />
                                </div>
                                <div className="col-md-6">
                                    <label className="form-label">Secrets supplémentaires <small className="text-muted">{'{{secrets.nom}}'} — chiffrés</small></label>
                                    {storedExtraSecrets.map(k => (
                                        <div className="input-group input-group-sm mb-1" key={k}>
                                            <span className="input-group-text font-monospace">{k}</span>
                                            <input type="password" className="form-control" autoComplete="new-password"
                                                placeholder={`${initial.secrets[k]} — laisser vide pour conserver`}
                                                disabled={removedSecrets.includes(k)}
                                                value={form.secrets[k] || ''} onChange={e => setSecret(k, e.target.value)} />
                                            <button type="button" className={`btn ${removedSecrets.includes(k) ? 'btn-danger' : 'btn-outline-danger'}`}
                                                title="Supprimer ce secret"
                                                onClick={() => setRemovedSecrets(prev => (prev.includes(k) ? prev.filter(x => x !== k) : [...prev, k]))}>
                                                <i className="fas fa-trash" />
                                            </button>
                                        </div>
                                    ))}
                                    <ExtraValues value={form.extraSecrets} onChange={v => set({ extraSecrets: v })} secret />
                                </div>
                            </div>
                        )}

                        {isEdit && initial.webhook_url && (
                            <div className="alert alert-light border small">
                                <strong>{preset.category === 'sms' ? 'URL de réception des SMS (réponses clients)' : 'URL de notification (webhook)'} :</strong>
                                <div className="input-group input-group-sm mt-1">
                                    <input className="form-control font-monospace" readOnly value={initial.webhook_url} />
                                    <button type="button" className="btn btn-outline-secondary" onClick={() => copy(initial.webhook_url)}>
                                        <i className="fas fa-copy" />
                                    </button>
                                </div>
                                <span className="text-muted">
                                    {preset.category === 'sms'
                                        ? 'À déclarer chez le fournisseur comme URL de callback des SMS entrants.'
                                        : 'Transmise automatiquement à chaque paiement quand l\'API le permet ; sinon, à déclarer dans le tableau de bord du fournisseur.'}
                                </span>
                            </div>
                        )}

                        {(preset.custom || form.connector) ? (
                            <div className="border-top pt-3">
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <h6 className="mb-0"><i className="fas fa-sliders-h me-2" />Connecteur (mode avancé)</h6>
                                    {!preset.custom && (
                                        <button type="button" className="btn btn-sm btn-outline-secondary"
                                            onClick={() => { set({ connector: null }); setEditorKey(k => k + 1); }}>
                                            <i className="fas fa-undo me-1" />Revenir au modèle {preset.label}
                                        </button>
                                    )}
                                </div>
                                <ConnectorEditor key={editorKey} category={preset.category} value={form.connector}
                                    onChange={connector => set({ connector })} />
                            </div>
                        ) : (
                            <button type="button" className="btn btn-sm btn-outline-secondary"
                                onClick={() => { set({ connector: JSON.parse(JSON.stringify(preset.connector)) }); setEditorKey(k => k + 1); }}>
                                <i className="fas fa-sliders-h me-1" />Personnaliser les appels API (mode avancé)
                            </button>
                        )}

                        {errors.length > 0 && (
                            <div className="alert alert-danger mt-3 mb-0">
                                <ul className="mb-0 ps-3">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul>
                            </div>
                        )}
                    </>
                )}
            </Modal.Body>
            {preset && (
                <Modal.Footer>
                    <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving}>Annuler</button>
                    <button type="button" className="btn btn-rv-primary" onClick={save} disabled={saving}>
                        {saving ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-save me-1" />}Enregistrer
                    </button>
                </Modal.Footer>
            )}
        </Modal>
    );
};

// Free key/value rows (custom connectors). Local rows so a row being typed is not lost.
const ExtraValues = ({ value, onChange, secret = false }) => {
    const [rows, setRows] = useState(() => Object.entries(value || {}));
    const update = (list) => {
        setRows(list);
        onChange(Object.fromEntries(list.filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v])));
    };
    return (
        <>
            {rows.map(([k, v], i) => (
                <div className="input-group input-group-sm mb-1" key={i}>
                    <input className="form-control font-monospace" placeholder="nom" value={k}
                        onChange={e => update(rows.map((r, j) => (j === i ? [e.target.value.replace(/[^\w]/g, ''), r[1]] : r)))} />
                    <input className="form-control" type={secret ? 'password' : 'text'} autoComplete="new-password" placeholder="valeur" value={v}
                        onChange={e => update(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
                    <button type="button" className="btn btn-outline-danger" onClick={() => update(rows.filter((_, j) => j !== i))}>
                        <i className="fas fa-times" />
                    </button>
                </div>
            ))}
            <button type="button" className="btn btn-sm btn-link px-0" onClick={() => update([...rows, ['', '']])}>
                <i className="fas fa-plus me-1" />Ajouter
            </button>
        </>
    );
};

// ── Test dialog ──
const TestModal = ({ base, integration, onClose, onTested }) => {
    const token = getToken();
    const isPayment = integration.category === 'payment';
    const [phone, setPhone] = useState('');
    const [amount, setAmount] = useState(100);
    const [message, setMessage] = useState('RecallVET : message de test de votre passerelle SMS.');
    const [busy, setBusy] = useState(false);
    const [result, setResult] = useState(null);
    const [tx, setTx] = useState(null);
    const timer = useRef(null);

    useEffect(() => () => clearTimeout(timer.current), []);

    const poll = (id, started = Date.now()) => {
        timer.current = setTimeout(async () => {
            const res = await api.get(`/v1/payments/transactions/${id}?refresh=1`, token);
            if (res.success) {
                setTx(res.data);
                if (FINAL.includes(res.data.status)) { onTested(); return; }
            }
            if (Date.now() - started < 5 * 60 * 1000) poll(id, started);
        }, 4000);
    };

    const run = async () => {
        setBusy(true);
        setResult(null);
        setTx(null);
        const res = await api.send(`${base}/${integration.id}/test`, 'POST',
            isPayment ? { phone, amount: Number(amount) } : { phone, message }, token);
        setBusy(false);
        setResult({ ok: res.success, message: res.message });
        if (isPayment && res.data?.id) {
            setTx(res.data);
            if (res.data.status === 'pending') poll(res.data.id);
        }
        onTested();
    };

    return (
        <Modal show onHide={onClose} centered>
            <Modal.Header closeButton>
                <Modal.Title as="h5"><i className="fas fa-vial me-2" />Tester « {integration.name} »</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {isPayment && (
                    <div className="alert alert-info small">
                        Une vraie demande de paiement est envoyée {integration.environment === 'live' ? <strong>en production : le montant sera réellement débité</strong> : 'en environnement de test'}.
                        Elle n'est rattachée à aucune facture.
                    </div>
                )}
                <div className="mb-3">
                    <label className="form-label">Numéro de téléphone</label>
                    <input className="form-control" value={phone} onChange={e => setPhone(e.target.value)} placeholder="6 90 12 34 56" />
                </div>
                {isPayment ? (
                    <div className="mb-3">
                        <label className="form-label">Montant</label>
                        <input type="number" min="1" className="form-control" value={amount} onChange={e => setAmount(e.target.value)} />
                    </div>
                ) : (
                    <div className="mb-3">
                        <label className="form-label">Message</label>
                        <textarea className="form-control" rows={2} maxLength={480} value={message} onChange={e => setMessage(e.target.value)} />
                    </div>
                )}
                {result && (
                    <div className={`alert alert-${result.ok ? 'success' : 'danger'} small mb-2`}>{result.message}</div>
                )}
                {tx && (
                    <div className="border rounded p-2 small">
                        <div className="d-flex justify-content-between">
                            <span className="font-monospace">{tx.reference}</span>
                            <span className={`badge bg-${txStatusColors[tx.status]}`}>
                                {tx.status === 'pending' && <span className="spinner-border spinner-border-sm me-1" style={{ width: 10, height: 10 }} />}
                                {txStatusLabels[tx.status]}
                            </span>
                        </div>
                        {tx.provider_status && <div className="text-muted">Statut fournisseur : {tx.provider_status}</div>}
                        {tx.failure_reason && <div className="text-danger">{tx.failure_reason}</div>}
                        {tx.payment_url && (
                            <a href={tx.payment_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline-primary mt-2">
                                <i className="fas fa-external-link-alt me-1" />Ouvrir la page de paiement
                            </a>
                        )}
                    </div>
                )}
            </Modal.Body>
            <Modal.Footer>
                <button type="button" className="btn btn-outline-secondary" onClick={onClose}>Fermer</button>
                <button type="button" className="btn btn-rv-primary" onClick={run} disabled={busy || !phone.trim()}>
                    {busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-paper-plane me-1" />}Lancer le test
                </button>
            </Modal.Footer>
        </Modal>
    );
};

// ── Page ──
const Integrations = ({ scope = 'tenant' }) => {
    const token = getToken();
    const base = scope === 'platform' ? '/admin/integrations' : '/v1/integrations';
    const [items, setItems] = useState([]);
    const [presets, setPresets] = useState([]);
    const [meta, setMeta] = useState({});
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(null);
    const [editing, setEditing] = useState(null);      // null | {} (new) | integration
    const [testing, setTesting] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [deleteState, setDeleteState] = useState({ busy: false, error: null });
    const [toast, setToast] = useState(null);

    const load = async () => {
        const res = await api.get(base, token);
        if (res.success) { setItems(res.data || []); setMeta(res.meta || {}); setError(null); }
        else setError(res.message || 'Chargement impossible');
        setLoading(false);
    };

    useEffect(() => {
        api.get(`${base}/presets`, token).then(res => { if (res.success) setPresets(res.data || []); });
        load();
    }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

    const toggleActive = async (item) => {
        const res = await api.send(`${base}/${item.id}`, 'PUT', { is_active: !item.is_active }, token);
        if (res.success) load();
        else setToast({ type: 'danger', message: res.message || 'Erreur' });
    };

    const rotateWebhook = async (item) => {
        const res = await api.send(`${base}/${item.id}/rotate-webhook`, 'POST', {}, token);
        if (res.success) { setToast({ type: 'success', message: 'Nouvelle URL générée : pensez à la déclarer chez le fournisseur.' }); load(); }
        else setToast({ type: 'danger', message: res.message || 'Erreur' });
    };

    const confirmDelete = async () => {
        setDeleteState({ busy: true, error: null });
        const res = await api.send(`${base}/${deleting.id}`, 'DELETE', undefined, token);
        if (res.success) { setDeleting(null); setDeleteState({ busy: false, error: null }); load(); }
        else setDeleteState({ busy: false, error: res.message || 'Suppression impossible' });
    };

    const categories = scope === 'platform' ? ['sms'] : ['payment', 'sms'];

    return (
        <div className="container-fluid">
            {toast && (
                <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`} style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
                    {toast.message}
                    <button className="btn-close" onClick={() => setToast(null)}></button>
                </div>
            )}

            <div className="rv-breadcrumb">
                <Link to="/dashboard">Accueil</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{scope === 'platform' ? 'Plateforme' : 'Paramètres'}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>Intégrations</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-plug" />{scope === 'platform' ? 'Intégrations de la plateforme' : 'Intégrations'}</h4>
                <button className="btn btn-rv-primary" onClick={() => setEditing({})} disabled={!presets.length}>
                    <i className="fas fa-plus me-1" />Ajouter un connecteur
                </button>
            </div>

            {scope === 'platform' && (
                <div className="alert alert-info small">
                    La passerelle SMS configurée ici est utilisée par toutes les cliniques qui n'ont pas la leur.
                </div>
            )}

            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
                <div className="loading-container"><div className="spinner-border text-success" /><p>Chargement...</p></div>
            ) : categories.map(cat => {
                const list = items.filter(i => i.category === cat);
                return (
                    <div className="card mb-4" key={cat}>
                        <div className="card-header bg-white">
                            <h6 className="mb-0"><i className={`${CATEGORY_INFO[cat].icon} me-2 text-success`} />{CATEGORY_INFO[cat].label}</h6>
                            <small className="text-muted">{CATEGORY_INFO[cat].hint}</small>
                        </div>
                        <div className="card-body p-0">
                            {list.length === 0 ? (
                                <div className="p-3 text-muted small">
                                    Aucun connecteur.
                                    {cat === 'sms' && scope === 'tenant' && (meta.platform_sms_available
                                        ? ' Les SMS partent par la passerelle RecallVET.'
                                        : ' Aucune passerelle RecallVET n\'est configurée non plus : les rappels partent par email uniquement.')}
                                    {cat === 'payment' && ' Le bouton « Mobile Money » des factures apparaîtra une fois un agrégateur actif.'}
                                </div>
                            ) : (
                                <div className="table-responsive">
                                    <table className="table table-hover mb-0 align-middle">
                                        <thead className="table-light">
                                            <tr>
                                                <th>Nom</th>
                                                <th>Fournisseur</th>
                                                <th>Environnement</th>
                                                <th>Dernier test</th>
                                                <th>Actif</th>
                                                <th className="text-end">Actions</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {list.map(item => (
                                                <tr key={item.id}>
                                                    <td>
                                                        <strong>{item.name}</strong>
                                                        {item.is_default && <span className="badge bg-success ms-2">Par défaut</span>}
                                                        {item.uses_custom_connector && <span className="badge bg-light text-dark border ms-1">personnalisé</span>}
                                                        {item.secrets?._error && <div className="text-danger small">{item.secrets._error}</div>}
                                                    </td>
                                                    <td>{item.provider_label}</td>
                                                    <td>
                                                        <span className={`badge bg-${item.environment === 'live' ? 'primary' : 'secondary'}`}>
                                                            {item.environment === 'live' ? 'Production' : 'Test'}
                                                        </span>
                                                    </td>
                                                    <td className="small">
                                                        {item.last_test_at ? (
                                                            <>
                                                                <i className={`fas ${item.last_test_status === 'success' ? 'fa-check-circle text-success' : 'fa-times-circle text-danger'} me-1`} />
                                                                {new Date(item.last_test_at).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' })}
                                                                {item.last_test_message && <div className="text-muted text-truncate" style={{ maxWidth: 260 }} title={item.last_test_message}>{item.last_test_message}</div>}
                                                            </>
                                                        ) : <span className="text-muted">Jamais testé</span>}
                                                    </td>
                                                    <td>
                                                        <div className="form-check form-switch mb-0">
                                                            <input className="form-check-input" type="checkbox" checked={item.is_active} onChange={() => toggleActive(item)} />
                                                        </div>
                                                    </td>
                                                    <td className="text-end text-nowrap">
                                                        <button className="btn btn-sm btn-outline-success me-1" title="Tester" onClick={() => setTesting(item)}>
                                                            <i className="fas fa-vial" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-primary me-1" title="Modifier" onClick={() => setEditing(item)}>
                                                            <i className="fas fa-edit" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-secondary me-1" title="Copier l'URL de webhook" onClick={() => { copy(item.webhook_url); setToast({ type: 'info', message: 'URL copiée' }); }}>
                                                            <i className="fas fa-link" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-secondary me-1" title="Régénérer l'URL de webhook" onClick={() => rotateWebhook(item)}>
                                                            <i className="fas fa-sync-alt" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-danger" title="Supprimer" onClick={() => { setDeleting(item); setDeleteState({ busy: false, error: null }); }}>
                                                            <i className="fas fa-trash" />
                                                        </button>
                                                    </td>
                                                </tr>
                                            ))}
                                        </tbody>
                                    </table>
                                </div>
                            )}
                        </div>
                    </div>
                );
            })}

            {editing && (
                <IntegrationModal
                    base={base}
                    presets={presets}
                    initial={editing.id ? editing : null}
                    onClose={() => setEditing(null)}
                    onSaved={(data, wasEdit) => {
                        setEditing(null);
                        setToast({ type: 'success', message: wasEdit ? 'Connecteur mis à jour' : 'Connecteur créé : lancez un test pour le valider.' });
                        load();
                    }}
                />
            )}
            {testing && <TestModal base={base} integration={testing} onClose={() => setTesting(null)} onTested={load} />}
            <ConfirmModal
                show={!!deleting}
                title="Supprimer le connecteur"
                message={deleting ? `Supprimer « ${deleting.name} » ? L'historique des paiements est conservé.` : ''}
                confirmLabel="Supprimer"
                busy={deleteState.busy}
                error={deleteState.error}
                onConfirm={confirmDelete}
                onCancel={() => setDeleting(null)}
            />
        </div>
    );
};

export default Integrations;
