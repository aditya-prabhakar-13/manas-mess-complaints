# Manas Hostel Portal (Mess Feedback + Canteen Ordering) — Production Deployment & Operations Guide

> Covers v1.0 (Mess Feedback) and v2.0 (Canteen Ordering). For a **fresh** deployment follow §3–§4. To **upgrade an existing v1.0 deployment**, follow §6.

## 1. System Architecture Overview

The **Manas Hostel Portal** (Mess Feedback + Canteen Ordering) is engineered for high performance, zero-cost serverless hosting, and resilience:
- **Frontend & Server Actions**: Next.js 15 (App Router, React 19, TypeScript) hosted on **Vercel Hobby Tier** (Zero Cost).
- **Database**: Serverless PostgreSQL hosted on **Neon Free Tier** (Zero Redis, Zero Paid Addons).
- **Design System**: Strict 1-bit pixel terminal aesthetic (`#000000`, `#ffffff`, `#767676`, `0px` border-radius, VT323 self-hosted font < 20 KB, critical payload < 50 KB).
- **Document Engine**: Pure JavaScript in-process generation using SheetJS (`xlsx`), PDFKit (`pdfkit`), and pure vector SVG (`qrcode`) with zero headless Chromium dependencies.
- **Timezone**: Strict `Asia/Kolkata` (IST) clock engine with midnight boundary calculations and query-time archival rollover.

---

## 2. Prerequisites

1. **GitHub Account**: Repository hosting the project codebase.
2. **Neon Account**: Free serverless Postgres account at [neon.tech](https://neon.tech).
3. **Vercel Account**: Free Hobby tier account at [vercel.com](https://vercel.com).
4. **Node.js**: v20 or higher installed locally.

---

## 3. Step-by-Step Setup Guide

### Step 1: Provision Neon Serverless Postgres

1. Sign in to [neon.tech](https://neon.tech) and create a new project:
   - **Project Name**: `manas-mess-complaints`
   - **Region**: `AWS / ap-southeast-1 (Singapore)` or closest to India.
   - **Database Name**: `neondb`
2. In the Neon Dashboard, copy the **Pooled connection string**.
   It looks like:
   ```text
   postgresql://[user]:[password]@ep-[id]-pooler.[region].aws.neon.tech/neondb?sslmode=require
   ```
3. Set this URL locally in `.env.local` to execute database migrations.

### Step 2: Run Drizzle Migrations

Apply the committed migrations to create all 14 tables:
- v1.0 (9): `students`, `complaints`, `smc_users`, `admins`, `gala_dates`, `login_attempts`, `submission_log`, `lockouts`, `audit_log`
- v2.0 canteen (5): `canteen_users`, `menu_items`, `canteen_settings`, `canteen_orders`, `canteen_order_items` (plus the `students.phone` column)

With `DATABASE_URL` in `.env.local` pointing at the production database, run from your own machine:

```bash
npm run db:migrate
```

`npm run db:migrate` (`drizzle-kit migrate`) applies every pending migration in `drizzle/` in journal order (`drizzle/meta/_journal.json`) and records it, so re-running it is safe:

| Migration | Adds |
|---|---|
| `0000_lazy_blob` | v1.0 base schema (9 tables) |
| `0001_petite_nightshade` | Canteen tables + `students.phone` |
| `0002_pretty_pride` | `menu_items.half_price` (optional half-portion price) |
| `0003_faulty_makkari` | `canteen_order_items.portion` (`half` / `full`, default `full`) |

Migrations are run manually by an operator; the Vercel build does **not** run them.

> `npm run db:generate` is a **developer** command: it writes a new migration SQL file after someone edits `src/db/schema.ts`, and that file is reviewed and committed. It is **never** part of a deploy.

> ⚠ **Never run `npm run db:seed` against production.** The seed (`src/db/seed.ts`) inserts sample students, an SMC account with a known hard-coded password, and a sample canteen staff account whose password is a known development default (or `CANTEEN_SEED_PASSWORD` if set). It is for local development databases only. Production accounts are created through the admin panel (§4).

### Step 3: Configure Environment Variables

Generate a strong 256-bit cryptographic secret for JWT session signing:
```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

Prepare the following production environment variables:

| Variable | Description | Example / Format |
|---|---|---|
| `DATABASE_URL` | Neon Postgres pooled connection string | `postgresql://user:pass@ep-xxx-pooler...neon.tech/neondb?sslmode=require` |
| `JWT_SECRET` | 64-char hex string for Jose JWT signing | `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855` |
| `SUPER_ADMIN_USERNAME` | Super Admin initial login username | `admin` |
| `SUPER_ADMIN_PASSWORD` | Super Admin initial login password (min 8 chars) | `SuperSecretPassword2026!` |
| `NEXT_PUBLIC_APP_URL` | Canonical production URL (for QR code encoding) | `https://manas-mess.vercel.app` |
| `NEXT_PUBLIC_SITE_URL` | Canonical production URL | `https://manas-mess.vercel.app` |
| `NODE_ENV` | Environment mode | `production` |

These are the **7** production variables. v2.0 adds no new production variable. `CANTEEN_SEED_PASSWORD` (listed in `.env.example`) is **dev-only**: it is read only by `npm run db:seed` and is **not** a Vercel variable — never set it in production.

### Step 4: Deploy to Vercel

1. In the [Vercel Dashboard](https://vercel.com), click **Add New** → **Project**.
2. Select your GitHub repository (`Manas/SMC_Complaint`).
3. In **Build and Output Settings**:
   - **Framework Preset**: Next.js
   - **Build Command**: `npm run build`
   - **Install Command**: `npm install`
4. In **Environment Variables**, add the 7 keys listed above.
5. Click **Deploy**.
   Vercel will compile the application, trace dependencies, and deploy to their global Edge network.

---

## 4. Post-Deployment Administration & Onboarding

### 1. Super Admin Bootstrap
- Navigate to `https://your-domain.vercel.app/admin/login`.
- Enter the `SUPER_ADMIN_USERNAME` and `SUPER_ADMIN_PASSWORD` configured in your environment variables.
- On first login, the application automatically bootstraps the super admin record in Postgres, hashes the password via bcrypt, logs the action to `audit_log`, and issues a signed session cookie.

### 2. Bulk Upload Student Resident Roster
- Go to `/admin/roster`.
- Upload the hostel resident list as `.csv` or `.xlsx` (Columns: `Roll Number`, `Name`, `Block` [A-D], `Room Number`, `Course`, `Year of Joining`).
- Review the preview table and delta calculation (`toInsert`, `toUpdate`, `toDeactivate`).
- Click **COMMIT ROSTER CHANGES** to atomize upserts into Postgres.

### 3. Provision SMC Accounts
- Go to `/admin/smc`.
- Click **+ NEW SMC ACCOUNT**.
- Enter the student's Roll Number.
- The system generates a secure 10-character plaintext password displayed in a one-time copy modal.
- Store or deliver the password to the SMC representative.

### 4. Schedule Gala Dinners
- Go to `/admin/gala`.
- Add dates for upcoming hostel festivals or feasts (`YYYY-MM-DD`).
- On these dates, the portal automatically activates the special Gala Dinner meal slot, substituting it for Dinner in the UI and server validation.

### 5. Generate Printable Table Standees
- Go to `/admin/qr`.
- (Optional) Enter a table number (e.g. `12`) or leave blank for a generic standee.
- Click **PRINT QR STANDEE**.
- The page renders a high-contrast 1-bit A4 card with centered SVG vector QR code. Print and place on dining tables.

### 6. Canteen Ordering (v2.0)
- Create canteen staff accounts, add the menu and toggle the canteen Open at `/admin/canteen`. The full steps are in §6.5 below.

---

## 5. Operations & Maintenance

### Complaint Archival Rollover
- **Zero Cron Overhead**: Archival is evaluated dynamically at query time (`getActiveFeedCutoffDate`).
- Complaints from month $M$ stay in the active feed (`/smc/complaints`) until the end of the 7th day of month $M+1$ (23:59:59 IST).
- On the 8th day at 00:00 IST, complaints automatically transfer into `/smc/archive` under their corresponding Month-Year category.

### Backups and Regulatory Compliance
- At any time, administrators can navigate to `/admin/export` and download complete, unpaginated system backups in `.xlsx` and `.pdf` formats:
  - Complete Complaints Archive
  - Hostel Student Roster
  - Administrative Audit Trail
  - Security & Authentication Logs

### Moderation & Lockouts
- Abusive or invalid complaints can be soft-deleted with mandatory justification at `/admin/complaints`.
- Students or IPs locked out due to failed attempts can be inspected and cleared instantly at `/admin/logs`.

---

## 6. Upgrading an existing v1.0 deployment to v2.0 (Canteen Ordering)

v2.0 adds canteen ordering next to the existing mess feedback module. Every v2.0 schema change is **additive** (new tables, plus new columns that are nullable or have a default); no v1.0 data is changed.

### 6.1 Back up first
- Create a **Neon branch** of the production database (Neon Dashboard → Branches → Create branch) as a point-in-time copy, and/or
- Download full backups from `/admin/export` (complaints, roster, audit trail, security logs).

### 6.2 Apply the migrations
1. On your own machine, set `DATABASE_URL` in `.env.local` to the **production** pooled connection string (never commit it).
2. Run:
   ```bash
   npm run db:migrate
   ```
   It applies the pending migrations in journal order and records each one:
   - `0001_petite_nightshade` — creates `canteen_users`, `menu_items`, `canteen_settings`, `canteen_orders` and `canteen_order_items` (with their indexes and foreign keys) and adds the nullable `students.phone`.
   - `0002_pretty_pride` — adds the nullable `menu_items.half_price`.
   - `0003_faulty_makkari` — adds `canteen_order_items.portion` (default `full`).

   All three are additive. Migrations that are already recorded (including `0000_lazy_blob`) are skipped, so re-running `npm run db:migrate` is safe.
3. Do **not** run `npm run db:generate` (developer-only), and **never run `npm run db:seed` against production**.
4. Point `.env.local` back at your development database.

### 6.3 Deploy
- Deploy the v2.0 build on Vercel (push to the production branch or redeploy). No new environment variable is required, and `CANTEEN_SEED_PASSWORD` must **not** be added to Vercel.

### 6.4 Verify v1.0 still works (smoke test)
1. Boarder login with a roster roll number → the home **chooser** at `/` (Mess Feedback / Canteen Ordering).
2. Choose Mess Feedback → submit a complaint at `/feedback`.
3. SMC login → the complaint appears in the `/smc/complaints` feed.
4. Admin login → the `/admin` dashboard loads.

### 6.5 Onboard the canteen
1. **Staff accounts**: an admin creates each account at `/admin/canteen` (a username plus a generated password that is shown **once**; copy it and hand it over). Passwords can be reset and accounts deactivated there. There is no self-registration.
2. **Menu**: add items at `/admin/canteen` (admins) or `/canteen/menu` (staff): name, category, full price and an optional half price (it must be less than the full price). Items can be marked out of stock or hidden.
3. **Open the canteen**: the canteen stays **Closed until** someone toggles it Open (on `/canteen/desk` or `/admin/canteen`). A missing `canteen_settings` row counts as Closed. While Closed, students can browse the menu at `/canteen` but cannot order.

### 6.6 Using the desk
- Staff log in at `/canteen/login` and work from `/canteen/desk`; past orders are at `/canteen/history` and the menu at `/canteen/menu`.
- The desk refreshes about every **15 seconds** while the tab is visible and highlights new orders.
- Click **ENABLE SOUND** to hear the new-order beep. Browsers block audio until a click, so click it **again after every full page reload**.
- Orders are **Pay on Delivery** only. There is no SMS or notification; staff verify an order by tapping **CALL CUSTOMER** before accepting it.
- The queue shows the oldest **200** open orders; if more are waiting, the desk shows a notice. Work through the queue to see the rest.
- Order flow: Placed → Accepted → Delivered. Staff can Reject with a reason; students can Cancel only while the order is Placed.

### 6.7 Security, concurrency and known limits
- **Role-checked sessions**: every session getter now verifies the role inside the signed token. Existing sessions keep working and **no one needs to log in again**; a cookie carrying another role's token (for example a boarder token placed in the admin cookie) is rejected.
- **Order placement race**: open/closed, in-stock and not-hidden are re-checked inside the same insert statement that creates the order, so an order cannot slip in after the canteen closes or an item goes out of stock or is hidden. A price edit at the same instant is accepted; the confirmed price is snapshotted on the order.
- **Known limits**:
  - A deactivated **admin**'s unexpired 24 h session keeps working until it expires (unchanged since v1.0).
  - Order numbers are the database id (`#id`); there is no separate order-number sequence.
  - There are no automatic anti-abuse limits on orders (by design); the canteen's verification call is the control.

### 6.8 Rollback
- The migrations are additive, so rolling back means redeploying the previous (v1.0) build on Vercel. The v1.0 code leaves the new tables and columns unused.
- **Do not drop** the canteen tables or columns; leave them in place for the next upgrade. If data itself must be restored, use the Neon branch from §6.1.
