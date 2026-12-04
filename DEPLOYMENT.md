# RecallVET Deployment Guide

## Prerequisites

- **Server**: Ubuntu 22.04+ with Docker and Docker Compose installed
- **Domain**: DNS records pointing to the server for:
  - `recallvet.com` / `www.recallvet.com` (marketing website)
  - `app.recallvet.com` (admin dashboard)
  - `api.recallvet.com` (backend API)
- **GitHub**: Repository access with permission to configure secrets
- **SSL**: Managed automatically via Certbot (Let's Encrypt)

## GitHub Secrets Configuration

Navigate to **Settings > Secrets and variables > Actions** in the GitHub repository and add:

| Secret | Description |
|--------|-------------|
| `SERVER_HOST` | Production server IP address or hostname |
| `SERVER_USER` | SSH username (e.g., `ubuntu`) |
| `SERVER_SSH_KEY` | Private SSH key for server access (full PEM content) |

## CI/CD Pipeline

### Automatic Deployment

Pushing to the `main` branch triggers automatic deployment via `.github/workflows/deploy.yml`:

1. GitHub Actions connects to the server via SSH
2. Pulls the latest code from `main`
3. Rebuilds and restarts Docker containers

### Test Pipeline

Pull requests and pushes to `main`/`master` trigger `.github/workflows/test.yml`:

- **backend-tests**: Installs dependencies and runs backend test suite
- **admin-tests**: Installs dependencies and runs admin dashboard tests

## Manual Deployment

If you need to deploy manually on the server:

```bash
cd /home/ubuntu/recallvet
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
```

To check service status:

```bash
docker compose -f docker-compose.prod.yml ps
docker compose -f docker-compose.prod.yml logs -f backend
```

## Environment Variables

Copy the example file and fill in production values:

```bash
cp .env.example .env
nano .env
```

### Required Variables

| Variable | Description |
|----------|-------------|
| `DB_ROOT_PASSWORD` | MySQL root password |
| `DB_NAME` | Database name (default: `recallvet`) |
| `DB_USER` | Database user |
| `DB_PASSWORD` | Database user password |
| `JWT_SECRET` | JWT signing secret (min 32 chars). Generate with: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `JWT_REFRESH_SECRET` | JWT refresh token secret (min 32 chars) |
| `SMTP_HOST` | SMTP server hostname |
| `SMTP_PORT` | SMTP server port (typically 587) |
| `SMTP_USER` | SMTP authentication username |
| `SMTP_PASS` | SMTP authentication password |
| `SMTP_FROM` | Sender email address |

## Backups

Backups run inside Docker, there is no cron job to install:

- **`db-backup`** dumps the database and archives the uploads every day into `/home/ubuntu/recallvet/backups/` (`mysql/` and `uploads/`), keeping `BACKUP_KEEP_DAYS` days (default 30).
- **`backup-offsite`** copies that folder to remote storage with rclone every 6 hours and keeps `BACKUP_REMOTE_KEEP_DAYS` days there (default 60). It stays inactive until a remote named `offsite` is configured:

```bash
cd /home/ubuntu/recallvet
docker run --rm -it -v "$PWD/rclone:/config/rclone" rclone/rclone:1.68 config
docker compose -f docker-compose.prod.yml restart backup-offsite
docker logs recallvet-backup-offsite   # "[offsite] ... copy OK"
```

Check that backups are produced:

```bash
docker logs --tail 5 recallvet-db-backup   # "[backup] <date> OK"
ls -lh /home/ubuntu/recallvet/backups/mysql | tail -3
```

### Restore from Backup

```bash
cd /home/ubuntu/recallvet && set -a && . ./.env && set +a
gunzip -c backups/mysql/<file>.sql.gz | docker exec -i -e MYSQL_PWD="$DB_ROOT_PASSWORD" recallvet-db mysql -u root "$DB_NAME"
# Uploads
docker run --rm -v recallvet_uploads_data:/uploads -v "$PWD/backups/uploads:/b:ro" alpine tar -xzf /b/<file>.tar.gz -C /uploads
```

## Monitoring

`docker/scripts/monitor.sh` runs on the host every 5 minutes and e-mails `ALERT_EMAIL` (default `SMTP_FROM`)
through Postmark when something breaks, every 12 h while it stays broken, and once it recovers:

- `https://api.recallvet.com/api/health?deep=1` (API + database), `https://app.recallvet.com`, `https://www.recallvet.com`
- a database backup less than 26 h old in `backups/mysql`
- disk usage under 85%

```bash
# crontab -e
*/5 * * * * bash /home/ubuntu/recallvet/docker/scripts/monitor.sh >> /home/ubuntu/recallvet-monitor.log 2>&1
# Check the e-mail path
bash docker/scripts/monitor.sh --test
```

The backend also e-mails an alert when an SMS gateway reports low credit (MboaSMS: threshold set on the connector, default 100):
platform gateways alert `ALERT_EMAIL`, a clinic's own gateway alerts the clinic owner.

## SSL Certificate Renewal

SSL certificates are managed automatically by the Certbot container, which checks for renewal every 12 hours. To manually renew:

```bash
docker compose -f docker-compose.prod.yml exec certbot certbot renew
docker compose -f docker-compose.prod.yml restart nginx
```

## Troubleshooting

### View Logs

```bash
# All services
docker compose -f docker-compose.prod.yml logs -f

# Specific service
docker compose -f docker-compose.prod.yml logs -f backend

# Database
docker compose -f docker-compose.prod.yml logs -f db
```

### Restart a Service

```bash
docker compose -f docker-compose.prod.yml restart backend
```

### Full Rebuild

```bash
docker compose -f docker-compose.prod.yml down
docker compose -f docker-compose.prod.yml up -d --build
```
