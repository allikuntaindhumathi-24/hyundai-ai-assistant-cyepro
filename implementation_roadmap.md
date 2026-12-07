# Implementation Roadmap & Risk Register

> **Current Phase**: Phase 1 Complete (Inspection, Feature Inventory, Architecture, Design Plan, Roadmap).  
> **Gate**: Do **not** begin Phase 2 implementation until user approval is granted.

---

## 1. Recommended Implementation Sequence

### Phase 2 — Independent Repository, Backend Core, Auth & PostgreSQL
1. **Workspace & Git Initialization**:
   - Create `.gitignore`, `.python-version` (`3.12`), `backend/.env.example`, `frontend/.env.example`, and initialize a fresh Git repository (no commits/pushes to remote until verified; never copy original `.env` or secrets).
2. **Backend Core & Database Schema**:
   - Implement `app/core/config.py` (with production validators for `JWT_SECRET_KEY`, `DATABASE_URL`, and separate default `CHROMA_COLLECTION_NAME=hyundai_copilot_knowledge`).
   - Implement `app/core/security.py` (Argon2id + PyJWT HS256) and `app/db/session.py`.
   - Create SQLAlchemy models (`user.py`, `revoked_token.py`, `document.py` with `page_count`/`chunk_count`, `chat.py`) and initial Alembic migration `0001_initial_schema.py`.
3. **Auth, RBAC & Admin Provisioning**:
   - Implement `deps.py` (`get_bearer_token_claims`, `get_current_user`, `require_admin`), `routes/auth.py` (`/register`, `/login`, `/logout`, `/me`), `admin_provisioning.py`, and `cli/create_admin.py`.
   - Implement `GET /health` with DB status reporting (safe, non-secret).
   - Write & run `pytest` auth/RBAC tests against an isolated test DB.

### Phase 3 — Storage, PyMuPDF Extraction, MiniLM Embeddings & ChromaDB
1. **Validation & File Persistence (`storage.py`)**:
   - Enforce `.pdf` extension, `application/pdf`, `%PDF-` signature, path-traversal protection, and 20 MB cap under isolated `FILE_STORAGE_PATH`.
2. **Extraction, Chunking & Vector Indexing**:
   - Implement `pdf_extractor.py` (PyMuPDF 1-based page extraction, encrypted/scanned PDF rejection).
   - Implement `chunker.py` (800-token windows, 150-token overlap, deterministic IDs).
   - Implement `embeddings.py` (singleton `all-MiniLM-L6-v2`, 384-d) and `vector_store.py` (cached `PersistentClient`, idempotent delete+upsert, visibility + `allowed_document_ids` enforcement).
3. **Document & Admin Endpoints**:
   - Implement `ingestion.py` & `document_ops.py` supporting `BackgroundTasks` ingestion + `sync_ingestion` toggle for deterministic `pytest` runs.
   - Implement `routes/documents.py` and `routes/admin.py` (including `GET /api/admin/users` and `PATCH /api/admin/users/{id}/status`).
   - Write & run `pytest` document isolation, retry, and deletion tests.

### Phase 4 — Query Planner, Aspect-Balanced Hybrid Retrieval & Gemini RAG
1. **Query Planner & Retrieval**:
   - Implement `query_planner.py` (`general_qa`, `vehicle_comparison`, `variant_comparison`, `recommendation`) and improved model alias normalization.
   - Implement `retrieval.py` (5-aspect balanced search, SHA-256 fingerprint dedupe preferring `global`, page-diversity capping, over-fetch before `allowed_document_ids` post-filter).
2. **Gemini Grounding & Chat History**:
   - Implement `rag_chat.py` (cached `genai.Client`, `<retrieved_excerpts>` prompt injection defense, `SOURCES_USED:` parser, inline citation cleanup, excerpt preview attachment, exact unavailable fallback).
   - Implement `routes/chat.py` (`POST /api/chat`, session CRUD + `PATCH` rename).
   - Write & run `pytest` RAG/citation/session isolation tests (mocking Gemini API cleanly in unit tests).

### Phase 5 — New Frontend Application (Graphite / Electric Blue / Warm Orange)
1. **Frontend Scaffold & Design System**:
   - Initialize Vite + React 19 + Tailwind CSS v4 + `react-router-dom` + Axios + Lucide React + `@google/model-viewer`.
   - Configure `index.css` `@theme` tokens (Deep Graphite `#0F1117`/`#181B23`, Electric Blue `#2563EB`, Warm Orange `#F97316`, Canvas `#F3F4F6`, Surface `#FFFFFF`) and typography (`Plus Jakarta Sans`, `Inter`, `JetBrains Mono`).
   - Reuse/copy only non-secret public vehicle studio `.jpg` images into `frontend/public/vehicles/`.
2. **Pages & Components**:
   - Build `TopNavShell` + `AuthCockpitPage` (`/login`).
   - Build `BentoDashboard`, `GuidedMatcher`, `VehicleSpotlightModal`, and `Vehicle3DViewer` (`/`).
   - Build `BrochureVaultPage` + `UploadDockPanel` (`/vault`) with live ingestion status polling.
   - Build `ChatStudioPage` + `MarkdownMessage` + `SourceInspectorDrawer` + Quick Comparison Builder (`/studio`).
   - Build `AdminConsolePage` + `UserDirectoryTab` (`/admin`).
3. **Production Build Check**:
   - Run `npm run build` and verify zero Vite/Tailwind errors and proper SPA chunking.

### Phase 6 — End-to-End Verification & Deployment Readiness
1. Run full `pytest -v` + `pip check` on backend and `npm run build` on frontend.
2. Verify responsive layouts (`1440px` desktop and `390px` mobile) and full user/admin flows against a local PostgreSQL instance.
3. Finalize `README.md`, `docs/architecture.md`, `docs/deployment_guide.md`, `backend/railway.json`, `backend/Procfile`, and `frontend/vercel.json`.
4. Confirm strict independence checklist before the user provisions their separate Railway, PostgreSQL, Gemini key, and Vercel projects.

---

## 2. Technical Risks & Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Cold-start MiniLM download & RAM spike on Railway** | Slow first upload/query or OOM on small containers | Set `HF_HOME=/data/hf_cache` on Railway Persistent Volume; cache `SentenceTransformer` singleton; pre-warm or load lazily with lock; recommend >= 1 GB RAM Railway plan. |
| **Large PDF upload HTTP timeout** | Browser/Axios aborts before ingestion completes | Offload ingestion to `BackgroundTasks` after saving PDF + `Pending` DB row; frontend polls document status until `Completed`/`Failed`. |
| **ChromaDB SQLite file locking under concurrency** | `sqlite3.OperationalError` on concurrent uploads/queries | Cache a single `PersistentClient` per process (`@lru_cache` + lock) and keep Railway backend at 1 Uvicorn worker per persistent volume. |
| **PyMuPDF flattening multi-column spec tables** | Variant/trim matrix columns misaligned in extracted text | Normalize line structure carefully and optionally enrich extraction with PyMuPDF `page.find_tables()` Markdown formatting when tables are detected. |
| **Scanned / image-only brochures** | Zero extracted text; user confusion | Explicitly fail with clear message (`"No selectable text..."`, OCR unsupported) and surface `error_message` cleanly in Upload Dock. |
| **Gemini API quota / latency / malformed `SOURCES_USED`** | 502 errors or missing citation chips | Cache `genai.Client`, handle errors with clear 502/503 status codes, and retain regex fallback matching against retrieved chunk filenames/pages. |
| **Model-name mismatch between upload tag & catalog** | Uploaded brochure missing from vehicle card | Normalize common aliases (`"Hyundai Creta"` -> `"Creta"`, while keeping `"Creta Electric"` distinct) in both catalog matcher and retrieval. |
| **Secret or data cross-contamination** | Friend's app hits original DB/ChromaDB or shares JWT secret | Maintain separate `.env`, new `JWT_SECRET_KEY`, new `GEMINI_API_KEY`, new DB name, new `CHROMA_COLLECTION_NAME`, and separate Railway/Vercel projects. |

---

## 3. Independence Verification Checklist (Pre-Deployment)

- [ ] Separate folder (`hyundai-ai-assistant-cyepro`) with zero modifications to `hyundai-ai-assistant`.
- [ ] Separate Git repository (`git init`) with no shared history or remotes unless explicitly configured by user.
- [ ] Separate PostgreSQL database URL and clean Alembic migration history.
- [ ] Separate `FILE_STORAGE_PATH` and `CHROMA_DB_DIR` directories.
- [ ] Newly generated `JWT_SECRET_KEY` (>= 32 chars) and separate `GEMINI_API_KEY`.
- [ ] Separate Railway service + volume and separate Vercel project + `VITE_API_BASE_URL`.
