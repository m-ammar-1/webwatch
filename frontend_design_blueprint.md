# WebWatch — Final Frontend Design Blueprint (v6 · Light Theme)

**Visual Identity:** Porcelain Telemetry — *Light Architectural Precision × Layered Reversible Scroll Storytelling*  
**Motion Reference:** `curated.design/sites/s/140630/` (focused product demonstration stage, layered interface sheets, restrained controlled motion)  
**Target Stack:** React.js (Vite, JavaScript) · React Router DOM · Tailwind CSS · Axios · Recharts · Lucide React · **GSAP + ScrollTrigger** *(for the centerpiece reversible scroll demonstration on Landing)*  
**Backend Integration:** Existing NestJS REST API + PostgreSQL + TypeORM (`HttpOnly` JWT Cookie Auth)

> This blueprint establishes the final **Light-Theme** design system for WebWatch. Every previous dark-first or warm-toned concept is retired. All screens map strictly to verified endpoints in our existing NestJS + PostgreSQL backend—no invented features or fabricated live statistics.

---

## 1. Visual Identity & Light-First Colour Hierarchy

Modern, subtle, refined, and light-first—completely avoiding dark-first pages, neon colours, glow effects, strong gradients, warm beige/cream/brown/orange/terracotta, and generic blue-purple SaaS templates.

### 1.1 Accessible Colour Tokens (WCAG AA/AAA)

| Token | Name | Hex | Contrast & Role |
| :--- | :--- | :--- | :--- |
| `--bg-porcelain` | **Soft Porcelain** | `#F3F6F6` | Primary light canvas across Landing, Auth, Dashboard, Public Status |
| `--bg-white` | **Cool White** | `#FFFFFF` | Elevated product sheets, demonstration stage, tables, charts, forms, left sidebar |
| `--bg-cloud` | **Light Cool Grey** | `#E8EFEF` | Secondary architectural bands, demo bezel, table headers, inset metric tiles |
| `--border-mist` | **Cool Mist Rule** | `#D5DFE0` | Crisp `1px` structural hairlines, gridlines, input borders |
| `--ink-mineral` | **Deep Mineral Ink** | `#162628` *(hover `#22383B`)* | 15.1:1 on White / 13.9:1 on Porcelain (AAA) — `Arial Black` headings, primary CTAs, crisp overlays |
| `--ink-slate` | **Mineral Slate** | `#4D6265` | 6.3:1 on White / 5.8:1 on Porcelain (AA+) — body text, descriptions, inactive nav |
| `--ink-muted` | **Cool Slate Grey** | `#6C8083` | Secondary timestamps, axis labels, helper captions |
| `--accent-sage` | **Muted Sage** | `#4F7C73` *(deep `#375D56`)* | Signature restrained cool accent — active nav indicator, chart curves, live monitoring signals, scroll progress bar |
| `--accent-sage-soft` | **Soft Sage Wash** | `#E2EEEB` *(border `#BFD7D1`)* | Active sidebar pill, `PUBLIC STATUS` tag, subtle highlight pills |
| `--status-up` | **Operational Emerald-Sage** | Dot `#2D7D63` / Text `#1E5C48` / BG `#E3F2EC` / Border `#BCE0D2` | `UP` targets, `HTTP 200–399`, `RESOLVED` incidents, availability ticks |
| `--status-warn` | **Muted Gold-Amber** | Dot `#B68A24` / Text `#755712` / BG `#F8F2DF` / Border `#E7D8A8` | `PAUSED` targets, warning states |
| `--status-down` | **Restrained Crimson** | Dot `#C83E4D` / Text `#8F2330` / BG `#FBEAED` / Border `#EBC0C7` | `DOWN` targets, `ONGOING` incidents, validation/error banners, delete confirm |

### 1.2 Tailwind CSS Config Mapping (Ready for Phase 4)

```js
theme: {
  extend: {
    colors: {
      porcelain: '#F3F6F6',
      cloud: '#E8EFEF',
      mist: '#D5DFE0',
      mineral: { DEFAULT: '#162628', hover: '#22383B', slate: '#4D6265', muted: '#6C8083' },
      sage: { DEFAULT: '#4F7C73', deep: '#375D56', soft: '#E2EEEB', border: '#BFD7D1' },
      statusUp: { dot: '#2D7D63', ink: '#1E5C48', soft: '#E3F2EC', border: '#BCE0D2' },
      statusWarn: { dot: '#B68A24', ink: '#755712', soft: '#F8F2DF', border: '#E7D8A8' },
      statusDown: { dot: '#C83E4D', ink: '#8F2330', soft: '#FBEAED', border: '#EBC0C7' },
    },
    fontFamily: {
      heading: ['"Arial Black"', '"Arial Bold"', 'Gadget', 'sans-serif'],
      sans: ['"Inter"', '"Segoe UI"', 'system-ui', 'sans-serif'],
      mono: ['"IBM Plex Mono"', '"Cascadia Code"', 'ui-monospace', 'monospace'],
    },
  },
}
```

---

## 2. Typography System (Locked Requirement)

- **Main Headings (`Arial Black` — Strictly Enforced, Never Substituted)**:
  - `font-family: 'Arial Black', 'Arial Bold', Gadget, sans-serif; font-weight: 900;`
  - **Hero Headline**: `72px–76px` desktop (`42px` mobile), line-height `0.96`, tracking `-0.035em`, uppercase.
  - **Section & Page Headings**: `28px–38px` (`18px–20px` for compact Dashboard/panel headings), line-height `1.02`, tracking `-0.025em`.
- **Body & Interface Sans**: Clean sans-serif (`Inter` / system sans-serif), `13px–16px`, line-height `1.55`.
- **Technical Monospace**: `IBM Plex Mono` / `Cascadia Code` (`tabular-nums`), `12px–13px` for latencies (`118 ms`), HTTP status codes (`200`, `502`), uptime percentages (`99.94%`), URLs, public slugs, and UTC/local timestamps.

---

## 3. Centerpiece Motion: Layered Reversible Scroll Demonstration

Inspired by focused product storytelling (`curated.design/sites/s/140630/`), WebWatch uses **one intentional, cinematic, reversible product demonstration stage** on the Landing Page—avoiding random floating elements, unnecessary parallax, or repetitive fade-in spam.

- **Implementation in React (Phase 4/5)**: **GSAP + `ScrollTrigger`** (`scrub: true`, `pin: true`) driving a Retina Canvas 2D telemetry viewport + layered floating UI cards inside a crisp Cool White framed stage on `#E8EFEF` Light Cool Grey.
- **Strictly Reversible 4-Act Progression (`progress: 0.00 → 1.00`)**:
  1. **Phase 01 (`0% – 25%`) — Register Your Targets**: 5 monitored endpoints appear around the central WebWatch hub inside a framed window (`QUEUED`).
  2. **Phase 02 (`25% – 55%`) — Network Signals Deploy**: The hub locks on in **Muted Sage (`#4F7C73`)**, signal packets travel deterministically outward along every network path, and a layered **Active HTTP Probe** inspector pill glides smoothly into view (`HEAD https://example.com · DNS Pinned · 10s Hard Deadline`).
  3. **Phase 03 (`55% – 80%`) — Latency & Status Recorded**: Healthy nodes confirm with `200 OK · ms` while one failing endpoint (`shop.demo.dev · HTTP 502`) smoothly slides in a layered **Incident Opened Automatically** card in the lower-right corner.
  4. **Phase 04 (`80% – 100%`) — Uptime & Health Clarity**: The network smoothly morphs into a structured horizontal endpoint list paired with a layered Deep Mineral **`99.94% · 128 ms avg`** summary badge and a progressive **Muted Sage** 24h response-time waveform.
  - **Scrolling Up Reverses Every Frame**: Every coordinate, card opacity/translation, packet position, and waveform point is a pure function of scroll progress—reversing smoothly from `100% → 0%` with zero jumps or drift.
- **Reduced Motion & Mobile (`<768px`)**: Automatically replaces the pinned scroll runway with a clean, fast 4-step static telemetry breakdown.

---

## 4. Page-by-Page Consistency (Real Backend Mapped)

1. **Landing Page (`/`)**: Sticky Cool Porcelain header → bold `Arial Black` hero → pinned **Layered Reversible Scroll Product Demonstration** → 4-cell hairline **Engineering Foundation** strip (`SSRF DNS-Pinned`, `5-Min Cron`, `Zero-Duplicate Incidents`, `Strict Isolation`) → calm Public Status preview → `Arial Black` closing CTA & clean footer.
2. **Authentication (`/login`, `/register`)**: Soft Porcelain & Cloud split layout (`5 / 7`): left Cloud architectural summary + mini proof sheet; right crisp Cool White centered form (`Arial Black` `SIGN IN` / `CREATE ACCOUNT`, `POST /auth/login` & `POST /auth/register`, `HttpOnly` cookies, inline validation, Deep Mineral submit CTA).
3. **Dashboard (`/dashboard`)** — `GET /dashboard/summary`:
   - Slim Cool White left sidebar (`224px`) with Soft Sage active indicator + live Muted Sage `5m Cycle` countdown bar.
   - `Arial Black` `SYSTEM OVERVIEW` header + search, `Refresh`, Deep Mineral `+ Add Target`.
   - Unified Cool White **Hairline Telemetry Ledger** (NO 5 identical cards): `24h Fleet Uptime` + Muted Sage heartbeat spark, `Endpoint Status` (`UP / DOWN`), `Avg Response (24h)`, and tinted `Ongoing` incident counter.
   - Asymmetric `8 / 4` operational split: **Monitored Targets** sheet (filters, semantic pills, 14-tick Muted Sage/Crimson bars, live `Check Now` spinner, Pause/Edit/Delete/Details) paired with priority Crimson **Ongoing Incident** card & monospace **Recent Check Log**, plus full-width Muted Sage **24h Response Time** Recharts chart.
4. **Targets (`/targets`), Target Details (`/targets/:id`), Incidents (`/incidents`), Settings (`/settings`)**: Same Soft Porcelain / Cool White / Muted Sage architectural language, `Arial Black` titles, real UTC→local timestamps, `24h`/`7d`/`30d` uptime & latency switchers, paginated checks with date/status filters, public status slug controls, and ongoing/resolved incident timelines.
5. **Public Status Page (`/status/:slug`)** — `GET /public/status/:slug`:
   - Asymmetric `7 / 5` hero: Cool White operational identity sheet (`Arial Black` service title, Emerald-Sage operational badge) paired with Light Cloud (`#E8EFEF`) `30-Day Uptime` tile (`99.92%`, `24H`, `7D`, `LATEST ms`).
   - Full-width interactive **30-Check Availability Matrix**, followed by `7 / 5` Muted Sage **Response Latency** chart and sanitized **Incident History** + honest availability-estimate footer.

---

## 5. Planned Frontend Stack & Structure (For Phase 4 After Approval)

```text
frontend/
├── index.html                    # Loads Inter + IBM Plex Mono (Arial Black uses native system bold)
├── package.json                  # react, react-router-dom, axios, recharts, lucide-react, gsap
├── tailwind.config.js            # Soft Porcelain / Cool White / Cloud / Deep Mineral / Muted Sage + Arial Black
├── vite.config.js
└── src/
    ├── main.jsx, App.jsx, index.css
    ├── context/AuthContext.jsx
    ├── services/                 # api.js (withCredentials: true) + backend API modules
    ├── layouts/                  # DashboardLayout.jsx, AuthLayout.jsx, ProtectedRoute.jsx
    ├── components/
    │   ├── brand/                # WatchSignalLogo.jsx, LayeredScrollDemo.jsx (GSAP ScrollTrigger)
    │   ├── ui/                   # Button, StatusBadge, FormField, ConfirmModal, Toast, PaginationBar, Skeleton, EmptyState
    │   ├── charts/               # ResponseTimeChart, AvailabilityMatrix
    │   └── targets/              # TargetFormModal, TargetsTable
    ├── pages/                    # Landing, Login, Register, Dashboard, Targets, TargetDetails, Incidents, PublicStatus, Settings
    └── utils/formatters.js
```
