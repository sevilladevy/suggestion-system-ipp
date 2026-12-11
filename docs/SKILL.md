# Skill: Suggestion System IPP

Skill untuk membangun, menguji, dan mendeploy Suggestion System PT
Injeksi Plastik Pasifik (ss.ptipp.app) — serta memakai fitur-fiturnya
sebagai Pengusul, Komite, dan Admin.

> **Pecahan skill (build ulang frontend 2026-12-10):**
> [`SKILL-FRONTEND.md`](SKILL-FRONTEND.md) — arsitektur SPA baru,
> kontrak ID, cache-busting aset, pola modal, dan checklist uji UI.
> [`SKILL-BACKEND.md`](SKILL-BACKEND.md) — kontrak API `server.js`,
> model data, workflow 4 langkah, dan aturan akses.
> Dokumen ini tetap menjadi indeks alur pengguna + deploy end-to-end.

## Gambaran aplikasi

- Stack: Node.js zero-dependency (`server.js` + `public/`, kecuali `pg`
  dan `pdfkit`). Satu file server, satu file HTML, satu file JS, satu
  file CSS.
- Hosting: Render Free (auto-deploy dari branch `main`) + Neon Postgres
  Free (database `suggestion_ipp`) + Cloudflare DNS (`ss.ptipp.app`).
- Repo: `sevilladevy/suggestion-system-ipp` (private).
- Alur sederhana 4 langkah: Pengusul submit → Komite Approve/Reject →
  Implementasi Sudah/Belum → Reward Sudah/Belum.
- Reward: partisipasi flat **Rp5.000 hanya untuk saran Disetujui/Selesai**
  (skor kelengkapan dibatalkan; status lain Rp0) + **Terbaik Bulanan/Tahunan dengan nominal dinamis**
  yang diatur Admin (default Bulanan 100/75/50 ribu, Tahunan 300/200/100
  ribu).
- 3 role: User (Pengusul), Komite, Administrator. Pembatasan ditegakkan
  di server (401/403), bukan hanya di client.

## Menjalankan lokal

```bash
cd ~/workspace/projects/suggestion-system-ipp
npm install   # hanya perlu bila DATABASE_URL dipakai (package pg)
npm start     # http://localhost:3000
```

- Tanpa `DATABASE_URL`: data di `data/db.json` (JSON fallback, tidak
  di-commit). Hapus folder `data/` untuk mulai dari database kosong.
- Login Admin lokal: set env sebelum start —
  `SESSION_SECRET` (string panjang acak),
  `SUGGESTION_ADMIN_USER`, `SUGGESTION_ADMIN_PASSWORD`.
- Akun demo otomatis (bila username belum ada, password lama tidak
  ditimpa): `comitte` (Komite), `user` (Pengusul).

## Memakai fitur (alur pengguna)

1. **Pengusul submit saran** — buka `/`, isi 6 field (Nama, Departemen
   dropdown 11, Tema 7, Kondisi, Ide, Keuntungan), kirim. Catat kode
   registrasi (mis. `SS-IPP-202612-001`).
2. **Lacak saran** — di main page masukkan kode registrasi, atau cari di
   `/monitor`. Detail menampilkan alur 4 langkah + rincian reward.
3. **Komite menilai** — login sebagai Komite → `/admin` → pilih saran →
   tulis komentar → **Approve** atau **Reject** → update Implementasi
   Sudah/Belum dan Reward Sudah/Belum → Simpan. Komite tidak bisa
   hapus saran, kelola pengguna, atau mengubah field lama (server
   menolak 403).
4. **Admin mengatur nominal Terbaik** — login sebagai Admin → sidebar
   **Pengaturan Reward** → isi 6 nominal (Bulanan Juara 1-3, Tahunan
   Juara 1-3) → Simpan. Berlaku untuk periode berikutnya; tombol
   "Kembalikan ke Default" mengembalikan nominal awal.
5. **Admin memilih pemenang Terbaik** — sidebar **Terbaik** → pilih
   Jenis (Bulanan/Tahunan), Periode (`2026-12` / `2026`), Juara (1-3),
   lalu pilih saran (hanya saran Approve + Implementasi Sudah yang
   muncul) → Simpan Pemenang. Nominal diambil dari Pengaturan Reward
   saat ini. Daftar pemenang bisa difilter dan dihapus.
6. **Admin kelola pengguna** — sidebar Kelola Pengguna: buat akun
   Komite/Admin/User (password min. 8 karakter), nonaktifkan/aktifkan,
   reset password.
7. **Admin import data lama** — sidebar Import Data Lama: upload CSV
   (format di `README.md` bagian Import). Perhatian: Reset & Import
   **menghapus semua saran & penghargaan**; akun tidak dihapus.
8. **Unduh PDF formulir** — tombol "Unduh PDF Formulir" di detail saran
   / kartu sukses. PDF selalu 1 halaman A4.

## Mengubah kode

- Baca `AGENTS.md` di root repo dulu — berisi semua aturan penting
  (jangan commit secrets, jangan commit data import, main page tanpa
  nav staf, skor kelengkapan disembunyikan dari pengusul, jangan
  benchmark nominal terhadap gaji harian, workflow 4 langkah).
- File yang diubah: `server.js`, `public/index.html`,
  `public/app.js`, `public/styles.css`, `README.md` (dan `CHANGELOG.md`
  bila perubahannya penting).
- Endpoint baru yang sensitif wajib memakai `requireAuth(req, res,
  ['admin'])` atau `['komite', 'admin']` dan mengembalikan 401/403.
- Pengaturan/konfigurasi yang bisa diubah Admin disimpan di database
  (tabel `reward_settings` di Postgres, `db.reward_settings` di JSON),
  bukan hardcode — ikuti pola `getRewardSettings`/`setRewardSettings`
  di `server.js`.

## Menguji lokal (wajib sebelum push)

Jalankan server di port lain dengan env uji, mis.:

```bash
PORT=3122 SESSION_SECRET=test-secret \
SUGGESTION_ADMIN_USER=admintest SUGGESTION_ADMIN_PASSWORD=AdminPass123 \
node server.js
```

Lalu uji dengan `curl` (pakai cookie jar untuk sesi):

- `GET /api/scheme` — workflow 4 langkah + `rewards.monthly/yearly`
  sesuai pengaturan.
- Login Admin → `GET /api/admin/reward-settings` (default), `PUT`
  nominal baru → `GET /api/scheme` ikut berubah; `PUT` negatif/string
  → 400; update parsial tidak mereset nominal lain.
- Tanpa login → 401; Komite `GET/PUT` pengaturan → 403.
- Submit saran → Approve (Komite) → Implementasi Sudah → `POST
  /api/awards` (Admin) → 201 dengan `amount` dari pengaturan;
  `GET /api/suggestions/:id` menampilkan `best_award` dan
  `total_reward` = partisipasi + Terbaik; duplikat peringkat → 409;
  pemenang belum implementasi → 400; Komite `POST /api/awards` → 403.
- `GET /api/suggestions/:id/pdf` sebagai Admin → PDF 1 halaman A4
  (`pdfinfo` → `Pages: 1`, `Page size: 595.28 x 841.89 pts (A4)`).
- Semua rute 200: `/`, `/login`, `/register`, `/monitor`, `/skema`,
  `/admin`.
- Setelah selesai: matikan server dan **hapus folder `data/`** supaya
  data uji tidak tertinggal.

## Deploy (push + verifikasi live)

1. Push file yang diubah ke branch `main` lewat GitHub connector
   (`push-files`). **Kartu approval write GitHub cepat kedaluwarsa** —
   minta Riza menyetujui segera begitu kartu muncul; bila kedaluwarsa,
   ulangi push dari file lokal yang sama.
2. Baca balik repo untuk verifikasi (head commit baru + isi file remote
   mengandung perubahan).
3. Tunggu Render auto-deploy 1-2 menit. **Jangan klaim sudah live
   sebelum diverifikasi**: `GET https://ss.ptipp.app/healthz` harus
   `{"ok":true,"store":"postgres"}` dan endpoint/halaman yang diubah
   dicek langsung (mis. `/api/scheme` menampilkan nominal baru).
4. Jangan ubah data live (41 saran, akun, pengaturan reward) dari mesin
   ini — perubahan data live dilakukan Riza lewat UI setelah login.

## Endpoint penting

| Endpoint | Akses |
|---|---|
| `GET /api/scheme` | Publik — alur, tema, reward (dinamis) |
| `GET/POST /api/suggestions`, `GET/PATCH/PUT/DELETE /api/suggestions/:id` | Publik submit; PATCH Komite/Admin; DELETE Admin |
| `GET /api/suggestions/:id/pdf` | Pemilik/Komite/Admin atau token 1 jam |
| `GET /api/awards`, `POST /api/awards`, `DELETE /api/awards/:id` | Publik GET; Admin POST/DELETE |
| `GET/PUT /api/admin/reward-settings` | Admin |
| `GET /api/auth/me`, `POST /api/auth/login|register|logout`, `POST /api/auth/change-password` | Sesuai role |
| `GET/POST/PATCH /api/auth/users` | Admin |
| `GET /api/report?period=YYYY-MM` | Admin |
| `POST /api/admin/import` | Admin (CSV saja) |
| `GET /api/export.csv` | Komite/Admin |
