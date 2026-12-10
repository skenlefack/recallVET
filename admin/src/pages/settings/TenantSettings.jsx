import { useState, useEffect, useRef } from 'react'
import { Link } from 'react-router-dom'
import { Form, Card, Row, Col, Button, Alert, Spinner, Image, Badge, ListGroup } from 'react-bootstrap'
import { useTranslation } from 'react-i18next'
import { api, getToken, API_URL } from '../../services/api'
import { useTheme } from '../../context/ThemeContext'
import CountrySelect from '../../components/CountrySelect'

// Labels in settings.tenantSettings.structureTypes
const STRUCTURE_TYPES = ['clinic', 'pharmacy', 'farm_practice', 'mixed']

// Currencies offered besides those of the countries (rv_country)
const EXTRA_CURRENCIES = ['EUR', 'USD', 'GBP']
const LANGUAGES = [
  { value: 'fr', label: 'Fran\u00e7ais' },
  { value: 'en', label: 'English' },
  { value: 'pt', label: 'Portugu\u00eas' },
  { value: 'es', label: 'Espa\u00f1ol' },
  { value: 'ar', label: '\u0627\u0644\u0639\u0631\u0628\u064a\u0629' },
  { value: 'sw', label: 'Kiswahili' }
]
const TIMEZONES = [
  'Africa/Douala',
  'Africa/Lagos',
  'Africa/Kinshasa',
  'Africa/Nairobi',
  'Africa/Johannesburg',
  'Africa/Casablanca',
  'Africa/Abidjan',
  'Africa/Dakar',
  'Africa/Accra',
  'Africa/Cairo',
  'Africa/Tunis',
  'Africa/Algiers',
  'Europe/Paris',
  'UTC'
]

export default function TenantSettings() {
  const { t, i18n } = useTranslation()
  const fileInputRef = useRef()
  const { updateColors } = useTheme()

  const [form, setForm] = useState({
    name: '',
    phone: '',
    address_line: '',
    city: '',
    region: '',
    country_code: '',
    default_currency: 'XAF',
    default_language: 'fr',
    timezone: 'Africa/Douala',
    default_tax_rate: '',
    tax_id: '',
    business_register: ''
  })
  // Countries with their currency, VAT and time zone (rv_country)
  const [countries, setCountries] = useState([])

  const [whiteLabel, setWhiteLabel] = useState({
    primary_color: '#2563eb',
    secondary_color: '#1e40af',
    custom_domain: '',
    email_footer: '',
    login_banner_url: ''
  })
  const [savingWhiteLabel, setSavingWhiteLabel] = useState(false)
  const [logoUrl, setLogoUrl] = useState(null)
  const [logoPreview, setLogoPreview] = useState(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [toast, setToast] = useState(null)

  // Structures & Sites state
  const [structures, setStructures] = useState([])
  const [sites, setSites] = useState([])
  const [structureForm, setStructureForm] = useState({ name: '', type: 'mixed', address: '', phone: '', email: '' })
  const [editingStructureId, setEditingStructureId] = useState(null)
  const [siteForm, setSiteForm] = useState({ name: '', structure_id: '', address: '', phone: '' })
  const [editingSiteId, setEditingSiteId] = useState(null)
  const [savingStructure, setSavingStructure] = useState(false)
  const [savingSite, setSavingSite] = useState(false)

  useEffect(() => {
    loadSettings()
    loadStructuresAndSites()
    api.get('/v1/tenant/countries', getToken()).then(res => { if (res.success) setCountries(res.data || []) })
  }, [])

  const loadSettings = async () => {
    setLoading(true)
    const token = getToken()
    const res = await api.get('/v1/tenant', token)
    if (res.success && res.data) {
      const d = res.data
      setForm({
        name: d.name || '',
        phone: d.phone || '',
        address_line: d.address_line || '',
        city: d.city || '',
        region: d.region || '',
        country_code: d.country_code || '',
        default_currency: d.default_currency || 'XAF',
        default_language: d.default_language || 'fr',
        timezone: d.timezone || 'Africa/Douala',
        default_tax_rate: d.default_tax_rate ?? '',
        tax_id: d.tax_id || '',
        business_register: d.business_register || ''
      })
      setWhiteLabel({
        primary_color: d.primary_color || '#2563eb',
        secondary_color: d.secondary_color || '#1e40af',
        custom_domain: d.custom_domain || '',
        email_footer: d.email_footer || '',
        login_banner_url: d.login_banner_url || ''
      })
      if (d.logo_url) {
        setLogoUrl(d.logo_url)
      }
    } else {
      setToast({ type: 'danger', message: res.message || t('tenantSettings.loadError') })
    }
    setLoading(false)
  }

  const handleChange = (e) => {
    setForm(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleWhiteLabelChange = (e) => {
    setWhiteLabel(prev => ({ ...prev, [e.target.name]: e.target.value }))
  }

  const handleSaveWhiteLabel = async (e) => {
    e.preventDefault()
    setSavingWhiteLabel(true)
    const token = getToken()
    const res = await api.put('/v1/tenant', whiteLabel, token)
    setSavingWhiteLabel(false)
    if (res.success) {
      updateColors(whiteLabel.primary_color, whiteLabel.secondary_color)
      setToast({ type: 'success', message: t('settings.tenantSettings.whiteLabelSaved') })
    } else {
      setToast({ type: 'danger', message: res.message || t('common.saveError') })
    }
  }

  // A new country brings its currency and time zone (both can still be changed)
  const handleCountryChange = (code) => {
    const country = countries.find(c => c.code === code)
    setForm(prev => ({
      ...prev, country_code: code,
      ...(country ? { default_currency: country.currency, timezone: country.timezone } : {})
    }))
  }

  const handleSave = async (e) => {
    e.preventDefault()
    setSaving(true)
    const token = getToken()
    const rate = String(form.default_tax_rate).trim().replace(',', '.')
    const res = await api.put('/v1/tenant', { ...form, default_tax_rate: rate === '' ? null : parseFloat(rate) }, token)
    setSaving(false)
    setToast({
      type: res.success ? 'success' : 'danger',
      message: res.success ? t('tenantSettings.saved') : (res.message || t('tenantSettings.saveError'))
    })
  }

  const selectedCountry = countries.find(c => c.code === form.country_code)
  const countryRate = selectedCountry?.default_tax_rate != null ? Number(selectedCountry.default_tax_rate) : null
  const taxLabel = selectedCountry?.tax_label || 'TVA'
  const currencies = [...new Set([...countries.map(c => c.currency), ...EXTRA_CURRENCIES, form.default_currency])].filter(Boolean).sort()
  const timezones = [...new Set([...TIMEZONES, ...countries.map(c => c.timezone), form.timezone])].filter(Boolean).sort()

  const handleLogoSelect = (e) => {
    const file = e.target.files[0]
    if (!file) return

    // Preview
    const reader = new FileReader()
    reader.onload = (ev) => setLogoPreview(ev.target.result)
    reader.readAsDataURL(file)

    // Upload
    uploadLogo(file)
  }

  const uploadLogo = async (file) => {
    setUploading(true)
    const token = getToken()
    const formData = new FormData()
    formData.append('logo', file)
    const res = await api.upload('/v1/tenant/logo', formData, token)
    setUploading(false)
    if (res.success) {
      setLogoUrl(res.data.logo_url)
      setLogoPreview(null)
      setToast({ type: 'success', message: t('tenantSettings.logoUploaded') })
    } else {
      setLogoPreview(null)
      setToast({ type: 'danger', message: res.message || t('tenantSettings.logoError') })
    }
  }

  // ── Structures & Sites ──
  const loadStructuresAndSites = async () => {
    const token = getToken()
    const [structRes, siteRes] = await Promise.all([
      api.get('/v1/tenant/structures', token),
      api.get('/v1/tenant/sites', token)
    ])
    if (structRes.success) setStructures(structRes.data || [])
    if (siteRes.success) setSites(siteRes.data || [])
  }

  const handleStructureSubmit = async (e) => {
    e.preventDefault()
    setSavingStructure(true)
    const token = getToken()
    let res
    if (editingStructureId) {
      res = await api.put(`/v1/tenant/structures/${editingStructureId}`, structureForm, token)
    } else {
      res = await api.post('/v1/tenant/structures', structureForm, token)
    }
    setSavingStructure(false)
    if (res.success) {
      setStructureForm({ name: '', type: 'mixed', address: '', phone: '', email: '' })
      setEditingStructureId(null)
      loadStructuresAndSites()
      setToast({ type: 'success', message: editingStructureId ? t('settings.tenantSettings.structureUpdated') : t('settings.tenantSettings.structureCreated') })
    } else {
      setToast({ type: 'danger', message: res.message || t('common.error') })
    }
  }

  const startEditStructure = (s) => {
    setEditingStructureId(s.id)
    setStructureForm({ name: s.name, type: s.type || 'mixed', address: s.address || '', phone: s.phone || '', email: s.email || '' })
  }

  const cancelEditStructure = () => {
    setEditingStructureId(null)
    setStructureForm({ name: '', type: 'mixed', address: '', phone: '', email: '' })
  }

  const handleSiteSubmit = async (e) => {
    e.preventDefault()
    setSavingSite(true)
    const token = getToken()
    let res
    if (editingSiteId) {
      res = await api.put(`/v1/tenant/sites/${editingSiteId}`, siteForm, token)
    } else {
      res = await api.post('/v1/tenant/sites', siteForm, token)
    }
    setSavingSite(false)
    if (res.success) {
      setSiteForm({ name: '', structure_id: '', address: '', phone: '' })
      setEditingSiteId(null)
      loadStructuresAndSites()
      setToast({ type: 'success', message: editingSiteId ? t('settings.tenantSettings.siteUpdated') : t('settings.tenantSettings.siteCreated') })
    } else {
      setToast({ type: 'danger', message: res.message || t('common.error') })
    }
  }

  const startEditSite = (s) => {
    setEditingSiteId(s.id)
    setSiteForm({ name: s.name, structure_id: s.structure_id, address: s.address || '', phone: s.phone || '' })
  }

  const cancelEditSite = () => {
    setEditingSiteId(null)
    setSiteForm({ name: '', structure_id: '', address: '', phone: '' })
  }

  const resolveLogoSrc = () => {
    if (logoPreview) return logoPreview
    if (logoUrl) {
      // If the URL starts with / it's relative to the API
      if (logoUrl.startsWith('/')) {
        const base = API_URL.replace(/\/api$/, '')
        return `${base}${logoUrl}`
      }
      return logoUrl
    }
    return null
  }

  if (loading) {
    return (
      <div className="d-flex justify-content-center py-5">
        <Spinner animation="border" variant="success" />
      </div>
    )
  }

  return (
    <div>
      <div className="rv-breadcrumb">
        <Link to="/home">{t('nav.home')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <Link to="/settings">{t('nav.settings')}</Link>
        <span className="separator"><i className="fas fa-chevron-right" /></span>
        <span>{t('nav.tenant')}</span>
      </div>
      <div className="page-title-bar">
        <h4><i className="fas fa-building me-2" />{t('tenantSettings.title')}</h4>
      </div>

      {toast && (
        <Alert variant={toast.type} dismissible onClose={() => setToast(null)}>
          {toast.message}
        </Alert>
      )}

      <Row className="g-4">
        {/* Logo */}
        <Col lg={4}>
          <Card>
            <Card.Header>{t('tenantSettings.logo')}</Card.Header>
            <Card.Body className="text-center">
              {resolveLogoSrc() ? (
                <Image
                  src={resolveLogoSrc()}
                  alt={t('tenantSettings.logo')}
                  rounded
                  style={{ maxWidth: '180px', maxHeight: '180px', objectFit: 'contain' }}
                  className="mb-3"
                />
              ) : (
                <div className="bg-light d-flex align-items-center justify-content-center rounded mb-3"
                     style={{ width: '180px', height: '180px', margin: '0 auto' }}>
                  <i className="fas fa-image fa-3x text-muted"></i>
                </div>
              )}
              <input
                type="file"
                ref={fileInputRef}
                accept="image/jpeg,image/png"
                className="d-none"
                onChange={handleLogoSelect}
              />
              <Button
                variant="outline-success"
                size="sm"
                onClick={() => fileInputRef.current.click()}
                disabled={uploading}
              >
                {uploading ? (
                  <><Spinner size="sm" className="me-1" />{t('common.loading')}</>
                ) : (
                  <><i className="fas fa-upload me-1"></i>{t('tenantSettings.uploadLogo')}</>
                )}
              </Button>
              <div className="text-muted small mt-2">{t('tenantSettings.logoHint')}</div>
            </Card.Body>
          </Card>
        </Col>

        {/* Settings form */}
        <Col lg={8}>
          <Card>
            <Card.Header>{t('tenantSettings.generalInfo')}</Card.Header>
            <Card.Body>
              <Form onSubmit={handleSave}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('tenantSettings.name')}</Form.Label>
                  <Form.Control
                    name="name"
                    value={form.name}
                    onChange={handleChange}
                    required
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>{t('tenantSettings.phone')}</Form.Label>
                  <Form.Control
                    name="phone"
                    value={form.phone}
                    onChange={handleChange}
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>{t('tenantSettings.address')}</Form.Label>
                  <Form.Control
                    name="address_line"
                    value={form.address_line}
                    onChange={handleChange}
                  />
                </Form.Group>

                <Row>
                  <Col md={6}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.city')}</Form.Label>
                      <Form.Control
                        name="city"
                        value={form.city}
                        onChange={handleChange}
                      />
                    </Form.Group>
                  </Col>
                  <Col md={6}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.region')}</Form.Label>
                      <Form.Control
                        name="region"
                        value={form.region}
                        onChange={handleChange}
                      />
                    </Form.Group>
                  </Col>
                </Row>

                <Form.Group className="mb-3">
                  <Form.Label>{t('tenantSettings.country')}</Form.Label>
                  <CountrySelect
                    value={form.country_code}
                    onChange={handleCountryChange}
                  />
                </Form.Group>

                <Row>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.currency')}</Form.Label>
                      <Form.Select name="default_currency" value={form.default_currency} onChange={handleChange}>
                        {currencies.map(c => (
                          <option key={c} value={c}>{c}</option>
                        ))}
                      </Form.Select>
                    </Form.Group>
                  </Col>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.language')}</Form.Label>
                      <Form.Select name="default_language" value={form.default_language} onChange={handleChange}>
                        {LANGUAGES.map(l => (
                          <option key={l.value} value={l.value}>{l.label}</option>
                        ))}
                      </Form.Select>
                    </Form.Group>
                  </Col>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.timezone')}</Form.Label>
                      <Form.Select name="timezone" value={form.timezone} onChange={handleChange}>
                        {timezones.map(tz => (
                          <option key={tz} value={tz}>{tz}</option>
                        ))}
                      </Form.Select>
                    </Form.Group>
                  </Col>
                </Row>

                <h6 className="mt-2 mb-1"><i className="fas fa-receipt me-2 text-success" />{t('tenantSettings.taxSection')}</h6>
                <p className="text-muted small mb-3">{t('tenantSettings.legalHint')}</p>
                <Row>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{t('tenantSettings.taxRate', { label: taxLabel })}</Form.Label>
                      <Form.Control name="default_tax_rate" type="number" min="0" max="100" step="any" inputMode="decimal"
                        value={form.default_tax_rate} onChange={handleChange}
                        placeholder={countryRate !== null ? String(countryRate) : ''} />
                      <Form.Text muted>
                        {countryRate !== null
                          ? t('tenantSettings.taxRateHint', { rate: countryRate.toLocaleString(i18n.language) })
                          : t('tenantSettings.taxRateUnknown')}
                      </Form.Text>
                    </Form.Group>
                  </Col>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{selectedCountry?.tax_id_label || t('tenantSettings.taxId')}</Form.Label>
                      <Form.Control name="tax_id" value={form.tax_id} onChange={handleChange} maxLength={50} />
                    </Form.Group>
                  </Col>
                  <Col md={4}>
                    <Form.Group className="mb-3">
                      <Form.Label>{selectedCountry?.business_register_label || t('tenantSettings.businessRegister')}</Form.Label>
                      <Form.Control name="business_register" value={form.business_register} onChange={handleChange} maxLength={50} />
                    </Form.Group>
                  </Col>
                </Row>

                <div className="text-end">
                  <Button type="submit" variant="success" disabled={saving}>
                    {saving ? (
                      <><Spinner size="sm" className="me-1" />{t('common.loading')}</>
                    ) : (
                      <><i className="fas fa-save me-1"></i>{t('common.save')}</>
                    )}
                  </Button>
                </div>
              </Form>
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* ── Structures & Sites ── */}
      <hr className="my-4" />
      <h5 className="mb-3"><i className="fas fa-sitemap me-2" />{t('settings.tenantSettings.structuresAndSites')}</h5>
      <Row className="g-4">
        {/* Structures */}
        <Col lg={6}>
          <Card>
            <Card.Header className="d-flex justify-content-between align-items-center">
              <span><i className="fas fa-building me-1" />{t('settings.tenantSettings.structures')}</span>
              <Badge bg="secondary">{structures.length}</Badge>
            </Card.Header>
            <Card.Body>
              {structures.length > 0 && (
                <ListGroup variant="flush" className="mb-3">
                  {structures.map(s => (
                    <ListGroup.Item key={s.id} className="d-flex justify-content-between align-items-start">
                      <div>
                        <strong>{s.name}</strong>
                        <div className="text-muted small">
                          {STRUCTURE_TYPES.includes(s.type) ? t(`settings.tenantSettings.structureTypes.${s.type}`) : s.type}
                          {s.address && <> &mdash; {s.address}</>}
                        </div>
                        {/* Sites under this structure */}
                        {sites.filter(si => si.structure_id === s.id).length > 0 && (
                          <div className="mt-1">
                            {sites.filter(si => si.structure_id === s.id).map(si => (
                              <span key={si.id} className="me-2">
                                <Badge bg="light" text="dark" className="me-1">
                                  <i className="fas fa-map-marker-alt me-1" />{si.name}
                                </Badge>
                                <button className="btn btn-sm btn-link p-0 text-primary" onClick={() => startEditSite(si)} title={t('common.edit')}>
                                  <i className="fas fa-pen fa-xs" />
                                </button>
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                      <Button variant="outline-primary" size="sm" onClick={() => startEditStructure(s)}>
                        <i className="fas fa-pen" />
                      </Button>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
              )}
              <Form onSubmit={handleStructureSubmit}>
                <div className="small fw-bold mb-2">
                  {editingStructureId ? t('settings.tenantSettings.editStructure') : t('settings.tenantSettings.addStructure')}
                </div>
                <Form.Group className="mb-2">
                  <Form.Control size="sm" placeholder={t('settings.tenantSettings.nameRequired')} value={structureForm.name}
                    onChange={e => setStructureForm(p => ({ ...p, name: e.target.value }))} required />
                </Form.Group>
                <Row className="g-2 mb-2">
                  <Col>
                    <Form.Select size="sm" value={structureForm.type}
                      onChange={e => setStructureForm(p => ({ ...p, type: e.target.value }))}>
                      {STRUCTURE_TYPES.map(st => <option key={st} value={st}>{t(`settings.tenantSettings.structureTypes.${st}`)}</option>)}
                    </Form.Select>
                  </Col>
                  <Col>
                    <Form.Control size="sm" placeholder={t('tenantSettings.address')} value={structureForm.address}
                      onChange={e => setStructureForm(p => ({ ...p, address: e.target.value }))} />
                  </Col>
                </Row>
                <Row className="g-2 mb-2">
                  <Col>
                    <Form.Control size="sm" placeholder={t('auth.phone')} value={structureForm.phone}
                      onChange={e => setStructureForm(p => ({ ...p, phone: e.target.value }))} />
                  </Col>
                  <Col>
                    <Form.Control size="sm" type="email" placeholder={t('auth.email')} value={structureForm.email}
                      onChange={e => setStructureForm(p => ({ ...p, email: e.target.value }))} />
                  </Col>
                </Row>
                <div className="d-flex gap-2">
                  <Button type="submit" variant="success" size="sm" disabled={savingStructure}>
                    {savingStructure ? <Spinner size="sm" /> : <><i className="fas fa-save me-1" />{editingStructureId ? t('common.edit') : t('common.add')}</>}
                  </Button>
                  {editingStructureId && (
                    <Button variant="outline-secondary" size="sm" onClick={cancelEditStructure}>{t('common.cancel')}</Button>
                  )}
                </div>
              </Form>
            </Card.Body>
          </Card>
        </Col>

        {/* Sites */}
        <Col lg={6}>
          <Card>
            <Card.Header className="d-flex justify-content-between align-items-center">
              <span><i className="fas fa-map-marker-alt me-1" />{t('settings.tenantSettings.sites')}</span>
              <Badge bg="secondary">{sites.length}</Badge>
            </Card.Header>
            <Card.Body>
              {sites.length > 0 && (
                <ListGroup variant="flush" className="mb-3">
                  {sites.map(s => (
                    <ListGroup.Item key={s.id} className="d-flex justify-content-between align-items-start">
                      <div>
                        <strong>{s.name}</strong>
                        <div className="text-muted small">
                          {s.structure_name && <><i className="fas fa-building me-1" />{s.structure_name}</>}
                          {s.address && <> &mdash; {s.address}</>}
                        </div>
                      </div>
                      <Button variant="outline-primary" size="sm" onClick={() => startEditSite(s)}>
                        <i className="fas fa-pen" />
                      </Button>
                    </ListGroup.Item>
                  ))}
                </ListGroup>
              )}
              {structures.length === 0 ? (
                <Alert variant="info" className="mb-0">{t('settings.tenantSettings.createStructureFirst')}</Alert>
              ) : (
                <Form onSubmit={handleSiteSubmit}>
                  <div className="small fw-bold mb-2">
                    {editingSiteId ? t('settings.tenantSettings.editSite') : t('settings.tenantSettings.addSite')}
                  </div>
                  <Form.Group className="mb-2">
                    <Form.Control size="sm" placeholder={t('settings.tenantSettings.siteNameRequired')} value={siteForm.name}
                      onChange={e => setSiteForm(p => ({ ...p, name: e.target.value }))} required />
                  </Form.Group>
                  <Row className="g-2 mb-2">
                    <Col>
                      <Form.Select size="sm" value={siteForm.structure_id}
                        onChange={e => setSiteForm(p => ({ ...p, structure_id: e.target.value }))} required>
                        <option value="">{t('settings.tenantSettings.structureOption')}</option>
                        {structures.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}
                      </Form.Select>
                    </Col>
                    <Col>
                      <Form.Control size="sm" placeholder={t('tenantSettings.address')} value={siteForm.address}
                        onChange={e => setSiteForm(p => ({ ...p, address: e.target.value }))} />
                    </Col>
                  </Row>
                  <Form.Group className="mb-2">
                    <Form.Control size="sm" placeholder={t('auth.phone')} value={siteForm.phone}
                      onChange={e => setSiteForm(p => ({ ...p, phone: e.target.value }))} />
                  </Form.Group>
                  <div className="d-flex gap-2">
                    <Button type="submit" variant="success" size="sm" disabled={savingSite}>
                      {savingSite ? <Spinner size="sm" /> : <><i className="fas fa-save me-1" />{editingSiteId ? t('common.edit') : t('common.add')}</>}
                    </Button>
                    {editingSiteId && (
                      <Button variant="outline-secondary" size="sm" onClick={cancelEditSite}>{t('common.cancel')}</Button>
                    )}
                  </div>
                </Form>
              )}
            </Card.Body>
          </Card>
        </Col>
      </Row>

      {/* ── White-Label / Personnalisation ── */}
      <hr className="my-4" />
      <h5 className="mb-3"><i className="fas fa-palette me-2" />{t('settings.tenantSettings.whiteLabel')}</h5>
      <Card>
        <Card.Body>
          <Form onSubmit={handleSaveWhiteLabel}>
            <Row className="g-3">
              <Col md={3}>
                <Form.Group>
                  <Form.Label>{t('settings.tenantSettings.primaryColor')}</Form.Label>
                  <div className="d-flex align-items-center gap-2">
                    <Form.Control
                      type="color"
                      name="primary_color"
                      value={whiteLabel.primary_color}
                      onChange={handleWhiteLabelChange}
                      style={{ width: 50, height: 38, padding: 2 }}
                    />
                    <Form.Control
                      type="text"
                      name="primary_color"
                      value={whiteLabel.primary_color}
                      onChange={handleWhiteLabelChange}
                      pattern="^#[0-9a-fA-F]{6}$"
                      maxLength={7}
                      size="sm"
                      style={{ width: 90 }}
                    />
                  </div>
                </Form.Group>
              </Col>
              <Col md={3}>
                <Form.Group>
                  <Form.Label>{t('settings.tenantSettings.secondaryColor')}</Form.Label>
                  <div className="d-flex align-items-center gap-2">
                    <Form.Control
                      type="color"
                      name="secondary_color"
                      value={whiteLabel.secondary_color}
                      onChange={handleWhiteLabelChange}
                      style={{ width: 50, height: 38, padding: 2 }}
                    />
                    <Form.Control
                      type="text"
                      name="secondary_color"
                      value={whiteLabel.secondary_color}
                      onChange={handleWhiteLabelChange}
                      pattern="^#[0-9a-fA-F]{6}$"
                      maxLength={7}
                      size="sm"
                      style={{ width: 90 }}
                    />
                  </div>
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label>{t('settings.tenantSettings.customDomain')}</Form.Label>
                  <Form.Control
                    type="text"
                    name="custom_domain"
                    value={whiteLabel.custom_domain}
                    onChange={handleWhiteLabelChange}
                    placeholder={t('settings.tenantSettings.customDomainPlaceholder')}
                  />
                  <Form.Text className="text-muted">{t('settings.tenantSettings.customDomainHint')}</Form.Text>
                </Form.Group>
              </Col>
            </Row>
            <Row className="g-3 mt-1">
              <Col md={6}>
                <Form.Group>
                  <Form.Label>{t('settings.tenantSettings.loginBannerUrl')}</Form.Label>
                  <Form.Control
                    type="url"
                    name="login_banner_url"
                    value={whiteLabel.login_banner_url}
                    onChange={handleWhiteLabelChange}
                    placeholder="https://example.com/banner.png"
                  />
                </Form.Group>
              </Col>
              <Col md={6}>
                <Form.Group>
                  <Form.Label>{t('settings.tenantSettings.emailFooter')}</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={2}
                    name="email_footer"
                    value={whiteLabel.email_footer}
                    onChange={handleWhiteLabelChange}
                    placeholder={t('settings.tenantSettings.emailFooterPlaceholder')}
                  />
                </Form.Group>
              </Col>
            </Row>
            <div className="text-end mt-3">
              <Button type="submit" variant="success" disabled={savingWhiteLabel}>
                {savingWhiteLabel ? (
                  <><Spinner size="sm" className="me-1" />{t('common.loading')}</>
                ) : (
                  <><i className="fas fa-save me-1" />{t('settings.tenantSettings.saveWhiteLabel')}</>
                )}
              </Button>
            </div>
          </Form>
        </Card.Body>
      </Card>
    </div>
  )
}
