# Proposed System Architecture — Independent Hyundai Automotive AI Assistant

> **Target Project Directory**: `C:\Users\ganes\OneDrive\Desktop\hyundai-ai-assistant-cyepro` *(new project workspace; completely separate from `C:\Users\ganes\OneDrive\Desktop\hyundai-ai-assistant`)*

---

## 1. Independence & Isolation Architecture

This application will be built from scratch in its own workspace and operated as a 100% independent deployment:

| Resource | Original App (`hyundai-ai-assistant`) | New Independent App (`hyundai-ai-assistant-cyepro`) |
| --- | --- | --- |
| **Source Code** | `...\hyundai-ai-assistant` | `...\hyundai-ai-assistant-cyepro` (new files, new UI, refactored modules) |
| **Git Repository** | Original repo | Fresh `git init` and separate GitHub remote |
| **PostgreSQL DB** | Original DB (`hyundai_ai_assistant`) | Dedicated PostgreSQL DB (e.g. `hyundai_copilot_db`) + own managed Railway Postgres |
| **ChromaDB Storage** | Original `./data/chroma_db` & `/data/chroma_db` | Dedicated `./data/chroma_db`, own Railway volume `/data/chroma_db`, new collection `hyundai_copilot_knowledge` |
| **Uploaded PDFs** | Original `./data/uploads` & `/data/uploads` | Dedicated `./data/uploads` & own Railway volume `/data/uploads` |
| **Auth Secrets** | Original `JWT_SECRET_KEY` | Newly generated 64+ char random `JWT_SECRET_KEY` (never copied) |
| **AI Credentials** | Original `GEMINI_API_KEY` | Friend's / new project's own `GEMINI_API_KEY` |
| **Cloud Hosting** | Original Railway + Vercel projects | Dedicated Railway backend service + Dedicated Vercel frontend project |

---

## 2. Core Technology Stack (Maintained)

- **Frontend**: React 19, Vite 6, Tailwind CSS v4 (`@tailwindcss/vite`), React Router (`react-router-dom` v7 for URL-based navigation), Axios, Lucide React, `@google/model-viewer` (lazy-loaded).
- **Backend**: Python 3.12, FastAPI, Uvicorn, Pydantic v2, `pydantic-settings`.
- **Relational Database**: PostgreSQL via SQLAlchemy 2.x + Alembic (`psycopg[binary]`).
- **Vector Store**: ChromaDB `PersistentClient` (cosine distance space).
- **Embedding Model**: Hugging Face `sentence-transformers/all-MiniLM-L6-v2` (384-d normalized embeddings).
- **LLM**: Google Gemini API (`google-genai`, `gemini-2.5-flash`).
- **PDF Extraction**: PyMuPDF (`pymupdf`).
- **Authentication**: Argon2id (`argon2-cffi`) + JWT (`PyJWT` HS256) + PostgreSQL `revoked_tokens`.

---

## 3. High-Level System Topology

```mermaid
flowchart TB
    subgraph Client["Vercel SPA — React 19 + Vite + Tailwind CSS v4 + Router"]
        LOGIN["/login (Graphite Cockpit Auth)"]
        SHOWROOM["/ (Bento Command Center & Lineup)"]
        VAULT["/vault (Tabbed Brochure Vault + Upload Dock)"]
        STUDIO["/studio (AI Studio + Collapsible Source Inspector)"]
        ADMIN["/admin (Admin Operations Console)"]
    end

    subgraph Server["Railway FastAPI Service — Python 3.12 + Uvicorn"]
        DEPS["deps.py (JWT + Revocation + require_admin)"]
        ROUTES["/api/auth, /api/documents, /api/admin, /api/chat, /health"]
        BG["Background Ingestion Worker (FastAPI BackgroundTasks + Sync Test Mode)"]
        PIPE["PyMuPDF (Text + Table Extraction) -> Chunker (800/150) -> MiniLM Singleton"]
        PLAN["query_planner.py -> retrieval.py (Aspect-Balanced + Model Alias Map)"]
        LLM["rag_chat.py (Singleton genai.Client + Prompt Shield + Citation Validator)"]
    end

    subgraph Stores["Dedicated Persistent Backing Stores"]
        PG[("Dedicated PostgreSQL")]
        DISK["Dedicated Persistent Volume (/data/uploads)"]
        CHROMA[("Dedicated ChromaDB (/data/chroma_db)")]
    end

    Client -->|HTTPS + Bearer JWT| ROUTES
    ROUTES --> DEPS --> PG
    ROUTES --> BG --> PIPE --> DISK
    PIPE --> CHROMA
    ROUTES --> PLAN --> CHROMA
    PLAN --> LLM -->|HTTPS| GEMINI["Google Gemini API"]
```

---

## 4. Proposed Folder Structure

```text
hyundai-ai-assistant-cyepro/
├── project_analysis.md
├── feature_inventory.md
├── architecture.md
├── design_plan.md
├── implementation_roadmap.md
├── .gitignore
├── README.md
├── docs/
│   ├── architecture.md
│   └── deployment_guide.md
├── backend/
│   ├── alembic/
│   │   ├── versions/
│   │   │   └── 0001_initial_schema.py
│   │   └── env.py
│   ├── alembic.ini
│   ├── app/
│   │   ├── api/
│   │   │   ├── deps.py                    # JWT verification, revocation check, require_admin
│   │   │   └── routes/
│   │   │       ├── admin.py               # Stats, central brochure CRUD, user directory/toggle
│   │   │       ├── auth.py                # Register, login, logout, me
│   │   │       ├── chat.py                # RAG chat, session CRUD, session rename
│   │   │       └── documents.py           # Central read + private CRUD + status polling
│   │   ├── cli/
│   │   │   ├── __init__.py
│   │   │   └── create_admin.py
│   │   ├── core/
│   │   │   ├── config.py                  # Pydantic Settings + production safety checks
│   │   │   └── security.py                # Argon2id + PyJWT HS256
│   │   ├── db/
│   │   │   ├── base.py
│   │   │   └── session.py
│   │   ├── models/
│   │   │   ├── chat.py
│   │   │   ├── document.py
│   │   │   ├── revoked_token.py
│   │   │   └── user.py
│   │   ├── schemas/
│   │   │   ├── admin.py
│   │   │   ├── auth.py
│   │   │   ├── chat.py
│   │   │   └── document.py
│   │   ├── services/
│   │   │   ├── admin_provisioning.py
│   │   │   ├── chunker.py
│   │   │   ├── document_ops.py
│   │   │   ├── embeddings.py              # Cached SentenceTransformer singleton
│   │   │   ├── ingestion.py               # Background-capable ingestion + retry + cleanup
│   │   │   ├── pdf_extractor.py           # PyMuPDF extraction
│   │   │   ├── query_planner.py           # Intent & model/variant extraction
│   │   │   ├── rag_chat.py                # Cached genai.Client + grounding + excerpt citations
│   │   │   ├── retrieval.py               # Aspect-balanced retrieval + fingerprint dedupe
│   │   │   ├── storage.py                 # Safe PDF validation & user-scoped disk persistence
│   │   │   └── vector_store.py            # Cached ChromaDB PersistentClient + visibility guard
│   │   └── main.py                        # FastAPI lifespan, CORS, deep /health
│   ├── data/
│   │   ├── uploads/.gitkeep
│   │   └── chroma_db/.gitkeep
│   ├── tests/
│   │   ├── conftest.py
│   │   ├── test_auth.py
│   │   ├── test_documents.py
│   │   ├── test_admin.py
│   │   ├── test_ingestion_rag.py
│   │   └── test_chat.py
│   ├── .env.example
│   ├── .python-version
│   ├── Procfile
│   ├── pyproject.toml
│   ├── railway.json
│   └── requirements.txt
└── frontend/
    ├── public/
    │   ├── models/README.md
    │   └── vehicles/                      # Studio vehicle images
    ├── src/
    │   ├── components/
    │   │   ├── common/                    # StatusBadge, ConfirmModal, BrochureTable, ErrorBanner
    │   │   ├── layout/                    # TopNavShell, MobileNavDrawer, ApiStatusPill
    │   │   ├── auth/                      # AuthCockpitPage
    │   │   ├── showroom/                  # BentoDashboard, GuidedMatcher, VehicleSpotlightModal, Vehicle3DViewer
    │   │   ├── vault/                     # BrochureVaultPage, UploadDockPanel
    │   │   ├── studio/                    # ChatStudioPage, MarkdownMessage, SourceInspectorDrawer
    │   │   └── admin/                     # AdminConsolePage, UserDirectoryTab
    │   ├── config/
    │   │   └── vehicleCatalog.js
    │   ├── services/
    │   │   └── api.js
    │   ├── App.jsx                        # BrowserRouter + route guards
    │   ├── index.css                      # Tailwind CSS v4 Graphite/Electric-Blue/Orange tokens
    │   └── main.jsx
    ├── .env.example
    ├── index.html
    ├── package.json
    ├── vercel.json
    └── vite.config.js
```

---

## 5. Key Architectural Upgrades Over Original

1. **URL-Driven Navigation (`react-router-dom`)**:
   - Replaces `useState("dashboard")` with explicit routes (`/login`, `/`, `/vault`, `/studio`, `/studio/:sessionId`, `/admin`) so refreshes, browser history, and direct links preserve state.
2. **Non-Blocking PDF Ingestion with Live Status Polling**:
   - `POST /api/documents/upload` and `POST /api/admin/documents/upload` validate, store, and commit `Pending`, then enqueue ingestion via FastAPI `BackgroundTasks` (with a `SYNC_INGESTION_FOR_TESTS` setting or dependency override for deterministic testing).
   - Frontend `UploadDockPanel` polls `GET /api/documents/{id}` (or admin document endpoint) every 1.5s until `Completed` or `Failed`, avoiding 60s HTTP request timeouts on large brochures or cold MiniLM weight loads.
3. **Cached ChromaDB & Gemini Clients**:
   - `vector_store.py` caches `chromadb.PersistentClient` by resolved path using `@lru_cache` + lock, reducing SQLite lock churn.
   - `rag_chat.py` caches `genai.Client` per API key.
4. **Richer Source Citations with Excerpt Previews**:
   - `SourceCitation` retains `excerpt_preview` (first ~240 chars of the cited chunk, stored inside `ChatMessage.sources` JSON) so the **Source Inspector Drawer** in the Chat Studio displays the actual referenced text alongside filename, page number, `Central`/`Private` badge, and one-click PDF download.
5. **Expanded Admin Capabilities**:
   - Adds `GET /api/admin/users` and `PATCH /api/admin/users/{user_id}/status` (toggle `is_active`, preventing self-deactivation) so admins have an actionable **User Directory** tab alongside Central Brochures and Platform Metrics.
6. **Improved `vehicle_model` Matching & Aliasing**:
   - Normalizes model keys (e.g., `"Hyundai Creta"`, `"Creta"`, `"Creta 2025"` -> catalog key `"creta"` when unambiguous while keeping `"Creta Electric"` / `"creta-ev"` distinct) in both `vehicleCatalog.js` and `retrieval.py`.
7. **Deep Health & Revoked-Token Hygiene**:
   - `GET /health` optionally reports DB connectivity (`database: "ok" | "error"`) and `gemini_configured: bool` without exposing secrets.
   - Periodic or login-triggered pruning of expired `revoked_tokens` (`expires_at < now()`).
8. **Shared Frontend Primitives**:
   - Extracts `BrochureTable` / `UploadDockPanel` / `ConfirmModal` into `components/common/` so User Vault and Admin Console stay DRY and consistent.

---

## 6. Database Schema (Unified Initial Migration `0001_initial_schema.py`)

Since this is a brand-new independent database, all 5 tables and 4 PostgreSQL enums are cleanly defined in a single initial Alembic migration:
- **`users`**: `id (UUID PK)`, `email (unique, indexed)`, `full_name`, `password_hash`, `role (user_role: user|admin)`, `is_active`, `created_at`, `updated_at`.
- **`revoked_tokens`**: `id (UUID PK)`, `jti (unique, indexed)`, `user_id (FK users CASCADE)`, `expires_at`, `revoked_at`.
- **`documents`**: `id (UUID PK)`, `user_id (FK users CASCADE)`, `original_filename`, `stored_filename (unique)`, `storage_relative_path`, `mime_type`, `file_size_bytes (CHECK > 0)`, `vehicle_model (indexed)`, `visibility (document_visibility: private|global)`, `status (document_status: Pending|Processing|Completed|Failed)`, `error_message`, `page_count (nullable int)`, `chunk_count (nullable int)`, `uploaded_at`, `updated_at`. *(Adding `page_count` and `chunk_count` gives users/admins visibility into indexed brochure density!)*
- **`chat_sessions`**: `id (UUID PK)`, `user_id (FK users CASCADE)`, `title`, `vehicle_model (nullable)`, `created_at`, `updated_at`.
- **`chat_messages`**: `id (UUID PK)`, `session_id (FK chat_sessions CASCADE)`, `role (chat_role: user|assistant)`, `content`, `sources (JSON)`, `created_at`.

---

## 7. API Surface Summary

| Group | Endpoints | Access |
| --- | --- | --- |
| **Health** | `GET /health` | Public |
| **Auth** | `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/logout`, `GET /api/auth/me` | Public (`register`/`login`), Authenticated (`logout`/`me`) |
| **Documents** | `GET /api/documents/central`, `GET /api/documents`, `POST /api/documents/upload`, `GET /api/documents/{id}`, `GET /api/documents/{id}/download`, `POST /api/documents/{id}/retry`, `DELETE /api/documents/{id}` | Authenticated (Central read-only; Private owner CRUD) |
| **Admin** | `GET /api/admin/stats`, `GET /api/admin/users`, `PATCH /api/admin/users/{id}/status`, `GET /api/admin/documents`, `POST /api/admin/documents/upload`, `GET /api/admin/documents/{id}`, `GET /api/admin/documents/{id}/download`, `POST /api/admin/documents/{id}/retry`, `DELETE /api/admin/documents/{id}` | `require_admin` (`403` for `user`) |
| **Chat** | `POST /api/chat`, `GET /api/chat/sessions`, `POST /api/chat/sessions`, `GET /api/chat/sessions/{id}`, `PATCH /api/chat/sessions/{id}`, `DELETE /api/chat/sessions/{id}` | Authenticated (strictly owner-scoped) |

---

## 8. Deployment Architecture (Separate Railway + Vercel)

- **Railway Backend Service**:
  - Root directory: `backend`
  - Managed **PostgreSQL** plugin (auto-injects `DATABASE_URL`)
  - Dedicated **Persistent Volume** mounted at `/data` (`FILE_STORAGE_PATH=/data/uploads`, `CHROMA_DB_DIR=/data/chroma_db`, `HF_HOME=/data/hf_cache`)
  - Distinct `CHROMA_COLLECTION_NAME=hyundai_copilot_knowledge`, fresh `JWT_SECRET_KEY`, fresh `GEMINI_API_KEY`, `APP_ENV=production`, `CORS_ORIGINS=https://<new-vercel-domain>.vercel.app`.
- **Vercel Frontend Service**:
  - Root directory: `frontend`
  - `VITE_API_BASE_URL=https://<new-railway-domain>.up.railway.app`
  - SPA fallback rewrite in `frontend/vercel.json`.
