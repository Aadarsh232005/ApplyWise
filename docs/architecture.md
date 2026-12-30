# ApplyWise Architecture

This document records the approved architecture and technical decisions for ApplyWise. It describes both the current foundation and the Milestone 1 design that later steps will implement.

## Current status

**Step 1 — Project foundation** is implemented. The repository currently contains:

- A Spring Boot backend with a single `GET /api/health` endpoint.
- A React + TypeScript frontend that checks backend connectivity through the Vite development proxy.
- Local PostgreSQL configuration in `infra/compose.yaml`.
- Flyway migrations with a baseline `V1__baseline.sql` migration.
- Environment placeholders and `.gitignore` files.

No authentication, AI integration, resume processing, job-description analysis, or other business feature is implemented yet.

## Product problem

Students and fresh graduates often cannot tell which requirements of a target job they can already prove, which ones their resume does not demonstrate yet, and what practical work would close the gap.

ApplyWise's unit of value is an **evidence-backed finding**:

> A job requirement with an exact job-description quote, linked to exact resume evidence where it exists, classified as demonstrated, partially demonstrated, or not yet demonstrated, with a short rationale.

Milestone 1 validates this core loop. Personalised learning tasks and interview preparation are deferred until the evidence model is trustworthy.

## Confirmed technical decisions

| Area | Decision |
|---|---|
| Backend | Java + Spring Boot, targeting Java 21. The current build uses Spring Boot 4.2.1. |
| Frontend | React + TypeScript single-page application, built with Vite. |
| Database | PostgreSQL as the system of record. Local development uses Docker Compose. |
| Architecture | Modular monolith. Feature packages inside one Spring Boot deployment; no microservices. |
| AI provider | Google Gemini API through Google AI Studio. |
| AI boundary | A provider-independent `AiGateway`; Gemini details remain inside a Gemini adapter. |
| Future provider | Ollama may be added later as an optional local adapter behind the same gateway. |
| Milestone 1 accounts | No login, account UI, sessions, or ownership model. |
| Milestone 1 data | Synthetic resumes and fictional job descriptions only. |
| First milestone | Evidence-based resume and job-description gap analysis. |

## System architecture

```text
+------------------------------+
| React + TypeScript SPA       |
| One gap-analysis workspace   |
+--------------+---------------+
               | JSON over HTTPS
               v
+------------------------------------------------------+
| Spring Boot modular monolith                         |
|                                                      |
|  documents        analysis                           |
|  ingestion   -->  prompts, pipeline, validation      |
|  snapshots        findings, persistence              |
|                         |                            |
|                    AiGateway                         |
|                    /       \                         |
|        Gemini adapter      Ollama adapter (later)    |
|        Google AI Studio                              |
+--------------------------+---------------------------+
                           |
                           v
                    +-------------+
                    | PostgreSQL  |
                    +-------------+
```

### Milestone 1 backend modules

- `documents` — accepts resume and job-description input, extracts text, normalizes it into an immutable snapshot, and stores metadata, checksums, and snapshots.
- `analysis` — owns prompts, the three-stage pipeline, finding statuses, evidence rules, quote verification, and analysis persistence.
- `ai` — owns the provider-neutral `AiGateway`, the Gemini adapter, provider configuration, timeouts, limited transport retries, and usage metadata.
- `shared` — minimal cross-cutting concerns such as the health endpoint and shared configuration.

Accounts, learning, and interview modules are added later, when those capabilities begin. They are not scaffolded as empty packages.

### Dependency direction

- The React SPA talks only to the backend API. It never calls Gemini or any other model provider directly.
- `analysis` depends on the `AiGateway` contract, not on Gemini-specific classes.
- The Gemini adapter is the only code that knows Gemini request and response formats.
- PostgreSQL is the system of record for documents, snapshots, analyses, evidence, findings, and provenance.
- Frontend code is organized by user-facing feature; it does not mirror backend layers.

## AI gateway and provider strategy

The `AiGateway` exposes a narrow, provider-neutral structured-generation operation:

```text
generateStructured(request) -> structured JSON + usage metadata
```

A request contains a task name, system instruction, clearly labelled input text, a JSON schema for the expected output, and basic output limits. Provider-specific options do not leak through the interface.

The Gemini adapter:

- Calls Gemini through Google AI Studio using a server-side API key from backend configuration (`GEMINI_API_KEY`).
- Reads the model identifier from configuration (`GEMINI_MODEL`) instead of hard-coding it in business code.
- Requests structured JSON output with a low-temperature setting where available.
- Applies per-call timeouts, limited retries for transient failures, and typed errors for timeouts, quota/rate-limit failures, and invalid provider output.
- Returns the provider name, actual model identifier, token usage, and latency for provenance.
- Keeps API keys, prompts, and document contents out of normal logs.

The shared schema subset stays portable: objects, arrays, strings, enums, required fields, and basic limits. Provider-only features are avoided in Milestone 1.

An Ollama adapter can later implement the same interface for local use. It must pass the same structured-output, citation, and quality evaluation before being offered as an option.

No web search, URL grounding, code execution, function calling, or external tools are enabled for analysis calls. The model only transforms the supplied job-description and resume text.

## Evidence-based analysis pipeline

Milestone 1 uses three typed stages:

```text
Job-description snapshot --> 1. Extract requirements with exact JD quotes
Resume snapshot          --> 2. Extract candidate evidence with exact resume quotes
(1) + (2)                --> 3. Match evidence to requirements and classify findings
                                      |
                                      v
                         Server-side validation and persistence
                                      |
                                      v
                              Verified findings in the UI
```

### Stage 1: Extract job requirements

Gemini returns requirements from the job-description snapshot. Each requirement has a concise description and an exact supporting quote from that snapshot. Requirement importance such as "required" or "preferred" is recorded only when the job description explicitly states it; it is not inferred.

### Stage 2: Extract candidate evidence

Gemini returns candidate evidence items from the resume snapshot. Each item has a short summary, an optional category, and an exact supporting quote.

This stage does not judge job fit. It records only what the resume actually supports.

### Stage 3: Match evidence to requirements

Gemini receives the extracted requirements and evidence items and returns exactly one finding per requirement. A finding contains:

- the requirement identifier;
- a status: `DEMONSTRATED`, `PARTIALLY_DEMONSTRATED`, or `NOT_YET_DEMONSTRATED`;
- zero or more evidence identifiers from Stage 2;
- a short rationale.

Matching does not generate new resume quotes. It may reference only verified evidence identifiers. The application renders the original quotes from stored evidence records, so the matching stage cannot introduce a new skill or experience.

### Status rules

- **Demonstrated:** the cited evidence fully supports the requirement.
- **Partially demonstrated:** the cited evidence supports only some aspects of the requirement or provides related but incomplete evidence.
- **Not yet demonstrated:** the resume contains no evidence supporting the requirement. This means "not shown on this resume," not "you lack this skill."

A bare skills-list mention is weaker evidence than a project or experience description. It should normally support at most `PARTIALLY_DEMONSTRATED` unless corroborated elsewhere. This calibration is evaluated against synthetic examples.

### Server-side safeguards

The backend enforces these rules regardless of what the model returns:

1. **Quote verification against immutable source text.** Every requirement quote is checked against the job-description snapshot, and every evidence quote against the resume snapshot. Stored and displayed quotes are exact source slices with character offsets. A whitespace-normalized search may locate a quote split by line wrapping, but the recovered span must map back to original text. There is no fuzzy, phonetic, or semantic matching.
2. **Evidence references only.** Every evidence identifier cited by a finding must belong to the verified evidence set for that analysis.
3. **Status consistency.** `DEMONSTRATED` and `PARTIALLY_DEMONSTRATED` require at least one valid evidence item. `NOT_YET_DEMONSTRATED` must not cite supporting evidence. There must be exactly one finding per requirement.
4. **No partially trusted results.** If output is structurally invalid or a required quote cannot be verified, the stage receives at most one corrective retry. If verification still fails, the analysis fails with a clear error. Unverified findings are never persisted as completed results or displayed.
5. **No invented experience in rationale.** Prompts require rationale to rely only on the requirement and cited evidence. Free-text rationale cannot be fully verified mechanically, so evaluation reviews it manually and the UI anchors it to visible evidence.
6. **Untrusted documents.** Resume and job-description contents are treated as data, clearly separated from system instructions. The model receives no tools or secrets. Instructions embedded inside a document cannot bypass server-side validation.

Each completed analysis records the resume version, job-description version, provider, model identifier, prompt versions, token usage, and timestamps. Changing a prompt or model creates a new analysis rather than silently modifying an old one.

## Persistence and provenance

PostgreSQL is the system of record. Milestone 1 will store:

- documents and immutable document versions (resume and job description, with checksums and extracted-text snapshots);
- analyses pinned to specific resume and job-description versions;
- extracted requirements with requirement quotes and offsets;
- candidate evidence items with evidence quotes and offsets;
- findings with status, rationale, and links to cited evidence;
- AI provenance and usage metadata.

The current `V1__baseline.sql` migration is intentionally a no-op baseline. Domain tables are introduced by later migrations alongside the features that own them, so schema decisions are not made before their requirements are implemented.

For Milestone 1, size-capped original uploads and immutable extracted-text snapshots are stored in PostgreSQL behind a storage boundary. Object storage is deferred until volume or deployment requirements justify it. No vector database or embedding store is used.

## Execution model

Milestone 1 runs analysis synchronously inside the request with explicit per-call timeouts and bounded document sizes. There is no background worker, message broker, job queue, or polling UI yet.

Synchronous execution keeps the first milestone small and makes failures easy to test. If latency, retries, or browser timeouts make it unsuitable, the analysis application service can later be wrapped in a database-backed run worker without changing the domain pipeline or `AiGateway`.

## Security and privacy posture

- Milestone 1 has no login or account UI. It is local-only and must not be exposed publicly.
- Only synthetic resumes and fictional job descriptions may be used during development.
- API keys are server-side configuration sourced from the environment. They are never placed in the frontend, committed to version control, or included in logs.
- Authentication, authorization, ownership checks, and data-retention/deletion controls are required before any real candidate data is accepted.
- Google AI Studio/Gemini API quota, retention, and data-use terms must be reviewed before sending real resumes.

## API

### Implemented in Step 1

```text
GET /api/health
```

Returns `{"status":"UP","service":"applywise-backend"}`. The endpoint is a liveness check and does not query the database.

### Planned for Milestone 1 (not yet implemented)

```text
POST /api/v1/resumes               upload selectable-text PDF or submit resume text
POST /api/v1/job-descriptions      submit fictional job-description text
POST /api/v1/analyses              run analysis for a pinned resume + JD version
GET  /api/v1/analyses/{id}         retrieve a stored completed analysis
```

`POST /api/v1/analyses` will return either a completed analysis with verified findings or a structured error. Failed analyses must not leave partially displayed findings.

## Repository structure

```text
ApplyWise/
  .env.example
  .gitignore
  README.md
  docs/
    architecture.md
  infra/
    compose.yaml                     # local PostgreSQL
  backend/
    .gitignore
    pom.xml
    mvnw
    mvnw.cmd
    .mvn/wrapper/
    src/main/java/com/applywise/
      ApplyWiseApplication.java
      shared/health/                 # GET /api/health
    src/main/resources/
      application.yml
      db/migration/V1__baseline.sql
    src/test/java/com/applywise/
      shared/health/HealthControllerTest.java
  frontend/
    .env.example
    .gitignore
    index.html
    package.json
    vite.config.ts                   # /api proxy to Spring Boot
    src/
      app/App.tsx                    # frontend-to-backend connectivity check
      shared/api/health.ts
      index.css
      main.tsx
```

## Milestone 1 implementation sequence

| Step | Scope | Status |
|---|---|---|
| 1. Project foundation | Backend, frontend, PostgreSQL Compose, Flyway baseline, health endpoint, dev proxy, environment placeholders, this document | Complete |
| 2. Document ingestion | Resume PDF/text submission, job-description text submission, extraction, immutable snapshots, validation errors | Not started |
| 3. AI gateway and Gemini adapter | Provider-neutral contract, fake gateway, Gemini adapter, structured output, timeouts, typed errors, usage metadata | Not started |
| 4. Analysis pipeline and guardrails | Domain types, prompts, quote verifier, evidence-ID validation, status checks, retry-then-fail behavior | Not started |
| 5. Analysis use case, persistence, and API | Synchronous orchestration, stored analysis/finding/evidence records, retrieval, error responses | Not started |
| 6. Minimal UI | Input, loading/error states, findings with exact quotes and rationale | Not started |
| 7. Evaluation and exit review | Synthetic resume/JD pairs, live Gemini review for accuracy, latency, and cost | Not started |

### Milestone 1 exit criteria

- One finding exists per extracted requirement.
- Every job-description quote and resume evidence quote is verified against its immutable snapshot.
- `DEMONSTRATED` and `PARTIALLY_DEMONSTRATED` always cite verified resume evidence; `NOT_YET_DEMONSTRATED` never cites unsupported evidence.
- Matching cannot introduce candidate experience beyond the verified evidence inventory.
- Failures are explicit, recoverable by retrying, and never leave unverified findings visible.
- No account UI, real candidate data, or public deployment is present.

## Deferred and out of scope for Milestone 1

- Authentication, accounts, sessions, ownership, and permissions.
- Learning-task generation and interview preparation.
- DOCX, OCR, job-board scraping, URL import, and resume building.
- Background worker, queue, polling, deployment pipeline, and production hosting.
- Vector search, embeddings, analytics dashboards, and numeric readiness scores.
- Any real candidate data.

## Key risks and mitigations

| Risk | Mitigation |
|---|---|
| Model invents skills or quotes | Matching cites verified evidence IDs only; all quotes are verified against immutable snapshots; invalid output causes a retry or failure, never display |
| Semantically wrong matching | Clear status rubric, low temperature, visible citations, and manual review of synthetic evaluation pairs |
| Prompt injection in documents | Documents are untrusted data, no tools are exposed, schemas constrain output, server-side validation remains authoritative |
| Gemini quotas, availability, and data-use terms | Synthetic data only in Milestone 1; typed errors and bounded retries; review quota and data-use terms before real data |
| Poor PDF extraction | Support selectable-text PDFs and resume text; no OCR; show clear parse failures |
| Synchronous latency | Small document limits, per-call timeouts, one corrective retry, and measured evaluation; move to a durable worker if needed |
| Provider lock-in | Narrow provider-neutral gateway and portable schema subset; Ollama can be added later behind the same interface |
| No authentication in Milestone 1 | Local-only development, synthetic data only, no public deployment; authentication and ownership are prerequisites for real candidates |
