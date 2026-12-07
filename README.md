# Hyundai AI Assistant – Cyepro (Hyundai Copilot)

An independent, full-stack Retrieval-Augmented Generation (RAG) web application for querying Hyundai vehicle brochures, comparing trims and models side by side, and managing isolated private PDF knowledge bases with verifiable page citations.

- **Repository:** [allikuntaindhumathi-24/hyundai-ai-assistant-cyepro](https://github.com/allikuntaindhumathi-24/hyundai-ai-assistant-cyepro)
- **Architecture:** Decoupled React + Vite frontend (`Vercel`-ready) and FastAPI + PostgreSQL + ChromaDB backend (`Railway`-ready)

---

## Table of Contents

1. [Project Overview and Objectives](#1-project-overview-and-objectives)
2. [Key Features](#2-key-features)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture](#4-system-architecture)
5. [Project Folder Structure](#5-project-folder-structure)
6. [Application Screenshots](#6-application-screenshots)
7. [Prerequisites and Installation Requirements](#7-prerequisites-and-installation-requirements)
8. [Backend Setup Instructions](#8-backend-setup-instructions)
9. [PostgreSQL Database Configuration](#9-postgresql-database-configuration)
10. [Environment Variable Configuration](#10-environment-variable-configuration)
11. [Database Migration Commands](#11-database-migration-commands)
12. [Frontend Setup Instructions](#12-frontend-setup-instructions)
13. [How to Run the Application Locally](#13-how-to-run-the-application-locally)
14. [How PDF Ingestion and RAG Work](#14-how-pdf-ingestion-and-rag-work)
15. [Testing Instructions](#15-testing-instructions)
16. [Deployment Overview](#16-deployment-overview)
17. [Security Considerations](#17-security-considerations)
18. [Future Improvements](#18-future-improvements)
19. [License](#19-license)

---

## 1. Project Overview and Objectives

**Hyundai AI Assistant – Cyepro** (*Hyundai Copilot*) enables authenticated users to explore official shared Hyundai brochures alongside their own uploaded private PDFs through an interactive digital showroom, document vault, and citation-verified AI studio.

### Core Objectives
- **Strict Knowledge-Base Grounding:** Answer questions strictly from indexed PDF brochure chunks rather than unverified external knowledge. Return an exact deterministic fallback notice when supporting evidence is absent.
- **Verifiable Provenance:** Pair every factual AI claim and comparison matrix with clickable source badges showing document filename, page number, `Central` or `Private` scope, match score, and excerpt preview.
- **Complete User Isolation:** Scope private PDF uploads, vector retrieval, and persisted chat threads strictly to the owning account while keeping shared official central brochures read-only for all users.
- **Independent Infrastructure:** Operate with dedicated configuration, database schemas, vector collections, file storage directories, and API secrets.

---

## 2. Key Features

### AI-Powered Hyundai Assistant
- Conversational **AI Studio** powered by Google's `gemini-3.5-flash` model via the official `google-genai` SDK.
- Automatic query-intent classification (`general_qa`, `vehicle_comparison`, `variant_comparison`, `recommendation`) and Hyundai model/variant detection.
- Enforces the exact fallback response when answers cannot be grounded:
  > `The information is not available in the current Hyundai knowledge base.`

### Vehicle Showroom and Vehicle Comparison
- **Dashboard & Digital Showroom:** Interactive catalog covering Hyundai **Alcazar**, **Creta**, **i20**, **Aura**, **Venue**, **Exter**, and **Verna**, plus automatic detection of extra indexed models.
- **Guided Vehicle Matcher:** 3-step selector (seating capacity, primary use, top priority) that launches a pre-framed RAG consultation in AI Studio.
- **Vehicle Spotlight Modal:** Inspects brochure readiness per model, lists accessible Central/Private PDFs, supports optional `.glb` 3D preview via `@google/model-viewer`, and launches model-scoped AI queries.
- **Side-by-Side Comparison:** Left-panel **Compare Matrix** launcher and intent-aware Markdown comparison tables across models or trims, explicitly marking unindexed specs as unavailable.

### PDF Brochure Upload and Management (`Brochure Vault`)
- Upload private PDFs (up to `20 MB`) with client and server validation (`.pdf` extension, `application/pdf` MIME type, and `%PDF-` magic header).
- Background text extraction and vector indexing lifecycle (`Pending` -> `Processing` -> `Completed` or `Failed`).
- Search by filename/model, filter by scope (`All Accessible`, `Central Official`, `My Private Uploads`) or status, inspect metadata/previews, download PDFs, retry failed ingestions, and delete owned private documents (removing database records, disk files, and ChromaDB chunks).
- Optional CLI tool (`app.cli.load_central_brochures`) to load shared read-only official Hyundai brochures during setup or deployment.

### AI Chat Using Retrieval-Augmented Generation (RAG)
- Persisted conversation history (`ChatSession` and `ChatMessage`) with create, open, rename, and delete workflows.
- Left-panel studio controls for vehicle brochure filtering (`All Brochures`), **Compare**, and **Sources** inspector toggling.
- Rich Markdown rendering for headings, bullet/numbered lists, fenced code blocks, and comparison tables.

### Source-Based Answers and Citations
- Post-generation citation validator matches model `SOURCES_USED:` references strictly against retrieved chunk metadata (`document_id|page_number`, `Excerpt N`, or `filename|page_number`), rejecting hallucinated filenames or page numbers.
- Unambiguous citation identity even when central and private documents share the same filename.
- Slide-over **Source Inspector Drawer** showing document reference ID, scope (`Central`/`Private`), page number, similarity score, excerpt preview, and one-click PDF download.

### User Authentication & Isolation
- User-only architecture (all registered users share standard `user` permissions; no admin role or admin routes).
- Email/password registration and login with **Argon2id** password hashing and signed **HS256 JWT** access tokens (`jti` revocation blocklist on `/api/auth/logout`).
- Persistent authentication across browser reloads and cross-user isolation enforced at both PostgreSQL ownership queries and ChromaDB metadata filters.

---

## 3. Technology Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), React Router v7, Axios, Lucide React, `@google/model-viewer` |
| **Backend** | Python 3.12, FastAPI, Uvicorn (`uvicorn[standard]`), Pydantic v2, `pydantic-settings`, `python-multipart` |
| **Authentication & Security** | PyJWT (`HS256`), Argon2id (`argon2-cffi`), HTTP security-header middleware, CORS allowlisting |
| **Database & Migrations** | PostgreSQL 17, SQLAlchemy 2 (`pool_pre_ping=True`), Alembic, `psycopg[binary]` (psycopg v3) |
| **PDF & Text Processing** | PyMuPDF (`pymupdf`), custom token-aware overlapping chunker (`800` tokens / `150` overlap) |
| **Vector Database** | ChromaDB (`chromadb.PersistentClient`, cosine similarity collection `hyundai_copilot_knowledge`) |
| **Embedding Model** | Hugging Face Sentence Transformers (`sentence-transformers/all-MiniLM-L6-v2`, `384` dimensions, L2-normalized) |
| **LLM Integration** | Google GenAI Python SDK (`google-genai`), configurable `gemini-3.5-flash` |
| **Testing** | Pytest, FastAPI `TestClient` (`httpx`), isolated in-memory SQLite (`StaticPool`) test harness |

---

## 4. System Architecture

```mermaid
flowchart TB
    User["Authenticated User Browser"] -->|"React 19 SPA / Axios + Bearer JWT"| API["FastAPI Backend (:8000)"]

    subgraph BackendServices["FastAPI Application & Services"]
        Auth["Auth & Ownership Layer<br/>(Argon2id, PyJWT, RevokedToken, ownership.py)"]
        Ingest["PDF Ingestion Worker<br/>(storage.py, PyMuPDF, chunker.py)"]
        Planner["RAG Pipeline<br/>(query_planner.py, retrieval.py, rag_chat.py)"]
        API --> Auth
        API --> Ingest
        API --> Planner
    end

    subgraph Storage["Independent Persistent Storage"]
        PG[("PostgreSQL 17<br/>users, revoked_tokens, documents,<br/>document_pages, chat_sessions, chat_messages")]
        Disk["Local / Volume Storage<br/>(FILE_STORAGE_PATH/*.pdf)"]
        Embed["SentenceTransformer<br/>all-MiniLM-L6-v2 (384-d)"]
        Chroma[("ChromaDB PersistentClient<br/>(CHROMA_DB_DIR)")]
    end

    Auth --> PG
    Ingest --> Disk
    Ingest --> PG
    Ingest --> Embed --> Chroma
    Planner --> PG
    Planner --> Embed
    Planner -->|"visibility=global OR user_id=owner"| Chroma
    Planner -->|"Bounded Excerpts + Grounding Rules"| Gemini["Google Gemini API<br/>(gemini-3.5-flash)"]
    Gemini -->|"Validated Citations (SOURCES_USED)"| Planner
```

---

## 5. Project Folder Structure

```text
hyundai-ai-assistant-cyepro/
├── .gitignore
├── README.md
├── architecture.md
├── design_plan.md
├── feature_inventory.md
├── implementation_roadmap.md
├── project_analysis.md
├── backend/
│   ├── .env.example
│   ├── .python-version
│   ├── alembic.ini
│   ├── pyproject.toml
│   ├── requirements.txt
│   ├── alembic/
│   │   ├── env.py
│   │   ├── script.py.mako
│   │   └── versions/
│   │       ├── 0001_initial_schema.py
│   │       └── 0002_document_pages_and_metadata.py
│   ├── app/
│   │   ├── main.py
│   │   ├── api/
│   │   │   ├── deps.py
│   │   │   └── routes/
│   │   │       ├── auth.py
│   │   │       ├── chat.py
│   │   │       ├── documents.py
│   │   │       └── health.py
│   │   ├── cli/
│   │   │   └── load_central_brochures.py
│   │   ├── core/
│   │   │   ├── config.py
│   │   │   └── security.py
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   └── session.py
│   │   ├── models/
│   │   │   ├── chat.py
│   │   │   ├── document.py
│   │   │   ├── revoked_token.py
│   │   │   └── user.py
│   │   ├── schemas/
│   │   │   ├── auth.py
│   │   │   ├── chat.py
│   │   │   └── document.py
│   │   └── services/
│   │       ├── auth_service.py
│   │       ├── central_loader.py
│   │       ├── chunker.py
│   │       ├── document_ops.py
│   │       ├── document_processing.py
│   │       ├── embeddings.py
│   │       ├── ownership.py
│   │       ├── pdf_extractor.py
│   │       ├── query_planner.py
│   │       ├── rag_chat.py
│   │       ├── retrieval.py
│   │       ├── storage.py
│   │       └── vector_store.py
│   ├── data/
│   │   ├── chroma_db/
│   │   └── uploads/
│   └── tests/
│       ├── conftest.py
│       ├── test_auth.py
│       ├── test_documents.py
│       ├── test_embeddings_and_vector_store.py
│       ├── test_health.py
│       ├── test_rag_and_chat.py
│       ├── test_security_audit.py
│       └── test_user_isolation_and_models.py
└── frontend/
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vercel.json
    ├── vite.config.js
    ├── public/
    │   ├── models/
    │   │   └── README.md
    │   └── vehicles/
    │       ├── alcazar.jpg
    │       ├── aura.jpg
    │       ├── creta.jpg
    │       ├── exter.jpg
    │       ├── i20.jpg
    │       ├── venue.jpg
    │       └── verna.jpg
    └── src/
        ├── App.jsx
        ├── index.css
        ├── main.jsx
        ├── config/
        │   └── vehicleCatalog.js
        ├── services/
        │   └── api.js
        ├── utils/
        │   └── formatters.js
        └── components/
            ├── auth/
            │   ├── AuthCockpitPage.jsx
            │   └── RouteGuards.jsx
            ├── common/
            │   ├── ApiStatusPill.jsx
            │   ├── BrandMark.jsx
            │   ├── ConfirmModal.jsx
            │   ├── EmptyState.jsx
            │   ├── ErrorBanner.jsx
            │   ├── MetricTile.jsx
            │   ├── StatusBadge.jsx
            │   └── UploadDockPanel.jsx
            ├── layout/
            │   └── TopNavShell.jsx
            ├── showroom/
            │   ├── BentoDashboard.jsx
            │   ├── GuidedMatcherCard.jsx
            │   ├── Vehicle3DViewer.jsx
            │   └── VehicleSpotlightModal.jsx
            ├── studio/
            │   ├── ChatStudioPage.jsx
            │   ├── MarkdownMessage.jsx
            │   └── SourceInspectorDrawer.jsx
            └── vault/
                └── BrochureVaultPage.jsx
```

---

## 6. Application Screenshots

> *Placeholder section — add screenshots under a local `docs/screenshots/` folder before publishing if desired.*

| Screen | Preview Placeholder |
| --- | --- |
| **Authentication Cockpit (`/login`)** | `![Login Cockpit](./docs/screenshots/login-cockpit.png)` *(Split sign-in/registration screen with API health telemetry)* |
| **Dashboard & Left Sidebar (`/`)** | `![Dashboard Overview](./docs/screenshots/dashboard-sidebar.png)` *(Permanent graphite sidebar, workspace telemetry, and guided matcher)* |
| **Digital Showroom (`/showroom`)** | `![Digital Showroom](./docs/screenshots/showroom-lineup.png)` *(Hyundai vehicle catalog, segment filters, and spotlight inspection modal)* |
| **Brochure Vault (`/vault`)** | `![Brochure Vault](./docs/screenshots/brochure-vault.png)` *(Central/private PDF library, upload dock, status badges, and preview)* |
| **AI Studio & Citations (`/studio`)** | `![AI Studio Chat](./docs/screenshots/ai-studio-comparison.png)` *(Conversation history, left controls, Markdown comparison tables, and Source Inspector)* |

---

## 7. Prerequisites and Installation Requirements

- **Python:** `3.12` (recommended and verified with `3.12.10`; see `backend/.python-version`)
- **Node.js & npm:** Node.js `18+` or `20+` LTS with `npm`
- **PostgreSQL:** PostgreSQL `17` (or `15+`) running locally or on a dedicated host
- **Google AI Studio Account:** Valid `GEMINI_API_KEY` with access to `gemini-3.5-flash` (or another configured `GEMINI_MODEL` supporting `generateContent`)
- **Internet Access (First Setup):** Required once to install Python/Node packages and download the `sentence-transformers/all-MiniLM-L6-v2` Hugging Face weights

---

## 8. Backend Setup Instructions

Open **Windows PowerShell** in the project root directory and set up an isolated Python 3.12 virtual environment inside `backend\`:

```powershell
cd backend
py -3.12 -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

Verify the virtual environment and dependency tree:

```powershell
python --version
python -m pip check
```

> **Tip:** Always invoke tools through `python -m ...` (for example `python -m alembic` and `python -m uvicorn`) inside the activated `.venv` so Windows does not resolve executables from another global Python installation.

---

## 9. PostgreSQL Database Configuration

Create a **dedicated** PostgreSQL database and non-superuser application role for this project (do not reuse databases from other projects).

Connect using `psql` or pgAdmin / SQL Shell (`psql -U postgres -p 5432`) and run:

```sql
CREATE USER hyundai_cyepro_user WITH PASSWORD '<choose-a-strong-password>';
CREATE DATABASE hyundai_copilot_cyepro_db OWNER hyundai_cyepro_user;
GRANT ALL PRIVILEGES ON DATABASE hyundai_copilot_cyepro_db TO hyundai_cyepro_user;
```

If PostgreSQL 17 is installed on a custom port (for example `5433`), update the port in `backend/.env` accordingly. Ensure `hyundai_cyepro_user` owns the `public` schema if needed on PostgreSQL 15+:

```sql
\c hyundai_copilot_cyepro_db
GRANT ALL ON SCHEMA public TO hyundai_cyepro_user;
```

---

## 10. Environment Variable Configuration

### Backend Environment (`backend/.env`)

Create `backend/.env` from `backend/.env.example`:

```powershell
cd backend
Copy-Item .env.example .env
```

Edit `backend/.env` and replace placeholder secrets with your own independent values.

#### Generating a Strong JWT Secret

Run this PowerShell command using `.venv` Python to generate a 64-character hex `JWT_SECRET_KEY`:

```powershell
python -c "import secrets; print(secrets.token_hex(32))"
```

#### Obtaining a Gemini API Key

1. Sign in to [Google AI Studio](https://aistudio.google.com/).
2. Create an API key for your Google project.
3. Paste the key into `GEMINI_API_KEY=` inside `backend/.env`.
4. Never commit `backend/.env` or share your key in source control, screenshots, or logs.

#### Backend Variables Reference (`backend/.env.example`)

| Variable | Example / Default | Purpose |
| --- | --- | --- |
| `APP_NAME` | `Hyundai Copilot API` | FastAPI service display title |
| `APP_ENV` | `development` | Set to `production` in deployed environments (enforces strong `JWT_SECRET_KEY` and disables `/docs`) |
| `APP_VERSION` | `1.0.0` | API version exposed on `/health` |
| `HOST` | `0.0.0.0` | Uvicorn bind host |
| `PORT` | `8000` | Uvicorn bind port |
| `CORS_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Allowed frontend origins (comma-separated or JSON list, without trailing slashes) |
| `DATABASE_URL` | `postgresql+psycopg://<user>:<password>@localhost:5432/hyundai_copilot_cyepro_db` | PostgreSQL connection URL (URL-encode special characters in passwords; `env.py` handles `%` escaping safely) |
| `JWT_SECRET_KEY` | `<64-char-random-secret>` | HS256 signing secret (required >= 32 chars and non-default when `APP_ENV=production`) |
| `JWT_ALGORITHM` | `HS256` | JWT signing algorithm |
| `JWT_ACCESS_TOKEN_EXPIRE_MINUTES` | `60` | Access token lifetime in minutes |
| `FILE_STORAGE_PATH` | `./data/uploads` | Local folder or mounted Railway volume path for stored PDFs |
| `CHROMA_DB_DIR` | `./data/chroma_db` | Local folder or mounted Railway volume path for ChromaDB persistence |
| `CHROMA_COLLECTION_NAME` | `hyundai_copilot_knowledge` | ChromaDB collection name |
| `EMBEDDING_MODEL_NAME` | `sentence-transformers/all-MiniLM-L6-v2` | Hugging Face SentenceTransformer model |
| `EMBEDDING_DIMENSION` | `384` | Expected vector dimension validated before ChromaDB upserts |
| `CHUNK_SIZE_TOKENS` | `800` | Target token window size per chunk |
| `CHUNK_OVERLAP_TOKENS` | `150` | Overlapping token count between consecutive chunks |
| `RAG_TOP_K` | `5` | Baseline chunk retrieval count per query |
| `MAX_UPLOAD_SIZE_MB` | `20` | Maximum allowed PDF file size in MB |
| `GEMINI_API_KEY` | *(empty in template)* | Google AI Studio API key read strictly on the backend |
| `GEMINI_MODEL` | `gemini-3.5-flash` | Configurable Gemini model ID |
| `GEMINI_TEMPERATURE` | `0.1` | Low temperature for deterministic, brochure-grounded output |
| `GEMINI_TIMEOUT_SECONDS` | `45` | Upstream HTTP timeout for Google GenAI calls |

### Frontend Environment (`frontend/.env`)

Create `frontend/.env` from `frontend/.env.example`:

```powershell
cd frontend
Copy-Item .env.example .env
```

| Variable | Example / Default | Purpose |
| --- | --- | --- |
| `VITE_API_BASE_URL` | `http://localhost:8000` | Base URL of the FastAPI backend API |

---

## 11. Database Migration Commands

From `backend\` with `.venv` activated and `backend/.env` configured:

```powershell
# Inspect head revision
python -m alembic heads

# Apply all migrations (creates users, revoked_tokens, documents, document_pages, chat_sessions, chat_messages)
python -m alembic upgrade head

# Confirm current applied revision (0002_doc_pages_meta)
python -m alembic current
```

### Optional: Preload Shared Central Hyundai Brochures

To seed official read-only central brochures visible to all users:

```powershell
python -m app.cli.load_central_brochures --file path\to\hyundai_creta.pdf --model Creta
```

Pass `--replace` to overwrite an existing central brochure matching the same filename and vehicle model.

---

## 12. Frontend Setup Instructions

Open a terminal in `frontend\`:

```powershell
cd frontend
npm install
```

Build the production bundle (`frontend/dist/`) to verify compilation:

```powershell
npm run build
```

---

## 13. How to Run the Application Locally

Run the backend and frontend in **two separate PowerShell terminals**.

### Terminal 1 — Start the FastAPI Backend

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

Verify API health in a browser or PowerShell:

```powershell
Invoke-RestMethod http://localhost:8000/health
```

### Terminal 2 — Start the Vite Frontend

```powershell
cd frontend
npm run dev
```

Open **`http://localhost:5173`** in your browser. Create an account on `/login`, sign in, upload a Hyundai PDF in **Brochure Vault** (`/vault`), and start asking questions or comparing vehicles in **AI Studio** (`/studio`).

---

## 14. How PDF Ingestion and RAG Work

### PDF Ingestion Pipeline
1. **Upload & Security Validation (`storage.py`, `document_ops.py`):** Checks `.pdf` extension, `application/pdf` MIME type, non-empty size (`<= 20 MB`), `%PDF-` signature bytes, and filename safety (rejects `/`, `\`, `:`, `..`). Saves files under user-scoped directories (`<FILE_STORAGE_PATH>/<user_id>/<uuid>.pdf`).
2. **Database Registration (`documents.py`):** Persists document metadata in PostgreSQL with `status = Pending` and queues background processing.
3. **Text Extraction (`pdf_extractor.py`, `document_processing.py`):** Extracts per-page text and PDF metadata with PyMuPDF (`pymupdf`) into PostgreSQL `document_pages`. Blank or unreadable PDFs are safely marked `Failed`.
4. **Overlapping Chunking (`chunker.py`):** Splits each `DocumentPage` independently into `800`-token chunks with `150`-token overlap, preserving `document_id`, `user_id`, `filename`, `vehicle_model`, `page_number`, `chunk_index`, and `visibility` (`global` or `private`).
5. **Embedding & Vector Storage (`embeddings.py`, `vector_store.py`):** Encodes chunks via cached `sentence-transformers/all-MiniLM-L6-v2` (`384` dimensions, L2-normalized) and upserts deterministic chunk IDs into persistent ChromaDB. Documents transition to `Completed` only after full indexing succeeds; failures roll back partial ChromaDB vectors cleanly.

### Grounded RAG & Citation Pipeline
1. **Access Resolution (`ownership.py`):** Fetches `Completed` central (`global`) document IDs plus the authenticated user's own `Completed` `private` document IDs from PostgreSQL.
2. **Intent Planning & Retrieval (`query_planner.py`, `retrieval.py`):** Classifies queries (`general_qa`, `vehicle_comparison`, `variant_comparison`, `recommendation`), embeds the query, and calls `query_accessible_chunks` in ChromaDB with strict `visibility` + `user_id` filters and SHA-256 content-fingerprint deduplication (preferring official `global` copies). Comparisons track `<missing_models>` to prevent cross-model contamination.
3. **Gemini Generation (`rag_chat.py`):** Sends bounded `<retrieved_excerpts>` (including `doc_id`, `filename`, `page`, `chunk`, and `scope`) to `gemini-3.5-flash` at `temperature=0.1` with strict instructions prohibiting external facts or fabricated numbers.
4. **Citation Verification & Persistence (`rag_chat.py`, `chat.py`):** Parses trailing `SOURCES_USED:` tokens (`doc_id|page_number`, `Excerpt N`, or `filename|page_number`) and accepts citations **only** when verified against retrieved chunks. Missing evidence or unverified citations force the exact fallback response (`"The information is not available in the current Hyundai knowledge base."`) with `sources: []`.

---

## 15. Testing Instructions

### Backend Tests (Pytest)

Run the full backend test suite from `backend\` inside `.venv`:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m pytest -v
```

Test suites inside `backend/tests/`:
- `test_health.py` — API health check endpoint
- `test_auth.py` — Argon2id hashing, JWT creation/expiry/tampering, registration, login, inactive users, and logout revocation
- `test_documents.py` — PDF size/type/header validation, PyMuPDF extraction, corrupted/blank failures, retries, cross-user isolation, and central brochure read-only enforcement
- `test_embeddings_and_vector_store.py` — Overlapping chunker, real `all-MiniLM-L6-v2` 384-d embeddings, real `chromadb.PersistentClient` indexing/retry/deletion, and cross-user vector isolation
- `test_rag_and_chat.py` — Query intent planner, missing API key (`503`), upstream `403`/timeout sanitization (`502` without secret leakage), duplicate-filename citation disambiguation, vehicle comparisons, hallucinated citation rejection, empty-KB fallback, and chat session CRUD
- `test_security_audit.py` — Production `JWT_SECRET_KEY` validator, expired token `401` checks, path traversal & Windows `:` stream guards, security headers, CORS preflight checks, and secret/path non-leakage
- `test_user_isolation_and_models.py` — User-only architecture (confirming no admin endpoints), document ownership, and cascade deletes

> **Note:** Automated backend tests run against an isolated in-memory SQLite (`StaticPool`) database with mocked external Gemini calls, alongside real PyMuPDF, `all-MiniLM-L6-v2`, and temporary `chromadb.PersistentClient` instances.

### Frontend Production Build Verification

```powershell
cd frontend
npm run build
```

---

## 16. Deployment Overview

The application is designed for split deployment using **Railway** (backend + PostgreSQL + persistent volume) and **Vercel** (frontend SPA).

### 1. Railway PostgreSQL + Persistent Volume
1. Provision a new **PostgreSQL** service in your Railway project.
2. Attach a **Railway Persistent Volume** to your backend service (for example mounted at `/app/data`) so uploaded PDFs and ChromaDB vectors survive container restarts and redeployments.

### 2. Railway Backend Service
- **Root Directory:** `backend`
- **Build / Python Version:** Python `3.12` (`.python-version`) installing `requirements.txt`
- **Required Environment Variables:**
  - `APP_ENV=production`
  - `DATABASE_URL=<Railway PostgreSQL connection URL>`
  - `JWT_SECRET_KEY=<unique 64-char random secret>`
  - `GEMINI_API_KEY=<your Google AI Studio key>`
  - `GEMINI_MODEL=gemini-3.5-flash`
  - `FILE_STORAGE_PATH=/app/data/uploads`
  - `CHROMA_DB_DIR=/app/data/chroma_db`
  - `CORS_ORIGINS=https://<your-vercel-app>.vercel.app`
- **Migration & Start Command:**

```bash
python -m alembic upgrade head && python -m uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}
```

*(Optionally load shared official brochures once against the persistent volume via `python -m app.cli.load_central_brochures --file ... --model ...`.)*

### 3. Vercel Frontend Service
- **Root Directory:** `frontend`
- **Framework Preset:** `Vite` (`frontend/vercel.json` configures `dist` output and SPA rewrites to `/index.html`)
- **Build Command:** `npm run build`
- **Environment Variable:**
  - `VITE_API_BASE_URL=https://<your-railway-backend>.up.railway.app`
- After deploying Vercel, ensure the exact Vercel HTTPS domain (without trailing slash) is included in the backend `CORS_ORIGINS`.

---

## 17. Security Considerations

- **No Admin Privilege Surface:** Standard `user` accounts only; zero admin endpoints, bootstrap scripts, or role-escalation surfaces exist.
- **Password & Token Protection:** Passwords are hashed with **Argon2id** (`password_hash` is never serialized). JWTs use `HS256` with `jti` revocation persistence on logout, and `APP_ENV=production` refuses startup with weak or default `JWT_SECRET_KEY` values.
- **Document & Vector Isolation:** Every document and chat endpoint verifies ownership in PostgreSQL (`ownership.py`), while ChromaDB filters retrieval by `visibility` (`global` or `private` matching `user_id`) plus PostgreSQL `allowed_document_ids`.
- **Upload Hardening:** Strict PDF extension, MIME, magic-byte, and `20 MB` limits; UUID-renamed server files; path-traversal and Windows `:` stream guards; local disk paths are never exposed in API responses.
- **API & Header Hardening:** Explicit CORS methods/headers, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, disabled interactive Swagger docs in production, and sanitized Gemini error reporting that redacts API keys.
- **Repository Hygiene:** `.gitignore` excludes `.env`, `.env.*` (preserving `.env.example`), `backend/data/uploads/*`, `backend/data/chroma_db/*`, `*.db`, `*.sqlite`, `*.sqlite3`, `.venv/`, `.venv312/`, `*.log`, `*.pem`, `*.key`, and `frontend/dist/`.

---

## 18. Future Improvements

- Streaming token responses over Server-Sent Events (SSE) in AI Studio for progressive answer rendering.
- In-browser PDF page viewer highlighting the exact cited page inside the Source Inspector Drawer.
- Optional `.glb` 3D Hyundai vehicle model assets placed under `frontend/public/models/` for interactive 3D showroom previews.
- Automated Playwright end-to-end CI test workflow covering PDF upload, ChromaDB indexing, and chat regression checks.
- Query telemetry and optional response caching/rate limiting (`slowapi` or Redis) for high-traffic deployments.

---

## 19. License

No license has been specified for this repository. All rights remain with the repository owner unless a license file is explicitly added later.
