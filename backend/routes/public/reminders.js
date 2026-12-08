const express = require('express');
const router = express.Router();
const asyncHandler = require('../../utils/asyncHandler');
const { getConfirmLink, confirmByLink } = require('../../services/reminderService');

/**
 * Confirmation links of e-mail reminders. The link only opens a page: mail scanners open links on their
 * own, so the confirmation itself needs a click on the page's button (POST).
 */

const escapeHtml = (str) => String(str ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

const TEXTS = {
  fr: {
    title: 'Confirmation',
    appointment: (r) => `Confirmez-vous le rendez-vous de ${r.animal_name || 'votre animal'} chez ${r.clinic_name} ?`,
    vaccination: (r) => `Souhaitez-vous que ${r.clinic_name} vous recontacte pour le vaccin de ${r.animal_name || 'votre animal'} ?`,
    button: { appointment: 'Je confirme le rendez-vous', vaccination: 'Oui, je souhaite prendre rendez-vous' },
    confirmed: (r) => `Merci, c'est noté. ${r.clinic_name} a été prévenue.`,
    already: 'Votre réponse a déjà été enregistrée. Merci !',
    expired: 'Ce lien a expiré. Merci de contacter directement la clinique.',
    invalid: 'Ce lien n\'est pas valide. Merci de contacter directement la clinique.'
  },
  en: {
    title: 'Confirmation',
    appointment: (r) => `Do you confirm ${r.animal_name || 'your pet'}'s appointment at ${r.clinic_name}?`,
    vaccination: (r) => `Would you like ${r.clinic_name} to contact you about ${r.animal_name || 'your pet'}'s vaccine?`,
    button: { appointment: 'I confirm the appointment', vaccination: 'Yes, I would like to book' },
    confirmed: (r) => `Thank you, ${r.clinic_name} has been informed.`,
    already: 'Your answer has already been recorded. Thank you!',
    expired: 'This link has expired. Please contact the clinic directly.',
    invalid: 'This link is not valid. Please contact the clinic directly.'
  }
};

function page(lang, body) {
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>RecallVET</title>
</head>
<body style="margin:0;background:#f3f4f6;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#111827;">
<div style="max-width:480px;margin:48px auto;padding:32px 24px;background:#ffffff;border-radius:12px;text-align:center;">
${body}
<p style="margin-top:32px;color:#9ca3af;font-size:12px;">RecallVET</p>
</div>
</body>
</html>`;
}

const message = (lang, text) => page(lang, `<p style="font-size:17px;line-height:1.5;">${escapeHtml(text)}</p>`);
const langOf = (reminder) => (reminder?.default_language === 'en' ? 'en' : 'fr');

router.get('/:id/confirm', asyncHandler(async (req, res) => {
  const reminder = await getConfirmLink(req.params.id, req.query.t);
  const lang = langOf(reminder);
  const t = TEXTS[lang];
  if (!reminder) return res.status(404).type('html').send(message(lang, t.invalid));
  if (reminder.status === 'confirmed') return res.type('html').send(message(lang, t.already));

  const type = reminder.reminder_type === 'appointment' ? 'appointment' : 'vaccination';
  res.type('html').send(page(lang, `
<h1 style="font-size:20px;margin:0 0 16px;">${escapeHtml(t.title)}</h1>
<p style="font-size:17px;line-height:1.5;">${escapeHtml(t[type](reminder))}</p>
<form method="post" action="">
<input type="hidden" name="t" value="${escapeHtml(req.query.t)}">
<button type="submit" style="margin-top:16px;padding:14px 28px;border:0;border-radius:8px;background:#0d9488;color:#ffffff;font-size:16px;font-weight:bold;cursor:pointer;">${escapeHtml(t.button[type])}</button>
</form>`));
}));

router.post('/:id/confirm', asyncHandler(async (req, res) => {
  const token = req.body?.t || req.query.t;
  const outcome = await confirmByLink(req.params.id, token);
  const reminder = outcome === 'invalid' ? null : await getConfirmLink(req.params.id, token);
  const lang = langOf(reminder);
  const t = TEXTS[lang];
  const text = outcome === 'confirmed' ? t.confirmed(reminder) : t[outcome];
  res.status(outcome === 'invalid' ? 404 : 200).type('html').send(message(lang, text));
}));

module.exports = router;
