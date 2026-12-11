# Skill: Backend — Suggestion System IPP

Backend tidak diubah pada rebuild frontend 2026-12-10. Dokumen ini
adalah kontraknya: endpoint, peran akses, model data, dan aturan yang
menjaga data live tetap aman.

## Stack & proses

- Node.js, `server.js` satu file. Dependensi runtime: `pg` (Postgres)
  dan `pdfkit` (PDF). Tanpa `DATABASE_URL` → fallback JSON
  `data/db.json` (tidak di-commit; ada di `.gitignore`).
- Store terpadu: tabel/logika sama untuk Postgres (Neon, production)
  dan JSON (lokal) — termasuk `reward_settings`.
- Sesi: cookie bertanda tangan; `SESSION_SECRET` wajib tetap di
  Render (tanpa itu redeploy membuat secret acak → semua sesi logout,
  gejala `/api/auth/me` 401).

## Model data (inti)

- **suggestions**: kode `SS-IPP-YYYYMM-NNN`, 6 field pengusul
  (nama, departemen, tema, kondisi, ide, keuntungan), foto opsional
  (data-URI ≤250KB), status alur, `committee_decision/reason`,
  `implementation_status`, `reward_status`, `completeness_score` (0-6,
  dihitung server), `period_label`.
- **users**: username (NIK untuk pengusul), role `user|komite|admin`,
  `department`, `active`, `token_version` (invalidasi sesi saat
  ganti/reset password).
- **reward_settings**: nominal Terbaik Bulanan/Tahunan Juara 1-3
  (default 100/75/50rb & 300/200/100rb) — Admin-only, dinamis.
- **awards**: pemenang Terbaik per jenis/periode/peringkat; unik per
  (type, period, rank) dan per saran; hanya dari saran Approve +
  Implementasi Sudah; nominal diambil dari pengaturan **saat ini**.

## Workflow 4 langkah (jangan dikembalikan ke 8 tahap)

1. **Submit** — pengusul (anonim boleh, QR pabrik); server memvalidasi
   teks (min. kata/karakter, anti-filler), departemen (11 + Lainnya),
   tema (7), foto ≤250KB.
2. **Keputusan Komite** — Approve/Reject + komentar. Komite hanya
   boleh field ini + langkah 3-4; field lama (skor komite, PIC,
   jadwal, biaya, penghematan terverifikasi, efektivitas, safety)
   ditolak **403**.
3. **Implementasi** — Sudah/Belum.
4. **Reward** — Sudah/Belum. Partisipasi flat Rp5.000 **hanya bila status
   Disetujui/Selesai**; skor kelengkapan dibatalkan, semua status lain
   (termasuk Diajukan dan Belum Diterima) = Rp0.

## Endpoint (ringkas)

| Endpoint | Akses | Catatan |
|---|---|---|
| `GET /healthz` | Publik | `{ok:true, store:"postgres"\|"json"}` |
| `GET /api/scheme` | Publik | workflow, tema, partisipasi, `rewards` dinamis, cutoff |
| `GET /api/suggestions` | Publik | filter `status, category, period, q, mine=1` |
| `POST /api/suggestions` | Publik (anonim OK) | mengembalikan `pdf_token` 1 jam untuk pemilik anonim |
| `GET /api/suggestions/:id` | Publik (NIK termask untuk non-staf) | + `best_award` bila pemenang |
| `PATCH /api/suggestions/:id` | Komite/Admin | review 4 langkah saja |
| `PUT /api/suggestions/:id` | Pemilik/Admin (revisi) | hanya status awal yang bisa direvisi |
| `DELETE /api/suggestions/:id` | Admin | |
| `GET /api/suggestions/:id/pdf` | Pemilik/Komite/Admin atau `?token=`valid | PDF selalu 1 halaman A4 portrait |
| `GET /api/export.csv` | Komite/Admin | ringkasan semua saran |
| `POST /api/auth/register` | Publik | pengusul; password cocok `password2` |
| `POST /api/auth/login` · `logout` · `change-password` | — | `change-password` butuh `current_password` + `new_password` (min. 8) |
| `GET /api/auth/me` | Login | 401 tanpa sesi |
| `GET/POST /api/auth/users`, `PATCH /api/auth/users/:id` | Admin | buat/nonaktif/reset password |
| `GET /api/awards` | Publik | filter `type, period` |
| `POST /api/awards` · `DELETE /api/awards/:id` | Admin | 409 duplikat peringkat/saran; 400 belum implementasi |
| `GET/PUT /api/admin/reward-settings` | Admin | 401/403; validasi bilangan ≥0; PUT parsial |
| `GET /api/report?period=YYYY-MM` | Admin | total per status/departemen/tema + total reward |
| `POST /api/admin/import` | Admin | body CSV; **reset** semua saran & awards (akun aman) |

Penegakan akses memakai `requireAuth(req, res, [roles])` — endpoint
baru yang sensitif wajib pola yang sama (401 tanpa login, 403 salah
role). Akses data sensitif (NIK) di-mask di `viewSuggestion` untuk
non-staf.

## Seed & akun

- `ensureSeedAccounts()` membuat `comitte` (Komite) & `user`
  (Pengusul) bila belum ada; password yang sudah ada **tidak pernah
  ditimpa**. Akun admin awal hanya dari env
  `SUGGESTION_ADMIN_USER/PASSWORD`.
- Jangan commit secrets apa pun (connection string, `SESSION_SECRET`,
  password). Semuanya hanya env Render.

## Deploy

Render auto-deploy dari `main` (1-2 menit). Verifikasi wajib:
push → baca balik remote → tunggu → `/healthz` harus
`{"ok":true,"store":"postgres"}` → cek halaman/endpoint yang diubah.
**Jangan ubah data live dari mesin ini.**

Lihat juga: `docs/SKILL-FRONTEND.md`, `AGENTS.md`, `docs/SKILL.md`.
