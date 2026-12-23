# EyeROV Equipment Tracker

Incremental full-stack assignment project for tracking EyeROV equipment, statuses, and status
history. The repository contains the complete **Phase 4** full-stack implementation: PostgreSQL
persistence with Liquibase migrations, JWT authentication, authenticated equipment REST API with
versioned updates and audit history, WebSocket STOMP live updates with reconnect resync, Bucket4j
rate limiting, the React/Vite/TypeScript frontend, a Postman collection, and full Docker Compose
orchestration with an nginx reverse proxy.

## Current status

Implemented in Phase 1:

- Spring Boot 3.5.16 backend on Java 21 with Maven Wrapper (`Backend/`).
- PostgreSQL 17 service in `docker-compose.yml` with a health check and a localhost-only port bind.
- Liquibase master changelog and SQL-formatted changesets for the `equipment_types`, `equipment`,
  and `equipment_status_history` tables, plus the five seed equipment types (`AUV`, `Camera`,
  `Manipulator`, `ROV`, `Sensor`).
- JPA entities and Spring Data repositories with Hibernate schema validation
  (`spring.jpa.hibernate.ddl-auto=validate`) and `open-in-view=false`.

Implemented in Phase 2:

- Liquibase changeset `003-create-users-and-history-actor.sql`: `users` table (unique username,
  BCrypt hash, timestamps) and required `equipment_status_history.changed_by` foreign key
  (`ON DELETE RESTRICT`).
- Environment-driven bootstrap admin user (`AdminUserBootstrap`): created at startup only when the
  username does not exist yet, with a BCrypt-hashed password. No passwords or real secrets are
  stored in Git or in migrations.
- `POST /api/auth/login` issuing a signed HS256 JWT (issuer, subject = user id, `username` claim,
  issued-at, expiry; 15-minute TTL by default).
- Stateless Spring Security configuration using OAuth2 Resource Server JWT validation: BCrypt
  password checks, generic invalid-credentials errors with a dummy hash check for unknown users,
  JSON ProblemDetail for 401/403, explicit CORS origins, no sessions, no form/basic login, and CSRF
  disabled for bearer-header-only authentication.
- Authenticated REST API: equipment types list, paginated equipment list with status/type/search
  filters, create (201 + `Location` + initial history entry), read, update with explicit version
  check and status history, soft delete (204, row and history retained), and paginated history
  with the acting username.
- Business rules: status changes away from `RETIRED` are rejected with 409 while metadata edits on
  retired equipment remain allowed; stale versions and concurrent-write optimistic lock failures
  return 409; unknown equipment, type, or actor returns 404; deleted equipment and its history
  return 404.
- Centralized RFC 9457 ProblemDetail error responses for validation, framework, authentication,
  authorization, conflict, and unexpected errors.
- Integration tests against an ephemeral Testcontainers PostgreSQL database: 14 API tests and
  10 persistence tests (24 total).

Implemented in Phase 3 (frontend; no backend or Liquibase changes):

- React 19 + Vite 8 + TypeScript 5.9 single-page client in `Frontend/` with no external UI library
  or web fonts; hand-written CSS design system with an ocean-inspired navy/teal theme.
- Login page (`/login`): client-side validation, `POST /api/auth/login`, generic invalid-credentials
  and mapped validation errors, show/hide password toggle, return to the originally requested
  protected route, and an expired-session notice.
- Authentication state: the login response (`token`, `tokenType`, `expiresAt`, and
  `{id, username}` only — never the password) is kept in `sessionStorage` under
  `eyerov.auth.session`. The stored session is shape- and expiry-checked on load, cleared on sign
  out, timed out at expiry, and cleared automatically when an authenticated request receives 401.
  Protected routes redirect to `/login` and return to the requested path afterwards.
- Equipment list page (`/equipment`): server-side pagination (10 per page), debounced name search
  (300 ms), status and equipment-type filters stored in the URL query string, clear-filters
  actions, onboarding and filtered-empty states, skeleton loading, and an app 404 page for unknown
  routes.
- Create and edit modal forms and a delete confirmation dialog: client-side validation, server
  validation messages mapped to fields, RETIRED status handling, and explicit 409 conflict
  recovery where "Reload latest" fetches the current server copy (and forces a fresh edit) before
  retrying.
- Equipment detail page (`/equipment/:id`): metadata, version and type badges, status history
  timeline with pagination, edit and delete actions, back-link that preserves the previous list URL,
  and a not-found state for invalid, missing, or soft-deleted ids.
- Shared API client: attaches the bearer token, parses RFC 9457 ProblemDetail responses (including
  field errors) into typed errors, handles `204 No Content`, 401 session clearing, network failures,
  and abort signals.
- Accessible, responsive UI: keyboard-friendly focus-trapped dialogs (Tab trap, Escape close when
  idle, focus restore, body scroll lock), labeled controls and live regions, reduced-motion support,
  and layouts verified down to 390 px wide.
- Frontend tests (Vitest, Testing Library, jsdom): 6 files, 46 tests. ESLint passes, the TypeScript
  production build succeeds (60 modules; 28.71 kB CSS / 307.80 kB JS, 7.34 kB / 94.77 kB gzipped),
  and a temporary headless-Edge smoke run through `npm run preview` and the Vite `/api` proxy
  passed 49/49 checks against the running backend.

Implemented in Phase 4 (live updates, rate limiting, full Docker Compose, Postman collection):

- **WebSocket STOMP live updates** (`/ws`, topic `/topic/equipment`):
  - `StompAuthInterceptor` authenticates `STOMP CONNECT` frames using the same JWT `JwtDecoder` as
    the REST API, restricts subscriptions strictly to `/topic/equipment`, and rejects client `SEND`
    frames so events cannot be spoofed.
  - `EquipmentLiveUpdates` listens with `@TransactionalEventListener(phase = AFTER_COMMIT)` so
    rolled-back transactions never broadcast, and delivery errors are logged without failing the
    committed HTTP request.
  - Frontend `LiveUpdatesProvider` uses `@stomp/stompjs` with exponential backoff reconnection,
    connection status indicator (`Connecting…`, `Live`, `Reconnecting…`, `Offline`), toast alerts
    for other users' changes, automatic list/detail/history refresh on events, and automatic
    refetch after every reconnect so changes missed while disconnected are resynced.
- **Bucket4j in-memory rate limiting** (`RateLimitFilter` + `KeyedRateLimiter`):
  - Login (`POST /api/auth/login`): default 5 requests per minute per client IP.
  - Other `/api/**` calls: default 120 requests per minute per authenticated username.
  - Bounded expiring key store (`maxKeys = 10_000`, idle TTL 10 min) returning `429 Too Many
    Requests` as RFC 9457 `ProblemDetail` with `Retry-After`.
  - Uses `X-Real-IP` only when `RATE_LIMIT_TRUST_PROXY=true` (enabled in Compose because nginx
    overwrites `X-Real-IP` with `$remote_addr`).
- **Full-stack Docker Compose** (`docker-compose.yml`, `Backend/Dockerfile`, `Frontend/Dockerfile`,
  `Frontend/nginx/default.conf`):
  - Multi-stage backend build running as non-root user `app` with `/actuator/health` health check.
  - Multi-stage frontend build served by nginx proxying `/api/` and `/ws` to `backend:8080`,
    overwriting `X-Real-IP`, stripping same-origin `Origin`, and serving the SPA fallback.
  - Start everything from a fresh clone with: copy `.env.example` to `.env`, fill secrets, and run
    `docker compose up --build` (app available at `http://localhost:3000`).
- **Postman collection**: `postman/EyeROV-Equipment-Tracker.postman_collection.json` covering
  health check, login (saves JWT automatically), equipment types, CRUD (saves `equipmentId` and
  `version` automatically), history, and soft delete.
- **Verification**: 33 backend tests pass (`ApiIntegrationTest`, `PersistenceIntegrationTest`,
  `RateLimitIntegrationTest`, `WebSocketIntegrationTest`, `KeyedRateLimiterTest`) against real
  PostgreSQL 17 via Testcontainers, and 64 frontend tests pass (8 test files) with clean ESLint
  and TypeScript production build.

Not yet implemented (documented as known limitations): refresh tokens / token revocation,
multi-role RBAC / user-management APIs, and distributed rate limiting / message broker for
multi-instance deployments.

## Project layout

```text
.
|-- Backend/                        Spring Boot application and Maven Wrapper
|   |-- src/main/java/com/eyerov/tracker/
|   |   |-- auth/                   Security config, JWT service, login controller/service, 401/403 handlers
|   |   |-- common/                 ProblemDetail advice/types, exceptions, PageResponse
|   |   |-- equipment/              Entities, repositories, service, REST controller, DTOs
|   |   `-- user/                   User entity/repository, username rules, bootstrap admin runner
|   |-- src/main/resources/
|   |   |-- application.yml
|   |   `-- db/changelog/           Liquibase master changelog and SQL changesets 001-003
|   `-- src/test/
|       |-- java/                   Testcontainers PostgreSQL integration tests
|       `-- resources/application-test.yml   Test-only credentials and JWT secret
|-- Frontend/                       React 19 + Vite 8 + TypeScript SPA
|   |-- src/
|   |   |-- api/                    fetch client, ProblemDetail parsing, auth + equipment endpoints
|   |   |-- auth/                   sessionStorage session, AuthProvider/useAuth, route guard
|   |   |-- components/             modals, forms, filters, table, pagination, toasts, icons
|   |   |-- hooks/                  equipment types/list/detail/history data hooks
|   |   |-- pages/                  Login, Equipment list, Equipment detail, Not found
|   |   |-- styles/ + index.css     hand-written design system
|   |   |-- test/ + *.test.ts(x)    Vitest/Testing Library setup, fixtures, 46 tests
|   |   `-- utils/                  formatting and client-side validation
|   |-- .env.example                Frontend env template (no secrets)
|   |-- vite.config.ts              Vite dev/preview /api proxy + Vitest config
|   `-- package.json                npm scripts and pinned dependencies
|-- docker-compose.yml              PostgreSQL service (app services planned)
|-- .env.example                    Backend environment template (no real secrets)
`-- .gitignore                      Ignores .env, node_modules, build output, and IDE files
```

## Prerequisites

- Java 21 (verified with Temurin 21.0.11)
- Docker Desktop with Docker Compose (verified with Docker 29.7.2 and Compose v5.4.0)
- Node.js 20.19+ or 22.12+ for the frontend (verified with Node 22.17.0 and npm 10.9.2)
- No global Maven installation is required; use the Maven Wrapper in `Backend/`.

## Configuration

Copy `.env.example` to `.env` and fill in the empty values. `.env` is gitignored; never commit real
credentials or secrets.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `POSTGRES_DB` | yes (Compose) | `eyerov` in example | PostgreSQL database name |
| `POSTGRES_USER` | yes (Compose) | `eyerov` in example | PostgreSQL user |
| `POSTGRES_PASSWORD` | yes | empty in example | PostgreSQL password; generate a strong value |
| `POSTGRES_PORT` | no | `5432` | Host port published by Compose; change if 5432 is occupied |
| `SPRING_DATASOURCE_URL` | no | derived from `POSTGRES_PORT`/`POSTGRES_DB` | Explicit JDBC URL override |
| `SPRING_DATASOURCE_USERNAME` | no | derived from `POSTGRES_USER` | Explicit datasource user override |
| `SPRING_DATASOURCE_PASSWORD` | no | derived from `POSTGRES_PASSWORD` | Explicit datasource password override |
| `JWT_SECRET` | yes | none | HS256 signing secret, at least 32 UTF-8 bytes (use a long random value) |
| `JWT_ISSUER` | no | `https://eyerov.local` | `iss` claim and expected token issuer |
| `JWT_TTL` | no | `PT15M` | Access token lifetime as an ISO-8601 duration |
| `APP_ADMIN_USERNAME` | yes | none | Bootstrap admin username (3-50 chars: lowercase letters, digits, `.`, `_`, `-`; normalized to lowercase) |
| `APP_ADMIN_PASSWORD` | yes | none | Bootstrap admin password (at least 8 characters, at most 72 UTF-8 bytes) |
| `CORS_ALLOWED_ORIGINS` | no | `http://localhost:5173` | Comma-separated allowed browser origins for `/api/**` |
| `SERVER_PORT` | no | `8080` | Backend HTTP port |

The application fails fast at startup if `JWT_SECRET` or the bootstrap admin credentials are
missing or invalid. `APP_ADMIN_PASSWORD` is only used when creating the admin user; changing the
variable later does not overwrite an existing user's password.

### Frontend configuration

`Frontend/.env.example` documents the optional Vite variables; copy it to `Frontend/.env` only if
you need to override them. No frontend secrets exist.

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `VITE_API_BASE_URL` | no | empty (relative `/api`) | API base URL baked into the build. Leave blank to call the same origin through the Vite dev/preview proxy. Set it to the backend origin for a separately hosted build and add the frontend origin to `CORS_ALLOWED_ORIGINS`. |
| `VITE_PROXY_TARGET` | no | `http://localhost:8080` | Backend origin that the Vite dev (port 5173) and preview (port 4173) servers proxy `/api` requests to. |

The Vite dev and preview proxy forwards API requests server-side and strips the browser's `Origin`
header, so the backend's `CORS_ALLOWED_ORIGINS` only needs to list origins that call the backend
directly from a browser. The default `http://localhost:5173` stays configured for that case.

## Run locally

### 1. Start PostgreSQL

```powershell
docker compose up -d db
docker compose ps
```

The database is ready when the `db` service shows `healthy`.

### 2. Run the backend

`.env` is not loaded automatically by Spring Boot. Load it into the current shell before starting.
For example, in PowerShell:

```powershell
Get-Content .env | ForEach-Object {
    if ($_ -match '^([A-Z0-9_]+)=(.*)$') {
        Set-Item -Path "Env:$($matches[1])" -Value $matches[2]
    }
}

Set-Location Backend
.\mvnw.cmd spring-boot:run
```

On startup Liquibase applies changesets 001-003 (on a fresh database) and creates the bootstrap
admin user if it does not already exist. Check health at `http://localhost:8080/actuator/health`;
the expected response is `{"status":"UP"}`.

To run the packaged jar instead, build it with `.\mvnw.cmd clean package`, then run
`java -jar target\equipment-tracker-0.0.1-SNAPSHOT.jar` with the same environment variables.

### 3. Authenticate and call the API

```powershell
$login = Invoke-RestMethod -Method Post -Uri http://localhost:8080/api/auth/login `
    -ContentType 'application/json' `
    -Body (@{ username = 'admin'; password = '<APP_ADMIN_PASSWORD>' } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($login.token)" }

Invoke-RestMethod -Uri http://localhost:8080/api/equipment-types -Headers $headers
Invoke-RestMethod -Uri 'http://localhost:8080/api/equipment?page=0&size=20' -Headers $headers
```

### 4. Run the frontend

In a second terminal, with the backend running on `http://localhost:8080`:

```powershell
Set-Location Frontend
npm install
npm run dev
```

Open `http://localhost:5173` and sign in with the bootstrap admin credentials from `.env`. Vite
proxies `/api` to `VITE_PROXY_TARGET` (default `http://localhost:8080`); set that variable before
starting Vite if the backend listens elsewhere.

To exercise the production bundle instead:

```powershell
npm run build
npm run preview
```

`npm run preview` serves `dist/` at `http://localhost:4173` with SPA fallback and the same `/api`
proxy. For example, if the backend is on port 18080:
`$env:VITE_PROXY_TARGET = 'http://localhost:18080'; npm run preview`.

### 5. Run the backend tests

Docker must be running. Tests start their own disposable `postgres:17-alpine` Testcontainers
database and do not modify the Compose database. `src/test/resources/application-test.yml`
contains obvious test-only credentials and a test-only JWT secret; never reuse them.

```powershell
Set-Location Backend
.\mvnw.cmd clean verify
```

Test classes:

- `ApiIntegrationTest` (14 tests): login/JWT claims, invalid credentials, validation and
  ProblemDetail errors, protected endpoints, CORS, CRUD + history, pagination/filter/search,
  stale-version conflicts, RETIRED final rule, soft delete, framework errors, and concurrent
  optimistic-lock rejection.
- `PersistenceIntegrationTest` (10 tests): Liquibase changesets and seed data, entity persistence
  with the history actor, and database constraints.

### 6. Run the frontend checks

```powershell
Set-Location Frontend
npm test
npm run lint
npm run build
```

No backend or Docker container is needed for these commands. Unit and component tests mock the
network layer; the production build must type-check with `tsc --noEmit` first. Latest local results:

- `npm test`: 6 test files passed, 46 tests passed (7.55 s).
- `npm run lint` (`eslint .`): clean, exit code 0.
- `npm run build`: 60 modules transformed, `dist/index.html` 0.66 kB,
  `dist/assets/index-DV_8bRir.css` 28.71 kB (gzip 7.34 kB),
  `dist/assets/index-C2yXj0q5.js` 307.80 kB (gzip 94.77 kB).

Frontend test files:

- `src/api/client.test.ts` (11 tests): bearer header, JSON bodies, `auth: false`, ProblemDetail
  parsing, non-JSON and network errors, 204 handling, abort rethrow, 401 session clearing/event.
- `src/api/equipment.test.ts` (7 tests): endpoint paths, query-string building, POST/PUT/DELETE
  payloads, and history paging.
- `src/auth/storage.test.ts` (8 tests): saving/loading/clearing a session, malformed and invalid
  payloads, field normalization, expiry checks.
- `src/pages/LoginPage.test.tsx` (7 tests): validation, password toggle, invalid credentials,
  mapped validation errors, redirect after login, already-authenticated redirect, expired notice.
- `src/pages/EquipmentListPage.test.tsx` (7 tests): first page rendering, debounced search and
  filters in the URL, empty-filter state, pagination, create form, edit conflict recovery, delete
  conflict handling.
- `src/pages/EquipmentDetailPage.test.tsx` (6 tests): detail + history loading, invalid-id and 404
  states, RETIRED editing lock, history reset after status change, delete and return to list.

A separate live smoke run was executed against the built `dist/` served by `npm run preview`
(port 4173, proxying to the backend jar on port 18080) using headless Microsoft Edge driven by
`playwright-core`: 49 checks passed covering login (invalid and valid), empty state, create,
debounced search/filter/clear, detail and history, status edit, real 409 edit and delete conflicts
with "Reload latest", soft-deleted detail 404, unknown route, back-link filter preservation,
sign-out, console/page errors, and 390 px mobile overflow checks. The smoke script and screenshots
live outside the repository in a temporary directory and are not part of the deliverable.

## API overview

All endpoints except `POST /api/auth/login` and `GET /actuator/health` require
`Authorization: Bearer <token>`.

### Authentication

`POST /api/auth/login`

```json
{ "username": "admin", "password": "your-password" }
```

Success (200):

```json
{
  "token": "<JWT>",
  "tokenType": "Bearer",
  "expiresAt": "2026-01-01T12:15:00Z",
  "user": { "id": 1, "username": "admin" }
}
```

Invalid credentials return 401 with `detail: "Invalid username or password."`. Usernames are
trimmed and lowercased, and login is case-insensitive for the username. Access tokens expire after
`JWT_TTL` (15 minutes by default); there is no refresh-token flow yet.

### Equipment endpoints

| Method | Path | Result |
| --- | --- | --- |
| `GET` | `/api/equipment-types` | List of `{ id, name }`, sorted by name |
| `GET` | `/api/equipment?page=0&size=20&status=&typeId=&q=` | `PageResponse<EquipmentResponse>`, newest first |
| `POST` | `/api/equipment` | 201 + `Location: /api/equipment/{id}` + created `EquipmentResponse` |
| `GET` | `/api/equipment/{id}` | `EquipmentResponse` (404 if missing or soft-deleted) |
| `PUT` | `/api/equipment/{id}` | Updated `EquipmentResponse`; requires the current `version` |
| `DELETE` | `/api/equipment/{id}?version=N` | 204 No Content; soft delete with version check |
| `GET` | `/api/equipment/{id}/history?page=0&size=20` | `PageResponse<EquipmentHistoryResponse>`, newest first |

Request bodies:

- Create: `{ "name": "...", "typeId": 1, "status": "AVAILABLE" }` — `status` is optional and
  defaults to `AVAILABLE`; any valid status, including `RETIRED`, may be chosen. Names are
  trimmed, must be non-blank, and are limited to 100 characters.
- Update: `{ "name": "...", "typeId": 1, "status": "IN_USE", "version": 0 }` — all fields are
  required.

Response shapes:

- `EquipmentResponse`: `{ id, name, typeId, typeName, status, version, createdAt, updatedAt }`
- `EquipmentHistoryResponse`: `{ id, equipmentId, previousStatus, newStatus, changedBy, changedAt }`
  — `previousStatus` is `null` for the creation entry; `changedBy` is the username.
- `PageResponse<T>`: `{ content, page, size, totalElements, totalPages, first, last }`

Valid statuses: `AVAILABLE`, `IN_USE`, `MAINTENANCE`, `RETIRED`.

Query behavior for `GET /api/equipment`:

- `page` must be >= 0; `size` must be between 1 and 100.
- `status` and `typeId` are optional exact filters; an unknown positive `typeId` simply yields
  an empty page.
- `q` is optional; it is trimmed and matched as a case-insensitive literal substring of the name
  (`%` and `_` are treated literally, not as SQL wildcards).
- Deleted equipment is excluded from lists and cannot be fetched or updated.

Business rules:

- Creating equipment appends an initial history entry (`previousStatus = null`, `newStatus =`
  chosen status) attributed to the authenticated user.
- Updating metadata or status increments `version`. A history entry is appended only when the
  status actually changes; a same-status update adds no history entry.
- Sending an outdated `version` returns 409 without changing the row or adding history. A
  concurrent write that loses the JPA optimistic-lock race also returns 409.
- `RETIRED` is final: changing a retired item's status to anything else returns 409, while
  renaming or changing its type while staying `RETIRED` is allowed.
- `DELETE` sets `deleted_at` and increments `version`; the row and its history remain in the
  database, but the equipment and its history return 404 afterwards.

### Error responses

Errors use RFC 9457 `ProblemDetail` (`Content-Type: application/problem+json`) with `type`, `title`,
`status`, `detail`, and `instance`. Validation failures (400) also include
`errors: [{ "field": "...", "message": "..." }]`.

| Status | `type` |
| --- | --- |
| 400 | `urn:eyerov:problem:bad-request` or `urn:eyerov:problem:validation` |
| 401 | `urn:eyerov:problem:unauthorized` |
| 403 | `urn:eyerov:problem:forbidden` |
| 404 | `urn:eyerov:problem:not-found` |
| 405 | `urn:eyerov:problem:method-not-allowed` |
| 409 | `urn:eyerov:problem:conflict` |
| 415 | `urn:eyerov:problem:unsupported-media-type` |
| 500 | `urn:eyerov:problem:internal-error` |

401 responses from the security layer include `WWW-Authenticate: Bearer`. Unexpected 500 errors
are logged server-side and return a generic detail without stack traces or internal messages.

## Frontend overview

`Frontend/` is a Vite 8 single-page application built with React 19, React Router 7, and
TypeScript 5.9. It uses `fetch` through a small typed client and hand-written CSS; there is no
state-management library, UI component library, or web-font dependency.

| Route | Screen |
| --- | --- |
| `/login` | Sign-in form; redirects authenticated users to `/equipment` (or the originally requested protected path). |
| `/equipment` | Inventory list with URL-driven `page`, `q`, `status`, and `typeId` parameters (page size 10). |
| `/equipment/:id` | Equipment detail plus paged status history (page size 10). |
| anything else | In-app not-found page with a link back to `/equipment`. |

Behavior worth knowing:

- Filters are sent to the backend, so search and filtering happen server-side. `q` is debounced
  for 300 ms; clearing filters resets both the URL query string and the search input.
- Create opens a modal from the list; edit and delete are available from both the list and the
  detail page. Successful mutations show a toast and refetch the affected data.
- A stale `version` (409) never silently overwrites data. Edit conflicts show a "Save conflict"
  alert with "Reload latest", which loads the server's current record, refills the form, and asks
  the user to review and save a fresh edit. Delete conflicts show the conflict with "Reload latest";
  reloading refreshes the record and closes the dialog so the user can confirm deletion again
  against the latest version.
- Equipment in `RETIRED` status locks the status selector in the edit form; metadata edits remain
  allowed, matching the backend rule. The backend remains the source of truth for all validation.
- The history timeline shows creation and each status transition with actor and local timestamp;
  after a status change, history returns to page 1 and refetches.
- When an authenticated request receives 401 (for example an expired token), the stored session is
  cleared, the user is sent to `/login` with an expired-session notice, and the requested protected
  path is restored after signing in again.
- Unknown routes and missing or soft-deleted equipment render dedicated not-found screens instead
  of a blank page.

## Database migrations

- Master changelog: `Backend/src/main/resources/db/changelog/db.changelog-master.yaml`
- `001-create-equipment-tables.sql`: tables, named constraints, and partial indexes.
- `002-seed-equipment-types.sql`: seeds the five equipment types.
- `003-create-users-and-history-actor.sql`: creates `users` and adds the required `changed_by`
  column with a foreign key to `users(id)` (`ON DELETE RESTRICT`). It has rollback directives for
  local development.
- Never edit an applied changeset. Add a new changeset file and include it in the master changelog.
- Changeset 003 adds `changed_by` as `NOT NULL` without a backfill because Phase 1 had no API for
  writing history rows (the table is empty on existing Phase 1 databases). If history data existed,
  a backfill changeset would be required first.
- Seed data covers equipment types only. Users are created from environment configuration at
  startup; no credentials or password hashes are stored in Git or migrations.

## Security notes

- Passwords are stored as BCrypt hashes and never returned by any endpoint. Unknown usernames still
  perform a BCrypt comparison against a dummy hash before returning the same generic 401 response.
- JWTs are HS256-signed with `JWT_SECRET`, validated for signature, issuer, and expiry, and carry
  the user id in `sub` plus a `username` claim. The default lifetime is 15 minutes.
- Authentication is stateless: no server-side HTTP session is created, CSRF protection is disabled
  because tokens are sent only in the `Authorization` header (not cookies), and form/basic login and
  default logout are disabled.
- CORS is enabled only for `/api/**` and only for the configured origins, with methods
  `GET/POST/PUT/DELETE/OPTIONS`, request headers `Authorization/Content-Type/Accept`, and `Location`
  exposed for the `201 Created` response. Credentials mode is not enabled.
- `.env` is gitignored; `.env.example` and `application.yml` contain no real secrets. The values in
  `src/test/resources/application-test.yml` are for tests only.
- The frontend stores the signed-in session in `sessionStorage` under `eyerov.auth.session`
  (token, token type, expiry, and user id/username — never the password). `sessionStorage` is
  scoped to the tab and cleared when the tab closes; it is still readable by any script running in
  the page, so strict CSP headers and avoiding unsafe HTML injection remain important for
  production deployment. React's default escaping is used; no `dangerouslySetInnerHTML` is used.
- Tokens are sent only as `Authorization: Bearer` headers, never in URLs or cookies. A 401 on an
  authenticated request clears the stored session and emits an event handled by the auth provider.
- The Vite dev/preview proxy strips the browser `Origin` header before forwarding `/api` requests,
  because the browser sees those requests as same-origin. `CORS_ALLOWED_ORIGINS` therefore only
  governs direct cross-origin browser calls (for example when `VITE_API_BASE_URL` points at the
  backend origin).

## Known limitations

- Spring Boot 3.5.x is the final 3.5 line and no longer receives free/open-source support. The
  project pins 3.5.16 to meet the assignment's Spring Boot 3.5.x requirement, so dependency
  upgrades and security patching would be needed before production use.
- Rate limiting (`KeyedRateLimiter`) and STOMP simple message broker run in memory on a single
  backend instance. Scaling to multiple replicas would require a distributed Bucket4j backend and
  an external STOMP broker (e.g. RabbitMQ/ActiveMQ) or PostgreSQL transactional outbox.
- Because `EquipmentLiveUpdates` broadcasts after commit directly from the JVM, a crash between
  DB commit and WebSocket send can drop an event; a transactional outbox is future work.
- The frontend is verified by Vitest/Testing Library component tests with mocked API and STOMP
  clients; there is no committed Playwright/Cypress end-to-end browser test suite or CI pipeline
  yet. jsdom is pinned to `^29` for Node 22.17 compatibility.
- The frontend uses a fixed page size of 10 for both equipment and history and does not offer a
  page-size selector.
- Authentication supports only the single admin user bootstrapped from environment variables (plus
  any users inserted directly into the database). There is no self-registration, user-management
  API, password change endpoint, refresh token, or token revocation list. Rotating `JWT_SECRET`
  invalidates all existing tokens. An open WebSocket session can outlive its JWT expiry until the
  connection closes or reconnects (at which point `beforeConnect` checks stored session expiry).
- Tokens are short-lived bearer tokens kept in `sessionStorage`; HTTPS termination, security
  headers/CSP, and a refresh-token strategy are deployment concerns for production.
- Liquibase changeset 003 assumes `equipment_status_history` is empty on upgrade.

## AI usage

AI-assisted development is used for this project. AI coding assistants (OpenCode for Phases 1–4
foundation, and Antigravity for completing reconnect refetch, adding the Postman collection,
updating documentation, and final verification) were used to draft and implement the backend,
frontend, Docker Compose setup, tests, Postman collection, and this README.

Build, test, lint, and runtime results reported come from commands actually executed locally; the
human author remains responsible for reviewing all AI-generated changes and for the final
submission. During the Phase 3 live browser smoke run, two real issues were found and fixed: the
preview proxy forwarded the browser `Origin` header and triggered a 403 from the backend's CORS
allow-list (fixed in `Frontend/vite.config.ts` by stripping `Origin` on proxied requests), and the
mobile list page overflowed horizontally because a visually-hidden table header label escaped the
scroll container (fixed by making `.table-wrap` a positioned ancestor).
