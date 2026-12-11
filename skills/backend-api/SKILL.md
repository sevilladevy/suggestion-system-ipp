---
name: backend-api
description: Backend contract for Suggestion System IPP — zero-dependency Node.js server (server.js) with pg + pdfkit only, JSON fallback store, session-cookie auth with server-enforced roles (401/403), 4-step suggestion workflow, dynamic reward settings, and PDF generation. Use when changing server.js endpoints, auth, reward rules, or data handling in this repo. Adapted from docs/SKILL-BACKEND.md (no fitting external Node skill exists — candidates were Supabase/Go/.NET-specific).
---

# Backend API — Suggestion System IPP

The backend was **not** rebuilt in the frontend rebuild (2026-12-10).
This skill is the contract the frontend (`skills/frontend-design`,
`skills/ui-ux-audit`) is built against. Full detail:
`docs/SKILL-BACKEND.md`.

## Stack & runtime

- One file: `server.js`. Runtime deps only `pg` (Postgres) and
  `pdfkit` (PDF). Without `DATABASE_URL`, JSON fallback store at
  `data/db.json` (gitignored, never committed).
- Same store logic for Postgres (Neon, production) and JSON (local),
  including the `reward_settings` table.
- Sessions: signed cookie. `SESSION_SECRET` must stay set on Render —
  without it every redeploy rotates the secret and logs everyone out
  (symptom: `/api/auth/me` 401).

## Non-negotiable rules

- **Roles enforced on the server** with `requireAuth(req,res,[roles])`:
  401 without login, 403 with the wrong role. The client only
  displays; it never decides.
- **Workflow is exactly 4 steps**: Submit → Committee decision
  (Approve/Reject) → Implementation (Sudah/Belum) → Reward
  (Sudah/Belum). Removed fields (committee scores, PIC, schedule,
  cost, verified savings, effectiveness, safety flag) are rejected
  **403** by the server — never reintroduce them.
- Committee may only touch decision + implementation + reward.
  Admin additionally: users, delete suggestion, CSV import, report,
  reward settings, award winners.
- **Rewards**: flat participation Rp5.000 **only when status is
  Disetujui/Selesai** (approved). Completeness score is cancelled —
  never used for judging or reward; all other statuses = Rp0.
  Best monthly/yearly prizes are dynamic
  from `reward_settings` (default monthly 100/75/50k, yearly
  300/200/100k), Admin-only via `PUT /api/admin/reward-settings`.
  Winners only from Approve + Implemented suggestions.
- **Never commit secrets** (connection strings, passwords,
  `SESSION_SECRET`) or import data (`Sumbang_Saran_Import.csv/json` —
  contains employee names). Secrets live only in Render env.
- **Never mutate live data** from a dev machine; live changes go
  through the UI by the owner.

## Endpoint contract (see docs/SKILL-BACKEND.md for the full table)

Public: `GET /healthz`, `GET /api/scheme`, `GET/POST /api/suggestions`,
`GET /api/suggestions/:id`, `GET /api/awards`, auth register/login.
Staff: `PATCH /api/suggestions/:id` (committee/admin),
`GET /api/suggestions/:id/pdf` (owner/staff or 1-hour token),
`GET /api/export.csv` (committee/admin).
Admin-only: user management, `POST/DELETE /api/awards`,
`GET/PUT /api/admin/reward-settings`, `GET /api/report`,
`POST /api/admin/import` (destructive reset — confirm in UI).

## Data & privacy

- Suggestion codes: `SS-IPP-YYYYMM-NNN`. Photos ≤250KB (validated
  server-side; client compresses first).
- NIK is masked for non-staff in `viewSuggestion`; completeness
  score is server-computed and only exposed to staff views.
- Seed accounts (`comitte`, `user`) are created once if absent and
  never overwritten; first admin comes from env only.

## Changing the backend

1. Read `AGENTS.md` first — it wins over this skill on conflict.
2. New sensitive endpoints must use `requireAuth` with explicit
   roles and return 401/403.
3. Config the Admin can change goes in the DB (follow
   `getRewardSettings`/`setRewardSettings`), never hardcoded.
4. Test locally (JSON fallback) per role before pushing; then
   verify live: `/healthz` must be
   `{"ok":true,"store":"postgres"}` on Render.
