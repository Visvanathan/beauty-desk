# Deployment

How to put the academy online and keep it running. For a real academy use a **VPS** (section 1): uploaded photos, documents, certificates and local videos stay on its disk. **Vercel** (section 2) suits the public demo, where losing uploads on each deploy doesn't matter.

The app runs **no background tasks**: there is no worker, queue or Redis, and nothing to add to cron for the app itself (see [ARCHITECTURE.md § 11](ARCHITECTURE.md#11-background-jobs)). The only scheduled job worth having on a server is the database backup in section 4.

## 1. VPS (Ubuntu 24.04, Node 22, PostgreSQL 17, nginx, PM2)

A 2 vCPU / 4 GB server is plenty for one academy. Commands are run as a normal user with `sudo`.

### 1.1 Server software

```bash
sudo apt update && sudo apt upgrade -y
# Node.js 22
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt install -y nodejs nginx git
# PostgreSQL 17 (the PGDG repository)
sudo apt install -y postgresql-common && sudo /usr/share/postgresql-common/pgdg/apt.postgresql.org.sh -y
sudo apt install -y postgresql-17
sudo npm install -g pm2
# Let's Encrypt
sudo apt install -y certbot python3-certbot-nginx
```

### 1.2 Database

```bash
sudo -u postgres psql -c "CREATE USER beautydesk WITH PASSWORD 'a-long-random-password';"
sudo -u postgres psql -c "CREATE DATABASE beautydesk OWNER beautydesk;"
```

### 1.3 The app

```bash
sudo mkdir -p /var/www/academy && sudo chown $USER /var/www/academy
git clone <repository-url> /var/www/academy
cd /var/www/academy
cp .env.example .env
```

Fill in `.env` (every variable is explained in [.env.example](../.env.example)). At least:

| Variable | Value |
|---|---|
| `APP_URL` | `https://academy.example.com` (the public address, no trailing slash) |
| `DATABASE_URL` | `postgresql://beautydesk:<password>@localhost:5432/beautydesk?schema=public` |
| `AUTH_SECRET` | `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | The first Owner, used once by the seed |
| `MAIL_*` | Your SMTP account, for receipts and sign-in mail |
| `TRUSTED_PROXY_HOPS` | `1` (nginx in front) |
| `DEMO_MODE`, `ALLOW_DEMO` | **blank** |

Optional: WhatsApp, MSG91, Razorpay, Bunny Stream (each section of `.env.example` says what it turns on). Leave `UPLOAD_DIR` blank to keep files in `storage/uploads`.

```bash
npm ci
npm run db:deploy        # create the tables
npm run db:seed          # roles, the first Owner, one branch (no demo data)
npm run build
pm2 start ecosystem.config.cjs
pm2 save && pm2 startup  # run the command it prints, so the app starts after a reboot
```

The app now listens on `127.0.0.1:3000`, reachable only through nginx.

### 1.4 nginx and HTTPS

HTTPS is required: session cookies are `Secure`. Create `/etc/nginx/sites-available/academy`:

```nginx
server {
    listen 80;
    server_name academy.example.com;

    # assignment videos, documents and chunked video uploads
    client_max_body_size 50m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        proxy_set_header X-Forwarded-Host $host;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection "upgrade";
        proxy_read_timeout 120s;
    }
}
```

```bash
sudo ln -s /etc/nginx/sites-available/academy /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d academy.example.com   # adds HTTPS and renews by itself
```

Sign in at `https://academy.example.com/admin` with `ADMIN_EMAIL` / `ADMIN_PASSWORD`, change the password in Profile, then fill in Settings (academy, branches, fees, GST).

### 1.5 Releasing an update

```bash
cd /var/www/academy
git pull
npm ci
npm run db:deploy        # new migrations, if any
npm run build
pm2 reload beautydesk-web
```

Check it with `pm2 logs beautydesk-web --lines 50`. Take a database backup (section 4) before a release that brings new migrations: some migrations remove tables or columns, so going back means restoring that backup, then `git checkout <previous-commit>` and the steps above.

## 2. Vercel (public demo)

`vercel.json` runs `npm run build:deploy`, so each deploy applies the migrations first.

1. Import the repository in Vercel and add a Postgres database (Neon) from the Storage tab. Its variables (`DATABASE_URL`, `DATABASE_URL_UNPOOLED`, `POSTGRES_*`) are found by themselves.
2. Set `APP_URL`, `AUTH_SECRET` and, for the demo, `DEMO_MODE=true`, `ALLOW_DEMO=true`, `DEMO_ADMIN_EMAIL`, `DEMO_ADMIN_PASSWORD`.
3. Deploy, then seed once from your computer against the Vercel database: `DATABASE_URL=<the unpooled URL> npm run db:seed:demo`.

Limits on Vercel: uploaded files are lost on each deploy (the disk is not kept), `VIDEO_PROVIDER=local` doesn't work (use Bunny Stream), and rate-limit counters need `UPSTASH_REDIS_REST_URL` / `_TOKEN` because each request may run in a different instance.

## 3. Webhooks and connected apps

Set these once the site is on its public address:

| What | Where | Value |
|---|---|---|
| Razorpay | Dashboard → Webhooks | `{APP_URL}/api/webhooks/razorpay`, events `payment_link.paid`, `.cancelled`, `.expired`; the secret goes in `RAZORPAY_WEBHOOK_SECRET` |
| Bunny Stream | Library → Webhook | `{APP_URL}/api/webhooks/video?secret=<VIDEO_WEBHOOK_SECRET>` |
| AI assistant | Claude or ChatGPT → add a connector | `{APP_URL}/mcp/academy` (only roles with "AI assistant"; see Settings → AI assistant) |
| Staff app | Admin → Profile → Staff app | Shows a pairing code; the app talks to `{APP_URL}/api/app` |

## 4. Backups

Keep two things: the **database** and the **uploaded files** (`storage/`, or `UPLOAD_DIR`). Private files (ID proofs, bills, documents) are under `storage/uploads/private`.

A nightly backup in the server's crontab (`crontab -e`). This is the server's own job, not part of the app:

```cron
30 2 * * * pg_dump -Fc "postgresql://beautydesk:<password>@localhost:5432/beautydesk" > /var/backups/academy/db-$(date +\%a).dump && tar -czf /var/backups/academy/files-$(date +\%a).tar.gz -C /var/www/academy storage
```

That keeps the last seven days (one file per weekday). Copy `/var/backups/academy` off the server too (your VPS provider's backup, or `rclone` to cloud storage). To restore: `pg_restore --clean -d <DATABASE_URL> db-Mon.dump` and unpack the files archive into the app folder.

On Vercel / Neon, Neon keeps point-in-time restore for the database.

## 5. Checks before going live

- `DEMO_MODE` and `ALLOW_DEMO` are blank, and the demo seed was **not** run.
- `https://` works and `http://` redirects to it (certbot sets this up).
- A test payment link is paid and the webhook marks it paid (Razorpay test keys first, then live keys).
- A receipt arrives by email (and WhatsApp, if set up).
- The first backup file exists and has been restored once on another machine.

## 6. Tests

`npm test` runs the unit tests. `npm run test:e2e` runs the browser tests (Playwright): staff and client sign-in, admission to receipt, online purchase to the first lesson, the attendance register, and a website booking to a paid bill. They use **their own database**, `E2E_DATABASE_URL`, or `DATABASE_URL` with the name changed to `beautydesk_e2e` (create it once: `createdb beautydesk_e2e`). Each run empties it, migrates, seeds the demo academy, builds into `.next-e2e` and starts on port 3100. They refuse to run on a database whose name lacks "e2e" or "test". Run `npx playwright install chromium` once first.

GitHub Actions ([.github/workflows/ci.yml](../.github/workflows/ci.yml)) runs the type check, lint and unit tests on every push, then the browser tests against a PostgreSQL service. A failed run uploads the Playwright report.
