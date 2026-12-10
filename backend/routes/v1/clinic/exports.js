const express = require('express');
const router = express.Router();
const db = require('../../../config/db');
const asyncHandler = require('../../../utils/asyncHandler');
const { refName } = require('../../../utils/lang');
const { generateInvoicePDF, generatePrescriptionPDF, generateVaccinationCertificatePDF, generateReportPDF } = require('../../../services/pdfService');
const { currencyDecimals } = require('../../../utils/money');

/**
 * Fetch tenant data for PDF headers.
 */
// The clinic, with the labels of its legal numbers in its country (printed in the PDF header)
async function getTenantData(tenantId) {
  const [rows] = await db.query(
    `SELECT t.*, c.tax_id_label, c.business_register_label
     FROM rv_tenant t LEFT JOIN rv_country c ON c.code = t.country_code WHERE t.id = ?`, [tenantId]);
  return rows[0] || { name: 'Clinic' };
}

// GET /api/v1/clinic/exports/invoices/:id/pdf
router.get('/invoices/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT i.*, p.display_name as party_name, p.phone_primary, p.email
     FROM rv_invoice i LEFT JOIN rv_party p ON i.party_id = p.id
     WHERE i.id = ? AND i.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Invoice not found' });

  const [lines] = await db.query('SELECT * FROM rv_invoice_line WHERE invoice_id = ?', [req.params.id]);
  const [payments] = await db.query('SELECT * FROM rv_payment WHERE invoice_id = ? ORDER BY payment_date', [req.params.id]);

  const invoiceData = { ...rows[0], lines, payments };
  const buffer = await generateInvoicePDF(invoiceData, tenant);

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="invoice-${invoiceData.invoice_number || req.params.id}.pdf"`,
    'Content-Length': buffer.length
  });
  res.send(buffer);
}));

// GET /api/v1/clinic/exports/prescriptions/:id/pdf
router.get('/prescriptions/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT rx.*, a.name as animal_name, a.animal_code, ${refName(req, 'sp')} as species_name,
            p.display_name as owner_name, CONCAT(u.first_name, ' ', u.last_name) as prescriber_name
     FROM rv_prescription rx
     LEFT JOIN rv_animal a ON rx.animal_id = a.id
     LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_party p ON rx.party_id = p.id
     LEFT JOIN rv_users u ON rx.prescriber_user_id = u.id
     WHERE rx.id = ? AND rx.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Prescription not found' });

  const [lines] = await db.query('SELECT * FROM rv_prescription_line WHERE prescription_id = ?', [req.params.id]);

  const prescriptionData = { ...rows[0], lines };
  const buffer = await generatePrescriptionPDF(prescriptionData, tenant);

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="prescription-${prescriptionData.prescription_number || req.params.id}.pdf"`,
    'Content-Length': buffer.length
  });
  res.send(buffer);
}));

// GET /api/v1/clinic/exports/vaccinations/:id/certificate
router.get('/vaccinations/:id/certificate', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT v.*, a.name as animal_name, a.animal_code, a.microchip_number,
            ${refName(req, 'sp')} as species_name, ${refName(req, 'b')} as breed_name,
            p.display_name as owner_name, CONCAT(u.first_name, ' ', u.last_name) as vet_name
     FROM rv_vaccination_event v
     LEFT JOIN rv_animal a ON v.animal_id = a.id
     LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_breed b ON a.breed_id = b.id
     LEFT JOIN rv_party p ON a.owner_party_id = p.id
     LEFT JOIN rv_users u ON v.administered_by = u.id
     WHERE v.id = ? AND v.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Vaccination not found' });

  const buffer = await generateVaccinationCertificatePDF(rows[0], tenant);

  res.set({
    'Content-Type': 'application/pdf',
    'Content-Disposition': `inline; filename="vaccination-certificate-${req.params.id}.pdf"`,
    'Content-Length': buffer.length
  });
  res.send(buffer);
}));

// ── Reports (French: the clinics' working language) ──

const frDate = (v) => (v ? new Date(v).toLocaleDateString('fr-FR') : '');
const frDateTime = (v) => (v ? new Date(v).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }) : '');
// Helvetica has no narrow no-break space: plain spaces as thousands separators
const frMoney = (v, currency) => {
  const d = currencyDecimals(currency);
  const n = new Intl.NumberFormat('fr-FR', { minimumFractionDigits: d, maximumFractionDigits: d }).format(Number(v) || 0);
  return `${n.replace(/\s/g, ' ')} ${currency || ''}`.trim();
};
const parseJson = (v) => {
  if (!v) return [];
  if (typeof v !== 'string') return v;
  try { return JSON.parse(v); } catch { return []; }
};
// A JSON list of codes or { name } objects, as one line
const list = (v) => [].concat(parseJson(v) || [])
  .map(x => (x && typeof x === 'object' ? (x.name || x.label || x.code || '') : x)).filter(Boolean).join(', ');

function sendPdf(res, buffer, filename) {
  res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `inline; filename="${filename}"`, 'Content-Length': buffer.length });
  res.send(buffer);
}

const animalFields = (r) => [
  ['Animal', [r.animal_name, r.animal_code && `(${r.animal_code})`].filter(Boolean).join(' ')],
  ['Espèce', r.species_name],
  ['Propriétaire', [r.owner_name, r.owner_phone].filter(Boolean).join(' · ')]
];

// GET /api/v1/clinic/exports/encounters/:id/pdf — consultation report
router.get('/encounters/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT e.*, a.name as animal_name, a.animal_code, ${refName(req, 'sp')} as species_name,
            p.display_name as owner_name, p.phone_primary as owner_phone,
            CONCAT(u.first_name, ' ', u.last_name) as vet_name
     FROM rv_encounter e
     LEFT JOIN rv_animal a ON e.animal_id = a.id LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_party p ON e.party_id = p.id LEFT JOIN rv_users u ON e.vet_user_id = u.id
     WHERE e.id = ? AND e.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Encounter not found' });
  const e = rows[0];
  const buffer = await generateReportPDF({
    title: 'COMPTE RENDU DE CONSULTATION',
    signature: true,
    sections: [
      { heading: 'Consultation', fields: [['Date', frDate(e.encounter_date)], ['Vétérinaire', e.vet_name], ['Motif', e.visit_reason], ...animalFields(e)] },
      { heading: 'Anamnèse', text: e.history_presenting_complaint },
      {
        heading: 'Examen clinique',
        fields: [
          ['Température', e.temperature_c != null ? `${e.temperature_c} °C` : null],
          ['Fréquence cardiaque', e.heart_rate_bpm != null ? `${e.heart_rate_bpm} bpm` : null],
          ['Fréquence respiratoire', e.resp_rate_bpm != null ? `${e.resp_rate_bpm} /min` : null],
          ['Poids', e.weight_kg != null ? `${e.weight_kg} kg` : null]
        ],
        text: e.clinical_findings
      },
      {
        heading: 'Diagnostic',
        fields: [['Hypothèses', e.diagnostic_hypotheses], ['Diagnostic principal', e.primary_diagnosis_code], ['Autres diagnostics', list(e.secondary_diagnosis_codes)]]
      },
      { heading: 'Actes et analyses', fields: [['Actes réalisés', list(e.procedures_performed)], ['Analyses demandées', list(e.lab_tests_requested)]] },
      { heading: 'Plan de traitement', text: e.clinical_plan },
      { heading: 'Consignes au propriétaire', text: e.owner_instructions, fields: [['Prochain contrôle', frDate(e.follow_up_date)]] },
      { heading: 'Signature', fields: [['Signée le', e.signed_at ? frDateTime(e.signed_at) : null]] }
    ]
  }, tenant);
  sendPdf(res, buffer, `consultation-${e.id}.pdf`);
}));

// GET /api/v1/clinic/exports/lab/:id/pdf — lab results
router.get('/lab/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT lr.*, a.name as animal_name, a.animal_code, ${refName(req, 'sp')} as species_name,
            p.display_name as owner_name, p.phone_primary as owner_phone,
            CONCAT(u.first_name, ' ', u.last_name) as requested_by_name
     FROM rv_lab_request lr
     LEFT JOIN rv_animal a ON lr.animal_id = a.id LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_party p ON a.owner_party_id = p.id LEFT JOIN rv_users u ON lr.requested_by = u.id
     WHERE lr.id = ? AND lr.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Request not found' });
  const r = rows[0];
  const [results] = await db.query('SELECT * FROM rv_lab_result WHERE request_id = ? AND tenant_id = ? ORDER BY id', [r.id, req.tenant.id]);
  const buffer = await generateReportPDF({
    title: "RÉSULTATS D'ANALYSES",
    signature: true,
    sections: [
      {
        heading: 'Demande',
        fields: [['Analyse', r.test_name], ['Type', r.test_type], ['Priorité', r.priority === 'urgent' ? 'Urgente' : 'Normale'],
          ['Demandée le', frDate(r.requested_at)], ['Demandée par', r.requested_by_name], ...animalFields(r)],
        text: r.notes
      },
      {
        heading: 'Résultats',
        empty: 'Aucun résultat enregistré.',
        table: {
          columns: [{ label: 'Paramètre', width: 150 }, { label: 'Résultat', width: 90, align: 'right' }, { label: 'Unité', width: 60 },
            { label: 'Valeurs normales', width: 110 }, { label: 'Interprétation', width: 100 }],
          rows: results.map(x => [x.parameter_name, x.result_value || '', x.unit || '', x.reference_range || '', x.is_abnormal ? 'ANORMAL' : 'Normal'])
        }
      }
    ]
  }, tenant);
  sendPdf(res, buffer, `analyses-${r.id}.pdf`);
}));

// GET /api/v1/clinic/exports/hospitalizations/:id/pdf — hospitalisation report
router.get('/hospitalizations/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT h.*, a.name as animal_name, a.animal_code, ${refName(req, 'sp')} as species_name,
            p.display_name as owner_name, p.phone_primary as owner_phone
     FROM rv_hospitalization h
     LEFT JOIN rv_animal a ON h.animal_id = a.id LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_party p ON a.owner_party_id = p.id
     WHERE h.id = ? AND h.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const h = rows[0];
  const statuses = { admitted: 'Hospitalisé', discharged: 'Sorti', transferred: 'Transféré', deceased: 'Décédé' };
  const notes = [].concat(parseJson(h.daily_notes) || []);
  const buffer = await generateReportPDF({
    title: "COMPTE RENDU D'HOSPITALISATION",
    signature: true,
    sections: [
      {
        heading: 'Séjour',
        fields: [...animalFields(h), ['Entrée', frDateTime(h.admission_date)], ['Sortie', frDateTime(h.discharge_date)],
          ['Statut', statuses[h.status] || h.status], ['Box', h.cage_number], ['Motif', h.reason]]
      },
      { heading: 'Soins', fields: [['Traitements', h.medications], ['Alimentation', h.diet_instructions]] },
      {
        heading: 'Notes quotidiennes',
        empty: 'Aucune note.',
        table: { columns: [{ label: 'Date', width: 110 }, { label: 'Observation', width: 400 }], rows: notes.map(n => [frDateTime(n.date), n.text || '']) }
      }
    ]
  }, tenant);
  sendPdf(res, buffer, `hospitalisation-${h.id}.pdf`);
}));

// GET /api/v1/clinic/exports/surgeries/:id/pdf — surgery report
router.get('/surgeries/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT s.*, a.name as animal_name, a.animal_code, ${refName(req, 'sp')} as species_name,
            p.display_name as owner_name, p.phone_primary as owner_phone,
            CONCAT(u.first_name, ' ', u.last_name) as surgeon_name, CONCAT(u2.first_name, ' ', u2.last_name) as assistant_name
     FROM rv_surgery s
     LEFT JOIN rv_animal a ON s.animal_id = a.id LEFT JOIN rv_species sp ON a.species_id = sp.id
     LEFT JOIN rv_party p ON a.owner_party_id = p.id
     LEFT JOIN rv_users u ON s.surgeon_id = u.id LEFT JOIN rv_users u2 ON s.assistant_id = u2.id
     WHERE s.id = ? AND s.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const s = rows[0];
  const statuses = { planned: 'Programmée', in_progress: 'En cours', completed: 'Terminée', cancelled: 'Annulée' };
  const buffer = await generateReportPDF({
    title: 'COMPTE RENDU OPÉRATOIRE',
    signature: true,
    sections: [
      {
        heading: 'Intervention',
        fields: [['Intervention', s.procedure_name], ['Statut', statuses[s.status] || s.status], ...animalFields(s),
          ['Date prévue', frDateTime(s.scheduled_date)], ['Début', frDateTime(s.start_time)], ['Fin', frDateTime(s.end_time)],
          ['Chirurgien', s.surgeon_name], ['Assistant', s.assistant_name], ['Anesthésie', s.anesthesia_type]]
      },
      { heading: 'Pré-opératoire', text: s.pre_op_notes },
      { heading: 'Post-opératoire', text: s.post_op_notes },
      { heading: 'Complications', text: s.complications }
    ]
  }, tenant);
  sendPdf(res, buffer, `chirurgie-${s.id}.pdf`);
}));

// GET /api/v1/clinic/exports/purchase-orders/:id/pdf — purchase order sent to the supplier
router.get('/purchase-orders/:id/pdf', asyncHandler(async (req, res) => {
  const tenant = await getTenantData(req.tenant.id);
  const [rows] = await db.query(
    `SELECT po.*, s.name as supplier_name, s.contact_person, s.phone as supplier_phone, s.email as supplier_email,
            s.address_line as supplier_address, s.city as supplier_city
     FROM rv_purchase_order po LEFT JOIN rv_supplier s ON po.supplier_id = s.id
     WHERE po.id = ? AND po.tenant_id = ?`, [req.params.id, req.tenant.id]);
  if (!rows.length) return res.status(404).json({ success: false, message: 'Not found' });
  const po = rows[0];
  const [lines] = await db.query(
    `SELECT pol.*, p.name as product_name, p.sku, p.unit FROM rv_purchase_order_line pol
     LEFT JOIN rv_product p ON pol.product_id = p.id WHERE pol.po_id = ?`, [po.id]);
  const currency = po.currency || tenant.default_currency || 'XAF';
  const total = lines.reduce((sum, l) => sum + Number(l.quantity_ordered || 0) * Number(l.unit_cost || 0), 0);
  const buffer = await generateReportPDF({
    title: 'BON DE COMMANDE',
    sections: [
      { heading: 'Commande', fields: [['N°', po.po_number], ['Date', frDate(po.order_date)], ['Livraison souhaitée', frDate(po.expected_delivery_date)]] },
      {
        heading: 'Fournisseur',
        fields: [['Nom', po.supplier_name], ['Contact', po.contact_person], ['Téléphone', po.supplier_phone], ['E-mail', po.supplier_email],
          ['Adresse', [po.supplier_address, po.supplier_city].filter(Boolean).join(', ')]]
      },
      {
        heading: 'Articles',
        table: {
          columns: [{ label: 'Réf.', width: 70 }, { label: 'Produit', width: 190 }, { label: 'Quantité', width: 70, align: 'right' },
            { label: 'Prix unitaire', width: 85, align: 'right' }, { label: 'Total', width: 95, align: 'right' }],
          rows: [
            ...lines.map(l => [l.sku || '', l.product_name || '', `${Number(l.quantity_ordered)} ${l.unit || ''}`.trim(),
              frMoney(l.unit_cost, currency), frMoney(Number(l.quantity_ordered) * Number(l.unit_cost || 0), currency)]),
            ['', 'TOTAL', '', '', frMoney(total, currency)]
          ]
        }
      },
      { heading: 'Notes', text: po.notes }
    ]
  }, tenant);
  sendPdf(res, buffer, `bon-de-commande-${po.po_number || po.id}.pdf`);
}));

module.exports = router;
