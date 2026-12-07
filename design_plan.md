# New Visual Identity & UX Design Plan

> **Design Objective**: Create a substantially different, premium automotive cockpit aesthetic for the independent application—**never** a recoloured clone of the original navy-and-teal sidebar app.

---

## 1. Visual Identity & Design Tokens

### 1.1 Colour Palette (Deep Graphite + Electric Blue + Warm Orange + Crisp Light Content)

| Role | Token Name | Hex | Usage |
| --- | --- | --- | --- |
| **Primary Dark Surface** | `--color-graphite-950` | `#0F1117` | Top command header, auth stage backdrop, dark modals/headers |
| **Elevated Dark Surface** | `--color-graphite-900` | `#181B23` | Active dark containers, vehicle telemetry strips, table headers |
| **Graphite Border / Subtle** | `--color-graphite-800` | `#262B38` | Hairline dark borders, inactive pill surfaces on dark |
| **Primary Accent (Electric Blue)** | `--color-electric-500` | `#2563EB` | Primary CTAs, active route indicators, focus rings, central badges |
| **Electric Blue Hover / Glow** | `--color-electric-400` | `#3B82F6` | Hover states, subtle radial highlights, active borders |
| **Secondary Accent (Warm Orange)** | `--color-amber-flare-500` | `#F97316` | Guided matcher CTA, priority highlights, featured vehicle badges, action accents |
| **Warm Orange Soft Tint** | `--color-amber-flare-50` | `#FFF7ED` | Caveat banners, unconfigured/warning highlights |
| **Light Content Canvas** | `--color-canvas-50` | `#F3F4F6` | Main workspace background |
| **Card / Content Surface** | `--color-surface-0` | `#FFFFFF` | Cards, chat stream containers, vault tables, forms |
| **Light Subtle Surface** | `--color-surface-100` | `#E5E7EB` | Hairline borders, input tracks, dividers |
| **Primary Ink** | `--color-ink-900` | `#111827` | Headings, primary body copy |
| **Muted Ink** | `--color-ink-500` | `#6B7280` | Captions, metadata, secondary labels |
| **Semantic Status** | Success / Warn / Err | `#10B981` / `#F59E0B` / `#EF4444` | `Completed`, `Pending`/`Processing`, `Failed` & health states |

### 1.2 Typography
- **Display & Headings**: `"Plus Jakarta Sans", "Inter", system-ui, sans-serif` (geometric automotive precision, `tracking-tight`).
- **Body & Tables**: `"Inter", system-ui, sans-serif`.
- **Specs, Telemetry & Citations**: `"JetBrains Mono", ui-monospace, monospace` (for page badges, file sizes, API versions, and dimensions).

---

## 2. Structural & Layout Differences vs. Original Application

| Surface | Original Application | New Independent Design |
| --- | --- | --- |
| **Global Navigation** | Persistent `w-72` left dark-navy vertical sidebar + white top header | **Full-width Deep Graphite Top Command Bar (`h-16`)** with inline horizontal route tabs (`Showroom`, `Brochure Vault`, `AI Studio`, `Admin Console`), live API telemetry dot, and user dropdown—**zero persistent app sidebar**, giving full width to content. |
| **Login & Register** | 50/50 split: dark-navy showroom on left, white form on right | **Inverted Asymmetric Cockpit**: Clean white/light-grey **left** auth dock (`5 cols`) paired with a **Deep Graphite Spotlight Stage (`7 cols`)** on the right featuring a live model spec-strip switcher, Electric Blue/Warm Orange accent lines, and an inline segmented Auth Mode bar. |
| **Dashboard Layout** | Hero -> 3-col uniform vehicle grid -> 5-col recommendations -> 4-col stats -> 4-col quick actions -> bottom health | **Bento Command Center**: Top compact **Telemetry Bar** (4 metric pills + API pulse) -> **2-Column Asymmetric Hero** (Featured vehicle card left + **Interactive 3-Step Guided Match Widget** right with Warm Orange CTA) -> **Segment-Filtered Horizontal Split Vehicle Cards** (`lg:grid-cols-2`, image left + info/actions right). |
| **Vehicle Cards** | Vertical `aspect-[16/10]` photo top + body bottom (`grid-cols-3`) | **Horizontal Editorial Split Cards** (`grid-cols-1 xl:grid-cols-2`): studio image on left (`w-2/5`), dark graphite header strip or crisp white spec/action panel on right with Electric Blue & Warm Orange actions. |
| **Document Library** | Single-column stacked: Central list -> Upload card -> Private table | **8/4 Split Brochure Vault**: Left 8 columns hold a **Tabbed Knowledge Explorer** (`All Accessible`, `Central Official`, `Private Uploads`) with search & model filter; right 4 columns hold a **sticky Upload & Ingestion Pipeline Dock** showing 4 live stages (`Validate` -> `Extract` -> `Embed` -> `Index`). |
| **Chat Interface** | 2-pane (`w-72` session sidebar + chat) + blocking modal for citations | **3-Zone Consultation Studio**: Toggleable left session rail + wide center conversation stream with **Quick Comparison Builder** (`Model A vs Model B` inline launcher) + **Right Collapsible Source Inspector Drawer** showing cited chunk excerpt, page badge, and one-click PDF download without modal interruption. |
| **Admin Dashboard** | Same stacked layout as DocumentsPage + 4 stat cards | **Dark-Header Operations Console**: Deep graphite KPI strip + segmented tabs (`Central Brochures`, `Ingestion Queue`, `User Directory`) with status filter pills (`All`, `Completed`, `Pending/Failed`) and user active-state controls. |

---

## 3. Page-by-Page Wireframe Concepts

### 3.1 Top Command Bar (`TopNavShell.jsx`)
- **Left**: Electric Blue + Warm Orange automotive emblem + `HYUNDAI COPILOT` wordmark.
- **Center**: Horizontal pill tabs on `#181B23`: `Showroom`, `Brochure Vault`, `AI Studio`, and `Admin Console` (only for `admin`). Active tab highlighted with Electric Blue bottom/pill indicator (`#2563EB`).
- **Right**: Compact `API OK` pill (`#10B981` dot + manual re-check icon), user avatar chip with `Admin` warm-orange badge when applicable, and `Sign out` button. Mobile (< `md`) collapses tabs into a clean slide-down drawer.

### 3.2 Login & Registration (`AuthCockpitPage.jsx`)
- **Left (`lg:col-span-5`, `#FFFFFF` surface)**: Crisp centered form container, brand subtitle, `Sign In` / `Create Account` pill switcher, inputs with Electric Blue focus rings, password visibility toggle, and Warm Orange (`#F97316`) primary submit button on Registration / Electric Blue (`#2563EB`) on Sign In.
- **Right (`lg:col-span-7`, `#0F1117` Graphite stage)**: High-contrast automotive spotlight using `Vehicle3DViewer` (studio image + ready for `.glb`), model selector rail (`Alcazar`, `Creta`, `Verna`, `i20`), grounded RAG capability highlights, and bottom telemetry strip showing backend `/health` status.

### 3.3 Bento Showroom Dashboard (`BentoDashboard.jsx`)
1. **Top Telemetry Strip**: 4 sleek metric pills (`Central Official`, `Private PDFs`, `Indexed Ready`, `Chat Threads`) + inline `Backend v1.0.0` health badge.
2. **Asymmetric Hero Bento (`grid-cols-12`)**:
   - Left (`col-span-7`, Deep Graphite `#181B23`): Headline `"Precision Brochure Intelligence for Every Hyundai."`, quick jump buttons (`Browse Lineup` in Electric Blue, `Open AI Studio` in Warm Orange).
   - Right (`col-span-5`, Crisp White card with Warm Orange top accent): **Interactive Guided Match Mini-Builder** — 3 compact pill groups (`Seating: 5 / 6-7`, `Use: City / Highway / Mixed`, `Priority: Safety & ADAS / Tech / Value`) + `"Find My Hyundai"` button that launches AI Studio with a composed recommendation prompt.
3. **Lineup Showcase**: Segment filter bar (`Brochure Ready`, `All Lineup`, `SUVs`, `Sedans & Hatch`) + search box -> 2-column horizontal split vehicle cards -> clicking opens `VehicleSpotlightModal`.

### 3.4 Brochure Vault (`BrochureVaultPage.jsx`)
- **Left (8 cols)**: Header + search input + vehicle model filter + segmented tabs (`Central Official`, `My Private Uploads`). Clean rows with `StatusBadge`, file size (`JetBrains Mono`), `Retry`, `Download`, and `Delete` actions.
- **Right (4 cols, sticky)**: `UploadDockPanel` with drag-and-drop zone, vehicle model selector (including `"Other (Custom)"`), Electric Blue upload button, and real-time polling indicator while `Pending` / `Processing` transitions to `Completed` or `Failed`.

### 3.5 AI Consultation Studio (`ChatStudioPage.jsx`)
- **Left Rail (`w-64`, collapsible)**: Session list with search/filter, inline rename button, delete button, and `+ New Consultation` CTA.
- **Center Stream**:
  - Top Studio Bar: Current session title, active `Model Filter` selector, and quick **"Compare 2 Models"** popover (`Pick A` + `Pick B` -> sends `"Compare Hyundai {A} and Hyundai {B}."`).
  - Message Feed: User messages in Deep Graphite (`#181B23`) bubbles with Electric Blue subtle border; Assistant messages in crisp White cards (`#FFFFFF`) with Electric Blue left accent border on comparison tables, Warm Orange bordered card for `Knowledge Base Notice` fallbacks, and clickable citation pills (`Central` = Electric Blue badge, `Private` = Graphite badge).
- **Right Drawer (`w-80`, opens on citation click)**: `SourceInspectorDrawer` showing the cited document name, `Page X` mono badge, `Central`/`Private` scope, **retrieved text excerpt preview**, `Open in Vault`, and `Download PDF`.

### 3.6 Admin Operations Console (`AdminConsolePage.jsx`)
- **Dark Graphite Summary Header**: 4 KPI tiles (`Total Users`, `Active Accounts`, `Central Published`, `Total Chat Threads`).
- **Tab 1 — Central Brochures**: Status filter chips (`All`, `Completed`, `Processing/Pending`, `Failed`), Upload Dock, and Central Brochures table (`Retry`, `Download`, `Delete`).
- **Tab 2 — User Directory**: Searchable table of registered users (`Full Name`, `Email`, `Role`, `Active Status`, `Created At`) with one-click `Activate / Deactivate` toggle (guarded against deactivating oneself).

---

## 4. Responsive & Accessibility Standards

- **Breakpoints**: Mobile (`390px`), Tablet (`768px`), Desktop (`1280px`–`1440px`).
- **Touch & Contrast**: Minimum `44px` tap targets for primary actions; WCAG AA contrast verified for `#FFFFFF` text on `#0F1117` / `#2563EB` and `#111827` text on `#FFFFFF` / `#F3F4F6` (note: Warm Orange `#F97316` uses dark ink `#111827` or `#FFFFFF` bold >=14px / `#EA580C` `#C2410C` for small text badges on light backgrounds to maintain AA contrast).
- **Keyboard & ARIA**: Proper `role="tablist"`, `role="dialog"`, `aria-modal="true"`, and focus management on drawers/modals.
