<div align="center">

<img src="docs/assets/logo.png" alt="Commitly logo" width="128" height="128" />

# Commitly

---

**Personal Git activity analytics for self-hosted servers.**<br>
Connect once via SSH, monitor every repository, and turn commit history into calendars, analytics,<br>
feature intelligence and reports. No SaaS, no Docker — your Git history never leaves your machine.

![platform](https://img.shields.io/badge/platform-self--hosted-2ea043?style=flat-square)
![stack](https://img.shields.io/badge/stack-React%20%7C%20TypeScript%20%7C%20Vite-007acc?style=flat-square)
![backend](https://img.shields.io/badge/backend-FastAPI%20%7C%20SQLite-009688?style=flat-square)
![license](https://img.shields.io/badge/license-MIT-2ea043?style=flat-square)

</div>

> Understand your work. Measure your progress. Build with intention.

Commitly connects **once** to your self-hosted Git server, then monitors many repositories
from a single dashboard. It collects commit history into a local database, classifies your
work into features and categories, and turns it into meaningful analytics and reports —
no SaaS, no Docker, your Git history never leaves your machine.

## Screenshots

_Screenshots use dummy demo data (`acme-dashboard`, `sensor-api`, `task-board`)._

<div align="center">

<img src="docs/screenshots/overview.png" alt="Commitly overview dashboard" width="100%" />

| | |
| :---: | :---: |
| <img src="docs/screenshots/calendar.png" alt="Activity calendar" width="100%" /> | <img src="docs/screenshots/analytics.png" alt="Commit analytics" width="100%" /> |
| **Activity calendar** | **Commit analytics** |
| <img src="docs/screenshots/features.png" alt="Feature intelligence" width="100%" /> | <img src="docs/screenshots/repositories.png" alt="Repositories" width="100%" /> |
| **Feature intelligence** | **Repositories** |
| <img src="docs/screenshots/commits.png" alt="Commit explorer" width="100%" /> | <img src="docs/screenshots/reports.png" alt="Monthly report" width="100%" /> |
| **Commit explorer** | **Monthly report** |

</div>

## What it does

- **One SSH connection, many repositories** — configure a key once; every monitored repo reuses it.
- **Automatic discovery** for Gitea, Forgejo and GitLab (API token), plus manual SSH URLs for any generic SSH Git server.
- **Background sync engine** — scheduled, incremental mirror clones; deduped by commit hash; failures isolated per repository. Your working repos are never modified.
- **Overview dashboard** — commits, lines, files, active days, streaks, previous-period comparisons.
- **Activity calendar** — GitHub-style contribution grid with per-day drill-down.
- **Commit analytics** — daily/weekly/monthly trends, code-change volume, weekday/hour patterns, languages by extension.
- **Feature intelligence** — deterministic, rule-based classification of commits into 16 default categories (Frontend, Backend, Auth, Database, Bug Fixes, IoT, …) with custom categories, keyword rules and manual corrections.
- **Reports** — daily, weekly, monthly and yearly summaries built from real commit messages, exportable to **CSV** and **PDF**.

Commit counts and line changes are presented as *activity indicators*, not effort measurements.

## UI / UX Design

Commitly's interface is dark-first and data-dense, inspired by Linear, Vercel and
GitHub Insights — built to feel like a professional engineering tool, not a demo.

### Design principles

- **Charcoal surfaces, one accent** — layered neutral backgrounds (`#09090b` →
  `#17171a`) with hairline borders; emerald is reserved for primary actions,
  active states, positive deltas and the contribution-calendar intensity scale.
- **Density over decoration** — compact 13–14px typography, tight tables and
  KPI strips instead of oversized cards. No glassmorphism, gradients or
  decorative charts: every visualization carries a tooltip and axis context.
- **Honest data** — counts are labeled as *activity indicators*, comparisons
  always name their period, and empty states explain the next action
  (e.g. “connect an account” / “import a local repository”).
- **Consistent feedback** — loading spinners, inline error banners with retry,
  and mutation confirmations (sync results, saved settings, recalculated
  classifications) in the same visual language everywhere.

### Component system — shadcn/ui on Radix

| Component | Where it appears |
|---|---|
| **Button** | Primary/secondary/ghost/danger actions, wizard navigation |
| **Select** (Radix) | Global filters (period · account · repository), account pickers, category/rule forms |
| **Dialog** (Radix) | 7-step setup wizard, commit detail, repository detail, edit forms |
| **Tabs** (Radix) | Settings sections: Connections · SSH Keys · Monitoring · Synchronization · General |
| **Checkbox** (Radix) | Repository discovery/selection, comparison toggles |
| **Switch** (Radix) | Repository monitoring on/off |
| **Badge** | Connection & sync statuses, categories, classifications |
| **Table** (TanStack) | Repositories, Commit Explorer (sortable, paginated), sync logs |
| **Card / Input / Label** | KPI cards, chart panels, forms (React Hook Form + Zod) |

### Key screens

- **Overview** — eight KPI cards with previous-period deltas, commit-activity
  area chart, commits-by-repository bars, category share and sync status.
- **Activity calendar** — 12-month contribution grid with hover values,
  click-a-day commit drill-down, longest/current streaks.
- **Commit analytics** — daily/weekly/monthly grain toggle, added-vs-deleted
  trends, weekday & hour patterns, languages by file extension.
- **Feature intelligence** — category donut + distribution bars, top-features
  chart, and classification management (custom categories, keyword rules,
  manual corrections with “verified” badges).
- **Git account wizard** — seven guided steps (connection → SSH auth → host
  verification → test → discovery → selection → done) with progress
  indicators and inline validation.
- **Reports** — daily/weekly/monthly/yearly toggle, accomplishments pulled
  from real commit subjects, category/feature breakdowns, CSV/PDF export.

### Interaction & accessibility

- A **sticky global filter bar** (period, Git account, repository, custom
  date range) applies to every analytics page consistently.
- Radix primitives provide **keyboard navigation, visible focus rings,
  ESC-to-close dialogs, overlay-click dismissal and ARIA attributes**.
- **TanStack Query** caching and retries keep navigation instant; charts
  re-render from live API data only — nothing is hardcoded.
- **Responsive**: the sidebar collapses to a top navigation bar on narrow
  screens; desktop is the primary target.

## Requirements

| Tool | Version |
|---|---|
| Python | 3.12+ |
| Node.js + npm | 20+ |
| Git | 2.x (used for cloning/fetching) |
| SSH client | OpenSSH (`ssh`, `ssh-keyscan`) — preinstalled on macOS/Ubuntu |

Runs on **macOS and Ubuntu**. No Docker required.

## Quick start

### 1 · Backend (FastAPI — http://localhost:8000)

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt
.venv/bin/python run.py
```

On first boot this creates `backend/data/commitly.db`, seeds the default feature
categories, generates an encryption master key at `backend/data/secrets/master.key`
(mode `0600`, stored **outside** the database), and starts the background scheduler.
API docs: <http://localhost:8000/docs>.

### 2 · Frontend (React + Vite — http://localhost:5173)

```bash
cd frontend
npm install
npm run dev
```

Open <http://localhost:5173>. In development Vite proxies `/api` to the backend,
so no CORS setup is needed. For a split deployment set `VITE_API_URL` at build
time and `COMMITLY_CORS_ORIGINS` on the backend.

### 3 · See data in 30 seconds (no Git server needed)

**Repositories → Import local repository** — enter the path of any local Git repo.
Commitly creates a read-only mirror clone under `backend/data/clones/` and imports
its full history. Your original repository is never touched.

## Connecting a self-hosted Git server

**Settings → Git Connections → Add Git account**, then follow the wizard:

1. **Connection** — hostname/IP, SSH port, SSH username (`git`).
2. **SSH authentication** — generate a fresh ED25519 keypair (install the shown
   public key on your server: Gitea/Forgejo *Settings → SSH Keys*, or append it to
   the git user's `~/.ssh/authorized_keys`), or upload an existing key
   (optional passphrase). Keys are encrypted at rest and never returned by the API.
3. **Host verification** — fetch the server's host-key fingerprint, compare it
   out-of-band, and approve it explicitly. Commitly always uses
   `StrictHostKeyChecking=yes` against its own managed `known_hosts` and never
   auto-trusts unknown hosts. (`127.0.0.1` and `localhost` aliases of the same
   verified key are both stored.)
4. **Connection test** — optionally verifies `git ls-remote` against a repo URL.
5. **Discovery** — for Gitea/Forgejo/GitLab, Commitly lists accessible repositories
   via API. ⚠️ This needs a **personal access token** (the SSH key alone gets a
   `401` from the REST API): create one in your Forgejo/Gitea under
   *Settings → Applications → Generate New Token* with repository read scopes
   (`repo` / `read:repository`), GitLab *Access tokens* with `read_api`, and paste
   it into the account's **API token** field (stored encrypted, used only for discovery).
6. **Select repositories** to monitor, then synchronize.

Generic SSH servers without a discovery API work too: add repositories by SSH URL
(`git@host:owner/repo.git`) on the Repositories page — they reuse the account's key.

## Configuration

All configuration is via environment variables (see [`.env.example`](.env.example)):

| Variable | Default | Purpose |
|---|---|---|
| `COMMITLY_DATA_DIR` | `backend/data` | SQLite DB, mirror clones, secrets, `known_hosts` |
| `COMMITLY_MASTER_KEY` | *(generated file)* | Fernet master key encrypting stored credentials — set this in production |
| `DATABASE_URL` | `sqlite:///<data>/commitly.db` | SQLAlchemy database URL |
| `COMMITLY_SYNC_INTERVAL_MINUTES` | `60` | Default background sync interval |
| `COMMITLY_SCHEDULER` | `1` | Set `0` to disable scheduled sync |
| `COMMITLY_CORS_ORIGINS` | `http://localhost:5173,…` | Allowed frontend origins |
| `VITE_API_URL` | *(Vite proxy)* | Frontend → API base (only for split deployments) |

Generate a master key with:

```bash
python3 -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
```

## Security

- Private keys, passphrases and API tokens are encrypted **before** storage; the master key never touches SQLite.
- Temporary SSH key files are `0600` inside a `0700` temp dir and deleted after every Git operation.
- Git operations use argument arrays (never a shell), read-only mirror clones/fetches, and strict host-key checking.
- Private keys are never returned by the API, kept in browser storage, or written to logs.
- Serve Commitly over **HTTPS** when submitting credentials remotely, and restrict filesystem access to `COMMITLY_DATA_DIR`.
- Commitly is a **single-user, self-hosted** app (no login system) — put it behind your own auth/reverse proxy if exposed beyond your LAN.

> `backend/data/` (database, clones, secrets) is git-ignored — never commit it.

## Project structure

```
commitly/
├── backend/                 # Python 3.12 · FastAPI · SQLAlchemy 2.0 · SQLite · Alembic
│   ├── app/
│   │   ├── api/             # REST routes (/api/v1)
│   │   ├── core/            # config · credential encryption · SSH keygen/validation
│   │   ├── models/          # SQLAlchemy models
│   │   ├── schemas/         # Pydantic schemas
│   │   ├── services/        # git sync engine · discovery providers · classifier · analytics
│   │   ├── providers/       # Gitea / Forgejo / GitLab adapters
│   │   ├── scheduler/       # APScheduler background sync
│   │   └── database/        # engine & sessions
│   ├── migrations/          # Alembic
│   └── tests/               # pytest (real local Git fixtures, no live server needed)
└── frontend/                # React · Vite · TypeScript · Tailwind · shadcn/ui (Radix)
    └── src/
        ├── pages/           # Overview · Calendar · Analytics · Features · Repositories · Commits · Reports · Settings
        ├── features/        # Git account setup wizard
        ├── components/ui/   # shadcn-style primitives (Select, Dialog, Tabs, Checkbox, …)
        ├── layouts/         # app shell + global filters
        ├── services/        # typed API client
        ├── context/         # global filter state
        └── types/           # API types
```

## Development

```bash
# Backend tests
cd backend && .venv/bin/python -m pytest tests/ -q

# Frontend typecheck + production build
cd frontend && npm run build

# Database migrations
cd backend && .venv/bin/alembic revision --autogenerate -m "describe change" && .venv/bin/alembic upgrade head
```

## Troubleshooting

| Symptom | Fix |
|---|---|
| Discovery returns `401 Unauthorized` | Add an API token to the account (see *Connecting…* step 5), or add repos manually by SSH URL. |
| `Host key verification failed` / “No RSA host key is known” | Approve the host fingerprint in the wizard or *Settings → SSH Keys*. Note: `localhost` and `127.0.0.1` are different `known_hosts` names — Commitly stores both when approval is via a loopback alias. |
| `Permission denied (publickey)` | Install the account's public key on the Git server for the SSH user (`git`). |
| Clone fails but other repos sync fine | Expected — failures are isolated per repository; see the sync log in *Settings → Synchronization*. |
| Port `5173`/`8000` already in use | Stop the other process, or run the frontend with `npm run dev -- --port 5174` (update `COMMITLY_CORS_ORIGINS` if the backend runs separately). |
| Start completely fresh | Stop the backend and delete `backend/data/` (DB, clones, secrets, `known_hosts`), then restart. |

## Getting started with Git

This directory is ready to version-control — data, secrets, virtualenvs and
`node_modules` are git-ignored:

```bash
git init
git add .
git commit -m "Initial Commitly application"
```
