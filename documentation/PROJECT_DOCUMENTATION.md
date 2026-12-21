# WebWatch — Complete Project Documentation

**Project Title:** WebWatch – Website & API Monitoring System  
**Course:** Full Stack Web Development (BS Computer Science — 4th Semester)  
**Architecture:** React + Vite SPA · NestJS REST API · PostgreSQL + TypeORM  

---

## 1. Project Overview

WebWatch is a full-stack website and API monitoring system that automatically probes registered HTTP/HTTPS endpoints every **1 minute**, records status codes and millisecond response times in PostgreSQL, computes real-data uptime percentages (24h, 7d, 30d), manages downtime incidents with automated email notifications, exposes unauthenticated public status pages, and provides a role-protected Admin Portal.

## 2. Problem Statement

Developers, students, and small teams often deploy web applications and APIs without knowing when a service becomes unreachable or slow until users complain. Commercial monitoring services can be complex or costly, while simple CRUD prototypes lack real server-side scheduling, SSRF security, incident deduplication, and production-grade authentication.

## 3. Objectives

1. Build a genuine server-side monitoring engine running independently of the browser via NestJS Scheduler (`0 * * * * *`).
2. Protect the monitoring server against Server-Side Request Forgery (SSRF), DNS rebinding, and redirect attacks.
3. Implement secure authentication using bcrypt, HttpOnly JWT cookies, Email OTP verification, and OTP-based password recovery with session invalidation.
4. Provide real-time dashboards, Recharts latency graphs, paginated check histories, incident timelines, email downtime/recovery alerts, and privacy-safe public status pages.
5. Enforce strict backend Role-Based Access Control (`USER` vs `ADMIN`) with a dedicated Admin Portal.

## 4. Scope

- **In Scope**: User auth, Email OTP verification, Forgot/Reset Password, Target CRUD, 1-minute automated & manual HTTP checks, SSRF protection, 24h/7d/30d uptime calculations, Recharts latency visualization, automatic incident creation/resolution, email incident alerts + preferences, public status pages (`/status/:slug`), Admin Portal (`/admin`), Swagger OpenAPI (`/api/docs`), and Windows one-click launcher with Desktop shortcut.
- **Out of Scope**: Multi-region global probe nodes, SMS/Slack/webhook integrations, billing/subscriptions, AI anomaly prediction, and microservices orchestration.

---

## 5. Functional Requirements

| Module | Capabilities |
|---|---|
| **Authentication** | Register (`emailVerified=false`), 6-digit Email OTP verification (10m expiry, 5-attempt lockout, 60s resend cooldown), Login (blocks unverified & deactivated users), Logout, Profile, Forgot Password + Reset OTP (invalidates all existing JWT sessions). |
| **Targets** | Add, edit, delete, search, filter, activate/pause HTTP/HTTPS targets; prevent duplicate URLs per user; strict per-user ownership checks (`403` on cross-user access). |
| **Monitoring** | Automatic 1-minute cron (`0 * * * * *`) checking active targets in batches of 5; manual `Check Now` with `409` concurrency guard; `HEAD` with `GET` fallback (`403`/`405`/`501`); 10-second hard wall-clock deadline. |
| **Analytics & History** | Uptime `(Successful / Total) × 100` for `24h`, `7d`, `30d`; SQL full-period `AVG/MIN/MAX` latency + up to 200 chronological chart points; paginated check history with date-range and status filters. |
| **Incidents & Alerts** | Auto-open `ONGOING` incident on `UP → DOWN` (guarded by PostgreSQL partial unique index); send one downtime email; resolve on `DOWN → UP` and send one recovery email; user toggle in Settings. |
| **Public Status** | Unauthenticated `GET /public/status/:slug` exposing target name, status, uptime estimates, recent checks, and sanitized incidents with zero user PII. |
| **Admin Portal** | Backend-enforced `ADMIN` RBAC; live overview KPIs; user search, deactivate/reactivate, promote/demote (blocks self-demotion/self-deactivation and last-admin lockout); platform-wide targets, incidents, and live backend/DB health. |

## 6. Non-Functional Requirements

- **Security**: HttpOnly `SameSite=Lax` JWT cookies, bcrypt (10 rounds) for passwords and OTPs, CSPRNG `crypto.randomInt`, rate limiting (`@nestjs/throttler`), DTO whitelisting (`forbidNonWhitelisted`), TypeORM parameterized queries (SQL injection protection), SSRF + DNS pinning.
- **Reliability**: Isolated `Promise.allSettled` target checks (one failing site never stops others), `isSchedulerRunning` overlap lock, email failure isolation (`try/catch` around incident emails so SMTP errors never stall monitoring), PostgreSQL transactions on registration/OTP dispatch.
- **Usability & Responsiveness**: Consistent monochrome + International Orange (`#FE4701`) design system across desktop, tablet, and mobile (`390px+`) viewports with zero horizontal overflow.

---

## 7. Technology Stack

- **Frontend**: React 19, Vite 6, JavaScript, Tailwind CSS 3, React Router DOM 7, Axios (`withCredentials: true`), Recharts, Lucide React, GSAP ScrollTrigger.
- **Backend**: Node.js 22, NestJS 11 (TypeScript), TypeORM 0.3, `@nestjs/schedule`, `@nestjs/throttler`, `@nestjs/swagger`, Nodemailer, Passport JWT, bcrypt, `class-validator`.
- **Database**: PostgreSQL 18 with explicit TypeORM migrations (`synchronize: false`).

---

## 8. System Architecture

```mermaid
flowchart LR
  Browser["React + Vite Frontend\n(localhost:5173)"] -->|"HTTPS/HTTP + HttpOnly JWT Cookie"| API["NestJS REST API\n(localhost:3000)"]
  API --> Auth["Auth & RBAC Guards\n(JWT + RolesGuard + Throttler)"]
  API --> Scheduler["NestJS 1-Min Cron\n(0 * * * * *)"]
  Scheduler --> SSRF["SSRF + DNS-Pinned Probe\n(10s Deadline, 5-Hop Guard)"]
  SSRF --> Targets["External Websites & APIs"]
  API --> Mail["EmailService\n(Nodemailer SMTP)"]
  API --> ORM["TypeORM Repositories\n(Migrations Only)"]
  ORM --> DB[("PostgreSQL 18\nwebwatch")]
```

---

## 9. Database Design (ERD & Table Descriptions)

```mermaid
erDiagram
  USERS ||--o{ MONITORED_TARGETS : owns
  MONITORED_TARGETS ||--o{ MONITORING_CHECKS : records
  MONITORED_TARGETS ||--o{ INCIDENTS : tracks

  USERS {
    uuid id PK
    varchar name
    varchar email UK
    varchar password
    enum role
    boolean is_active
    boolean email_verified
    boolean email_notifications_enabled
    int token_version
    varchar email_otp_hash
    timestamptz email_otp_expires_at
    int email_otp_attempts
    timestamptz email_otp_last_sent_at
    varchar password_reset_otp_hash
    timestamptz password_reset_otp_expires_at
    int password_reset_otp_attempts
    timestamptz password_reset_otp_last_sent_at
    timestamptz created_at
    timestamptz updated_at
  }

  MONITORED_TARGETS {
    uuid id PK
    uuid user_id FK
    varchar name
    text url
    text description
    boolean is_active
    boolean is_public
    varchar public_slug UK
    timestamptz created_at
    timestamptz updated_at
  }

  MONITORING_CHECKS {
    uuid id PK
    uuid target_id FK
    enum status
    int response_time
    int http_status_code
    text error_message
    timestamptz checked_at
  }

  INCIDENTS {
    uuid id PK
    uuid target_id FK
    timestamptz started_at
    timestamptz resolved_at
    enum status
    text description
    timestamptz down_notified_at
    timestamptz recovery_notified_at
    timestamptz created_at
  }
```

### Key Constraints & Indexes
- `users`: Unique `email`, `IDX_users_role`, `CHECK (email_otp_attempts >= 0)`, `CHECK (password_reset_otp_attempts >= 0)`.
- `monitored_targets`: `UQ_targets_user_url (user_id, url)`, unique nullable `public_slug`, `ON DELETE CASCADE` from `users`.
- `monitoring_checks`: Composite index `(target_id, checked_at)`, `ON DELETE CASCADE` from `monitored_targets`.
- `incidents`: Partial unique index `UQ_incidents_one_ongoing_per_target ON incidents(target_id) WHERE status = 'ONGOING'`, `ON DELETE CASCADE` from `monitored_targets`.

---

## 10. API Endpoint Reference

Interactive OpenAPI documentation is served live at `GET /api/docs` (JSON spec at `GET /api/docs-json`).

### Authentication & Profile
- `POST /auth/register` — Register unverified `USER` & email 6-digit OTP (throttled 10/min)
- `POST /auth/verify-email` — Verify 6-digit registration OTP (throttled 15/min)
- `POST /auth/resend-otp` — Resend verification OTP (60s cooldown, throttled 6/min)
- `POST /auth/login` — Authenticate verified active user & set HttpOnly JWT cookie (throttled 20/min)
- `POST /auth/logout` — Clear HttpOnly JWT cookie
- `GET /auth/profile` — Return authenticated `SafeUser` (`JwtAuthGuard`)
- `POST /auth/forgot-password` — Request 6-digit password reset OTP; generic response (throttled 6/min)
- `POST /auth/reset-password` — Verify OTP, update bcrypt password, increment `token_version` to invalidate all sessions (throttled 15/min)
- `PATCH /auth/notifications` — Toggle `emailNotificationsEnabled` (`JwtAuthGuard`)

### Monitoring Targets, Checks, Analytics & Incidents (Authenticated Owner Only)
- `GET /targets` | `POST /targets` | `GET /targets/:id` | `PATCH /targets/:id` | `DELETE /targets/:id` | `PATCH /targets/:id/toggle`
- `POST /targets/:id/check` — Manual immediate check (`409` if check already in flight)
- `GET /targets/:id/checks` — Paginated history (`status`, `from`, `to`, `page`, `limit`)
- `GET /targets/:id/uptime?period=24h|7d|30d` — Real-data uptime percentage
- `GET /targets/:id/response-times?period=24h|7d|30d` — Full-period SQL avg/min/max + up to 200 chronological points
- `GET /incidents` | `GET /targets/:id/incidents` — Ongoing & paginated resolved incidents
- `GET /dashboard/summary` — User dashboard aggregation

### Public Status (Unauthenticated)
- `GET /public/status/:slug` — Public-safe target status, uptime, recent checks & sanitized incidents

### Admin Portal (`JwtAuthGuard` + `RolesGuard` + `@Roles(UserRole.ADMIN)`)
- `GET /admin/overview` — Platform-wide counts
- `GET /admin/users` — Search/filter/paginated users (no password/OTP columns)
- `PATCH /admin/users/:id/status` — Deactivate / reactivate user account
- `PATCH /admin/users/:id/role` — Promote `USER → ADMIN` or demote `ADMIN → USER`
- `GET /admin/targets` — All monitored targets with owner info & latest check
- `GET /admin/incidents` — Platform-wide incidents
- `GET /admin/health` — Backend runtime/memory, live PostgreSQL `SELECT 1` latency, and scheduler status

---

## 11. Authentication, Monitoring & Incident Workflows

1. **Authentication & RBAC**: Every protected request reads the signed JWT from the `webwatch_token` HttpOnly cookie, loads the fresh `User` row from PostgreSQL in `JwtStrategy.validate()`, verifies `isActive`, `emailVerified`, and `payload.tokenVersion === user.tokenVersion`, and attaches `SafeUser` (with database-backed `role`) to `req.user`. `RolesGuard` then enforces `@Roles(UserRole.ADMIN)` on all `/admin/*` routes.
2. **Monitoring Workflow**: Every 1 minute (`@Cron('0 * * * * *')`), `MonitoringService.runScheduledMonitoring()` checks `isSchedulerRunning`, loads active target IDs, fetches fresh rows in batches of 5, validates each URL through `SsrfService.validateAndResolve()` (DNS pinned to socket), executes a `HEAD` (with `GET` fallback) under a shared 10-second `AbortController` deadline with manual 5-hop redirect SSRF validation, records the `MonitoringCheck` in UTC, and invokes `IncidentsService.handleCheckResult()`.
3. **Incident Lifecycle & Notifications**: On `UP → DOWN`, a single `ONGOING` incident is inserted (enforced by PostgreSQL partial unique index) and one downtime email is sent if the owner has `emailNotificationsEnabled = true`. Repeated `DOWN` checks refresh the incident description without sending duplicate alerts. On `DOWN → UP`, all ongoing incidents for the target are resolved with `resolved_at` and one recovery email is sent.

> **Note on Uptime Accuracy**: Uptime percentages are calculated strictly from recorded periodic checks (`Successful Checks / Total Checks × 100`) within the chosen period and represent an estimate of availability rather than continuous sub-second telemetry.

---

## 12. Environment Variables Guide

Configure `backend/.env` based on `backend/.env.example` (never commit real secrets):

| Variable | Description |
|---|---|
| `PORT` | Backend HTTP port (default `3000`) |
| `NODE_ENV` | `development` or `production` (enables `Secure` cookie flag in production) |
| `FRONTEND_URL` | Allowed CORS origin (e.g., `http://localhost:5173` or production HTTPS URL) |
| `DB_HOST`, `DB_PORT`, `DB_USERNAME`, `DB_PASSWORD`, `DB_NAME` | PostgreSQL connection parameters |
| `JWT_SECRET`, `JWT_EXPIRES_IN` | Strong random signing secret (32+ chars) and token lifetime (`7d`) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM` | Nodemailer SMTP configuration (e.g., Gmail App Password) |
| `ADMIN_NAME`, `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Temporary env vars used only when running `npm run admin:seed` |

---

## 13. Deployment Preparation Checklist

- **Production Builds**: Run `npm run build` in both `backend/` (`dist/main.js`) and `frontend/` (`dist/` static assets).
- **HTTPS & Cookies**: Deploy behind HTTPS/TLS (Nginx, Caddy, Cloudflare, or managed PaaS) and set `NODE_ENV=production` so `webwatch_token` cookies carry the `Secure` attribute. Set `FRONTEND_URL` to the exact production origin.
- **Database Migrations**: Run `npm run migration:run` during deployment; never enable `synchronize: true`.
- **Database Backups**: Schedule automated `pg_dump` backups of the `webwatch` database and monitor disk retention for `monitoring_checks` growth.
- **Secret Management**: Inject `DB_PASSWORD`, `JWT_SECRET`, and `SMTP_PASSWORD` via your host's secret manager (never commit `.env`).

---

## 14. Known Limitations & Future Improvements

- **Single-Node In-Memory Locks**: `isSchedulerRunning` and `activeTargetIds` prevent overlaps within one Node.js process; horizontal multi-instance deployments should upgrade these to PostgreSQL advisory locks or Redis distributed locks.
- **Periodic Check Granularity**: Monitoring runs at a fixed 1-minute interval (`0 * * * * *`) rather than per-target custom schedules.
- **Future Improvements**: Webhook/Slack/Discord alert channels, per-target custom check intervals, CSV/PDF uptime report export, and automated old-check retention archival.
