# RecallVET

Plateforme SaaS de gestion vétérinaire pour les cliniques, élevages et pharmacies en Afrique : dossiers patients, rendez-vous et rappels, vaccinations, hospitalisations, stock et ventes de pharmacie, facturation et paiement Mobile Money.

| Dossier | Rôle | Stack |
|---------|------|-------|
| `backend/` | API REST multi-établissements (`api.recallvet.com`) | Node.js, Express, MySQL 8 |
| `admin/` | Application de gestion (`app.recallvet.com`) | React 18, Vite, Bootstrap, Leaflet |
| `website/` | Site public (`www.recallvet.com`) | React 18, Vite |
| `mobile/` | Application mobile | Flutter |
| `docker/` | Configuration nginx et scripts serveur | |

## Démarrer en local

```bash
cp .env.example .env          # puis renseigner les valeurs
docker compose up -d --build  # db :3309, API :5010, admin :3011, site :3010
```

Sans Docker : `npm install && npm run migrate && npm run dev` dans `backend/`, puis `npm install && npm run dev` dans `admin/` ou `website/`.

## Tests

```bash
cd backend && npm test          # tests unitaires
cd backend && npm run test:db   # tests sur une vraie base MySQL (DB_NAME doit contenir "test")
cd admin && npm test            # tests de l'application de gestion
cd mobile && flutter test
```

La CI (`.github/workflows/`) exécute ces tests à chaque push. Le déploiement en production ne part qu'après leur succès.

## Déploiement

Un push sur `main` déploie automatiquement en production une fois les tests passés. Voir [DEPLOYMENT.md](DEPLOYMENT.md) pour la configuration du serveur, des secrets, des sauvegardes et la restauration.
