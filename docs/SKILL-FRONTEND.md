# Skill: Frontend — Suggestion System IPP

Frontend ditulis ulang dari nol pada 2026-12-10 (`rebuild1`). File lama
(PCA + lapisan override CSS bertumpuk) diganti satu sistem desain bersih.
Backend (`server.js`) **tidak diubah** — kontrak API-nya adalah batasnya.

## Arsitektur

| File | Peran |
|---|---|
| `public/index.html` | Semua halaman sebagai tab SPA dalam satu dokumen: Pengusul (`/`), Monitor (`/monitor`), Skema (`/skema`), Auth (`/login`, `/register`), Admin (`/admin`) |
| `public/app.js` | Seluruh logika: routing, auth, formulir + kompresi foto, daftar/detail, dashboard staf, review modal, users, laporan, import, awards, pengaturan reward |
| `public/styles.css` | Design system "IPP Professional": token di `:root` saja (tanpa override bertumpuk), komponen datar, densitas ringkas, target sentuh ≥44px, responsif 1024/860/640px |

## Kontrak yang wajib dijaga saat mengubah frontend

- **ID elemen** di `index.html` adalah kontrak `app.js` — jangan ganti
  nama ID tanpa mengubah JS-nya. Kelompok penting: header
  (`global-search`, `top-cutoff-chip`, `top-notif`, `top-role-badge`,
  `btn-*`), formulir (`suggest-form`, `attachment-file`,
  `success-*`), modal (`track-*`, `detail-*`, `review-card` +
  `admin-*`), daftar (`filter-*`, `suggestion-list`, `list-pager`),
  dashboard (`dash-*`), modul admin (`award-*`, `rs-*`,
  `reward-settings-*`, `user-*`, `users-*`, `report-*`, `import-*`).
- **Cache-busting wajib**: setiap perubahan tampilan menaikkan query
  versi pada link aset di `index.html` (`styles.css?v=YYYYMMDD-<tag>`,
  `app.js?v=...`). Tanpa ini browser memakai file lama — penyebab
  keluhan "tidak ada perubahan" pada rilis sebelumnya.
- **Satu pintu lacak**: pencarian kode hanya di header
  (`#global-search-input`); hasil tampil sebagai modal `#track-card`.
  Jangan buat kartu/kolom lacak kedua di halaman.
- **Review Komite jendela sama** (modal, bukan tabel): keputusan,
  komentar, implementasi, reward — tidak ada field lain (skor komite,
  PIC, jadwal, biaya, efektivitas, safety dilarang, server menolak 403).
- **Skor kelengkapan disembunyikan dari pengusul**: form & kartu
  sukses tidak menampilkan skor/estimasi/checklist. Skor hanya di
  panel staf (Admin/Komite).
- **Main page tanpa nav staf**: `#mainnav` hanya tampil di
  list/skema/admin. Navigasi pengusul memakai tombol `data-goto`.
- **Role hanya ditampilkan, tidak dipilih di client**: badge role dari
  `/api/auth/me`; penegakan 401/403 selalu di server.
- **Foto bukti**: dikompres di browser (maks 1000px, JPEG ~0.75,
  target ≤200KB, batas keras server 250KB) sebelum dikirim.

## Pola kode

- `api(path, opts)` — satu-satunya jalur fetch (cookie sesi,
  JSON, error dari `data.error`).
- `showTab(name, push)` — routing tab <-> `history.pushState`;
  path: `/`, `/monitor`, `/skema`, `/admin`, `/login`, `/register`.
- Render berbasis template string + `escapeHtml` untuk semua data
  pengguna. NIK selalu `maskNik()` di UI.
- Rumus reward client (`participationReward`: flat Rp5.000 bila skor
  ≥2 dan tidak ditolak; `+ best_reward`) **harus sama persis server**.
- Modal: `track-modal`, `detail-modal`, `review-modal` — semua
  ditutup via backdrop, tombol ×, dan Esc (`keydown` terpusat).

## Menguji frontend lokal

```bash
PORT=3123 SESSION_SECRET=uji-rahasia-123456 \
  SUGGESTION_ADMIN_USER=adminuji SUGGESTION_ADMIN_PASSWORD=AdminUji123 \
  node server.js
```

Uji per role (tamu, `user`, `comitte`, `adminuji`) dan per lebar layar
(320 / 768 / 1024 / 1440px):

1. `/` — formulir 6 field + foto terkompres → kartu sukses berisi
   kode → tombol "Lacak Saran Ini" membuka modal timeline.
2. Header — cari kode `SS-IPP-…` → modal timeline 4 langkah + reward.
3. `/monitor` — filter status/tema/departemen/periode + cari +
   urutkan + pagination → klik kartu → modal detail.
4. `/skema` — nominal Terbaik berubah mengikuti Pengaturan Reward.
5. Komite — dashboard KPI terisi, antrian jalan, Proses membuka modal
   review (perbandingan sebelum/sesudah + foto), Approve + Implementasi
   Sudah → Simpan.
6. Admin — Pengaturan Reward (PUT), Terbaik (pilih pemenang),
   Kelola Pengguna, Laporan, Import, tombol Unduh PDF (1 halaman A4).
7. Selesai: matikan server, **hapus folder `data/`**.

Lihat juga: `docs/SKILL-BACKEND.md` (kontrak API), `AGENTS.md`
(aturan produk), `docs/SKILL.md` (indeks + alur deploy).
