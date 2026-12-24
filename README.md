# EyeROV Equipment Tracker

A full-stack underwater robotics equipment tracking system built for the **EyeROV Full-Stack Software Engineering Take-Home Assignment**. It enables teams to securely manage underwater fleet assets (`ROV`, `AUV`, `Camera`, `Manipulator`, `Sensor`), track every status change in an immutable audit history, prevent silent concurrent overwrites via optimistic locking, and synchronize updates across every open browser tab in real time over authenticated WebSockets (STOMP).

---

## Table of Contents

1. [Project Overview](#project-overview)
2. [Key Features](#key-features)
3. [Application Screenshots](#application-screenshots)
4. [Technology Stack](#technology-stack)
5. [Architecture](#architecture)
6. [Project Structure](#project-structure)
7. [Prerequisites](#prerequisites)
8. [Environment Configuration](#environment-configuration)
9. [Local Setup (VS Code + IntelliJ IDEA)](#local-setup-vs-code--intellij-idea)
10. [Docker Compose Setup](#docker-compose-setup)
11. [Database Design](#database-design)
12. [REST API Documentation](#rest-api-documentation)
13. [Authentication and Security](#authentication-and-security)
14. [Real-Time WebSocket Updates](#real-time-websocket-updates)
15. [Rate Limiting and Error Handling](#rate-limiting-and-error-handling)
16. [Testing and Verification](#testing-and-verification)
17. [Postman Collection](#postman-collection)
18. [Known Limitations and Future Improvements](#known-limitations-and-future-improvements)
19. [Assignment Requirements Checklist](#assignment-requirements-checklist)
20. [AI Usage Disclosure](#ai-usage-disclosure)
21. [Author and Submission](#author-and-submission)

---

## Project Overview

EyeROV operates remotely operated underwater vehicles (ROVs) and supporting hardware in the field. Operations teams need a reliable, shared source of truth for knowing which equipment is `AVAILABLE`, `IN_USE`, in `MAINTENANCE`, or permanently `RETIRED`.

**Objectives**
- Provide a clean, validated REST API backed by PostgreSQL with Liquibase-managed migrations.
- Maintain a complete audit trail of every status transition, recording who made the change and when.
- Prevent lost updates when multiple operators edit the same item using explicit version checks (`@Version` + request version comparison).
- Broadcast committed changes live to every connected browser tab using STOMP over WebSocket so operators never work from stale screens.
- Keep deployment reproducible with a single `docker compose up --build` command.

---

## Key Features

- **JWT Authentication** — Stateless login (`POST /api/auth/login`) with BCrypt password hashing, dummy-hash timing equalization on unknown usernames, and HS256 JWT validation via Spring Security OAuth2 Resource Server.
- **Equipment Management (CRUD)** — Add, view, edit, and soft-delete equipment (`deleted_at` preserves audit history).
- **Seeded Equipment Types** — `AUV`, `Camera`, `Manipulator`, `ROV`, and `Sensor` loaded via Liquibase changeset.
- **Search, Filters & Pagination** — Server-side pagination, debounced name search (300 ms), status filter, equipment type filter, combined filters synced to URL query parameters, and one-click clear.
- **Status Lifecycle & Audit History** — Tracks `AVAILABLE`, `IN_USE`, `MAINTENANCE`, and terminal `RETIRED` status (cannot transition away from `RETIRED`), recording actor and timestamp in `equipment_status_history`.
- **Optimistic Concurrency Control** — Explicit `version` check returns `409 Conflict` on stale edits or deletes; the UI provides a *Reload latest* flow.
- **Real-Time WebSocket Updates** — Native WebSocket + STOMP (`/ws`, `/topic/equipment`) authenticated with JWT on `CONNECT`, publishing only after DB commit (`AFTER_COMMIT`), with live status indicator, toast notifications for other users' changes, exponential reconnect backoff, and automatic refetch on reconnect.
- **In-Memory Rate Limiting** — Bucket4j limits login attempts (`5 / min` per IP) and API calls (`120 / min` per user), returning `429 Too Many Requests` with `Retry-After`.
- **RFC 9457 Error Handling** — Consistent `ProblemDetail` JSON responses with field-level validation errors for `400`, `401`, `403`, `404`, `409`, `429`, and `500`.
- **Docker Compose Deployment** — Multi-stage backend (non-root user `app`) and frontend (`nginx`) builds, PostgreSQL 17 with health checks, and reverse proxying for `/api/` and `/ws`.
- **Accessible Responsive UI** — Custom ocean-inspired navy/teal CSS design system verified down to `390 × 844` mobile viewports with keyboard-accessible focus-trapped modals.

---

## Application Screenshots

All screenshots below were captured directly from the live running application (`http://127.0.0.1:3000` via Docker Compose) using headless Microsoft Edge at `1440 × 900` (desktop) and `390 × 844` (mobile). No passwords, tokens, or secrets are exposed.

### Authentication

| Sign In | Required Field Validation | Invalid Credentials |
| --- | --- | --- |
| ![Sign In](docs/screenshots/01-authentication/sign-in.png) | ![Login Validation](docs/screenshots/01-authentication/validation.png) | ![Invalid Login](docs/screenshots/01-authentication/invalid-login.png) |

### Equipment Management

![Equipment List](docs/screenshots/03-equipment-management/equipment-list.png)

### Add Equipment

| Add Equipment Form | Validation Errors | Equipment Created |
| --- | --- | --- |
| ![Add Equipment Form](docs/screenshots/04-add-equipment/add-equipment-form.png) | ![Add Equipment Validation](docs/screenshots/04-add-equipment/add-equipment-validation.png) | ![Equipment Created](docs/screenshots/04-add-equipment/equipment-created.png) |

### Edit Equipment and Status Management

| Edit Equipment Modal | Status Updated | Retired Status Lock |
| --- | --- | --- |
| ![Edit Equipment](docs/screenshots/05-edit-equipment/edit-equipment.png) | ![Updated Equipment](docs/screenshots/05-edit-equipment/updated-equipment.png) | ![Retired Status](docs/screenshots/07-status-management/retired-status.png) |

![Status Update](docs/screenshots/07-status-management/status-update.png)

### Search, Filters, and Pagination

| Search by Name | Filter by Status |
| --- | --- |
| ![Search Equipment](docs/screenshots/06-search-and-filters/search-equipment.png) | ![Status Filter](docs/screenshots/06-search-and-filters/status-filter.png) |

| Filter by Type | Multiple Filters Combined | Pagination (Page 2) |
| --- | --- | --- |
| ![Type Filter](docs/screenshots/06-search-and-filters/type-filter.png) | ![Multiple Filters](docs/screenshots/06-search-and-filters/multiple-filters.png) | ![Pagination](docs/screenshots/06-search-and-filters/pagination.png) |

### Equipment Details and Audit History

![Equipment Details](docs/screenshots/08-equipment-details/equipment-details.png)

![Status History](docs/screenshots/09-equipment-history/status-history.png)

### Real-Time WebSocket Updates

Two independent browser sessions were opened on `/equipment`. After updating `Demo ROV LiveCheck-99` via the API from session 1, session 2 automatically received the STOMP broadcast on `/topic/equipment` and refreshed the row to `In Use` (`v2`) with no manual reload.

| Connected (`Live` Indicator) | Live Status Update Received |
| --- | --- |
| ![Connection Status](docs/screenshots/10-realtime-websocket/connection-status.png) | ![Live Status Update](docs/screenshots/10-realtime-websocket/live-status-update.png) |

### Delete Equipment (Soft Delete)

| Delete Confirmation Dialog | Equipment Removed from List |
| --- | --- |
| ![Delete Confirmation](docs/screenshots/11-delete-equipment/delete-confirmation.png) | ![Equipment Deleted](docs/screenshots/11-delete-equipment/equipment-deleted.png) |

### Responsive Mobile Views (`390 × 844`)

| Mobile Sign In | Mobile Equipment List | Mobile Equipment Details |
| --- | --- | --- |
| ![Mobile Login](docs/screenshots/13-responsive-design/mobile-login.png) | ![Mobile Equipment List](docs/screenshots/13-responsive-design/mobile-equipment-list.png) | ![Mobile Equipment Details](docs/screenshots/13-responsive-design/mobile-equipment-details.png) |

---

## Technology Stack

| Layer | Technology | Version / Notes |
| --- | --- | --- |
| **Frontend** | React, TypeScript, Vite | React `^19.3.1`, TypeScript `~5.9.3`, Vite `^8.4.5` |
| **Routing & Styling** | React Router, Custom CSS | React Router `^7.18.8`, hand-written CSS design system |
| **Real-Time Client** | `@stomp/stompjs` | `~7.4.0` (native WebSocket `/ws`) |
| **Backend** | Java, Spring Boot | Java 21, Spring Boot `3.5.16` |
| **Backend Modules** | Web, Data JPA, Validation, Security, OAuth2 Resource Server, WebSocket, Actuator | Maven Wrapper (`./mvnw`, `mvnw.cmd`) |
| **Rate Limiting** | Bucket4j | `bucket4j_jdk17-core` `8.23.0` (in-memory bounded cache) |
| **Database** | PostgreSQL | `postgres:17-alpine` |
| **Migrations** | Liquibase | `liquibase-core`, SQL-formatted changesets (`001`–`003`) |
| **Auth / Crypto** | HS256 JWT + BCrypt | Nimbus JOSE JWT via Spring Security OAuth2 Resource Server |
| **Backend Testing** | JUnit 5, Spring Boot Test, Testcontainers | Real PostgreSQL 17 container (never H2) |
| **Frontend Testing** | Vitest, Testing Library, jsdom | Vitest `^5.1.2`, ESLint `^10.17.0` |
| **Infrastructure** | Docker, Docker Compose, Nginx | Multi-stage builds, `nginx:1.27-alpine`, non-root backend |

---

## Architecture

The backend is a **modular monolith** packaged by feature (`auth`, `common`, `equipment`, `live`, `ratelimit`, `user`). Hibernate runs with `spring.jpa.open-in-view=false` and `ddl-auto=validate`.

```mermaid
flowchart LR
    Browser["Browser Tab(s)\nReact 19 + TypeScript"]
    Proxy["Nginx (Docker :3000)\nor Vite Dev Proxy (:5173)"]
    Sec["Spring Security\nJWT Decoder + RateLimitFilter"]
    API["REST Controllers\n/api/**"]
    WS["STOMP Broker\n/ws & /topic/equipment"]
    Svc["EquipmentService\n@Transactional + @Version"]
    Repo["Spring Data JPA\nRepositories"]
    DB[("PostgreSQL 17\nLiquibase 001-003")]

    Browser -->|"HTTP /api/** & WS /ws"| Proxy
    Proxy -->|"Proxy (strips Origin,\nsets X-Real-IP)"| Sec
    Sec --> API
    Sec --> WS
    API --> Svc
    Svc --> Repo
    Repo --> DB
    Svc -.->|"AFTER_COMMIT\nEquipmentEvent"| WS
    WS -.->|"Broadcast JSON"| Browser
```

**Request pipeline order**
1. Reverse proxy (`nginx` in Docker or Vite proxy in dev) forwards `/api/` and `/ws` and strips same-origin `Origin`.
2. Spring Security validates CORS (for direct cross-origin requests) and authenticates `Authorization: Bearer <token>` via `BearerTokenAuthenticationFilter`.
3. `RateLimitFilter` enforces Bucket4j token buckets (`POST /api/auth/login` by IP; other `/api/**` routes by authenticated username).
4. Authorization checks require authentication on all routes except `POST /api/auth/login`, `GET /ws` (authenticated on STOMP `CONNECT`), and `GET /actuator/health`.
5. Controllers validate DTOs with Bean Validation and delegate business rules/transactions to services.
6. Repositories execute SQL against PostgreSQL; committed equipment mutations trigger `EquipmentLiveUpdates` via `@TransactionalEventListener(phase = AFTER_COMMIT)`.

---

## Project Structure

```text
EyeROV-Assignment/
├── Backend/
│   ├── .mvn/wrapper/                  Maven Wrapper configuration
│   ├── Dockerfile                     Multi-stage Java 21 build (non-root user `app`)
│   ├── pom.xml                        Spring Boot 3.5.16, Liquibase, Bucket4j, Testcontainers
│   ├── mvnw / mvnw.cmd                Maven Wrapper scripts
│   └── src/
│       ├── main/java/com/eyerov/tracker/
│       │   ├── EyeRovTrackerApplication.java
│       │   ├── auth/                  SecurityConfig, JwtTokenService, AuthController, 401/403 handlers
│       │   ├── common/                ApiExceptionHandler, ApiProblem, exceptions, PageResponse
│       │   ├── equipment/             Entities, repos, EquipmentService, EquipmentController, live events
│       │   ├── live/                  WebSocketConfig, StompAuthInterceptor
│       │   ├── ratelimit/             KeyedRateLimiter, RateLimitFilter, RateLimitProperties
│       │   └── user/                  User entity/repo, AdminUserBootstrap, Usernames
│       ├── main/resources/
│       │   ├── application.yml
│       │   └── db/changelog/          db.changelog-master.yaml + SQL changesets 001-003
│       └── test/
│           ├── java/com/eyerov/tracker/
│           │   ├── integration/       ApiIntegrationTest, PersistenceIntegrationTest,
│           │   │                      RateLimitIntegrationTest, WebSocketIntegrationTest
│           │   └── ratelimit/         KeyedRateLimiterTest
│           └── resources/application-test.yml
├── Frontend/
│   ├── Dockerfile                     Multi-stage Node 22 build -> Nginx 1.27
│   ├── nginx/default.conf             SPA fallback + /api/ and /ws reverse proxy
│   ├── package.json                   React 19, Vite 8, @stomp/stompjs, Vitest
│   ├── vite.config.ts                 Dev/preview proxy for /api and /ws
│   └── src/
│       ├── api/                       Typed HTTP client, ProblemDetail parser, endpoints
│       ├── auth/                      AuthProvider, sessionStorage helpers, useAuth
│       ├── components/                AppShell, modals, filters, StatusBadge, LiveStatusIndicator
│       ├── hooks/                     useEquipment, useEquipmentList, useEquipmentHistory, useEquipmentTypes
│       ├── live/                      LiveUpdatesProvider, LiveContext, parseEvent
│       ├── pages/                     LoginPage, EquipmentListPage, EquipmentDetailPage, NotFoundPage
│       ├── styles/                    base, components, layout, pages, responsive CSS
│       ├── test/                      Fixtures, renderApp, setup, stompMock
│       ├── toast/                     ToastProvider / notifications
│       └── utils/                     Formatting and validation helpers
├── docs/screenshots/                  25 real application screenshots organized by feature
├── postman/
│   └── EyeROV-Equipment-Tracker.postman_collection.json
├── .env.example                       Environment variable template (no real secrets)
├── .gitignore
├── docker-compose.yml                 db (Postgres 17), backend (8080), frontend (nginx -> 3000)
└── README.md
```

---

## Prerequisites

- **Java 21** (e.g., Eclipse Temurin 21)
- **Node.js 22+** and **npm**
- **Docker Desktop** (required for PostgreSQL, Docker Compose, and Testcontainers backend tests)
- **Git**
- Optional IDEs: **IntelliJ IDEA** (Backend) and **VS Code** (Frontend)

---

## Environment Configuration

Copy `.env.example` to `.env` in the repository root and fill in the empty secret values. `.env` is gitignored and must never be committed.

| Variable | Default / Example | Required | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_DB` | `eyerov` | Yes | PostgreSQL database name |
| `POSTGRES_USER` | `eyerov` | Yes | PostgreSQL username |
| `POSTGRES_PASSWORD` | *(set locally)* | Yes | PostgreSQL password |
| `POSTGRES_PORT` | `5432` *(or e.g. `55432`)* | No | Host port mapped to container port `5432` |
| `JWT_SECRET` | *(32+ random chars)* | Yes | HS256 signing secret |
| `JWT_ISSUER` | `https://eyerov.local` | No | Expected JWT `iss` claim |
| `JWT_TTL` | `PT15M` | No | Access token lifetime (ISO-8601 duration) |
| `APP_ADMIN_USERNAME` | `admin` | Yes | Bootstrap username created at startup if absent |
| `APP_ADMIN_PASSWORD` | *(8–72 chars)* | Yes | Bootstrap password (BCrypt-hashed in DB) |
| `CORS_ALLOWED_ORIGINS` | `http://localhost:5173` | No | Comma-separated origins for direct cross-origin calls |
| `FRONTEND_PORT` | `3000` | No | Host port for the nginx-served frontend in Compose |
| `RATE_LIMIT_ENABLED` | `true` | No | Enables/disables Bucket4j rate limiting |
| `RATE_LIMIT_TRUST_PROXY` | `false` (`true` in Compose) | No | Trust `X-Real-IP` only behind nginx |
| `RATE_LIMIT_LOGIN_CAPACITY` | `5` | No | Max login requests per period per IP |
| `RATE_LIMIT_LOGIN_PERIOD` | `PT1M` | No | Login rate-limit window |
| `RATE_LIMIT_API_CAPACITY` | `120` | No | Max `/api/**` requests per period per user |
| `RATE_LIMIT_API_PERIOD` | `PT1M` | No | API rate-limit window |

---

## Local Setup (VS Code + IntelliJ IDEA)

Use this workflow when running the backend in **IntelliJ IDEA** (or PowerShell) and the frontend in **VS Code**, while PostgreSQL runs in Docker.

### 1. Clone and configure `.env`

```powershell
git clone https://github.com/Jaygajjar52/EyeROV-Assignment.git
cd EyeROV-Assignment
Copy-Item .env.example .env
# Edit .env and set POSTGRES_PASSWORD, JWT_SECRET (32+ chars), and APP_ADMIN_PASSWORD (8-72 chars)
```

### 2. Start PostgreSQL

```powershell
docker compose up -d db
```

PostgreSQL listens on `127.0.0.1:<POSTGRES_PORT>` (default `5432`).

### 3. Run the Backend (IntelliJ IDEA or Terminal)

**Option A — IntelliJ IDEA**
1. Open the `Backend/` folder in IntelliJ IDEA and confirm Project SDK is **Java 21**.
2. Wait for Maven sync to finish.
3. Open `Run → Edit Configurations...` for `EyeRovTrackerApplication`.
4. Add the environment variables from your root `.env` file (`POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_PORT`, `JWT_SECRET`, `APP_ADMIN_USERNAME`, `APP_ADMIN_PASSWORD`, `CORS_ALLOWED_ORIGINS`).
5. Click **Run**.

**Option B — PowerShell terminal inside `Backend/`**

```powershell
Get-Content ..\.env | ForEach-Object { if ($_ -match '^\s*([^#][^=]*?)\s*=\s*(.*)\s*$') { Set-Item -Path "Env:$($matches[1])" -Value $matches[2].Trim() } }; .\mvnw.cmd spring-boot:run
```

Verify backend health:

```powershell
Invoke-RestMethod http://localhost:8080/actuator/health
# Expected: {"status":"UP"}
```

### 4. Run the Frontend (VS Code)

Open `Frontend/` in VS Code and run:

```powershell
npm install
npm run dev
```

No `Frontend/.env` is needed in local development because `vite.config.ts` proxies `/api` and `/ws` to `http://localhost:8080` and strips the same-origin `Origin` header.

Open **`http://localhost:5173`** and sign in with `APP_ADMIN_USERNAME` / `APP_ADMIN_PASSWORD` from `.env`.

---

## Docker Compose Setup

Run the entire stack (PostgreSQL 17 + Spring Boot backend + nginx-served React frontend) with a single command:

```powershell
Copy-Item .env.example .env
# Fill in POSTGRES_PASSWORD, JWT_SECRET, and APP_ADMIN_PASSWORD in .env

docker compose config --quiet
docker compose up -d --build
```

- **App URL:** `http://localhost:3000` (or `http://localhost:<FRONTEND_PORT>`)
- **Backend container:** internal port `8080` (not exposed directly to the host; proxied via nginx at `/api/` and `/ws`)
- **Database container:** `127.0.0.1:<POSTGRES_PORT>:5432` with persistent volume `db_data`

Useful lifecycle commands:

```powershell
docker compose ps
docker compose logs -f backend
docker compose stop backend frontend   # Keep only db running for local IDE dev
docker compose down                    # Stop and remove containers (keeps db_data volume)
```

---

## Database Design

Schema changes are managed by **Liquibase** (`Backend/src/main/resources/db/changelog/db.changelog-master.yaml`):
- `001-create-equipment-tables.sql`: creates `equipment_types`, `equipment`, and `equipment_status_history` with named constraints and indexes.
- `002-seed-equipment-types.sql`: seeds `AUV`, `Camera`, `Manipulator`, `ROV`, and `Sensor`.
- `003-create-users-and-history-actor.sql`: creates `users` and adds required `equipment_status_history.changed_by` FK (`ON DELETE RESTRICT`).

```mermaid
erDiagram
    equipment_types ||--o{ equipment : "classifies"
    equipment ||--o{ equipment_status_history : "records"
    users ||--o{ equipment_status_history : "changed_by"

    equipment_types {
        bigint id PK
        varchar name UK "NOT NULL"
    }
    equipment {
        bigint id PK
        varchar name "NOT NULL (max 100)"
        bigint type_id FK "NOT NULL"
        varchar status "AVAILABLE | IN_USE | MAINTENANCE | RETIRED"
        bigint version "NOT NULL (optimistic lock)"
        timestamptz created_at "NOT NULL"
        timestamptz updated_at "NOT NULL"
        timestamptz deleted_at "NULL = active (soft delete)"
    }
    equipment_status_history {
        bigint id PK
        bigint equipment_id FK "ON DELETE RESTRICT"
        varchar previous_status "NULL on creation"
        varchar new_status "NOT NULL"
        bigint changed_by FK "NOT NULL, ON DELETE RESTRICT"
        timestamptz changed_at "NOT NULL"
    }
    users {
        bigint id PK
        varchar username UK "NOT NULL"
        varchar password_hash "NOT NULL (BCrypt)"
        timestamptz created_at "NOT NULL"
    }
```

- All normal queries filter `deleted_at IS NULL`, keeping soft-deleted rows and their audit history intact.
- Hibernate validates the schema on startup (`ddl-auto=validate`). Never modify an already-applied Liquibase changeset; append a new changeset instead.

---

## REST API Documentation

All endpoints under `/api/**` require `Authorization: Bearer <token>` except `POST /api/auth/login`.

| Method | Path | Auth | Success | Description |
| --- | --- | --- | --- | --- |
| `GET` | `/actuator/health` | Public | `200` | Backend health check (`show-details: never`) |
| `POST` | `/api/auth/login` | Public | `200` | Authenticate and return JWT + user info |
| `GET` | `/api/equipment-types` | Bearer | `200` | List seeded equipment types |
| `GET` | `/api/equipment` | Bearer | `200` | Paginated list (`page`, `size`, `status`, `typeId`, `q`) |
| `GET` | `/api/equipment/{id}` | Bearer | `200` | Fetch a single active equipment item |
| `POST` | `/api/equipment` | Bearer | `201` + `Location` | Create equipment and initial history row |
| `PUT` | `/api/equipment/{id}` | Bearer | `200` | Update details/status (requires current `version`) |
| `DELETE` | `/api/equipment/{id}?version={v}` | Bearer | `204` | Soft-delete item (requires current `version`) |
| `GET` | `/api/equipment/{id}/history` | Bearer | `200` | Paginated status history (`page`, `size`) |

### Key request / response payloads

`POST /api/auth/login`
```json
{ "username": "admin", "password": "<password>" }
```
Response `200 OK`:
```json
{
  "token": "<hs256-jwt>",
  "tokenType": "Bearer",
  "expiresAt": "2026-12-23T11:30:00Z",
  "user": { "id": 1, "username": "admin" }
}
```

`POST /api/equipment`
```json
{ "name": "Falcon ROV", "typeId": 4, "status": "AVAILABLE" }
```

`PUT /api/equipment/{id}`
```json
{ "name": "Falcon ROV", "typeId": 4, "status": "IN_USE", "version": 0 }
```

---

## Authentication and Security

- **Password storage:** BCrypt hashes only; unknown usernames still run a BCrypt check against a dummy hash before returning the same generic `401`.
- **Stateless JWT:** HS256 signed with `JWT_SECRET` (minimum 32 bytes), validated for signature, issuer, and expiry (`PT15M` default). No HTTP sessions, form login, or basic auth.
- **CSRF:** Disabled intentionally because tokens travel only in the `Authorization` header (never cookies).
- **CORS:** Configured only for `/api/**` with explicit `CORS_ALLOWED_ORIGINS`, methods (`GET`, `POST`, `PUT`, `DELETE`, `OPTIONS`), headers (`Authorization`, `Content-Type`, `Accept`), and exposed `Location`.
- **WebSocket auth:** `StompAuthInterceptor` validates the Bearer JWT on the STOMP `CONNECT` frame, restricts subscriptions strictly to `/topic/equipment`, and rejects client `SEND` frames so events cannot be forged.
- **Browser token storage:** Stored in `sessionStorage` under `eyerov.auth.session` (cleared on sign-out, expiry, tab close, or any `401` response).

---

## Real-Time WebSocket Updates

```mermaid
sequenceDiagram
    participant Tab1 as Browser Tab 1
    participant Tab2 as Browser Tab 2
    participant API as EquipmentController / Service
    participant DB as PostgreSQL
    participant WS as STOMP Broker (/ws)

    Tab1->>WS: CONNECT (Authorization: Bearer JWT)
    Tab2->>WS: CONNECT (Authorization: Bearer JWT)
    Tab1->>WS: SUBSCRIBE /topic/equipment
    Tab2->>WS: SUBSCRIBE /topic/equipment
    Tab1->>API: PUT /api/equipment/{id} (status=IN_USE, version=1)
    API->>DB: UPDATE equipment + INSERT history
    DB-->>API: COMMIT
    API-->>WS: AFTER_COMMIT EquipmentEvent (v2)
    WS-->>Tab1: MESSAGE /topic/equipment (UPDATED, v2)
    WS-->>Tab2: MESSAGE /topic/equipment (UPDATED, v2)
    Tab2->>API: GET /api/equipment (auto-refetch)
    API-->>Tab2: 200 OK (latest data)
```

- **Endpoint:** `/ws` (native WebSocket, proxied by nginx in Docker and Vite in dev).
- **Topic:** `/topic/equipment` (read-only for clients).
- **Transaction safety:** Events publish only via `@TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)`. Rolled-back transactions never broadcast.
- **Reconnect resync:** `LiveUpdatesProvider` uses exponential backoff (`1s` to `15s`) and automatically triggers `onReconnect` listeners to refetch active list/detail/history views so no missed updates are lost.

---

## Rate Limiting and Error Handling

**Bucket4j rate limits** (`RateLimitFilter` + `KeyedRateLimiter`, bounded at 10,000 keys with 10-minute idle TTL):
- `POST /api/auth/login`: `5` requests / minute per client IP (`X-Real-IP` trusted only when `RATE_LIMIT_TRUST_PROXY=true`).
- All other `/api/**`: `120` requests / minute per authenticated username (or per client IP for unauthenticated calls).

**Error matrix (RFC 9457 `ProblemDetail` JSON)**

| HTTP Status | Scenario |
| --- | --- |
| `400 Bad Request` | Blank/too-long name, invalid enum/type, bad query params, malformed JSON |
| `401 Unauthorized` | Invalid credentials, missing/expired/invalid JWT |
| `403 Forbidden` | Forbidden access or disallowed origin |
| `404 Not Found` | Unknown ID, soft-deleted equipment, missing type/user, double delete |
| `409 Conflict` | Stale `version`, concurrent update, or transitioning away from `RETIRED` |
| `429 Too Many Requests` | Rate limit exceeded (includes `Retry-After` header) |
| `500 Internal Server Error` | Unexpected server error (safe generic message, no stack trace) |

---

## Testing and Verification

### Backend (`Backend/`) — Testcontainers PostgreSQL 17
Requires Docker Desktop running:

```powershell
cd Backend
.\mvnw.cmd test
```

Latest verified result:
- **`Tests run: 33, Failures: 0, Errors: 0, Skipped: 0`** (`BUILD SUCCESS`)
- Suites: `ApiIntegrationTest`, `PersistenceIntegrationTest`, `RateLimitIntegrationTest`, `WebSocketIntegrationTest`, `KeyedRateLimiterTest`.

### Frontend (`Frontend/`) — Vitest, TypeScript, ESLint

```powershell
cd Frontend
npm test
npm run build
npm run lint
```

Latest verified results:
- **Vitest:** `8 test files passed (8)`, `64 tests passed (64)`.
- **Build:** `tsc --noEmit && vite build` succeeded (`84 modules transformed`).
- **ESLint:** Passed with zero errors or warnings.

### Live Full-Stack Smoke Test
Executed against the running Docker Compose stack (`http://127.0.0.1:3000`) through nginx:
- **25 / 25 API checks passed** covering frontend HTML & SPA fallback, unauthenticated/invalid-token `401`, invalid login `401`, login `200`, types `200`, empty list pagination, blank validation `400`, create `201` + `Location`, get `200`, search/status/type filters `200`, initial history `200`, update & version bump `200`, history after update `200`, stale version `409`, transition to `RETIRED` `200`, leaving `RETIRED` `409`, retired metadata edit `200`, stale delete `409`, soft delete `204`, get/history/delete after delete `404`, and authenticated unknown route `404`.
- **23 / 23 live browser checks passed** across two isolated browser contexts using the nginx `/ws` STOMP proxy: live create/update/delete propagation, cross-user toasts, detail status/version/history refresh, `Reconnecting` → `Live` recovery after backend container recreation, mobile header layout, and no unexpected console, page, or network errors.
- **5 / 5 rate-limit checks passed** through nginx: per-IP login `429` + `Retry-After`, per-username API `429` + `Retry-After`, username isolation, and unauthenticated `401` while limited.

---

## Postman Collection

Import [postman/EyeROV-Equipment-Tracker.postman_collection.json](postman/EyeROV-Equipment-Tracker.postman_collection.json) into Postman:
1. Set collection variables `baseUrl` (`http://localhost:3000` for Docker or `http://localhost:8080` for local backend), `username`, and `password`.
2. Run **Auth → Login** (test script saves `token` automatically).
3. Run **Equipment Types → List Equipment Types**, then **Equipment → Create Equipment** (saves `equipmentId` and `version` automatically).
4. Execute **Get**, **Update**, **History**, and **Delete** requests in sequence.

---

## Known Limitations and Future Improvements

- **Spring Boot 3.5.x support window:** Pinned to `3.5.16` to match the assignment's Spring Boot 3.5.x requirement; upgrade before long-term production use.
- **Single-instance in-memory state:** Bucket4j rate limiting and the STOMP simple broker are in memory per instance. Horizontal scaling would require a distributed Bucket4j backend and an external broker (e.g., RabbitMQ/ActiveMQ).
- **Best-effort event broadcast:** Events publish after DB commit directly from the JVM; a crash between DB commit and WebSocket send can drop an event. A transactional outbox pattern is documented as future work.
- **Authentication scope:** Supports the bootstrapped user from environment variables (no self-registration, multi-role `USER`/`ADMIN` RBAC, password-change endpoint, refresh tokens, or revocation list). An open WebSocket can outlive its JWT expiry until disconnect/reconnect.
- **Fixed UI page size:** Equipment list and history default to 10 items per page without a page-size selector.
- **Browser E2E tests:** Component tests use Vitest + mocked API/STOMP; Playwright was used ad-hoc for screenshot capture rather than as a committed CI E2E suite.

---

## Assignment Requirements Checklist

- [x] Add, edit, delete (soft delete), and list equipment with name, type, and status
- [x] PostgreSQL persistence with Liquibase migrations (`001`–`003`)
- [x] Status lifecycle (`AVAILABLE`, `IN_USE`, `MAINTENANCE`, `RETIRED`) with audit history
- [x] Search, status/type filtering, and pagination
- [x] Live updates across open browser tabs via authenticated WebSockets (STOMP)
- [x] Automatic reconnect with view resync
- [x] Bonus: Login with BCrypt + stateless HS256 JWT
- [x] Bonus: Full Docker & Docker Compose setup with nginx reverse proxy and health checks
- [x] Rate limiting (`Bucket4j`), RFC 9457 error handling, optimistic locking (`@Version`)
- [x] Automated backend (Testcontainers) and frontend (Vitest) test suites
- [x] Ready-to-import Postman collection
- [x] Comprehensive README with real application screenshots

---

## AI Usage Disclosure

AI coding assistants were used during development of this project:
- **OpenCode** assisted with drafting the Phase 1–4 backend, frontend, Liquibase migrations, Bucket4j rate limiting, STOMP WebSocket implementation, Docker Compose setup, and initial test suites.
- **Antigravity** assisted with adding reconnect refetch handling in the live-update layer, creating the Postman collection, running backend/frontend tests and the live full-stack smoke test, capturing real application screenshots via headless Microsoft Edge, upgrading this README, and verifying repository hygiene before pushing.

All reported build, test, lint, smoke-test, and screenshot results come from commands executed directly on the local project. No screenshots or test results were fabricated.

---

## Author and Submission

- **Project:** EyeROV Equipment Tracker
- **Organization:** EyeROV
- **Assignment:** Full-Stack Software Engineering Take-Home Assignment
- **Submission Contact:** [merina.k@eyerov.com](mailto:merina.k@eyerov.com)
- **GitHub Repository:** [https://github.com/Jaygajjar52/EyeROV-Assignment](https://github.com/Jaygajjar52/EyeROV-Assignment)
