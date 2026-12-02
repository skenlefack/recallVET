import { Link } from 'react-router-dom';
import SEO from '../../components/seo/SEO';

export default function Security() {
  return (
    <>
      <SEO
        title="Sécurité"
        description="Comment RecallVET protège vos données : chiffrement des échanges, isolation des établissements, contrôles d'accès et sauvegardes."
        url="/legal/securite"
      />

      <div className="page-header page-header--legal">
        <div className="container">
          <h1>Sécurité</h1>
          <p>Les mesures en place aujourd'hui pour protéger vos données</p>
        </div>
      </div>

      <div className="container">
        <div className="legal-page">
          <p>
            Vos données vétérinaires sont sensibles et essentielles à votre activité. Cette page décrit les mesures
            effectivement en place sur RecallVET. Nous la mettons à jour à chaque évolution.
          </p>

          <h2>1. Chiffrement</h2>
          <ul>
            <li><strong>En transit :</strong> toutes les communications passent en HTTPS (TLS 1.2 et 1.3) ; les connexions HTTP sont redirigées vers HTTPS</li>
            <li><strong>Mots de passe :</strong> jamais stockés en clair, hachés avec bcrypt et un sel unique par utilisateur</li>
            <li><strong>Clés de vos intégrations :</strong> les identifiants de vos agrégateurs de paiement et de SMS sont chiffrés en AES-256-GCM et ne sont jamais renvoyés à l'interface</li>
          </ul>

          <h2>2. En-têtes de sécurité</h2>
          <ul>
            <li><strong>HSTS :</strong> le navigateur n'utilise que des connexions sécurisées</li>
            <li><strong>X-Frame-Options :</strong> protection contre le clickjacking</li>
            <li><strong>X-Content-Type-Options :</strong> prévention du MIME sniffing</li>
            <li><strong>Referrer-Policy :</strong> limitation des informations transmises aux sites tiers</li>
          </ul>

          <h2>3. Isolation et contrôles d'accès</h2>
          <ul>
            <li><strong>Isolation des établissements :</strong> chaque clinique n'accède qu'à ses propres données ; cette isolation est vérifiée par des tests automatisés à chaque mise à jour</li>
            <li><strong>Rôles :</strong> permissions par rôle (propriétaire, administrateur, vétérinaire, assistant, réceptionniste, pharmacien)</li>
            <li><strong>Sessions :</strong> jetons d'accès valables 24 heures, renouvelés par un jeton de rafraîchissement</li>
            <li><strong>Journalisation :</strong> les actions sensibles sont enregistrées dans un journal d'audit</li>
            <li><strong>Limitation de débit :</strong> les requêtes excessives vers l'API sont bloquées</li>
          </ul>

          <h2>4. Sauvegardes et surveillance</h2>
          <ul>
            <li>Sauvegarde automatique quotidienne de la base de données et des fichiers joints</li>
            <li>Conservation des sauvegardes pendant 30 jours</li>
            <li>Vérification automatique de la disponibilité du service toutes les 15 minutes</li>
            <li>Chaque mise à jour est déployée uniquement après le succès des tests automatisés</li>
          </ul>

          <h2>5. Réponse aux incidents</h2>
          <p>
            En cas d'incident de sécurité affectant vos données, nous isolons les systèmes concernés, analysons la
            cause et vous informons dans les meilleurs délais, au plus tard 72 heures après en avoir pris
            connaissance, avec les mesures prises.
          </p>

          <h2>6. Signaler une vulnérabilité</h2>
          <p>
            Si vous découvrez une vulnérabilité, merci de nous la signaler de manière responsable à{' '}
            <a href="mailto:security@recallvet.com">security@recallvet.com</a>. Nous accusons réception et traitons
            le signalement en priorité.
          </p>

          <div style={{ marginTop: '3rem' }}>
            <Link to="/" className="btn-outline-brand">
              <i className="fas fa-arrow-left" />
              Retour à l'accueil
            </Link>
          </div>
        </div>
      </div>
    </>
  );
}
