/**
 * French wording of the server's messages. Routes answer in English; this layer translates
 * `message` (and validation `errors[].message`) for clients that ask for French
 * (Accept-Language: fr — the web admin in French and the mobile app), so users never read
 * "Not found" or "Validation failed.". Unknown messages are left as they are.
 */

const FR = {
  'A completed or signed encounter cannot be deleted.': 'Une consultation terminée ou signée ne peut pas être supprimée.',
  'A record with this value already exists.': 'Un enregistrement avec cette valeur existe déjà.',
  'A service with this code already exists.': 'Une prestation avec ce code existe déjà.',
  'A signed encounter can no longer be modified.': 'Une consultation signée ne peut plus être modifiée.',
  'Access denied': 'Accès refusé',
  'Access denied.': 'Accès refusé.',
  'Access denied. No token provided.': 'Accès refusé : vous n\'êtes pas connecté.',
  'Account created successfully.': 'Compte créé.',
  'Account is not active.': 'Ce compte n\'est pas actif.',
  'Account temporarily locked. Try again later.': 'Compte temporairement bloqué. Réessayez plus tard.',
  'An account with this email already exists.': 'Un compte existe déjà avec cette adresse e-mail.',
  'An invitation has already been sent to this email.': 'Une invitation a déjà été envoyée à cette adresse.',
  'Animal archived': 'Animal archivé',
  'Animal not found': 'Animal introuvable',
  'Animal restored': 'Animal restauré',
  'Animal updated': 'Animal mis à jour',
  'Appointment not found': 'Rendez-vous introuvable',
  'Attachment deleted.': 'Pièce jointe supprimée.',
  'Attachment not found.': 'Pièce jointe introuvable.',
  'Avatar uploaded.': 'Photo de profil enregistrée.',
  'CSV file is empty or has no data rows.': 'Le fichier CSV est vide.',
  'CSV file is required.': 'Un fichier CSV est requis.',
  'Cancelled': 'Annulé',
  'Cannot cancel': 'Annulation impossible',
  'Cannot cancel (already received or cancelled)': 'Annulation impossible : la commande est déjà reçue ou annulée.',
  'Cannot change the owner role.': 'Le rôle du propriétaire ne peut pas être changé.',
  'Cannot check in': 'Impossible d\'enregistrer l\'arrivée',
  'Cannot delete global data or not found': 'Les données communes à toutes les cliniques ne peuvent pas être supprimées.',
  'Cannot edit global reference data': 'Les données communes à toutes les cliniques ne peuvent pas être modifiées.',
  'Cannot remove the owner from the team.': 'Le propriétaire ne peut pas être retiré de l\'équipe.',
  'Cannot sign': 'Signature impossible',
  'Cannot submit': 'Envoi impossible',
  'Cannot void': 'Annulation impossible',
  'Checked in': 'Arrivée enregistrée',
  'Country not found.': 'Pays introuvable.',
  'Country updated.': 'Pays mis à jour.',
  'Current password is incorrect.': 'Le mot de passe actuel est incorrect.',
  'Deactivated': 'Désactivé',
  'Deleted': 'Supprimé',
  'Demo request submitted successfully.': 'Demande de démonstration envoyée.',
  'Demo request updated.': 'Demande de démonstration mise à jour.',
  'Device registered for push notifications.': 'Appareil enregistré pour les notifications.',
  'Device unregistered.': 'Appareil retiré.',
  'Email does not match the invitation.': 'L\'adresse e-mail ne correspond pas à l\'invitation.',
  'Encounter not found': 'Consultation introuvable',
  'Escalated': 'Signalé',
  'Feature verification error': 'Erreur de vérification de l\'abonnement',
  'File not found on disk.': 'Fichier introuvable.',
  'File too large. Maximum size is 2MB.': 'Fichier trop volumineux (2 Mo maximum).',
  'File too large. Maximum size is 5MB.': 'Fichier trop volumineux (5 Mo maximum).',
  'File type not allowed. Accepted: PDF, JPEG, PNG, WebP, CSV, Word, Excel.': 'Type de fichier refusé. Acceptés : PDF, JPEG, PNG, WebP, CSV, Word, Excel.',
  'File uploaded.': 'Fichier envoyé.',
  'Forbidden': 'Accès refusé',
  'Head count updated': 'Effectif mis à jour',
  'Herd not found': 'Lot introuvable',
  'If an account exists, a reset link has been sent.': 'Si un compte existe avec cette adresse, un lien de réinitialisation a été envoyé.',
  'Insufficient stock': 'Stock insuffisant',
  'Internal server error.': 'Erreur du serveur. Réessayez dans un instant.',
  'Invalid credentials.': 'E-mail ou mot de passe incorrect.',
  'Invalid or expired invitation.': 'Invitation invalide ou expirée.',
  'Invalid or expired refresh token.': 'Session expirée, reconnectez-vous.',
  'Invalid or expired reset token.': 'Lien de réinitialisation invalide ou expiré.',
  'Invalid or expired token.': 'Session expirée, reconnectez-vous.',
  'Invalid sign IDs': 'Signes cliniques invalides',
  'Invalid sign_ids': 'Signes cliniques invalides',
  'Invalid token.': 'Session invalide, reconnectez-vous.',
  'Invitation accepted successfully. You can now log in.': 'Invitation acceptée. Vous pouvez maintenant vous connecter.',
  'Invitation cancelled.': 'Invitation annulée.',
  'Invitation not found or already processed.': 'Invitation introuvable ou déjà traitée.',
  'Invitation sent successfully.': 'Invitation envoyée.',
  'Invoice not found': 'Facture introuvable',
  'Invoice not found.': 'Facture introuvable.',
  'Lines cannot be changed after dispensing has started.': 'Les lignes ne peuvent plus être modifiées une fois la délivrance commencée.',
  'Location not found.': 'Emplacement introuvable.',
  'Location updated.': 'Emplacement mis à jour.',
  'Logged out successfully.': 'Déconnexion réussie.',
  'Logo uploaded.': 'Logo enregistré.',
  'Marked as no-show': 'Marqué absent',
  'Message sent successfully.': 'Message envoyé.',
  'No active RecallVET tenant associated with your account.': 'Aucune clinique active n\'est associée à votre compte.',
  'No active subscription found.': 'Aucun abonnement actif.',
  'No fields': 'Aucune modification à enregistrer',
  'No fields to update': 'Aucune modification à enregistrer',
  'No fields to update.': 'Aucune modification à enregistrer.',
  'No file uploaded.': 'Aucun fichier reçu.',
  'No subscription found. Please subscribe to continue.': 'Aucun abonnement. Abonnez-vous pour continuer.',
  'Not found': 'Introuvable',
  'Notification not found or already read': 'Notification introuvable ou déjà lue',
  'Only draft invoices can have their lines modified.': 'Seules les factures en brouillon peuvent être modifiées.',
  'Only draft purchase orders can be edited': 'Seules les commandes en brouillon peuvent être modifiées',
  'Only owner or admin can manage sites.': 'Seuls le propriétaire et les administrateurs gèrent les sites.',
  'Only owner or admin can manage structures.': 'Seuls le propriétaire et les administrateurs gèrent les structures.',
  'Only owner or admin can update tenant settings.': 'Seuls le propriétaire et les administrateurs modifient les paramètres.',
  'Only owner or admin can upload the logo.': 'Seuls le propriétaire et les administrateurs changent le logo.',
  'Only the owner or an administrator can cancel or refund an invoice.': 'Seuls le propriétaire et les administrateurs peuvent annuler ou rembourser une facture.',
  'Party archived': 'Client archivé',
  'Party not found': 'Client introuvable',
  'Party updated': 'Client mis à jour',
  'Password reset successfully.': 'Mot de passe réinitialisé.',
  'Password updated.': 'Mot de passe mis à jour.',
  'Payment recorded': 'Paiement enregistré',
  'Plan limit verification error': 'Erreur de vérification des limites de l\'abonnement',
  'Preferences updated.': 'Préférences mises à jour.',
  'Prescription not found': 'Ordonnance introuvable',
  'Profile updated.': 'Profil mis à jour.',
  'Request not found': 'Demande introuvable',
  'Resolved': 'Résolu',
  'Role permissions updated.': 'Droits des rôles mis à jour.',
  'Role updated successfully.': 'Rôle mis à jour.',
  'Route not found.': 'Adresse introuvable.',
  'Sale voided': 'Vente annulée',
  'Search query must be at least 2 characters.': 'Saisissez au moins 2 caractères.',
  'Signed': 'Signé',
  'Signs updated': 'Signes cliniques mis à jour',
  'Site not found.': 'Site introuvable.',
  'Site updated.': 'Site mis à jour.',
  'Structure not found.': 'Structure introuvable.',
  'Structure updated.': 'Structure mise à jour.',
  'Submitted': 'Envoyé',
  'Subscribed successfully.': 'Abonnement enregistré.',
  'Subscription verification error': 'Erreur de vérification de l\'abonnement',
  'Subscription will be cancelled at end of billing period.': 'L\'abonnement prendra fin à la fin de la période en cours.',
  'Tenant authentication error': 'Erreur d\'identification de la clinique',
  'Tenant not found.': 'Clinique introuvable.',
  'Tenant settings updated.': 'Paramètres de la clinique mis à jour.',
  'This record is used by other records and cannot be deleted. Deactivate it instead.':
    'Cet élément est utilisé ailleurs et ne peut pas être supprimé. Désactivez-le plutôt.',
  'This user is already a member of your team.': 'Cette personne fait déjà partie de votre équipe.',
  'This vaccination has no due date.': 'Cette vaccination n\'a pas de date de rappel.',
  'Token expired.': 'Session expirée, reconnectez-vous.',
  'Too many auth attempts, please try again later.': 'Trop de tentatives de connexion. Réessayez plus tard.',
  'Too many requests, please try again later.': 'Trop de requêtes. Réessayez dans un instant.',
  'Unknown country.': 'Pays inconnu.',
  'Unsubscribed successfully.': 'Désabonnement enregistré.',
  'Updated': 'Mis à jour',
  'Use POST /encounters/:id/sign to sign an encounter.': 'Utilisez le bouton « Signer » pour signer la consultation.',
  'User not found in this team.': 'Cette personne ne fait pas partie de l\'équipe.',
  'User not found or inactive.': 'Utilisateur introuvable ou inactif.',
  'User not found.': 'Utilisateur introuvable.',
  'User removed from team.': 'Personne retirée de l\'équipe.',
  'Vaccination not found': 'Vaccination introuvable',
  'Validation failed.': 'Certains champs sont invalides.',
  'Visit closed': 'Visite clôturée',
  'Visit is already closed': 'La visite est déjà clôturée',
  'Visit not found': 'Visite introuvable',
  'Voided': 'Annulé',
  'X-Tenant-Id header required.': 'Aucune clinique sélectionnée.',
  'You cannot change your own role.': 'Vous ne pouvez pas changer votre propre rôle.',
  'You cannot remove yourself from the team.': 'Vous ne pouvez pas vous retirer vous-même de l\'équipe.',
  'You do not have permission to perform this action.': 'Votre rôle ne permet pas cette action.',
  'You do not have the required RecallVET role.': 'Votre rôle ne permet pas cette action.',
  'Your subscription has expired. Please renew to continue.': 'Votre abonnement a expiré. Renouvelez-le pour continuer.',
  'Your trial has expired. Please subscribe to continue.': 'Votre période d\'essai est terminée. Abonnez-vous pour continuer.',
  'Invalid value': 'Valeur invalide',
  'display_name is required': 'Le nom est obligatoire',
  'name is required': 'Le nom est obligatoire',
  'name_fr is required': 'Le nom (français) est obligatoire',
  'code is required': 'Le code est obligatoire',
  'species_id is required': 'L\'espèce est obligatoire',
  'results array is required': 'Saisissez au moins un résultat',
  'parameter_name is required': 'Le paramètre est obligatoire',
  'grid is required': 'La grille est obligatoire',
};

// Messages built with a value
const FR_PATTERNS = [
  [/^Cannot record a payment on a (\w+) invoice\.$/, 'Impossible d\'enregistrer un paiement sur cette facture.'],
  [/^Role not editable: (.+)$/, 'Ce rôle ne peut pas être modifié : $1'],
  [/^Permission not editable: (.+)$/, 'Ce droit ne peut pas être modifié : $1'],
  [/^Unknown owner_code: (.+)$/, 'Code propriétaire inconnu : $1'],
  [/^Unknown species_code: (.+)$/, 'Code espèce inconnu : $1'],
  [/^(\w+) is required$/, 'Le champ $1 est obligatoire'],
];

function toFrench(message) {
  if (typeof message !== 'string') return message;
  if (FR[message]) return FR[message];
  for (const [re, fr] of FR_PATTERNS) if (re.test(message)) return message.replace(re, fr);
  return message;
}

/** Whether the client explicitly asked for French. */
const wantsFrench = (req) => /^fr\b/i.test(String(req.headers['accept-language'] || ''));

/** Express middleware: translates the `message` of JSON answers for French clients. */
function localizeMessages(req, res, next) {
  if (!wantsFrench(req)) return next();
  const json = res.json.bind(res);
  res.json = (body) => {
    if (body && typeof body === 'object' && !Array.isArray(body)) {
      if (typeof body.message === 'string') body = { ...body, message: toFrench(body.message) };
      if (Array.isArray(body.errors)) {
        body.errors = body.errors.map(e => (e && typeof e.message === 'string' ? { ...e, message: toFrench(e.message) } : e));
      }
    }
    return json(body);
  };
  next();
}

module.exports = { toFrench, localizeMessages };
