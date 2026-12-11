# AGENTS.md — Suggestion System IPP

Panduan kerja untuk agent yang mengerjakan repo ini. Baca file ini dulu
sebelum mengubah apa pun.

## Proyek

Suggestion System PT Injeksi Plastik Pasifik — aplikasi Node.js
zero-dependency (kecuali `pg` + `pdfkit`), satu file server
(`server.js`) + frontend statis (`public/`). Live di
https://ss.ptipp.app (Render Free + Neon Postgres Free + Cloudflare DNS).
Repo: `sevilladevy/suggestion-system-ipp` (private, branch `main`).

## Struktur file

- `server.js` — seluruh backend: HTTP server, auth role, API, PDF
  (pdfkit), store JSON + Postgres, seed akun demo.
- `public/index.html` — semua halaman dalam satu file (tab: submit,
  list/monitor, scheme, admin, login, register). **Dibangun ulang dari
  nol 2026-12-10** (`rebuild1`): tanpa banner, tanpa kartu Lacak
  terpisah — pelacakan hanya dari pencarian header, hasilnya modal.
- `public/app.js` — seluruh logika frontend (dibangun ulang bersama
  HTML-nya; kontrak ID didokumentasikan di `docs/SKILL-FRONTEND.md`).
- `public/styles.css` — design system "IPP Professional" satu token
  di `:root` (navy ink + teal + emas aksen); **jangan menumpuk layer
  override baru** — ubah token/komponennya langsung.
- `docs/SKILL-FRONTEND.md` & `docs/SKILL-BACKEND.md` — skill frontend
  dan backend (kontrak ID/aset berversi, endpoint, model data).
- `skills/` — skill profesional yang diimpor dari GitHub (+ backend
  lokal): `frontend-design` (anthropics/skills), `ui-ux-audit`
  (Playwright + axe + Lighthouse), `webapp-testing`, `backend-api`.
  **Wajib dipakai proaktif**: setiap perubahan UI diaudit dengan
  `ui-ux-audit`/`webapp-testing` (semua rute × desktop/mobile ×
  terang/gelap, kontras, target sentuh, overflow, screenshot
  diperiksa) dan semua temuan diperbaiki dalam pass yang sama —
  jangan menunggu masukan user satu per satu. Indeks: `skills/README.md`.
- **Cache-busting wajib**: setiap perubahan `styles.css`/`app.js`
  menaikkan query versi di `index.html` (`?v=YYYYMMDD-<tag>`).
- `render.yaml` — deklarasi service Render (env diisi di dashboard).
- `README.md` — dokumentasi pengguna + API. `CHANGELOG.md` — riwayat
  perubahan. `docs/SKILL.md` — skill cara membangun/menguji/mendeploy.
- `data/db.json` — database JSON lokal (hanya bila `DATABASE_URL`
  tidak di-set). **Tidak di-commit** (ada di `.gitignore`).

## Menjalankan lokal

```bash
npm install   # hanya perlu bila DATABASE_URL dipakai (package pg)
npm start     # atau: node server.js  -> http://localhost:3000
```

Tanpa `DATABASE_URL`, data tersimpan di `data/db.json` (JSON fallback).
Hapus folder `data/` untuk mulai dari database kosong. Untuk login
Admin lokal: set env `SESSION_SECRET` (sembarang string panjang),
`SUGGESTION_ADMIN_USER`, `SUGGESTION_ADMIN_PASSWORD` sebelum start.
Akun demo otomatis: `comitte` (Komite) dan `user` (Pengusul) — dibuat
`ensureSeedAccounts()` bila username belum ada; password yang sudah ada
**tidak pernah ditimpa**. Password demo lemah — ganti setelah dipakai.

## Deploy

Render auto-deploy dari branch `main` (1-2 menit). **Jangan klaim sudah
live sebelum deploy selesai dan endpoint terverifikasi** (`/healthz`
harus `{"ok":true,"store":"postgres"}` + cek halaman/API yang diubah).
Bila `SESSION_SECRET` tidak di-set di Render, tiap redeploy membuat
secret acak baru dan semua sesi logout (gejala: `/api/auth/me` 401).

## Push ke GitHub

Repo dibuat manual oleh Riza — GitHub connector **tidak bisa membuat
repo** (403). Push hanya ke repo yang sudah ada, lewat GitHub connector
(`push-files`). **Kartu approval write GitHub cepat kedaluwarsa** —
minta Riza menyetujui segera begitu kartu muncul; bila kedaluwarsa,
ulangi push dari file lokal yang sama. Setelah push, baca balik repo
untuk verifikasi (head commit + isi file remote mengandung perubahan).

## Aturan penting (jangan dilanggar)

- **Jangan commit secrets**: connection string Neon, password,
  `SESSION_SECRET`, API key. Semua itu hanya di env Render, tidak
  pernah di chat atau di repo. `.env` dan `data/` ada di `.gitignore`.
- **Jangan commit data import** (`Sumbang_Saran_Import.csv/.json`):
  berisi nama karyawan. File itu ada di `~/workspace/your_files/`,
  Admin mengunggahnya lewat UI.
- **Main page (`/`) tanpa nav staf**: nav (`body > nav`) tidak tampil
  di main page, login, dan register. Tombol Dashboard di header hanya
  untuk Komite/Admin yang login.
- **Skor kelengkapan dibatalkan**: tidak dipakai untuk penilaian maupun
  reward dan tidak ditampilkan di panel Admin/Komite, detail, PDF, atau
  ekspor. Server masih menyimpan kolomnya untuk data lama, tetapi
  `participationReward` hanya melihat status (lihat aturan Reward di
  bawah). Jangan menampilkan checklist/estimasi skor ke pengusul.
- **Jangan benchmark nominal reward terhadap gaji harian** di dokumen
  atau aplikasi mana pun — terlalu sensitif. Nominals dijelaskan
  objektif per keputusan Komite / dampak terverifikasi / juara.
- **Workflow 4 langkah** (Submit → Keputusan Komite Approve/Reject →
  Implementasi Sudah/Belum → Reward Sudah/Belum). Jangan kembalikan
  workflow 8 tahap, skor komite 5 kriteria (total 100), PIC, jadwal,
  biaya, penghematan terverifikasi, verifikasi efektivitas, atau flag
  safety — field itu sudah dihapus dari panel dan server menolaknya 403.
- **Role ditegakkan di server** (401 tanpa login, 403 role tidak cukup),
  bukan hanya sembunyikan tombol di client. Komite hanya: komentar,
  Approve/Reject, Implementasi Sudah/Belum, Reward Sudah/Belum. Admin
  tambahan: kelola pengguna, hapus saran, import CSV, laporan,
  Pengaturan Reward, pilih pemenang Terbaik.
- **Reward**: partisipasi flat Rp5.000 **hanya untuk saran yang
  Disetujui/Selesai** — skor kelengkapan dibatalkan, tidak boleh jadi
  dasar penilaian maupun reward; semua status lain (termasuk Diajukan
  dan Belum Diterima) Rp0. Terbaik Bulanan/Tahunan **dinamis** — nominal di tabel
  `reward_settings` (Postgres) / `db.reward_settings` (JSON), default
  Bulanan 100/75/50 ribu, Tahunan 300/200/100 ribu; hanya Admin yang
  boleh mengubah lewat `PUT /api/admin/reward-settings` atau panel
  Pengaturan Reward. Pemenang hanya dari saran Approve + Implementasi
  Sudah; nominal pemenang diambil dari pengaturan saat ini.
- **Form pengusul 6 field** (Nama, Departemen dropdown 11, Tema 7,
  Kondisi, Ide, Keuntungan). Tanpa NIK, Judul, Cara Pelaksanaan,
  Estimasi, Saran Tim, Shift. Judul auto-generated dari Ide Perbaikan.
- **PDF formulir selalu 1 halaman A4 portrait**, foto thumbnail maks
  140x100 pt. Gambar bukti auto-compress di browser (maks 1000 px,
  JPEG 0.75, target ~200 KB); server menolak > 250 KB.
- **Jangan ubah data live** (41 saran import, akun, pengaturan reward)
  dari mesin ini — perubahan data live dilakukan Riza lewat UI setelah
  login, atau lewat Admin dashboard.
- Setelah mengubah kode: uji lokal (JSON fallback) per role dan per
  lebar layar, lalu push + verifikasi baca-balik + verifikasi live.
