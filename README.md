# WebWatch — Website & API Monitoring System

WebWatch is a full-stack Website and API Monitoring platform built with **React + Vite**, **NestJS (TypeScript)**, **PostgreSQL**, and **TypeORM**. It automatically checks registered websites and API endpoints every **1 minute**, records HTTP status codes and response latency, calculates 24h / 7d / 30d uptime, tracks downtime incidents with automated email alerts, serves public status pages, and includes a backend-enforced RBAC Admin Portal.

---

## Key Features

- **Authentication & Account Security**: Registration with bcrypt password hashing, 6-digit Email OTP verification via Nodemailer SMTP, Forgot Password & Reset OTP flow with automatic session invalidation (`token_version`), HttpOnly JWT cookies, and endpoint rate limiting (`@nestjs/throttler`).
- **Website & API Monitoring**: Full target CRUD, activate/pause monitoring, manual **Check Now** with concurrency locks, and automated **1-minute** NestJS Scheduler (`0 * * * * *`) with overlap protection and isolated per-target execution.
- **SSRF Defense-in-Depth**: HTTP/HTTPS-only validation, IPv4 & IPv6 private/reserved blocking, DNS pinning onto TCP sockets, explicit proxy bypass (`proxy: false`), manual 5-hop redirect re-validation, and a strict 10-second wall-clock deadline.
- **Analytics, History & Incidents**: 24h / 7d / 30d uptime calculations from real PostgreSQL checks, Recharts response-time visualizations, paginated check history with status & date filters, deduplicated `ONGOING` → `RESOLVED` incident lifecycle (enforced via PostgreSQL partial unique index), and optional email downtime/recovery alerts.
- **Public Status Pages**: Unauthenticated `/status/:slug` pages showing operational status, uptime estimates, availability bars, latency chart, and sanitized incident history without exposing user PII.
- **Secure Admin Portal (`/admin`)**: Backend-enforced `USER` / `ADMIN` RBAC, platform overview KPIs, user search, account deactivation/reactivation, admin promotion/demotion (with self-demotion and last-admin guards), platform-wide targets & incidents views, and live backend/PostgreSQL health monitoring.
- **OpenAPI / Swagger Docs**: Interactive API documentation served at `http://localhost:3000/api/docs`.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 19, Vite, JavaScript, Tailwind CSS, React Router DOM, Axios, Recharts, Lucide React, GSAP ScrollTrigger |
| **Backend** | Node.js, NestJS 11 (TypeScript), TypeORM, `@nestjs/schedule`, `@nestjs/throttler`, `@nestjs/swagger`, Nodemailer, bcrypt, Passport JWT |
| **Database** | PostgreSQL 18 (schema managed exclusively via TypeORM migrations; `synchronize: false`) |

---

## Prerequisites

- **Node.js** v20+ and **npm**
- **PostgreSQL** 16+ running locally on port `5432` with a database named `webwatch`
- *(For real email OTPs & incident alerts)* An SMTP account such as Gmail with a 16-character Google App Password

---

## Installation & Setup

### 1. Backend Configuration

```powershell
cd backend
npm install
copy .env.example .env
```

Edit `backend/.env` with your local PostgreSQL password, a long random `JWT_SECRET` (32+ chars), and your SMTP settings (never commit `.env` to Git):

```env
PORT=3000
NODE_ENV=development
FRONTEND_URL=http://localhost:5173

DB_HOST=127.0.0.1
DB_PORT=5432
DB_USERNAME=postgres
DB_PASSWORD=your_postgres_password
DB_NAME=webwatch

JWT_SECRET=replace_with_a_long_random_secret_32_plus_chars
JWT_EXPIRES_IN=7d

SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_USER=your.email@gmail.com
SMTP_PASSWORD=your_16_char_google_app_password
SMTP_FROM="WebWatch <your.email@gmail.com>"
```

Run the TypeORM database migrations:

```powershell
npm run migration:run
```

### 2. Create the First Administrator Account (Secure CLI Seed)

No public admin registration route exists. Create or promote your first `ADMIN` account using environment variables:

```powershell
cd backend
$env:ADMIN_NAME="WebWatch Admin"
$env:ADMIN_EMAIL="admin@example.com"
$env:ADMIN_PASSWORD="StrongPassword123!"
npm run admin:seed
```

### 3. Frontend Configuration

```powershell
cd frontend
npm install
```

*(Optional: create `frontend/.env` with `VITE_API_URL=http://localhost:3000` if your backend uses a different port.)*

---

## Running WebWatch

### Option A: One-Click Desktop Shortcut / Launcher (Windows)

- Double-click the **WebWatch** icon on your Windows Desktop, **or** double-click `start-webwatch.bat` in the project root.
- It opens the NestJS backend (`http://localhost:3000`) and React + Vite frontend (`http://localhost:5173`) in separate CMD windows, waits until the frontend responds, and opens WebWatch in your default browser.
- **If you move the project folder**, recreate the Desktop shortcut with its custom multi-resolution icon (`assets/icons/webwatch.ico`) by running:
  ```powershell
  powershell -ExecutionPolicy Bypass -File .\create-desktop-shortcut.ps1
  ```

### Option B: Manual Terminal Startup

```powershell
# Terminal 1 — Backend
cd backend
npm run start:dev

# Terminal 2 — Frontend
cd frontend
npm run dev
```

- Frontend App: `http://localhost:5173`
- Backend API: `http://localhost:3000`
- Swagger / OpenAPI Docs: `http://localhost:3000/api/docs`

---

## Running Automated Tests

```powershell
cd backend
npm run build
npm test
```

Individual suites:
- `npm run test:auth` — Registration, Email OTP, cooldown, lockout, SMTP failure rollback, throttling
- `npm run test:phase3` — 37 SSRF checks, Target CRUD, ownership isolation, incidents, uptime, public status, cascade delete
- `npm run test:edge` — 1-minute cron registration, DNS/proxy/redirect SSRF, hard deadline, overlap locks, SQL stats
- `npm run test:admin` — RBAC `401`/`403`, CLI `admin:seed`, deactivation session revocation, platform health
- `npm run test:final` — Admin promote/demote, Forgot/Reset Password + session invalidation, incident DOWN/RECOVERY emails, Swagger JSON

---

## Documentation

Full academic and architectural documentation (ERD, table schemas, API reference, security architecture, monitoring workflow, deployment checklist, and limitations) is available in [documentation/PROJECT_DOCUMENTATION.md](documentation/PROJECT_DOCUMENTATION.md).
