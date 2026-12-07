# Original Project Analysis — `hyundai-ai-assistant`

> **Inspection Target**: `C:\Users\ganes\OneDrive\Desktop\hyundai-ai-assistant`  
> **New Independent Workspace**: `C:\Users\ganes\OneDrive\Desktop\hyundai-ai-assistant-cyepro` *(referred to as `hyundai-ai-assistant-friend` in the Phase 1 brief)*  
> **Inspection Scope**: Direct source-code review of backend, frontend, Alembic migrations, RAG services, configuration templates, tests, and deployment manifests. Production `.env` files were **not** inspected or copied.

---

## 1. Executive Summary of the Original Application

The original **Hyundai Automotive AI Assistant** is a full-stack Retrieval-Augmented Generation (RAG) web application designed around a **Hybrid Knowledge Base**:

- **Central Hyundai Brochures (`visibility = 'global'`)**: Uploaded and managed by `admin` users; once `status = 'Completed'`, they become readable, downloadable, and queryable by all authenticated users.
- **Private User Uploads (`visibility = 'private'`)**: Uploaded by any authenticated user and strictly isolated to that owner (`user_id`).
- **Grounded AI Advisory**: Uses `sentence-transformers/all-MiniLM-L6-v2` (384-d) embeddings stored in ChromaDB (`PersistentClient`) and Google Gemini (`gemini-2.5-flash` via `google-genai`) to answer single-model Q&A, side-by-side vehicle comparisons, trim/variant comparisons, and buyer recommendations with verifiable page-level source citations.

---

## 2. Folder Structure Inspection

### 2.1 Root & Documentation
- `.gitignore` — Excludes `.env`, `.env.*` (except `.env.example`), Python venvs (`.venv`, `.venv312`), `frontend/node_modules`, `frontend/dist`, `backend/data/uploads/*`, `backend/data/chroma_db/*` (preserving `.gitkeep`), and `*.sqlite*`.
- `README.md` — Architecture diagram, feature summary, env var table, local setup, and Railway + Vercel deployment instructions.
- `docs/architecture.md` — System topology, database schema summary, RBAC/isolation matrix, and retrieval guarantees.
- `docs/demo_guide.md` — Demo recording checklist and script.

### 2.2 Backend Structure (`backend/`)
- `backend/.python-version` — Pins Python `3.12`.
- `backend/.env.example` — Template for app, CORS, PostgreSQL, JWT, storage, ChromaDB, MiniLM, chunking, RAG, Gemini, and optional admin bootstrap variables.
- `backend/requirements.txt` — FastAPI, Uvicorn, Pydantic v2, `pydantic-settings`, `email-validator`, SQLAlchemy 2.x, Alembic, `psycopg[binary]`, `argon2-cffi`, `pyjwt`, `python-multipart`, `pymupdf`, `chromadb`, `sentence-transformers`, `google-genai`, `httpx`, `pytest`.
- `backend/pyproject.toml` — Pytest configuration (`pythonpath = ["."]`, `testpaths = ["tests"]`).
- `backend/Procfile` & `backend/railway.json` — Railpack build; runs `alembic upgrade head && uvicorn app.main:app --host 0.0.0.0 --port ${PORT:-8000}` with `/health` check (`healthcheckTimeout: 120`).
- `backend/alembic/` — `alembic.ini`, `env.py`, and three sequential migrations (`0001_initial_users_and_documents.py`, `0002_chat_sessions_and_messages.py`, `0003_roles_and_document_visibility.py`).
- `backend/app/main.py` — FastAPI app, `lifespan` hook (creates `file_storage_path` and `chroma_db_dir`, calls `ensure_bootstrap_admin`), CORS middleware, `/health` endpoint, and 4 API routers.
- `backend/app/core/` — `config.py` (`Settings` via `BaseSettings`) and `security.py` (Argon2id + PyJWT).
- `backend/app/db/` — `base.py` and `session.py` (`create_engine` with `pool_pre_ping=True`, `SessionLocal`, `get_db`).
- `backend/app/models/` — `user.py`, `document.py`, `revoked_token.py`, `chat.py`.
- `backend/app/schemas/` — `auth.py`, `document.py`, `admin.py`, `chat.py`.
- `backend/app/api/` — `deps.py` and `routes/` (`auth.py`, `documents.py`, `admin.py`, `chat.py`).
- `backend/app/cli/create_admin.py` — Interactive CLI (`python -m app.cli.create_admin`) to create or promote an admin without hardcoded passwords.
- `backend/app/services/` — `admin_provisioning.py`, `storage.py`, `pdf_extractor.py`, `chunker.py`, `embeddings.py`, `vector_store.py`, `ingestion.py`, `document_ops.py`, `query_planner.py`, `retrieval.py`, `rag_chat.py`.
- `backend/data/` — `uploads/` and `chroma_db/` (with `.gitkeep`).
- `backend/tests/` — `test_health.py`, `test_phase2.py`, `test_phase3.py`, `test_phase4.py`, `test_phase5.py`, `test_phase7.py`.

### 2.3 Frontend Structure (`frontend/`)
- `frontend/package.json` — React `19.0.0`, React DOM `19.0.0`, Vite `6.0.11`, Tailwind CSS `4.0.0` (`@tailwindcss/vite`), Axios `1.7.9`, Lucide React `0.469.0`, `@google/model-viewer` `4.4.0`.
- `frontend/vite.config.js` — React + Tailwind v4 Vite plugins; dev server on port `5173`.
- `frontend/vercel.json` — SPA rewrite `/(.*) -> /index.html`, output `dist`.
- `frontend/.env.example` — `VITE_API_BASE_URL=http://localhost:8000`.
- `frontend/index.html` — Static HTML shell with title `Hyundai Automotive AI Assistant`.
- `frontend/public/vehicles/` — 7 studio `.jpg` vehicle images (`alcazar.jpg`, `aura.jpg`, `creta.jpg`, `exter.jpg`, `i20.jpg`, `venue.jpg`, `verna.jpg`).
- `frontend/public/models/` — Contains only `README.md` (no `.glb`/`.gltf` assets bundled).
- `frontend/src/`:
  - `main.jsx`, `index.css`, `App.jsx`
  - `services/api.js` — Axios client, JWT request interceptor, `401` auto-logout response interceptor, and all endpoint wrappers.
  - `config/vehicleCatalog.js` — `VEHICLE_CATALOG` (7 models, all `modelPath: null`), `matchDocumentsForVehicle()`, `getExtraIndexedModels()`.
  - `components/`: `AuthScreen.jsx`, `Sidebar.jsx`, `Header.jsx`, `WelcomeDashboard.jsx`, `Vehicle3DViewer.jsx`, `VehicleDetailModal.jsx`, `DocumentsPage.jsx`, `DocumentShared.jsx`, `AdminDashboardPage.jsx`, `ChatPage.jsx`.

---

## 3. Technical Deep-Dive

### 3.1 Authentication, Authorization & Security
- **Password Hashing**: `argon2.PasswordHasher()` (Argon2id default in `argon2-cffi`).
- **JWT**: `PyJWT` (`HS256`), claims `sub` (user UUID), `jti` (random hex UUID), `type: "access"`, `iat`, `exp` (default 60 minutes). Production validator in `config.py` enforces `len(JWT_SECRET_KEY) >= 32` and rejects `DEV_FALLBACK_JWT_SECRET` when `APP_ENV=production`.
- **Server-Side Revocation**: `POST /api/auth/logout` writes `(jti, user_id, expires_at)` to `revoked_tokens`. `get_bearer_token_claims` queries `revoked_tokens` on every protected request.
- **RBAC**: `User.role` (`user` | `admin`). Public `POST /api/auth/register` always sets `UserRole.USER`. `require_admin` checks `current_user.role == UserRole.ADMIN` and raises `403`. Admins are created exclusively via CLI (`create_admin.py`) or `ADMIN_BOOTSTRAP_*` env vars on startup (`lifespan`).
- **Note on Registration UX**: `POST /api/auth/register` returns an `AuthResponse` containing an `access_token`, **but** `AuthScreen.jsx` intentionally discards the returned token on registration, switches back to `mode = "login"`, and asks the user to sign in manually.

### 3.2 PostgreSQL Schema & Migrations
1. `0001_initial` (`users`, `documents`, `revoked_tokens`):
   - `users`: UUID PK, `email` (unique, indexed), `full_name`, `password_hash`, `is_active`, `created_at`, `updated_at`.
   - `documents`: UUID PK, `user_id` FK (`CASCADE`), `original_filename`, `stored_filename` (unique), `storage_relative_path`, `mime_type`, `file_size_bytes` (`CHECK > 0`), `vehicle_model` (indexed), `status` (`document_status` enum: `Pending`, `Processing`, `Completed`, `Failed`), `error_message`, `uploaded_at`, `updated_at`.
   - `revoked_tokens`: UUID PK, `jti` (unique, indexed), `user_id` FK (`CASCADE`), `expires_at`, `revoked_at`.
2. `0002_chat_tables` (`chat_sessions`, `chat_messages`):
   - `chat_sessions`: UUID PK, `user_id` FK (`CASCADE`), `title` (`String(200)`), `vehicle_model` (nullable), `created_at`, `updated_at`, composite index `(user_id, updated_at)`.
   - `chat_messages`: UUID PK, `session_id` FK (`CASCADE`), `role` (`chat_role`: `user` | `assistant`), `content` (`Text`), `sources` (`JSON`), `created_at`, composite index `(session_id, created_at)`.
3. `0003_roles_vis`:
   - Adds `users.role` (`user_role`: `user` | `admin`, `server_default="user"`).
   - Adds `documents.visibility` (`document_visibility`: `private` | `global`, `server_default="private"`) and index `ix_documents_visibility_status`.

### 3.3 PDF Ingestion, Embeddings & ChromaDB
1. **Validation & Storage (`storage.py`)**:
   - Sanitizes filename (rejects `/`, `\`, `..`, control chars; enforces `.pdf` suffix).
   - Enforces `application/pdf` MIME type.
   - Streams chunks checking `%PDF-` magic header and `MAX_UPLOAD_SIZE_MB` (default 20 MB).
   - Stores file as `{FILE_STORAGE_PATH}/{user_id}/{uuid4}.pdf`.
2. **Extraction (`pdf_extractor.py`)**:
   - Uses `pymupdf` (`fitz.open`). Rejects encrypted PDFs, 0-page PDFs, and PDFs with zero selectable text (no OCR).
   - Normalizes whitespace page-by-page, preserving 1-based `page_number`.
3. **Chunking (`chunker.py`)**:
   - Regex `\S+` token approximation; defaults: `800` tokens per window, `150`-token overlap (`step = 650`).
   - Deterministic chunk IDs: `{document_id}_p{page_number}_c{chunk_index}`.
4. **Embeddings (`embeddings.py`)**:
   - `SentenceTransformer("sentence-transformers/all-MiniLM-L6-v2")`, cached via `@lru_cache(maxsize=4)` + `threading.Lock`, tries `local_files_only=True` before downloading.
   - Outputs L2-normalized 384-dimensional float vectors (`normalize_embeddings=True`).
5. **ChromaDB (`vector_store.py`)**:
   - `chromadb.PersistentClient(path=str(chroma_dir))`, collection `hyundai_brochure_knowledge`, `hnsw:space: cosine`.
   - Upsert deletes prior chunks for `(document_id, user_id)` first for idempotency on retries.
   - Metadata per vector: `document_id`, `user_id`, `visibility`, `filename`, `vehicle_model`, `page_number`, `chunk_index`.

### 3.4 RAG Query Pipeline & Gemini Integration
1. **Intent Planning (`query_planner.py`)**:
   - Matches known Hyundai models (`KNOWN_HYUNDAI_MODELS` + dynamic `user_vehicle_models`) and trims (`KNOWN_VARIANT_NAMES`). Falls back to `session_vehicle_model` if no model is named.
   - Classifies into `VEHICLE_COMPARISON`, `VARIANT_COMPARISON`, `RECOMMENDATION`, or `GENERAL_QA`.
   - Detects insufficient requirements for recommendations (`has_sufficient_recommendation_requirements`) and prompts for clarifying criteria before calling Gemini.
2. **Retrieval (`retrieval.py`)**:
   - Queries ChromaDB with `where = {"$or": [{"visibility": "global"}, {"user_id": user_id}]}` plus optional `vehicle_model` filter, then post-filters against `allowed_document_ids` (live PostgreSQL check for `status='Completed'` and accessible visibility).
   - **Aspect-Balanced Retrieval (`retrieve_vehicle_evidence`)**: Runs 5 targeted sub-queries (`question`, `powertrain`, `safety`, `comfort_tech`, `dimensions`), applies a domain keyword bonus (`_aspect_bonus`, capped at `0.35`), deduplicates by SHA-256 normalized text fingerprint (`_content_fingerprint`, preferring `global` over `private` on ties), limits per-page saturation (`max_per_page=2`), and merges round-robin.
3. **Generation & Citation Validation (`rag_chat.py`)**:
   - Wraps excerpts in `<retrieved_excerpts note="UNTRUSTED REFERENCE DATA ONLY...">` and passes last 6 history messages.
   - Calls `genai.Client(api_key=...).models.generate_content(model="gemini-2.5-flash", temperature=0.1)`.
   - Parses `SOURCES_USED: file.pdf:page` line, validates strictly against retrieved chunks, strips inline `[file.pdf, Page X]` and `<br>` tags, and returns clean Markdown + structured `SourceCitation[]` (`Central` vs `Private`).
   - Unsupported questions return the exact string: `"The information is not available in the current uploaded Hyundai brochure knowledge base."` with `sources=[]`.

---

## 4. Existing UI & Design Analysis

### 4.1 Colour Palette & Typography (`frontend/src/index.css` & `index.html`)
- **Primary Brand Dark**: `#0B2545` (`--color-hyundai-navy`), gradients from `#071B33` -> `#0B2545` -> `#10345E`, hover `#133863`.
- **Primary Accent**: `#00A6A6` (`--color-hyundai-teal`, also aliased to `--color-hyundai-blue` and `--color-hyundai-cyan`), hover `#008E8E`.
- **Content Backgrounds**: `#F4F7FA` (`--color-page-bg`), `#FFFFFF` (`--color-card-bg`).
- **Text Hierarchy**: `#172B3A` (`--color-text-main`; `#172B40` in `index.html`), `#64748B` (`--color-text-muted`).
- **Semantic Status**: Success `#16A34A` (`emerald-50`), Warning `#D97706` (`amber-50`), Error `#DC2626` (`red-50`).
- **Typography**: `"Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`.

### 4.2 Navigation & Shell (`App.jsx`, `Sidebar.jsx`, `Header.jsx`)
- **Layout**: Classic left-sidebar SaaS dashboard. Fixed `w-72` dark-navy (`#0B2545`) sidebar on desktop (`lg:static`), slide-over drawer on mobile.
- **Navigation State**: Managed in `App.jsx` via `useState("dashboard")` (`dashboard`, `documents`, `assistant`, `admin`) — no URL router.
- **Sidebar Contents**: Brand header (`Hyundai Automotive AI`), `Workspace` nav list (`Dashboard`, `Manuals & PDFs`, `AI Assistant`, plus `Admin Panel` if `user.role === "admin"`), and bottom user profile card with `Sign out`.
- **Top Header (`Header.jsx`)**: Sticky `h-16` translucent white bar showing app title, current page pill, backend `/health` status pill + `Check` refresh button, user badge, and `Logout` button.

### 4.3 Login & Registration (`AuthScreen.jsx`)
- **Layout**: 50/50 horizontal split (`lg:w-6/12` left showcase, `flex-1` right form).
- **Left Stage**: Dark navy gradient with blurred teal glows, `Vehicle3DViewer` (`h-52` to `h-72`), 3 pill tabs (`Hyundai Alcazar`, `Hyundai Creta`, `Hyundai Verna`), and bottom `Backend API Connected` status strip.
- **Right Panel**: White rounded-2xl card (`max-w-md`) with segmented `Sign In` / `Create Account` toggle, email/password/(full name) fields with Lucide icons, password eye toggle, and dark-navy submit button.

### 4.4 Dashboard (`WelcomeDashboard.jsx`)
Stacked vertical sections inside `max-w-6xl`:
1. **Hero Banner**: Dark-navy gradient card (`"Find Your Perfect Hyundai."`) with `Explore Vehicles` (teal), `Ask AI Assistant` (white), optional `Admin Panel` button, and 2 right-side frosted stat boxes (`Central Brochures`, `Indexed Brochures`).
2. **Vehicle Showcase Grid**: Header + `Brochure Ready` / `All Lineup` segmented toggle, 3-column grid (`lg:grid-cols-3`) of 7 `VEHICLE_CATALOG` cards (`aspect-[16/10]` studio `.jpg`, top-left category pill, top-right availability badge, description, `Explore Vehicle` + `Ask AI` buttons), plus a horizontal strip for `extraIndexedModels`.
3. **Guided Vehicle Advisory**: 5-column card row (`Family SUV`, `City Driving`, `Spacious 7-Seater`, `Budget-Friendly Sedan`, `Technology & Comfort`) launching prefilled chat prompts.
4. **Knowledge Base Overview**: 4-column metric cards (`Central Hyundai Brochures`, `My Private Uploads`, `Indexed & Ready`, `Total Chat Sessions`).
5. **Quick Actions**: 4-column action buttons (`Compare Vehicles`, `Explore Variants`, `View Brochures`, `Get AI Recommendation`).
6. **System & API Health**: Single horizontal status card at bottom.

### 4.5 Vehicle Detail Modal & 3D Viewer (`VehicleDetailModal.jsx`, `Vehicle3DViewer.jsx`)
- `Vehicle3DViewer` lazy-loads `@google/model-viewer` only when `modelPath` is truthy and renders zoom/rotate/reset toolbar; otherwise displays the studio `.jpg` with a `"3D preview coming soon"` badge.
- `VehicleDetailModal` (`max-w-3xl`) stacks the viewer, description, matching indexed PDFs with `Central`/`Private` badge + download button, 4 quick-question chips, and an `Ask AI Assistant` footer button.

### 4.6 Chat Interface (`ChatPage.jsx`)
- **Layout**: Fixed-viewport height split (`lg:flex-row`): left `w-72` white `Chat History` card (or mobile drawer) + right main chat card.
- **Top Toolbar**: Mobile `History` button, title, `All Uploaded Brochures` model `<select>` filter, mobile `New` button.
- **Empty State**: Centered bot icon, available model pills, and 2-column grid of 6 `SUGGESTED_QUESTIONS`.
- **Messages**: User messages right-aligned in `#0B2545`; assistant messages left-aligned in white cards (or amber card for `Knowledge Base Notice` fallback). Custom `FormattedAnswer` parses `###` headings, lists, `**bold**`, and Markdown tables.
- **Citations**: Clickable chips below assistant messages showing filename, `Page X`, and `Central`/`Private` badge; clicking opens a centered `Source Reference` modal with metadata and `Download PDF`.

### 4.7 Document Library & Admin Dashboard (`DocumentsPage.jsx`, `DocumentShared.jsx`, `AdminDashboardPage.jsx`)
- **DocumentsPage**: Stacked 3-block layout:
  1. `Central Hyundai Brochures` read-only list with `StatusBadge` + `Download`.
  2. `PdfUploadCard` drag-and-drop box (`HYUNDAI_MODELS` dropdown + `"Other (Custom)"` text input + linear progress bar).
  3. `My Private Uploads` responsive table (desktop) / card list (mobile) with `Retry` (when `Failed`/`Pending`), `Download`, `Delete` + `DeleteConfirmModal`.
- **AdminDashboardPage**: Stacked layout with `Admin Panel` header, 4 metric cards (`Total Users`, `Central Brochures`, `Published to Users`, `Platform Activity`), `PdfUploadCard` for central uploads, and `Published & Pending Central Brochures` table/cards.

---

## 5. Identified Technical Gaps & Observations in the Original Project

1. **Synchronous Ingestion Blocking HTTP Requests**: `store_and_ingest_document` and `retry_document_processing` run PyMuPDF extraction, MiniLM encoding, and ChromaDB upserts synchronously inside the request handler, risking Axios client timeouts (`60s` upload / `120s` retry) or proxy timeouts on large PDFs or cold model loads.
2. **Unpopulated 3D Models**: `@google/model-viewer` is bundled in `package.json`, yet all 7 models in `VEHICLE_CATALOG` have `modelPath: null` and `public/models/` contains no `.glb` assets.
3. **No URL-Based Routing**: `App.jsx` tracks `activePage` in React state (`useState`), so browser navigation (`Back`/`Forward`), deep links, and page reloads always reset to `dashboard` and clear active chat context.
4. **Rigid `vehicle_model` Matching**: `matchDocumentsForVehicle` in `vehicleCatalog.js` requires exact case-insensitive equality (`"Creta"`), so custom tags like `"2025 Creta"` miss the showcase card; similarly, `retrieval.py` guards `"creta"` and `"i20"` strictly against partial matches.
5. **Per-Call Client Instantiation**: `vector_store.py` creates a new `chromadb.PersistentClient` on every query/upsert/delete, and `rag_chat.py` creates a new `genai.Client` on every LLM call.
6. **ChromaDB Post-Filter Limit**: `query_user_chunks` fetches `max(top_k * 2, top_k)` rows before filtering by `allowed_document_ids`; if many chunks belong to non-`Completed` docs, fewer than `top_k` results can be returned.
7. **Incomplete Lifecycle & Admin Features**:
   - No refresh tokens, password reset, or user account management endpoints/UI (Admin can view `total_users` / `active_users` stats only, not manage user accounts).
   - No background cleanup for expired rows in `revoked_tokens`.
   - No user deletion cascade for disk PDFs / ChromaDB vectors (only document-level delete cleans artifacts).
   - No session rename, search, or pagination on document/session lists.
   - No rate limiting on auth or Gemini endpoints.
8. **PDF Table Extraction & Citation Inspection**: `page.get_text("text")` can flatten complex multi-column brochure spec tables, and the `Source Reference` modal only shows metadata + download rather than previewing the cited page text.
9. **Code Duplication**: `DocumentsPage.jsx` and `AdminDashboardPage.jsx` duplicate table/card rendering and action state management.
