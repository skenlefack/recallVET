import React, { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Modal } from 'react-bootstrap';
import { useTranslation } from 'react-i18next';
import { api, getToken } from '../../services/api';
import ConfirmModal from '../../components/ConfirmModal';
import ConnectorEditor from '../../components/integrations/ConnectorEditor';

/**
 * Configurable connectors (payment aggregators, SMS gateways, WhatsApp).
 *   scope="tenant"   → /v1/integrations   (clinic: Mobile Money + its own SMS gateway)
 *   scope="platform" → /admin/integrations (superadmin: subscription payments, default SMS gateway and the
 *                                           WhatsApp account used for every clinic)
 */

// Labels and hints in settings.integrations.categories.<category>
const CATEGORY_INFO = {
    payment: { icon: 'fas fa-mobile-alt' },
    sms: { icon: 'fas fa-sms' },
    whatsapp: { icon: 'fab fa-whatsapp' }
};

// Labels of the callback URL shown in the edit dialog, per category
const WEBHOOK_TEXTS = {
    payment: { label: 'settings.integrations.webhookUrl', hint: 'settings.integrations.webhookHint' },
    sms: { label: 'settings.integrations.smsInboundUrl', hint: 'settings.integrations.smsInboundHint' },
    whatsapp: { label: 'settings.integrations.webhookUrl', hint: 'settings.integrations.whatsappWebhookHint' }
};

const FINAL = ['success', 'failed', 'cancelled', 'expired'];
// Labels in settings.integrations.txStatus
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
    const { t } = useTranslation();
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
        else setErrors(res.errors || [res.message || t('common.error')]);
    };

    const categories = [...new Set(presets.map(p => p.category))];

    return (
        <Modal show size="xl" onHide={saving ? undefined : onClose} backdrop="static" scrollable>
            <Modal.Header closeButton={!saving}>
                <Modal.Title as="h5">
                    <i className="fas fa-plug me-2" />{isEdit ? t('settings.integrations.editTitle', { name: initial.name }) : t('settings.integrations.newConnector')}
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
                                        <i className={`${CATEGORY_INFO[c].icon} me-1`} />{t(`settings.integrations.categories.${c}.label`)}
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
                                <span className="badge bg-light text-dark border me-2">{t(`settings.integrations.categories.${preset.category}.label`)}</span>
                                <strong>{preset.label}</strong>
                                {preset.docs_url && (
                                    <a href={preset.docs_url} target="_blank" rel="noreferrer" className="ms-2 small">
                                        {t('settings.integrations.documentation')} <i className="fas fa-external-link-alt" />
                                    </a>
                                )}
                            </div>
                            {!isEdit && <button type="button" className="btn btn-sm btn-link" onClick={() => setPreset(null)}>{t('settings.integrations.changeProvider')}</button>}
                        </div>

                        <div className="row g-3 mb-3">
                            <div className="col-md-5">
                                <label className="form-label">{t('settings.integrations.name')}</label>
                                <input className="form-control" value={form.name} onChange={e => set({ name: e.target.value })} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label">{t('settings.integrations.environment')}</label>
                                <select className="form-select" value={form.environment} onChange={e => set({ environment: e.target.value })}>
                                    <option value="sandbox">{t('settings.integrations.sandboxOption')}</option>
                                    <option value="live">{t('settings.integrations.live')}</option>
                                </select>
                            </div>
                            <div className="col-md-4 d-flex align-items-end gap-3">
                                <div className="form-check form-switch">
                                    <input className="form-check-input" type="checkbox" id="int-active" checked={form.is_active}
                                        onChange={e => set({ is_active: e.target.checked })} />
                                    <label className="form-check-label" htmlFor="int-active">{t('common.active')}</label>
                                </div>
                                <div className="form-check form-switch">
                                    <input className="form-check-input" type="checkbox" id="int-default" checked={form.is_default}
                                        onChange={e => set({ is_default: e.target.checked })} />
                                    <label className="form-check-label" htmlFor="int-default">{t('settings.integrations.default')}</label>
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
                                                placeholder={initial?.secrets?.[f.key] ? t('settings.integrations.keepSecretPlaceholder', { value: initial.secrets[f.key] }) : ''}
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
                                    <label className="form-label">{t('settings.integrations.extraSettings')} <small className="text-muted">{'{{settings.'}{t('settings.integrations.keyPlaceholder')}{'}}'}</small></label>
                                    <ExtraValues value={form.extraSettings} onChange={v => set({ extraSettings: v })} />
                                </div>
                                <div className="col-md-6">
                                    <label className="form-label">{t('settings.integrations.extraSecrets')} <small className="text-muted">{'{{secrets.'}{t('settings.integrations.keyPlaceholder')}{'}}'} — {t('settings.integrations.encrypted')}</small></label>
                                    {storedExtraSecrets.map(k => (
                                        <div className="input-group input-group-sm mb-1" key={k}>
                                            <span className="input-group-text font-monospace">{k}</span>
                                            <input type="password" className="form-control" autoComplete="new-password"
                                                placeholder={t('settings.integrations.keepSecretPlaceholder', { value: initial.secrets[k] })}
                                                disabled={removedSecrets.includes(k)}
                                                value={form.secrets[k] || ''} onChange={e => setSecret(k, e.target.value)} />
                                            <button type="button" className={`btn ${removedSecrets.includes(k) ? 'btn-danger' : 'btn-outline-danger'}`}
                                                title={t('settings.integrations.deleteSecret')}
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
                                <strong>{t(WEBHOOK_TEXTS[preset.category].label)}</strong>
                                <div className="input-group input-group-sm mt-1">
                                    <input className="form-control font-monospace" readOnly value={initial.webhook_url} />
                                    <button type="button" className="btn btn-outline-secondary" onClick={() => copy(initial.webhook_url)}>
                                        <i className="fas fa-copy" />
                                    </button>
                                </div>
                                <span className="text-muted">{t(WEBHOOK_TEXTS[preset.category].hint)}</span>
                            </div>
                        )}

                        {preset.native ? null : (preset.custom || form.connector) ? (
                            <div className="border-top pt-3">
                                <div className="d-flex justify-content-between align-items-center mb-2">
                                    <h6 className="mb-0"><i className="fas fa-sliders-h me-2" />{t('settings.integrations.advancedConnector')}</h6>
                                    {!preset.custom && (
                                        <button type="button" className="btn btn-sm btn-outline-secondary"
                                            onClick={() => { set({ connector: null }); setEditorKey(k => k + 1); }}>
                                            <i className="fas fa-undo me-1" />{t('settings.integrations.revertToPreset', { name: preset.label })}
                                        </button>
                                    )}
                                </div>
                                <ConnectorEditor key={editorKey} category={preset.category} value={form.connector}
                                    onChange={connector => set({ connector })} />
                            </div>
                        ) : (
                            <button type="button" className="btn btn-sm btn-outline-secondary"
                                onClick={() => { set({ connector: JSON.parse(JSON.stringify(preset.connector)) }); setEditorKey(k => k + 1); }}>
                                <i className="fas fa-sliders-h me-1" />{t('settings.integrations.customizeApi')}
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
                    <button type="button" className="btn btn-outline-secondary" onClick={onClose} disabled={saving}>{t('common.cancel')}</button>
                    <button type="button" className="btn btn-rv-primary" onClick={save} disabled={saving}>
                        {saving ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-save me-1" />}{t('common.save')}
                    </button>
                </Modal.Footer>
            )}
        </Modal>
    );
};

// Free key/value rows (custom connectors). Local rows so a row being typed is not lost.
const ExtraValues = ({ value, onChange, secret = false }) => {
    const { t } = useTranslation();
    const [rows, setRows] = useState(() => Object.entries(value || {}));
    const update = (list) => {
        setRows(list);
        onChange(Object.fromEntries(list.filter(([k]) => k.trim()).map(([k, v]) => [k.trim(), v])));
    };
    return (
        <>
            {rows.map(([k, v], i) => (
                <div className="input-group input-group-sm mb-1" key={i}>
                    <input className="form-control font-monospace" placeholder={t('settings.integrations.keyPlaceholder')} value={k}
                        onChange={e => update(rows.map((r, j) => (j === i ? [e.target.value.replace(/[^\w]/g, ''), r[1]] : r)))} />
                    <input className="form-control" type={secret ? 'password' : 'text'} autoComplete="new-password" placeholder={t('settings.integrations.valuePlaceholder')} value={v}
                        onChange={e => update(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
                    <button type="button" className="btn btn-outline-danger" onClick={() => update(rows.filter((_, j) => j !== i))}>
                        <i className="fas fa-times" />
                    </button>
                </div>
            ))}
            <button type="button" className="btn btn-sm btn-link px-0" onClick={() => update([...rows, ['', '']])}>
                <i className="fas fa-plus me-1" />{t('common.add')}
            </button>
        </>
    );
};

// ── Test dialog ──
const TestModal = ({ base, integration, onClose, onTested }) => {
    const { t } = useTranslation();
    const token = getToken();
    const isPayment = integration.category === 'payment';
    const isWhatsApp = integration.category === 'whatsapp';
    const [phone, setPhone] = useState('');
    const [amount, setAmount] = useState(100);
    const [message, setMessage] = useState(() => t('settings.integrations.test.defaultMessage'));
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
            isWhatsApp ? {} : isPayment ? { phone, amount: Number(amount) } : { phone, message }, token);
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
                <Modal.Title as="h5"><i className="fas fa-vial me-2" />{t('settings.integrations.test.title', { name: integration.name })}</Modal.Title>
            </Modal.Header>
            <Modal.Body>
                {isPayment && (
                    <div className="alert alert-info small">
                        {integration.environment === 'live' ? <strong>{t('settings.integrations.test.liveNotice')}</strong> : t('settings.integrations.test.sandboxNotice')}
                        {' '}{t('settings.integrations.test.noInvoice')}
                    </div>
                )}
                {isWhatsApp ? (
                    <div className="alert alert-info small">{t('settings.integrations.test.whatsappNotice')}</div>
                ) : (
                    <div className="mb-3">
                        <label className="form-label">{t('settings.integrations.test.phone')}</label>
                        <input className="form-control" value={phone} onChange={e => setPhone(e.target.value)} placeholder="6 90 12 34 56" />
                    </div>
                )}
                {isWhatsApp ? null : isPayment ? (
                    <div className="mb-3">
                        <label className="form-label">{t('settings.integrations.test.amount')}</label>
                        <input type="number" min="1" className="form-control" value={amount} onChange={e => setAmount(e.target.value)} />
                    </div>
                ) : (
                    <div className="mb-3">
                        <label className="form-label">{t('settings.integrations.test.message')}</label>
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
                                {t(`settings.integrations.txStatus.${tx.status}`)}
                            </span>
                        </div>
                        {tx.provider_status && <div className="text-muted">{t('settings.integrations.test.providerStatus', { status: tx.provider_status })}</div>}
                        {tx.failure_reason && <div className="text-danger">{tx.failure_reason}</div>}
                        {tx.payment_url && (
                            <a href={tx.payment_url} target="_blank" rel="noreferrer" className="btn btn-sm btn-outline-primary mt-2">
                                <i className="fas fa-external-link-alt me-1" />{t('settings.integrations.test.openPaymentPage')}
                            </a>
                        )}
                    </div>
                )}
            </Modal.Body>
            <Modal.Footer>
                <button type="button" className="btn btn-outline-secondary" onClick={onClose}>{t('common.close')}</button>
                <button type="button" className="btn btn-rv-primary" onClick={run} disabled={busy || (!isWhatsApp && !phone.trim())}>
                    {busy ? <span className="spinner-border spinner-border-sm me-1" /> : <i className="fas fa-paper-plane me-1" />}{t('settings.integrations.test.run')}
                </button>
            </Modal.Footer>
        </Modal>
    );
};

// ── Page ──
const Integrations = ({ scope = 'tenant' }) => {
    const { t, i18n } = useTranslation();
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
        else setError(res.message || t('settings.integrations.loadFailed'));
        setLoading(false);
    };

    useEffect(() => {
        api.get(`${base}/presets`, token).then(res => { if (res.success) setPresets(res.data || []); });
        load();
    }, [scope]); // eslint-disable-line react-hooks/exhaustive-deps

    const toggleActive = async (item) => {
        const res = await api.send(`${base}/${item.id}`, 'PUT', { is_active: !item.is_active }, token);
        if (res.success) load();
        else setToast({ type: 'danger', message: res.message || t('common.error') });
    };

    const rotateWebhook = async (item) => {
        const res = await api.send(`${base}/${item.id}/rotate-webhook`, 'POST', {}, token);
        if (res.success) { setToast({ type: 'success', message: t('settings.integrations.webhookRotated') }); load(); }
        else setToast({ type: 'danger', message: res.message || t('common.error') });
    };

    const confirmDelete = async () => {
        setDeleteState({ busy: true, error: null });
        const res = await api.send(`${base}/${deleting.id}`, 'DELETE', undefined, token);
        if (res.success) { setDeleting(null); setDeleteState({ busy: false, error: null }); load(); }
        else setDeleteState({ busy: false, error: res.message || t('settings.common.deleteFailed') });
    };

    const categories = scope === 'platform' ? ['payment', 'sms', 'whatsapp'] : ['payment', 'sms'];

    return (
        <div className="container-fluid">
            {toast && (
                <div className={`alert alert-${toast.type} alert-dismissible fade show position-fixed`} style={{ top: 20, right: 20, zIndex: 9999, minWidth: 300 }}>
                    {toast.message}
                    <button className="btn-close" onClick={() => setToast(null)}></button>
                </div>
            )}

            <div className="rv-breadcrumb">
                <Link to="/dashboard">{t('nav.home')}</Link>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{scope === 'platform' ? t('settings.integrations.platform') : t('nav.settings')}</span>
                <span className="separator"><i className="fas fa-chevron-right" /></span>
                <span>{t('nav.integrations')}</span>
            </div>
            <div className="page-title-bar">
                <h4><i className="fas fa-plug" />{scope === 'platform' ? t('settings.integrations.platformTitle') : t('nav.integrations')}</h4>
                <button className="btn btn-rv-primary" onClick={() => setEditing({})} disabled={!presets.length}>
                    <i className="fas fa-plus me-1" />{t('settings.integrations.addConnector')}
                </button>
            </div>

            {scope === 'platform' && (
                <div className="alert alert-info small">
                    {t('settings.integrations.platformNotice')}
                </div>
            )}

            {error && <div className="alert alert-danger">{error}</div>}

            {loading ? (
                <div className="loading-container"><div className="spinner-border text-success" /><p>{t('common.loading')}</p></div>
            ) : categories.map(cat => {
                const list = items.filter(i => i.category === cat);
                return (
                    <div className="card mb-4" key={cat}>
                        <div className="card-header bg-white">
                            <h6 className="mb-0"><i className={`${CATEGORY_INFO[cat].icon} me-2 text-success`} />{t(`settings.integrations.categories.${cat}.label`)}</h6>
                            <small className="text-muted">{scope === 'platform' && cat === 'payment' ? t('settings.integrations.platformPaymentHint') : t(`settings.integrations.categories.${cat}.hint`)}</small>
                        </div>
                        <div className="card-body p-0">
                            {list.length === 0 ? (
                                <div className="p-3 text-muted small">
                                    {t('settings.integrations.noConnector')}
                                    {cat === 'sms' && scope === 'tenant' && ' ' + (meta.platform_sms_available
                                        ? t('settings.integrations.smsViaPlatform')
                                        : t('settings.integrations.noPlatformSms'))}
                                    {cat === 'payment' && scope === 'tenant' && ' ' + t('settings.integrations.paymentButtonHint')}
                                </div>
                            ) : (
                                <div className="table-responsive">
                                    <table className="table table-hover mb-0 align-middle">
                                        <thead className="table-light">
                                            <tr>
                                                <th>{t('settings.integrations.name')}</th>
                                                <th>{t('settings.integrations.provider')}</th>
                                                <th>{t('settings.integrations.environment')}</th>
                                                <th>{t('settings.integrations.lastTest')}</th>
                                                <th>{t('common.active')}</th>
                                                <th className="text-end">{t('common.actions')}</th>
                                            </tr>
                                        </thead>
                                        <tbody>
                                            {list.map(item => (
                                                <tr key={item.id}>
                                                    <td>
                                                        <strong>{item.name}</strong>
                                                        {item.is_default && <span className="badge bg-success ms-2">{t('settings.integrations.default')}</span>}
                                                        {item.uses_custom_connector && <span className="badge bg-light text-dark border ms-1">{t('settings.integrations.customized')}</span>}
                                                        {item.secrets?._error && <div className="text-danger small">{item.secrets._error}</div>}
                                                    </td>
                                                    <td>
                                                        {item.provider_label}
                                                        {item.balance !== null && item.balance !== undefined && (
                                                            <div className={`small ${item.low_balance ? 'text-danger fw-semibold' : 'text-muted'}`}
                                                                title={item.balance_at ? new Date(item.balance_at).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' }) : undefined}>
                                                                {item.low_balance && <i className="fas fa-exclamation-triangle me-1" />}
                                                                {t('settings.integrations.credit', { count: item.balance, value: item.balance.toLocaleString(i18n.language) })}
                                                            </div>
                                                        )}
                                                    </td>
                                                    <td>
                                                        <span className={`badge bg-${item.environment === 'live' ? 'primary' : 'secondary'}`}>
                                                            {item.environment === 'live' ? t('settings.integrations.live') : t('settings.integrations.sandbox')}
                                                        </span>
                                                    </td>
                                                    <td className="small">
                                                        {item.last_test_at ? (
                                                            <>
                                                                <i className={`fas ${item.last_test_status === 'success' ? 'fa-check-circle text-success' : 'fa-times-circle text-danger'} me-1`} />
                                                                {new Date(item.last_test_at).toLocaleString(i18n.language, { dateStyle: 'short', timeStyle: 'short' })}
                                                                {item.last_test_message && <div className="text-muted text-truncate" style={{ maxWidth: 260 }} title={item.last_test_message}>{item.last_test_message}</div>}
                                                            </>
                                                        ) : <span className="text-muted">{t('settings.integrations.neverTested')}</span>}
                                                    </td>
                                                    <td>
                                                        <div className="form-check form-switch mb-0">
                                                            <input className="form-check-input" type="checkbox" checked={item.is_active} onChange={() => toggleActive(item)} />
                                                        </div>
                                                    </td>
                                                    <td className="text-end text-nowrap">
                                                        <button className="btn btn-sm btn-outline-success me-1" title={t('settings.integrations.testAction')} onClick={() => setTesting(item)}>
                                                            <i className="fas fa-vial" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-primary me-1" title={t('common.edit')} onClick={() => setEditing(item)}>
                                                            <i className="fas fa-edit" />
                                                        </button>
                                                        <button className="btn btn-sm btn-outline-secondary me-1" title={t('settings.integrations.copyWebhook')} onClick={() => { copy(item.webhook_url); setToast({ type: 'info', message: t('settings.integrations.urlCopied') }); }}>
                                                            <i className="fas fa-link" />
                                                        </button>
                                                        {item.category !== 'whatsapp' && (
                                                            <button className="btn btn-sm btn-outline-secondary me-1" title={t('settings.integrations.rotateWebhook')} onClick={() => rotateWebhook(item)}>
                                                                <i className="fas fa-sync-alt" />
                                                            </button>
                                                        )}
                                                        <button className="btn btn-sm btn-outline-danger" title={t('common.delete')} onClick={() => { setDeleting(item); setDeleteState({ busy: false, error: null }); }}>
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
                        setToast({ type: 'success', message: wasEdit ? t('settings.integrations.updated') : t('settings.integrations.created') });
                        load();
                    }}
                />
            )}
            {testing && <TestModal base={base} integration={testing} onClose={() => setTesting(null)} onTested={load} />}
            <ConfirmModal
                show={!!deleting}
                title={t('settings.integrations.deleteTitle')}
                message={deleting ? t('settings.integrations.deleteMessage', { name: deleting.name }) : ''}
                confirmLabel={t('common.delete')}
                busy={deleteState.busy}
                error={deleteState.error}
                onConfirm={confirmDelete}
                onCancel={() => setDeleting(null)}
            />
        </div>
    );
};

export default Integrations;
