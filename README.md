# ApplyWise

ApplyWise is an AI-powered career-readiness platform that helps students and fresh graduates turn their real experience into job-ready evidence.

This repository currently contains **Step 1: Project foundation** only:

- Spring Boot backend with `GET /api/health`.
- React + TypeScript frontend that checks backend connectivity through the Vite proxy.
- Local PostgreSQL via Docker Compose and a Flyway baseline migration.
- Environment placeholders and documentation.

Authentication, AI integration, resume processing, and analysis features are intentionally not implemented yet. Milestone 1 is restricted to synthetic resumes and fictional job descriptions and is not intended for public deployment.

See [docs/architecture.md](docs/architecture.md) for the approved architecture and Milestone 1 plan.

## Prerequisites

- Java 21 or newer (developed and checked with Java 23).
- Node.js 20.19+ or 22.12+ (checked with Node 25).
- Docker with Docker Compose.
- Maven is **not** required; use the included Maven Wrapper (`mvnw` / `mvnw.cmd`).

## Quick start

### 1. Configure local environment

PowerShell:

```powershell
Copy-Item .env.example .env
Copy-Item frontend\.env.example frontend\.env
```

Edit `.env` and replace `POSTGRES_PASSWORD` with a local-only password. Never commit `.env` files. `frontend/.env` only needs changing if the backend does not run on `http://localhost:8080`.

### 2. Start PostgreSQL

```powershell
docker compose --env-file .env -f infra/compose.yaml up -d
```

Check container health:

```powershell
docker compose --env-file .env -f infra/compose.yaml ps
```

Stop the database without deleting data:

```powershell
docker compose --env-file .env -f infra/compose.yaml down
```

Delete the local database volume as well:

```powershell
docker compose --env-file .env -f infra/compose.yaml down -v
```

### 3. Run the Spring Boot backend

The backend reads its database settings from environment variables. Use the same password you put in `.env`; the other defaults match `.env.example`.

```powershell
$env:POSTGRES_PASSWORD = "your-local-password"
.\backend\mvnw.cmd -f backend\pom.xml spring-boot:run
```

If you changed `POSTGRES_DB`, `POSTGRES_USER`, or `POSTGRES_PORT`, export those variables too. `BACKEND_PORT` and `JDBC_DATABASE_URL` are optional overrides.

Bash equivalent:

```bash
set -a
source .env
set +a
sh backend/mvnw -f backend/pom.xml spring-boot:run
```

Flyway applies `backend/src/main/resources/db/migration/V1__baseline.sql` when the backend connects to PostgreSQL.

Backend health check:

```powershell
curl.exe http://localhost:8080/api/health
```

Expected response:

```json
{"status":"UP","service":"applywise-backend"}
```

### 4. Run the React frontend

In a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. The page requests `/api/health`, which Vite proxies to `API_PROXY_TARGET` (default `http://localhost:8080`), and shows whether the backend is connected.

If you change the backend port, update `API_PROXY_TARGET` in `frontend/.env`.

## Useful checks

```powershell
.\backend\mvnw.cmd -f backend\pom.xml test
npm --prefix frontend run build
```

## Environment variables

| Variable | Used by | Purpose | Default |
|---|---|---|---|
| `POSTGRES_DB` | Compose, backend | Database name | `applywise` |
| `POSTGRES_USER` | Compose, backend | Database user | `applywise` |
| `POSTGRES_PASSWORD` | Compose, backend | Database password; required, no default | — |
| `POSTGRES_PORT` | Compose, backend URL | Host port for PostgreSQL | `5432` |
| `BACKEND_PORT` | Backend | HTTP port | `8080` |
| `JDBC_DATABASE_URL` | Backend | Full JDBC URL override | Built from PostgreSQL variables |
| `API_PROXY_TARGET` | Frontend dev server | Target for `/api` proxy; not exposed to browser code | `http://localhost:8080` |

No Gemini or other AI credentials are needed for Step 1.
