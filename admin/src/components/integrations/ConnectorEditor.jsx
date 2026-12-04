import React, { useState } from 'react';
import { useTranslation } from 'react-i18next';

/**
 * Structured editor for a connector definition (auth, HTTP operations, status mapping, webhook).
 * The value is the same JSON the backend engine executes (backend/services/integrations/presets.js).
 */

// Operation labels: ui.connectorEditor.operations.<key>; output labels: ui.connectorEditor.outputs.<output>
const OPERATIONS = {
    payment: [
        { key: 'initiate', required: true, outputs: ['provider_reference', 'payment_url', 'status', 'message', 'error'] },
        { key: 'status', outputs: ['status', 'amount', 'provider_reference', 'error'] }
    ],
    sms: [
        { key: 'send', required: true, outputs: ['message_id', 'error'] }
    ]
};

const VARIABLES = {
    payment: ['reference', 'request_id', 'amount', 'currency', 'phone', 'phone_e164', 'phone_local', 'description',
        'customer_name', 'customer_email', 'merchant_name', 'callback_url', 'return_url', 'provider_reference'],
    sms: ['to', 'to_e164', 'to_local', 'message', 'sender_id']
};

// ── Small building blocks ──
const KeyValueList = ({ value, onChange, keyPlaceholder, valuePlaceholder }) => {
    const { t } = useTranslation();
    if (keyPlaceholder === undefined) keyPlaceholder = t('ui.connectorEditor.name');
    // The {{ }} braces stay out of the translation so i18next does not treat them as a variable
    if (valuePlaceholder === undefined) valuePlaceholder = `${t('ui.connectorEditor.valueOr')} {{${t('ui.connectorEditor.template')}}}`;
    // Rows live in local state so a row being typed (empty name) is not lost; only named rows are emitted
    const [rows, setRows] = useState(() => Object.entries(value || {}).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
    const update = (list) => {
        setRows(list);
        const named = list.filter(([k]) => k.trim() !== '');
        onChange(named.length ? Object.fromEntries(named.map(([k, v]) => [k.trim(), v])) : undefined);
    };
    return (
        <div>
            {rows.map(([k, v], i) => (
                <div className="input-group input-group-sm mb-1" key={i}>
                    <input className="form-control font-monospace" style={{ maxWidth: 220 }} value={k} placeholder={keyPlaceholder}
                        onChange={e => update(rows.map((r, j) => (j === i ? [e.target.value, r[1]] : r)))} />
                    <input className="form-control font-monospace" value={v} placeholder={valuePlaceholder}
                        onChange={e => update(rows.map((r, j) => (j === i ? [r[0], e.target.value] : r)))} />
                    <button type="button" className="btn btn-outline-danger" onClick={() => update(rows.filter((_, j) => j !== i))}>
                        <i className="fas fa-times" />
                    </button>
                </div>
            ))}
            <button type="button" className="btn btn-sm btn-link px-0" onClick={() => update([...rows, ['', '']])}>
                <i className="fas fa-plus me-1" />{t('common.add')}
            </button>
        </div>
    );
};

const JsonField = ({ value, onChange, rows = 6, placeholder }) => {
    const { t } = useTranslation();
    const [text, setText] = useState(value === undefined ? '' : JSON.stringify(value, null, 2));
    const [error, setError] = useState(null);
    return (
        <>
            <textarea className={`form-control form-control-sm font-monospace ${error ? 'is-invalid' : ''}`} rows={rows} value={text}
                placeholder={placeholder}
                onChange={e => {
                    setText(e.target.value);
                    if (!e.target.value.trim()) { setError(null); onChange(undefined); return; }
                    try { onChange(JSON.parse(e.target.value)); setError(null); } catch (err) { setError(err.message); }
                }} />
            {error && <div className="invalid-feedback">{t('ui.connectorEditor.invalidJson', { error })}</div>}
        </>
    );
};

// One template per line → string or array of fallbacks
const CandidatesField = ({ value, onChange, placeholder }) => (
    <textarea className="form-control form-control-sm font-monospace" rows={2} placeholder={placeholder}
        value={[].concat(value || []).join('\n')}
        onChange={e => {
            const list = e.target.value.split('\n').map(s => s.trim()).filter(Boolean);
            onChange(list.length ? list : undefined);
        }} />
);

const HttpRequestFields = ({ spec, onChange, showBasic = false }) => {
    const { t } = useTranslation();
    const set = (patch) => onChange({ ...spec, ...patch });
    const method = (spec.method || 'POST').toUpperCase();
    return (
        <>
            <div className="row g-2 mb-2">
                <div className="col-md-2">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.method')}</label>
                    <select className="form-select form-select-sm" value={method} onChange={e => set({ method: e.target.value })}>
                        {['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].map(m => <option key={m}>{m}</option>)}
                    </select>
                </div>
                <div className="col-md-7">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.url')}</label>
                    <input className="form-control form-control-sm font-monospace" value={spec.url || ''} placeholder="{{base_url}}/payments"
                        onChange={e => set({ url: e.target.value })} />
                </div>
                <div className="col-md-3">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.bodyFormat')}</label>
                    <select className="form-select form-select-sm" value={spec.content_type || 'json'} disabled={method === 'GET'}
                        onChange={e => set({ content_type: e.target.value })}>
                        <option value="json">JSON</option>
                        <option value="form">{t('ui.connectorEditor.formUrlencoded')}</option>
                    </select>
                </div>
            </div>
            <div className="row g-2 mb-2">
                <div className="col-md-6">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.headers')}</label>
                    <KeyValueList value={spec.headers} onChange={v => set({ headers: v })} keyPlaceholder={t('ui.connectorEditor.header')} />
                </div>
                <div className="col-md-6">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.queryParams')}</label>
                    <KeyValueList value={spec.query} onChange={v => set({ query: v })} />
                </div>
            </div>
            {showBasic && (
                <div className="row g-2 mb-2">
                    <div className="col-md-6">
                        <label className="form-label small mb-0">{t('ui.connectorEditor.basicUser')}</label>
                        <input className="form-control form-control-sm font-monospace" value={spec.basic?.username || ''}
                            onChange={e => set({ basic: e.target.value || spec.basic?.password ? { ...spec.basic, username: e.target.value } : undefined })} />
                    </div>
                    <div className="col-md-6">
                        <label className="form-label small mb-0">{t('ui.connectorEditor.basicPassword')}</label>
                        <input className="form-control form-control-sm font-monospace" value={spec.basic?.password || ''}
                            onChange={e => set({ basic: e.target.value || spec.basic?.username ? { ...spec.basic, password: e.target.value } : undefined })} />
                    </div>
                </div>
            )}
            {method !== 'GET' && (
                <div className="mb-2">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.body')}</label>
                    <JsonField value={spec.body} onChange={v => set({ body: v })} placeholder={'{\n  "amount": "{{amount}}",\n  "reference": "{{reference}}"\n}'} />
                </div>
            )}
        </>
    );
};

const SuccessRule = ({ rule, onChange }) => {
    const { t } = useTranslation();
    const mode = !rule ? 'http' : rule.present ? 'present' : 'in';
    return (
        <div className="row g-2 mb-2">
            <div className="col-md-4">
                <label className="form-label small mb-0">{t('ui.connectorEditor.callSuccess')}</label>
                <select className="form-select form-select-sm" value={mode}
                    onChange={e => onChange(e.target.value === 'http' ? undefined
                        : e.target.value === 'present' ? { value: rule?.value || '', present: true }
                            : { value: rule?.value || '', in: rule?.in || [] })}>
                    <option value="http">{t('ui.connectorEditor.http2xx')}</option>
                    <option value="in">{t('ui.connectorEditor.inList')}</option>
                    <option value="present">{t('ui.connectorEditor.present')}</option>
                </select>
            </div>
            {mode !== 'http' && (
                <div className="col-md-4">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.testedValue')}</label>
                    <input className="form-control form-control-sm font-monospace" value={rule.value || ''} placeholder="{{response.status}}"
                        onChange={e => onChange({ ...rule, value: e.target.value })} />
                </div>
            )}
            {mode === 'in' && (
                <div className="col-md-4">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.acceptedValues')}</label>
                    <input className="form-control form-control-sm font-monospace" value={(rule.in || []).join(', ')} placeholder="201, success"
                        onChange={e => onChange({ ...rule, in: e.target.value.split(',').map(s => s.trim()).filter(Boolean) })} />
                </div>
            )}
        </div>
    );
};

// ── Main editor ──
const ConnectorEditor = ({ category, value, onChange }) => {
    const { t } = useTranslation();
    const [rawMode, setRawMode] = useState(false);
    const connector = value || {};
    const set = (patch) => onChange({ ...connector, ...patch });
    const auth = connector.auth || { type: 'none' };
    const setAuth = (patch) => set({ auth: { ...auth, ...patch } });
    const ops = connector.operations || {};
    const setOp = (key, spec) => set({ operations: { ...ops, [key]: spec } });
    const webhook = connector.webhook || {};
    const setWebhook = (patch) => set({ webhook: { ...webhook, ...patch } });
    const signature = webhook.signature || { type: 'none' };
    const statusMap = connector.status_map || {};

    if (rawMode) {
        return (
            <div>
                <div className="d-flex justify-content-end mb-2">
                    <button type="button" className="btn btn-sm btn-outline-secondary" onClick={() => setRawMode(false)}>
                        <i className="fas fa-list me-1" />{t('ui.connectorEditor.form')}
                    </button>
                </div>
                <JsonField value={connector} onChange={v => v && onChange(v)} rows={24} />
            </div>
        );
    }

    return (
        <div>
            <div className="d-flex justify-content-between align-items-start mb-3">
                <div className="small text-muted">
                    {t('ui.connectorEditor.help.fieldsAccept')} <code>{`{{settings.${t('ui.connectorEditor.help.key')}}}`}</code>, <code>{`{{secrets.${t('ui.connectorEditor.help.key')}}}`}</code>, <code>{'{{base_url}}'}</code>,
                    {' '}{VARIABLES[category].map(v => <code key={v} className="me-1">{`{{${v}}}`}</code>)}
                    {t('ui.connectorEditor.help.inOutputs')} <code>{`{{response.${t('ui.connectorEditor.help.path')}}}`}</code>.
                    {' '}{t('ui.connectorEditor.help.filters')} <code>| int</code> <code>| string</code> <code>| upper</code> <code>| digits</code> <code>| urlencode</code> <code>| default:{t('ui.connectorEditor.help.value')}</code>.
                </div>
                <button type="button" className="btn btn-sm btn-outline-secondary ms-3 text-nowrap" onClick={() => setRawMode(true)}>
                    <i className="fas fa-code me-1" />JSON
                </button>
            </div>

            {category === 'payment' && (
                <div className="mb-3">
                    <label className="form-label small mb-0">{t('ui.connectorEditor.flow')}</label>
                    <select className="form-select form-select-sm" style={{ maxWidth: 420 }} value={connector.flow || 'push'} onChange={e => set({ flow: e.target.value })}>
                        <option value="push">{t('ui.connectorEditor.flowPush')}</option>
                        <option value="redirect">{t('ui.connectorEditor.flowRedirect')}</option>
                    </select>
                </div>
            )}

            {/* Auth */}
            <fieldset className="border rounded p-3 mb-3">
                <legend className="float-none w-auto px-2 fs-6 mb-0">{t('ui.connectorEditor.auth')}</legend>
                <div className="row g-2 mb-2">
                    <div className="col-md-4">
                        <select className="form-select form-select-sm" value={auth.type || 'none'} onChange={e => set({ auth: { type: e.target.value } })}>
                            <option value="none">{t('ui.connectorEditor.authNone')}</option>
                            <option value="bearer">{t('ui.connectorEditor.authBearer')}</option>
                            <option value="basic">{t('ui.connectorEditor.authBasic')}</option>
                            <option value="header">{t('ui.connectorEditor.authHeader')}</option>
                            <option value="token">{t('ui.connectorEditor.authToken')}</option>
                        </select>
                    </div>
                    {auth.type === 'bearer' && (
                        <div className="col-md-8">
                            <input className="form-control form-control-sm font-monospace" value={auth.token || ''} placeholder="{{secrets.api_key}}"
                                onChange={e => setAuth({ token: e.target.value })} />
                        </div>
                    )}
                    {auth.type === 'basic' && (
                        <>
                            <div className="col-md-4">
                                <input className="form-control form-control-sm font-monospace" value={auth.username || ''} placeholder="{{settings.username}}"
                                    onChange={e => setAuth({ username: e.target.value })} />
                            </div>
                            <div className="col-md-4">
                                <input className="form-control form-control-sm font-monospace" value={auth.password || ''} placeholder="{{secrets.password}}"
                                    onChange={e => setAuth({ password: e.target.value })} />
                            </div>
                        </>
                    )}
                    {auth.type === 'header' && (
                        <>
                            <div className="col-md-3">
                                <input className="form-control form-control-sm font-monospace" value={auth.header || ''} placeholder="X-Api-Key"
                                    onChange={e => setAuth({ header: e.target.value })} />
                            </div>
                            <div className="col-md-5">
                                <input className="form-control form-control-sm font-monospace" value={auth.value || ''} placeholder="{{secrets.api_key}}"
                                    onChange={e => setAuth({ value: e.target.value })} />
                            </div>
                        </>
                    )}
                </div>
                {auth.type === 'token' && (
                    <>
                        <HttpRequestFields spec={auth.request || { method: 'POST' }} onChange={request => setAuth({ request })} showBasic />
                        <div className="row g-2">
                            <div className="col-md-4">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.tokenInResponse')}</label>
                                <input className="form-control form-control-sm font-monospace" value={auth.token || ''} placeholder="{{response.access_token}}"
                                    onChange={e => setAuth({ token: e.target.value })} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.validity')}</label>
                                <input className="form-control form-control-sm font-monospace" value={auth.expires_in || ''} placeholder="{{response.expires_in}}"
                                    onChange={e => setAuth({ expires_in: e.target.value || undefined })} />
                            </div>
                            <div className="col-md-2">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.fixedTtl')}</label>
                                <input type="number" className="form-control form-control-sm" value={auth.ttl_seconds || ''} placeholder="3000"
                                    onChange={e => setAuth({ ttl_seconds: e.target.value ? Number(e.target.value) : undefined })} />
                            </div>
                            <div className="col-md-3">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.headerPrefix')}</label>
                                <div className="input-group input-group-sm">
                                    <input className="form-control font-monospace" value={auth.header || ''} placeholder="Authorization"
                                        onChange={e => setAuth({ header: e.target.value || undefined })} />
                                    <input className="form-control font-monospace" value={auth.scheme ?? ''} placeholder="Bearer"
                                        onChange={e => setAuth({ scheme: e.target.value || undefined })} />
                                </div>
                            </div>
                        </div>
                    </>
                )}
            </fieldset>

            {/* Operations */}
            {OPERATIONS[category].map(op => {
                const spec = ops[op.key];
                return (
                    <fieldset className="border rounded p-3 mb-3" key={op.key}>
                        <legend className="float-none w-auto px-2 fs-6 mb-0">
                            {t(`ui.connectorEditor.operations.${op.key}`)} <code className="small">{op.key}</code>
                            {!op.required && (
                                <span className="form-check form-switch d-inline-block ms-3 align-middle">
                                    <input className="form-check-input" type="checkbox" checked={!!spec}
                                        onChange={e => setOp(op.key, e.target.checked ? { method: 'GET', url: '{{base_url}}/' } : undefined)} />
                                </span>
                            )}
                        </legend>
                        {spec ? (
                            <>
                                <HttpRequestFields spec={spec} onChange={s => setOp(op.key, s)} />
                                <SuccessRule rule={spec.success} onChange={success => setOp(op.key, { ...spec, success })} />
                                <label className="form-label small mb-0">{t('ui.connectorEditor.responseValues')}</label>
                                <div className="row g-2">
                                    {op.outputs.map(out => (
                                        <div className="col-md-6" key={out}>
                                            <div className="input-group input-group-sm">
                                                <span className="input-group-text" style={{ minWidth: 170 }}>{t(`ui.connectorEditor.outputs.${out}`)}</span>
                                                <input className="form-control font-monospace" value={spec.outputs?.[out] || ''}
                                                    placeholder={`{{response.${out}}}`}
                                                    onChange={e => setOp(op.key, { ...spec, outputs: { ...spec.outputs, [out]: e.target.value || undefined } })} />
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </>
                        ) : <p className="text-muted small mb-0">{t('ui.connectorEditor.opDisabled')}</p>}
                    </fieldset>
                );
            })}

            {category === 'payment' && (
                <>
                    <fieldset className="border rounded p-3 mb-3">
                        <legend className="float-none w-auto px-2 fs-6 mb-0">{t('ui.connectorEditor.statusMapping')}</legend>
                        <p className="small text-muted mb-2">{t('ui.connectorEditor.statusMappingHint')}</p>
                        <div className="row g-2">
                            {[['success', t('ui.connectorEditor.mapSuccess'), 'SUCCESSFUL, ACCEPTED'], ['failed', t('ui.connectorEditor.mapFailed'), 'FAILED, REFUSED'], ['cancelled', t('ui.connectorEditor.mapCancelled'), 'CANCELLED, EXPIRED']].map(([key, label, ph]) => (
                                <div className="col-md-4" key={key}>
                                    <label className="form-label small mb-0">{label}</label>
                                    <input className="form-control form-control-sm font-monospace" placeholder={ph}
                                        value={(statusMap[key] || []).join(', ')}
                                        onChange={e => set({ status_map: { ...statusMap, [key]: e.target.value.split(',').map(s => s.trim()).filter(Boolean) } })} />
                                </div>
                            ))}
                        </div>
                    </fieldset>

                    <fieldset className="border rounded p-3 mb-3">
                        <legend className="float-none w-auto px-2 fs-6 mb-0">{t('ui.connectorEditor.webhook')}</legend>
                        <div className="row g-2 mb-2">
                            <div className="col-md-4">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.verification')}</label>
                                <select className="form-select form-select-sm" value={signature.type || 'none'}
                                    onChange={e => setWebhook({ signature: { ...signature, type: e.target.value } })}>
                                    <option value="none">{t('ui.connectorEditor.sigNone')}</option>
                                    <option value="hmac_sha256">{t('ui.connectorEditor.sigHmac256')}</option>
                                    <option value="hmac_sha512">{t('ui.connectorEditor.sigHmac512')}</option>
                                    <option value="hmac_fields">{t('ui.connectorEditor.sigHmacFields')}</option>
                                    <option value="header_equals">{t('ui.connectorEditor.sigHeaderEquals')}</option>
                                    <option value="query_token">{t('ui.connectorEditor.sigQueryToken')}</option>
                                </select>
                            </div>
                            {signature.type && signature.type !== 'none' && (
                                <>
                                    <div className="col-md-3">
                                        <label className="form-label small mb-0">{signature.type === 'query_token' ? t('ui.connectorEditor.param') : t('ui.connectorEditor.header')}</label>
                                        <input className="form-control form-control-sm font-monospace"
                                            value={(signature.type === 'query_token' ? signature.param : signature.header) || ''}
                                            placeholder={signature.type === 'query_token' ? 'token' : 'x-signature'}
                                            onChange={e => setWebhook({ signature: { ...signature, [signature.type === 'query_token' ? 'param' : 'header']: e.target.value } })} />
                                    </div>
                                    <div className="col-md-3">
                                        <label className="form-label small mb-0">{t('ui.connectorEditor.secret')}</label>
                                        <input className="form-control form-control-sm font-monospace" value={signature.secret || ''} placeholder="{{secrets.webhook_secret}}"
                                            onChange={e => setWebhook({ signature: { ...signature, secret: e.target.value } })} />
                                    </div>
                                    {signature.type.startsWith('hmac') && (
                                        <div className="col-md-2">
                                            <label className="form-label small mb-0">{t('ui.connectorEditor.encodingPrefix')}</label>
                                            <div className="input-group input-group-sm">
                                                <select className="form-select" value={signature.encoding || 'hex'}
                                                    onChange={e => setWebhook({ signature: { ...signature, encoding: e.target.value } })}>
                                                    <option value="hex">hex</option>
                                                    <option value="base64">base64</option>
                                                </select>
                                                <input className="form-control font-monospace" value={signature.prefix || ''} placeholder="sha256="
                                                    onChange={e => setWebhook({ signature: { ...signature, prefix: e.target.value || undefined } })} />
                                            </div>
                                        </div>
                                    )}
                                </>
                            )}
                        </div>
                        {signature.type === 'hmac_fields' && (
                            <div className="row g-2 mb-2">
                                <div className="col-md-8">
                                    <label className="form-label small mb-0">{t('ui.connectorEditor.signedFields')}</label>
                                    <input className="form-control form-control-sm font-monospace" value={(signature.fields || []).join(', ')} placeholder="id, amount, orderId, status"
                                        onChange={e => setWebhook({ signature: { ...signature, fields: e.target.value.split(',').map(f => f.trim()).filter(Boolean) } })} />
                                </div>
                                <div className="col-md-4">
                                    <label className="form-label small mb-0">{t('ui.connectorEditor.headerParam')}</label>
                                    <input className="form-control form-control-sm font-monospace" value={signature.param || ''} placeholder="s"
                                        onChange={e => setWebhook({ signature: { ...signature, param: e.target.value || undefined } })} />
                                </div>
                            </div>
                        )}
                        <div className="row g-2 mb-2">
                            <div className="col-md-4">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.ourReference')}</label>
                                <CandidatesField value={webhook.reference} onChange={v => setWebhook({ reference: v })} placeholder="{{body.reference}}" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label small mb-0">{t('ui.connectorEditor.providerReference')}</label>
                                <CandidatesField value={webhook.provider_reference} onChange={v => setWebhook({ provider_reference: v })} placeholder="{{body.id}}" />
                            </div>
                            <div className="col-md-4">
                                <label className="form-label small mb-0">{t('common.status')}</label>
                                <CandidatesField value={webhook.status} onChange={v => setWebhook({ status: v })} placeholder="{{body.status}}" />
                            </div>
                        </div>
                        <div className="form-check">
                            <input className="form-check-input" type="checkbox" id="wh-confirm" checked={webhook.confirm_with_status !== false}
                                onChange={e => setWebhook({ confirm_with_status: e.target.checked })} />
                            <label className="form-check-label small" htmlFor="wh-confirm">
                                {t('ui.connectorEditor.confirmWithStatus', { operation: t('ui.connectorEditor.operations.status') })}
                            </label>
                        </div>
                    </fieldset>
                </>
            )}

            {category === 'sms' && (
                <fieldset className="border rounded p-3 mb-3">
                    <legend className="float-none w-auto px-2 fs-6 mb-0">{t('ui.connectorEditor.inbound')}</legend>
                    <p className="small text-muted mb-2">{t('ui.connectorEditor.inboundHint')}</p>
                    <div className="row g-2">
                        <div className="col-md-6">
                            <label className="form-label small mb-0">{t('ui.connectorEditor.sender')}</label>
                            <CandidatesField value={connector.inbound?.from} onChange={v => set({ inbound: { ...connector.inbound, from: v } })} placeholder="{{body.from}}" />
                        </div>
                        <div className="col-md-6">
                            <label className="form-label small mb-0">{t('ui.connectorEditor.text')}</label>
                            <CandidatesField value={connector.inbound?.text} onChange={v => set({ inbound: { ...connector.inbound, text: v } })} placeholder="{{body.text}}" />
                        </div>
                    </div>
                </fieldset>
            )}
        </div>
    );
};

export default ConnectorEditor;
