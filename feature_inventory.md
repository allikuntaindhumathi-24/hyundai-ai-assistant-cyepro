# Feature Inventory — Original `hyundai-ai-assistant`

This inventory documents every verified feature observed in the original codebase (`C:\Users\ganes\OneDrive\Desktop\hyundai-ai-assistant`), including its end-to-end dependencies and any incomplete or problematic behavior.

---

## 1. Feature Matrix Summary

| # | Feature | Status | Primary Frontend | Primary Backend API |
| --- | --- | --- | --- | --- |
| 1 | User Registration & Sign In | Complete *(UX quirk noted)* | `AuthScreen.jsx` | `POST /api/auth/register`, `POST /api/auth/login` |
| 2 | JWT Session Verification & Logout Revocation | Complete | `App.jsx`, `Header.jsx`, `Sidebar.jsx`, `api.js` | `GET /api/auth/me`, `POST /api/auth/logout` |
| 3 | Role-Based Access Control & Admin Provisioning | Complete | `App.jsx`, `Sidebar.jsx`, `WelcomeDashboard.jsx` | `deps.py` (`require_admin`), `create_admin.py`, `admin_provisioning.py` |
| 4 | Backend Health Monitoring | Complete | `App.jsx`, `AuthScreen.jsx`, `Header.jsx`, `WelcomeDashboard.jsx` | `GET /health` |
| 5 | Admin Central Brochure Management | Complete *(sync ingestion)* | `AdminDashboardPage.jsx`, `DocumentShared.jsx` | `/api/admin/documents*` |
| 6 | Private User Brochure Management | Complete *(sync ingestion)* | `DocumentsPage.jsx`, `DocumentShared.jsx` | `/api/documents*` (private CRUD) |
| 7 | Central Brochure Read-Only Browsing | Complete | `DocumentsPage.jsx`, `WelcomeDashboard.jsx` | `GET /api/documents/central`, `GET /api/documents/{id}/download` |
| 8 | PDF Validation, Extraction, Chunking & Indexing | Complete *(no OCR)* | `DocumentShared.jsx` (`PdfUploadCard`) | `storage.py`, `pdf_extractor.py`, `chunker.py`, `embeddings.py`, `vector_store.py`, `ingestion.py` |
| 9 | Hybrid RAG Chat (Q&A, Compare, Variants, Recommend) | Complete | `ChatPage.jsx` | `POST /api/chat` |
| 10 | Verified Source Citations & Inspection Dialog | Complete | `ChatPage.jsx` | `rag_chat.py`, `GET /api/documents/{id}/download` |
| 11 | Persistent Chat Session History | Complete | `ChatPage.jsx` | `GET/POST/DELETE /api/chat/sessions*` |
| 12 | Interactive Vehicle Showroom & Detail Modal | Complete *(static catalog)* | `WelcomeDashboard.jsx`, `VehicleDetailModal.jsx`, `vehicleCatalog.js` | `GET /api/documents/central`, `GET /api/documents` |
| 13 | 3D Vehicle Viewer (`@google/model-viewer`) | **Partial / Unpopulated** | `Vehicle3DViewer.jsx`, `vehicleCatalog.js` | None (static `/public/models/`) |
| 14 | Admin Platform Statistics | Complete *(no user directory)* | `AdminDashboardPage.jsx` | `GET /api/admin/stats` |

---

## 2. Detailed Feature Breakdown

### Feature 1: User Registration & Sign In
- **How it works**:
  - Registration validates email (`EmailStr`, lowercased), full name (2–120 chars), and password (8–128 chars), hashes the password with Argon2id (`argon2-cffi`), creates a `User` with `role = UserRole.USER`, and returns `AuthResponse` (`access_token` + `user`).
  - Login verifies email and Argon2 hash, checks `user.is_active`, and issues an HS256 JWT (`60` min default expiry).
  - On the frontend, `AuthScreen.jsx` intentionally ignores the `access_token` returned by `/register`, resets to the Sign In tab, and displays `"Account created successfully! Please sign in with your email and password."`
- **Frontend**: `AuthScreen.jsx`, `services/api.js` (`registerUser`, `loginUser`, `setStoredToken`).
- **Backend APIs**: `POST /api/auth/register`, `POST /api/auth/login`.
- **Database**: `users` table (`email` unique index).
- **AI/RAG / Deployment**: None (requires `JWT_SECRET_KEY` >= 32 chars in production).
- **Incomplete / Problematic**: No password reset, no email verification, no rate limiting on `/login` or `/register`, and minor mismatch between backend `/register` issuing a JWT while frontend discards it.

### Feature 2: JWT Session Verification & Server-Side Logout
- **How it works**:
  - Frontend stores the JWT in `localStorage` (`hyundai_ai_access_token`). `api.js` injects `Authorization: Bearer <token>` on requests and triggers `unauthorizedHandler` on non-auth `401` responses.
  - On app load, `App.jsx` calls `GET /api/auth/me`.
  - On logout, `POST /api/auth/logout` stores the token's `jti` in `revoked_tokens`. Subsequent requests with that `jti` are rejected (`401`) by `get_bearer_token_claims`.
- **Frontend**: `App.jsx`, `Header.jsx`, `Sidebar.jsx`, `services/api.js`.
- **Backend APIs**: `GET /api/auth/me`, `POST /api/auth/logout`, `api/deps.py`.
- **Database**: `users`, `revoked_tokens`.
- **Incomplete / Problematic**: No refresh token mechanism (users are forced out after 60 minutes); expired `revoked_tokens` rows are never pruned; storing JWT in `localStorage` is susceptible to XSS if any unsafe script runs.

### Feature 3: Role-Based Access Control (RBAC) & Admin Provisioning
- **How it works**:
  - `UserRole` enum (`user`, `admin`). All admin endpoints attach `Depends(require_admin)`.
  - Admin accounts cannot be created via public API; they are provisioned via `python -m app.cli.create_admin` or startup env vars `ADMIN_BOOTSTRAP_EMAIL` + `ADMIN_BOOTSTRAP_PASSWORD` (`ensure_bootstrap_admin` in `main.py` lifespan).
  - Frontend conditionally renders the `Admin Panel` nav item (`Sidebar.jsx`) and CTA (`WelcomeDashboard.jsx`) when `user.role === "admin"`.
- **Frontend**: `App.jsx`, `Sidebar.jsx`, `WelcomeDashboard.jsx`.
- **Backend**: `api/deps.py`, `services/admin_provisioning.py`, `cli/create_admin.py`, `main.py`.
- **Database**: `users.role`.
- **Incomplete / Problematic**: No UI or API for an admin to list users, toggle `is_active`, or promote/demote other users.

### Feature 4: Backend Health Monitoring
- **How it works**:
  - `GET /health` returns `{ status: "ok", service, version, environment, timestamp }`.
  - Frontend polls on mount and on manual `Check` / `Retry` button clicks.
- **Frontend**: `App.jsx`, `AuthScreen.jsx`, `Header.jsx`, `WelcomeDashboard.jsx`.
- **Backend API**: `GET /health` in `main.py`.
- **Incomplete / Problematic**: Health check does **not** verify PostgreSQL, ChromaDB, or `GEMINI_API_KEY` readiness—it only confirms the FastAPI process is alive.

### Feature 5: Admin Central Brochure Management
- **How it works**:
  - Admins upload PDFs tagged with a `vehicle_model` (`visibility='global'`). Upload stores the file, creates a `Document` row, and runs synchronous ingestion (`Pending -> Processing -> Completed/Failed`).
  - Admins can list all central brochures regardless of status, retry failed/pending ingestion, download any central PDF, or delete a central brochure (removing ChromaDB chunks, DB row, and file on disk).
- **Frontend**: `AdminDashboardPage.jsx`, `DocumentShared.jsx`, `services/api.js`.
- **Backend APIs**: `GET /api/admin/documents`, `POST /api/admin/documents/upload`, `POST /api/admin/documents/{id}/retry`, `GET /api/admin/documents/{id}/download`, `DELETE /api/admin/documents/{id}`.
- **Database & Storage**: `documents` (`visibility='global'`), `FILE_STORAGE_PATH` (`/data/uploads`), ChromaDB collection `hyundai_brochure_knowledge`.
- **Incomplete / Problematic**: Synchronous ingestion during the HTTP upload/retry request can hit Axios timeouts (`60s`/`120s`) or Railway HTTP proxy timeouts for large PDFs or cold embedding model loads.

### Feature 6 & 7: Private Brochure Management & Central Read-Only Library
- **How it works**:
  - Normal users view `Completed` central brochures via `GET /api/documents/central` (read-only; retry/delete return `403`).
  - Users can upload personal PDFs (`visibility='private'`), list their own uploads (`GET /api/documents`), download owned private or completed central PDFs, retry failed private docs, and delete owned private docs. Other users' private docs return `404`.
- **Frontend**: `DocumentsPage.jsx`, `DocumentShared.jsx`, `services/api.js`.
- **Backend APIs**: `GET /api/documents/central`, `GET /api/documents`, `POST /api/documents/upload`, `POST /api/documents/{id}/retry`, `GET /api/documents/{id}`, `GET /api/documents/{id}/download`, `DELETE /api/documents/{id}`.
- **Database & Storage**: `documents`, local/volume disk, ChromaDB.
- **Incomplete / Problematic**: Same synchronous ingestion timeout risk; no pagination, search, or filtering in the document lists; UI code duplicated with `AdminDashboardPage.jsx`.

### Feature 8: PDF Validation, Extraction, Chunking & Indexing Pipeline
- **How it works**:
  - `storage.py`: Validates filename safety, `.pdf` extension, `application/pdf` MIME, `%PDF-` magic header, and `<= 20 MB` size.
  - `pdf_extractor.py`: PyMuPDF extracts selectable text page-by-page (`page_number` 1-based), rejecting encrypted or image-only PDFs.
  - `chunker.py`: Splits each page into `800`-token (`\S+`) chunks with `150`-token overlap (`{doc_id}_p{page}_c{idx}`).
  - `embeddings.py`: Encodes chunks via singleton `sentence-transformers/all-MiniLM-L6-v2` (384-d normalized vectors).
  - `vector_store.py`: Deletes prior doc vectors and upserts chunks + metadata into ChromaDB `PersistentClient`.
- **Deployment Dependencies**: Railway Persistent Volume (`/data/uploads`, `/data/chroma_db`, `/data/hf_cache`), `HF_HOME` env var recommended to cache model weights across deploys.
- **Incomplete / Problematic**: No OCR for scanned PDFs; plain `get_text("text")` can lose structured column alignment in complex brochure spec tables; `get_chroma_client()` creates a fresh `PersistentClient` on every call; no batching cap on huge embedding lists.

### Feature 9: Grounded Hybrid RAG Chat
- **How it works**:
  - `POST /api/chat` queries PostgreSQL for all `Completed` documents visible to the user (`global` or owned `private`) to derive `allowed_document_ids` and `user_vehicle_models`.
  - `query_planner.py` classifies intent: `general_qa`, `vehicle_comparison`, `variant_comparison`, or `recommendation`.
  - `retrieval.py` queries ChromaDB with `{"$or": [{"visibility": "global"}, {"user_id": user_id}]}` + model filters, filters by `allowed_document_ids`, performs 5-aspect queries (`question`, `powertrain`, `safety`, `comfort_tech`, `dimensions`) for vehicles, deduplicates by SHA-256 content fingerprint (preferring `global`), and merges round-robin.
  - `rag_chat.py` builds XML-fenced `<retrieved_excerpts>` prompts (with untrusted data warning), appends up to 6 prior messages, and calls `gemini-2.5-flash` (`temperature=0.1`).
  - Handles missing brochures gracefully and returns an exact fallback string when evidence is absent.
- **Frontend**: `ChatPage.jsx` (custom `FormattedAnswer` Markdown renderer for headings, lists, and comparison tables).
- **Backend API**: `POST /api/chat`.
- **Database / AI**: `chat_sessions`, `chat_messages`, `documents`, ChromaDB, MiniLM, `GEMINI_API_KEY`.
- **Incomplete / Problematic**: `genai.Client` instantiated per request; `query_user_chunks` only over-fetches `top_k * 2` before post-filtering `allowed_document_ids`; custom Markdown parser omits inline code, links, and italic formatting; no streaming responses (user waits for full Gemini response).

### Feature 10: Verified Source Citations & Inspection Dialog
- **How it works**:
  - Gemini appends `SOURCES_USED: filename.pdf:page`. `rag_chat.py` validates pairs strictly against retrieved chunks, strips inline citation clutter from answer prose, and saves `SourceCitation[]` (`document_id`, `filename`, `vehicle_model`, `page_number`, `chunk_index`, `similarity`, `source_type`) into `ChatMessage.sources` JSON.
  - `ChatPage.jsx` renders clickable chips (`Central` / `Private` badge + `Page X`) that open a `Source Reference` modal with metadata and a `Download PDF` button.
- **Incomplete / Problematic**: Modal does not show the retrieved text excerpt or open the PDF directly at the cited page.

### Feature 11: Persistent Chat Session History
- **How it works**:
  - Sending a message without `session_id` auto-creates a `ChatSession` titled from the first 60 characters of the question.
  - Users can list sessions, create empty sessions (`POST /api/chat/sessions`), load full message history (`GET /api/chat/sessions/{id}`), and delete sessions (`DELETE /api/chat/sessions/{id}`).
- **Frontend**: `ChatPage.jsx`.
- **Backend APIs**: `/api/chat/sessions*`.
- **Database**: `chat_sessions`, `chat_messages`.
- **Incomplete / Problematic**: No session renaming, no search/filtering, no pagination, and `POST /api/chat/sessions` is defined in `api.js` and backend routes but unused by `ChatPage.jsx` (which creates sessions implicitly on first `sendChatMessage`).

### Feature 12 & 13: Interactive Vehicle Showroom & 3D Viewer
- **How it works**:
  - `WelcomeDashboard.jsx` renders 7 static cards from `VEHICLE_CATALOG` (`Alcazar`, `Creta`, `i20`, `Aura`, `Venue`, `Exter`, `Verna`), overlays live brochure availability (`matchDocumentsForVehicle`), shows extra indexed models (`getExtraIndexedModels`), opens `VehicleDetailModal`, and launches prefilled `ChatPage` sessions.
  - `Vehicle3DViewer.jsx` lazy-loads `@google/model-viewer` only when `modelPath` is set.
- **Incomplete / Problematic**: All 7 catalog entries have `modelPath: null`, so interactive 3D is never active (`"3D preview coming soon"` fallback always displays). Exact model-name matching fails if an uploaded brochure uses a slightly different model string (e.g., `"Creta 2025"`).

### Feature 14: Admin Platform Metrics
- **How it works**:
  - `GET /api/admin/stats` runs count queries for `total_users`, `active_users`, `admin_users`, `total_central_brochures`, `completed_central_brochures`, `failed_or_pending_central_brochures`, `total_private_brochures`, and `total_chat_sessions`.
- **Frontend**: `AdminDashboardPage.jsx`.
- **Database**: `users`, `documents`, `chat_sessions`.
- **Incomplete / Problematic**: No breakdown of recent activity, user list, or storage/vector counts.
