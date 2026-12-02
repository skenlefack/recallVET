import { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { useTranslation } from 'react-i18next'
import { api, getToken } from '../services/api'

export default function DetailOffcanvas({ show, onClose, entityType, entityId, editUrl }) {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (show && entityId) loadData()
    if (!show) setData(null)
  }, [show, entityId])

  const endpoints = {
    party: `/v1/clinic/parties/${entityId}`,
    animal: `/v1/clinic/animals/${entityId}`,
    appointment: `/v1/clinic/appointments/${entityId}`,
    encounter: `/v1/clinic/encounters/${entityId}`,
    vaccination: `/v1/clinic/vaccinations/${entityId}`,
    prescription: `/v1/clinic/prescriptions/${entityId}`,
    invoice: `/v1/clinic/invoices/${entityId}`,
    farm: `/v1/farm/farms/${entityId}`,
    herd: `/v1/farm/herds/${entityId}`,
    visit: `/v1/farm/visits/${entityId}`,
    healthEvent: `/v1/farm/health-events/${entityId}`,
    product: `/v1/pharmacy/products/${entityId}`,
    supplier: `/v1/pharmacy/suppliers/${entityId}`,
    purchaseOrder: `/v1/pharmacy/purchase-orders/${entityId}`,
    sale: `/v1/pharmacy/sales/${entityId}`,
    dispense: `/v1/pharmacy/dispensing/${entityId}`,
  }

  const loadData = async () => {
    setLoading(true)
    const endpoint = endpoints[entityType]
    if (!endpoint) { setLoading(false); return }
    const res = await api.get(endpoint, getToken())
    if (res.success) setData(res.data)
    setLoading(false)
  }

  const formatDate = (d) => {
    if (!d) return '-'
    return new Date(d).toLocaleDateString(i18n.language, { day: '2-digit', month: 'long', year: 'numeric' })
  }

  const formatMoney = (v) => v ? new Intl.NumberFormat(i18n.language).format(v) + ' XAF' : '-'

  // Enum code -> translated label (enums.<group>.<code>), the raw code when no label exists
  const enumLabel = (group, value) => {
    if (value === null || value === undefined || value === '') return value
    const key = `enums.${group}.${value}`
    const label = t(key)
    return label === key ? value : label
  }

  const yesNo = (v) => v ? t('common.yes') : t('common.no')

  const renderFields = () => {
    if (!data) return null

    const fields = {
      party: [
        { label: t('ui.detail.fields.code'), value: data.client_code, icon: 'fa-hashtag' },
        { label: t('ui.detail.fields.name'), value: data.display_name, icon: 'fa-user', bold: true },
        { label: t('ui.detail.fields.type'), value: enumLabel('partyType', data.party_type) },
        { label: t('ui.detail.fields.phone'), value: data.phone_primary, icon: 'fa-phone' },
        { label: t('ui.detail.fields.email'), value: data.email, icon: 'fa-envelope' },
        { label: 'WhatsApp', value: data.whatsapp_number, icon: 'fa-whatsapp' },
        { label: t('ui.detail.fields.city'), value: data.city },
        { label: t('ui.detail.fields.region'), value: data.region },
        { label: t('ui.detail.fields.country'), value: data.country_code },
        { label: t('ui.detail.fields.createdOn'), value: formatDate(data.created_at) },
        ...(data.animals?.length ? [{ label: t('nav.animals'), value: data.animals.map(a => a.name).join(', '), icon: 'fa-paw' }] : []),
      ],
      animal: [
        { label: t('ui.detail.fields.code'), value: data.animal_code, icon: 'fa-hashtag' },
        { label: t('ui.detail.fields.name'), value: data.name, icon: 'fa-paw', bold: true },
        { label: t('ui.detail.fields.species'), value: data.species_name },
        { label: t('ui.detail.fields.breed'), value: data.breed_name },
        { label: t('ui.detail.fields.sex'), value: enumLabel('animalSex', data.sex) },
        { label: t('ui.detail.fields.birthDate'), value: formatDate(data.date_of_birth) },
        { label: t('ui.detail.fields.weight'), value: data.weight_kg ? `${data.weight_kg} kg` : '-' },
        { label: t('ui.detail.fields.microchip'), value: data.microchip_number, icon: 'fa-microchip' },
        { label: t('ui.detail.fields.owner'), value: data.owner_name, icon: 'fa-user' },
        { label: t('ui.detail.fields.ownerPhone'), value: data.owner_phone, icon: 'fa-phone' },
        { label: t('common.status'), value: data.is_alive !== false ? t('ui.detail.fields.alive') : t('ui.detail.fields.deceased') },
      ],
      appointment: [
        { label: t('common.date'), value: formatDate(data.scheduled_date), icon: 'fa-calendar', bold: true },
        { label: t('ui.detail.fields.time'), value: data.start_time ? `${data.start_time} - ${data.end_time || ''}` : '-', icon: 'fa-clock' },
        { label: t('ui.detail.fields.patient'), value: data.animal_name, icon: 'fa-paw' },
        { label: t('ui.detail.fields.owner'), value: data.owner_name, icon: 'fa-user' },
        { label: t('ui.detail.fields.vet'), value: data.vet_name, icon: 'fa-user-md' },
        { label: t('ui.detail.fields.type'), value: enumLabel('appointmentType', data.appointment_type) },
        { label: t('ui.detail.fields.urgency'), value: enumLabel('urgency', data.urgency_level) },
        { label: t('common.status'), value: enumLabel('appointmentStatus', data.status) },
        { label: t('ui.detail.fields.reason'), value: data.reason },
        { label: t('ui.detail.fields.instructions'), value: data.special_instructions },
      ],
      encounter: [
        { label: t('common.date'), value: formatDate(data.encounter_date), icon: 'fa-calendar', bold: true },
        { label: t('ui.detail.fields.patient'), value: data.animal_name, icon: 'fa-paw' },
        { label: t('ui.detail.fields.owner'), value: data.owner_name, icon: 'fa-user' },
        { label: t('ui.detail.fields.vet'), value: data.vet_name, icon: 'fa-user-md' },
        { label: t('ui.detail.fields.type'), value: data.encounter_type },
        { label: t('ui.detail.fields.reason'), value: data.visit_reason },
        { label: t('ui.detail.fields.temperature'), value: data.temperature_c ? `${data.temperature_c}°C` : '-' },
        { label: t('ui.detail.fields.heartRate'), value: data.heart_rate_bpm ? `${data.heart_rate_bpm} bpm` : '-' },
        { label: t('ui.detail.fields.respRate'), value: data.resp_rate_bpm ? `${data.resp_rate_bpm}/min` : '-' },
        { label: t('ui.detail.fields.weight'), value: data.weight_kg ? `${data.weight_kg} kg` : '-' },
        { label: t('ui.detail.fields.clinicalFindings'), value: data.clinical_findings },
        { label: t('ui.detail.fields.diagnosis'), value: data.diagnostic_hypotheses },
        { label: t('ui.detail.fields.diagnosisCode'), value: data.primary_diagnosis_code },
        { label: t('common.status'), value: enumLabel('encounterStatus', data.status) },
      ],
      invoice: [
        { label: t('ui.detail.fields.invoiceNumber'), value: data.invoice_number, icon: 'fa-hashtag', bold: true },
        { label: t('common.date'), value: formatDate(data.invoice_date), icon: 'fa-calendar' },
        { label: t('ui.detail.fields.client'), value: data.party_name, icon: 'fa-user' },
        { label: t('ui.detail.fields.subtotal'), value: formatMoney(data.subtotal) },
        { label: t('ui.detail.fields.discount'), value: formatMoney(data.discount_amount) },
        { label: t('ui.detail.fields.vat'), value: formatMoney(data.tax_amount) },
        { label: t('common.total'), value: formatMoney(data.total_amount), bold: true },
        { label: t('common.status'), value: enumLabel('invoiceStatus', data.status) },
        { label: t('ui.detail.fields.dueDate'), value: formatDate(data.due_date) },
        ...(data.lines?.length ? [{ label: t('ui.detail.fields.lines'), value: t('ui.detail.fields.linesCount', { n: data.lines.length }) }] : []),
        ...(data.payments?.length ? [{ label: t('ui.detail.fields.payments'), value: t('ui.detail.fields.paymentsCount', { n: data.payments.length }) }] : []),
      ],
      product: [
        { label: t('ui.detail.fields.name'), value: data.name, icon: 'fa-pills', bold: true },
        { label: 'SKU', value: data.sku, icon: 'fa-barcode' },
        { label: t('ui.detail.fields.category'), value: data.category_name },
        { label: t('ui.detail.fields.description'), value: data.description },
        { label: t('ui.detail.fields.unit'), value: enumLabel('productUnit', data.unit) },
        { label: t('ui.detail.fields.unitPrice'), value: formatMoney(data.unit_price) },
        { label: t('ui.detail.fields.vat'), value: data.vat_rate ? `${data.vat_rate}%` : '0%' },
        { label: t('ui.detail.fields.reorderLevel'), value: data.reorder_level },
        { label: t('ui.detail.fields.prescriptionOnly'), value: yesNo(data.is_prescription_only) },
        { label: t('ui.detail.fields.vaccine'), value: yesNo(data.is_vaccine) },
      ],
      supplier: [
        { label: t('ui.detail.fields.name'), value: data.name, icon: 'fa-truck', bold: true },
        { label: t('ui.detail.fields.contact'), value: data.contact_person, icon: 'fa-user' },
        { label: t('ui.detail.fields.email'), value: data.email, icon: 'fa-envelope' },
        { label: t('ui.detail.fields.phone'), value: data.phone, icon: 'fa-phone' },
        { label: t('ui.detail.fields.city'), value: data.city },
        { label: t('ui.detail.fields.country'), value: data.country_code },
        { label: t('ui.detail.fields.taxId'), value: data.tax_id },
        { label: t('ui.detail.fields.paymentTerms'), value: data.payment_terms_days ? t('ui.detail.fields.paymentTermsDays', { n: data.payment_terms_days }) : '-' },
      ],
      farm: [
        { label: t('ui.detail.fields.code'), value: data.farm_code, icon: 'fa-hashtag' },
        { label: t('ui.detail.fields.name'), value: data.name, icon: 'fa-tractor', bold: true },
        { label: t('ui.detail.fields.type'), value: enumLabel('farmType', data.farm_type) },
        { label: t('ui.detail.fields.area'), value: data.total_area_ha ? `${data.total_area_ha} ha` : '-' },
        { label: t('ui.detail.fields.owner'), value: data.owner_name, icon: 'fa-user' },
        { label: t('ui.detail.fields.city'), value: data.city },
        { label: t('ui.detail.fields.region'), value: data.region },
      ],
    }

    // Fallback: affiche toutes les propriétés
    const fieldList = fields[entityType] || Object.entries(data).filter(([k]) => !['id','tenant_id','created_by','updated_at'].includes(k)).map(([k, v]) => ({
      label: k.replace(/_/g, ' ').replace(/^\w/, c => c.toUpperCase()),
      value: typeof v === 'object' ? JSON.stringify(v) : v
    }))

    return fieldList.filter(f => f.value !== null && f.value !== undefined && f.value !== '')
  }

  // Panel titles, in ui.detail.titles.<entityType>
  const TITLED = ['party', 'animal', 'appointment', 'encounter', 'vaccination', 'prescription', 'invoice', 'farm', 'herd',
    'visit', 'healthEvent', 'product', 'supplier', 'purchaseOrder', 'sale', 'dispense']

  if (!show) return null

  return (
    <>
      <div className="offcanvas-backdrop" onClick={onClose} />
      <div className="offcanvas-panel">
        <div className="offcanvas-header">
          <h5><i className="fas fa-info-circle me-2" />{TITLED.includes(entityType) ? t(`ui.detail.titles.${entityType}`) : t('common.details')}</h5>
          <button className="offcanvas-close" onClick={onClose}>
            <i className="fas fa-times" />
          </button>
        </div>

        <div className="offcanvas-body">
          {loading ? (
            <div className="loading-container">
              <div className="spinner-border text-success" />
              <p>{t('common.loading')}</p>
            </div>
          ) : data ? (
            <div className="offcanvas-fields">
              {renderFields()?.map((field, i) => (
                <div key={i} className="offcanvas-field">
                  <div className="offcanvas-field-label">
                    {field.icon && <i className={`fas ${field.icon} me-1`} />}
                    {field.label}
                  </div>
                  <div className={`offcanvas-field-value ${field.bold ? 'fw-bold' : ''}`}>
                    {field.value || '-'}
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="empty-state">
              <i className="fas fa-exclamation-circle empty-icon" />
              <p>{t('ui.detail.unavailable')}</p>
            </div>
          )}
        </div>

        {editUrl && (
          <div className="offcanvas-footer">
            <Link to={editUrl} className="btn btn-rv-primary w-100" onClick={onClose}>
              <i className="fas fa-edit me-1" />{t('common.edit')}
            </Link>
          </div>
        )}
      </div>
    </>
  )
}
