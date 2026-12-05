# RESQ / QFlow — Quality Management System

A full-stack **Quality Management System (QMS)** built for ISO 9001 compliance, Corrective Action Requests (CAR / CAPA), Quality Defect & Discrepancy Reports (QDDR), Internal Audits, Document Control (DCC), AI-assisted Case-Based Reasoning (CBR), and External Inventory Integrations.

---

## Tech Stack Overview

| Layer | Technologies |
| :--- | :--- |
| **Frontend** | React 19, Vite 8, React Router 7, Recharts, Lucide Icons, React Quill, `html2pdf.js` |
| **Backend** | Node.js (ESM), Express 4, Zod 4, Helmet, `express-rate-limit`, `node-cache`, Multer, Pino / Winston |
| **Database & Auth** | Supabase (PostgreSQL + `pgvector` + Row Level Security + Auth + Storage + Realtime) |
| **Background Jobs** | `pg-boss` (PostgreSQL-backed job queue for async CBR & AI tasks) |
| **AI & Analytics** | Google Gemini (`gemini-2.5-flash-lite` + embeddings via `pgvector`) with offline Jaccard & heuristic fallbacks |
| **Email Dispatch** | Resend, Brevo, and Nodemailer (SMTP) |
| **Testing & Quality** | Vitest 4, Supertest, Testing Library, ESLint 10, custom secret scanner (`npm run check:secrets`) |
| **Deployment** | Frontend on **Vercel** (`vercel.json`), Backend on **Render** (`server/`), or containerized via **Docker Compose** |

---

## Quick Start (Local Development)

### 1. Install Dependencies
```bash
npm install
npm install --prefix server
```

### 2. Configure Environment Variables
Create `.env` (project root) and `server/.env` (backend). Both files are ignored by Git.

#### Frontend (`.env` in project root)
| Variable | Required | Description |
| :--- | :---: | :--- |
| `VITE_SUPABASE_URL` | Yes | Base Supabase project URL (e.g., `https://xxxx.supabase.co`) |
| `VITE_SUPABASE_ANON_KEY` | Yes | Supabase public anon / publishable key (safe for browser with RLS) |
| `VITE_API_BASE_URL` | Yes | Express API base URL (defaults to `http://localhost:3000/api`) |

#### Backend (`server/.env`)
| Variable | Required | Description |
| :--- | :---: | :--- |
| `SUPABASE_URL` | Yes | Base Supabase project URL (*do not append `/rest/v1/`*) |
| `SUPABASE_SERVICE_ROLE_KEY` | Yes | Supabase service role key (server-side only, never expose to frontend) |
| `DB_ENCRYPTION_KEY` | **Prod** | 64-char hex (or 32-byte base64) key for AES-256-GCM field-level encryption |
| `FRONTEND_URL` | **Prod** | Allowed CORS origin(s) in production (supports comma-separated URLs) |
| `NODE_ENV` | **Prod** | Set to `production` in deployment (enforces strict CORS, disables dev/demo routes, requires `DB_ENCRYPTION_KEY`) |
| `GEMINI_API_KEY` | Recommended | Google Gemini API key for CBR embeddings, pallet label scanning, and photo-driven discrepancy synthesis |
| `DATABASE_URL` / `PG_BOSS_DATABASE_URL` | Optional | PostgreSQL connection string for `pg-boss` background queues |
| `RESEND_API_KEY` / `BREVO_API_KEY` / `SMTP_*` | Optional | Email provider credentials for automated user credential & QDDR closure notifications |
| `PORT` | Optional | Express port (defaults to `3000`) |

> [!IMPORTANT]
> Always restart your dev servers (`Ctrl+C` then `npm run dev:all`) after changing `.env` or `server/.env`.

### 3. Run Locally
```bash
npm run dev:all
```
- **Frontend:** `http://localhost:5173`
- **Backend API:** `http://localhost:3000` (health check: `GET /api/health`)

### 4. Run with Docker Compose (Optional)
```bash
docker compose up --build
```
- **Frontend (Nginx):** `http://localhost:8080`
- **Backend API:** `http://localhost:3000`

---

## Available Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev:all` | Start both Vite frontend and Express backend concurrently |
| `npm run dev` / `npm run dev:client` | Start Vite frontend only |
| `npm run dev:server` | Start Express backend only |
| `npm run build` | Build production frontend bundle (`dist/`) |
| `npm --prefix server test` | Run backend Vitest + Supertest suite (crypto, auth, validation, security hardening) |
| `npm test` | Run frontend Vitest suite |
| `npm run lint` | Run ESLint across the repository |
| `npm run check:secrets` | Scan repository for accidentally committed secret patterns |

---

## Project Structure

```text
ThesisSystem/
├── db/
│   ├── schema.sql                  # Consolidated PostgreSQL schema & RLS policies
│   ├── migrations/                 # Incremental SQL migrations (002–038)
│   └── policies/                   # Standalone Supabase RLS policy scripts
├── scripts/
│   └── checkSecrets.cjs            # Repository secret scanner
├── server/                         # Express.js Backend API
│   ├── controllers/                # HTTP request/response orchestration
│   ├── lib/                        # Supabase admin client, audit logger, RBAC cache, schema helpers
│   ├── middlewares/                # JWT auth, RBAC permissions, API-key auth, Zod validation, error handler
│   ├── routes/                     # Domain-grouped REST endpoints
│   │   ├── admin/                  # Users, roles, departments, locations, positions, products, sites
│   │   ├── ai/                     # AI & CBR suggestions
│   │   ├── audit/                  # Audit checklists & ISO compliance
│   │   ├── integrations/           # Internal & external (/api/v1/external) integration gateways
│   │   ├── reports/                # CAR, QDDR & dashboard routes
│   │   └── system/                 # Logs, notifications & dev debug routes
│   ├── scripts/                    # Operational scripts (e.g., encryptExistingData.js)
│   ├── services/                   # Domain-grouped business logic (admin, ai, audit, integrations, reports, system)
│   ├── tests/                      # Vitest + Supertest backend test suite
│   ├── utils/                      # AES-256-GCM crypto, CBR helpers, pg-boss queue, logger
│   ├── validations/                # Zod request validation schemas
│   ├── workers/                    # Background job workers (cbrWorker.js)
│   ├── index.js                    # Express app setup, CORS, Helmet, rate limiters, route mounting
│   └── server.js                   # HTTP server bootstrap + queue startup
├── shared/
│   └── constants.js                # Shared status enums & constants across client and server
├── src/                            # React + Vite Frontend
│   ├── components/                 # Modular UI (AuditTools, Auth, Cards, Dashboard, Forms, ISOPage, Modals, Print, Reports, UsersTable)
│   ├── context/                    # React Context providers (LookupContext, etc.)
│   ├── hooks/                      # Domain-grouped custom hooks (admin, audit, common, dcc, iso, reports, user)
│   ├── lib/                        # Centralized API client (api.js) with Supabase JWT token attachment
│   ├── pages/                      # Top-level pages (Dashboard, Reports, AuditTools, DCC, ISO, Integrations, Admin, Settings)
│   ├── routes/                     # AppRouter with RBAC route guards
│   ├── services/                   # Frontend API service wrappers
│   ├── utils/                      # Supabase client, role helpers, error formatters
│   └── App.jsx                     # Root app with inactivity auto-logout & session audit logging
├── docker-compose.yml              # Full-stack local container orchestration
├── Dockerfile                      # Frontend multi-stage Nginx build
├── vercel.json                     # Vercel SPA rewrites & HTTP security headers
└── package.json                    # Workspace scripts & frontend dependencies
```

---

## Core Modules & Capabilities

### 1. Corrective Action Request (CAR) & CAPA Workflow
- **Structured Root Cause Analysis (RCA):** Supports **5 Whys**, **Fishbone (6M)** (*Man, Machine, Material, Method, Measurement, Environment*), or **Combined (Fishbone + 5 Whys)**. RCA is strictly human-authored and never overwritten by AI.
- **Verification of Effectiveness (VoE):** Closed-loop verification with 5-star effectiveness ratings, target verification dates, evidence notes, and automatic reopening if deemed ineffective.
- **Case Repository Promotion:** Verified closed CARs are embedded (non-conformance details + structured RCA) and promoted into `car_case_repository` for future CBR retrieval.

### 2. Quality Defect & Discrepancy Report (QDDR) Workflow
- **Warehouse Defect Tracking:** Captures defect categories, supplier/trucker metadata, batch/SU numbers, quantities, and automated submission timestamps.
- **Multi-File Evidence:** Supports up to 3 attachments (images/documents up to 10 MB each) stored in Supabase Storage (`audit-evidence/qddr`) with printable templates.
- **Closed-Loop Inventory Sync:** Closing a QDDR automatically notifies Inventory Managers, promotes the case to `qddr_case_repository`, and dispatches outbound webhooks to integrated inventory systems.

### 3. Internal Audit & ISO Compliance Management
- **ISO Standards & Clauses:** Manage standards, clause groups, and individual clauses (`ISOPage`, `ISOStandardsPage`).
- **Audit Scheduling & Live Execution:** Build reusable checklist templates, schedule audits, grade items (`Compliant`, `Non-Compliant`, `OFI`, `N/A`), view historical linked CARs per clause, and escalate non-compliant findings directly into CARs.
- **Document Control Center (DCC):** Centralized archive for closed reports, recycle bin (soft delete / restore / permanent delete), and immutable system audit logs.

### 4. Hybrid Neuro-Symbolic AI & Case-Based Reasoning (CBR)
- **Dual Case Repositories:** Separate vector repositories for `car_case_repository` and `qddr_case_repository`.
- **Composite Retrieval Scoring:** Combines `pgvector` cosine similarity, Jaccard lexical keyword overlap, RCA factor overlap, and Bayesian VoE effectiveness scores.
- **RAG & Offline Graceful Degradation:** Uses Google Gemini (`gemini-2.5-flash-lite`) for novel-case CAPA suggestions, semantic trend clustering, pallet label/barcode OCR, and photo-driven discrepancy synthesis—with automatic fallback to offline Jaccard + heuristic rules if external AI APIs are unavailable.

### 5. External Inventory Integration & Webhook Gateway
- **Admin Console (`IntegrationsPage`):** Issue/revoke scoped API keys (`inventory:read`, `inventory:write`, `qddr:read`, `qddr:write`), configure outbound webhooks, import inventory batches, and inspect integration event logs.
- **Public API (`/api/v1/external`):** Dedicated 60 req/min rate-limited gateway for external ERP/WMS systems to sync inventory, poll closed QDDRs, and acknowledge stock deductions.

### 6. Administration & Multi-Site Isolation
- **Site-Scoped Access:** Non-administrator users are scoped to their assigned `site_id` across both Express services and Supabase RLS policies.
- **Master Data Management:** Dedicated admin pages for Users (including bulk import), Roles, Permissions, Positions, Departments, Locations, Products, Product Types, and Issue/Severity Categories.

---

## Security Architecture

This system implements defense-in-depth across the database, API, and frontend:

### 1. Application-Level Field Encryption (AES-256-GCM)
- Implemented in `server/utils/crypto.js` using Node.js native `crypto` with a unique random 12-byte IV and 16-byte authentication tag per value (`enc:v1:<iv>:<tag>:<ciphertext>`).
- **Encrypted at rest in PostgreSQL:**
  - `users.contact_number`
  - `car_reports`: `details_of_nonconformance`, `root_cause_analysis`, `corrective_action`, `preventive_action`, `verification_notes`
  - `qddr_reports`: `reason_of_discrepancy`, `corrective_action`, `preventive_action`
- The encryption key (`DB_ENCRYPTION_KEY`) lives **exclusively on the Express server** and never reaches the browser.
- **Encrypting existing plaintext rows:**
  ```bash
  # Generate a 256-bit hex key for server/.env (and Render env vars)
  node -e "console.log('DB_ENCRYPTION_KEY=' + require('crypto').randomBytes(32).toString('hex'))"

  # Preview and run idempotent migration
  node server/scripts/encryptExistingData.js --dry-run
  node server/scripts/encryptExistingData.js
  ```

### 2. Authentication, RBAC & Data Isolation
- **Supabase Auth JWTs** are validated server-side via `authMiddleware` on all internal `/api/*` routes.
- **Granular RBAC:** Mutating, admin, and report endpoints enforce `requirePermission(...)` / `requireRoles(...)` backed by cached role/position permissions.
- **Supabase Row Level Security (RLS):** Enabled across tables (`db/schema.sql`) with self-escalation prevention triggers on `public.users`.
- **No credential leakage:** `users.password_hash` is never selected or returned by any API endpoint, and sensitive fields are redacted from audit logs.
- **Session Hygiene:** 30-minute client inactivity auto-logout with pre-timeout warning and deduplicated per-session login/logout audit logging.

### 3. Network, API & Browser Hardening
- **Production CORS:** `localhost` origins are disabled when `NODE_ENV=production`; only configured `FRONTEND_URL` origins are permitted.
- **Tiered Rate Limiting:**
  - Global API: `1,000 req / 15 min` per IP in production (`5,000` in dev)
  - Unauthenticated `POST /api/logs/client-error`: `20 req / 15 min` per IP
  - External API `/api/v1/external`: `60 req / min` per IP
- **Request Validation:** Zod schemas validate and strip unexpected fields before database writes.
- **HTTP Security Headers:** Helmet on Express + `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, and `Permissions-Policy` in `vercel.json`, alongside a Content-Security-Policy in `index.html`.
- **Non-Production Isolation:** Debug routes (`/api/debug`) and webhook demo receivers (`/api/v1/external/simulator/webhook-receiver`) are disabled in production.

---

## Production Deployment & Client Handoff Checklist

Before handing the deployed system over to the client:
1. **Rotate all development secrets:** Regenerate `SUPABASE_SERVICE_ROLE_KEY`, `GEMINI_API_KEY`, and email provider API keys.
2. **Generate a fresh production `DB_ENCRYPTION_KEY`** in Render (and store a secure offline backup—losing this key makes encrypted columns unrecoverable).
3. **Run the encryption migration** (`node server/scripts/encryptExistingData.js`) against the production database.
4. **Verify Render environment variables:** Ensure `NODE_ENV=production`, `FRONTEND_URL` (exact live frontend URL), `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `DB_ENCRYPTION_KEY` are set.
5. **Verify Vercel environment variables:** Ensure `VITE_API_BASE_URL`, `VITE_SUPABASE_URL`, and `VITE_SUPABASE_ANON_KEY` match the production deployment (and update `connect-src` in `index.html` if the backend domain changes).
6. **Run pre-handoff verification:**
   ```bash
   npm --prefix server test
   npm run build
   npm run check:secrets
   ```

---

## Troubleshooting

- **`401 Unauthorized` errors:**
  1. Clear browser Local Storage and IndexedDB for the site and sign in again.
  2. Confirm `SUPABASE_URL` in `server/.env` has no trailing `/rest/v1/` and matches `VITE_SUPABASE_URL`.
  3. Restart `npm run dev:all` after editing `.env` files.
- **Encrypted ciphertext (`enc:v1:...`) appearing in UI:** Confirm the server has the exact same `DB_ENCRYPTION_KEY` that was used to encrypt the rows, and that the frontend is pointed at the updated Express API (`VITE_API_BASE_URL`).
- **Missing system logs or admin errors:** Verify `SUPABASE_SERVICE_ROLE_KEY` is configured in `server/.env` and check the Express console output.

---
Maintained by the **RESQ / QFlow** development team.
