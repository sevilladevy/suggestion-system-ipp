# Rekomendasi UI/UX Halaman `/` (Index) — Profesional dengan Hero yang Sudah Ada

Status: **rekomendasi tersimpan, belum dibangun** (keputusan user
2026-12-10: "Simpan rekomendasi dulu"). Frontend saat ini blank
(commit `e85dfa1`); rekomendasi ini adalah rencana pembangunan
halaman `/` berikutnya, memanfaatkan `public/assets/banner.svg`
yang sudah ada di repo. Backend/API tidak berubah.

## Prinsip

1. **Hero adalah citra, bukan konten.** Banner dipakai sebagai
   latar (background) dengan overlay — teks di atasnya yang
   menjual, bukan gambarnya yang mendominasi layar.
2. **Satu tugas per layar.** Halaman `/` hanya untuk pengusul:
   ajukan saran + lacak. Tidak ada nav staf, tidak ada duplikasi
   pintu lacak (cukup pencarian kode di header).
3. **Densitas profesional.** Semua yang tampil harus bekerja:
   hero (sambutan + CTA), form (tugas utama), panel samping
   (informasi pendukung), log (transparansi). Tidak ada ruang
   kosong dekoratif.

## Struktur halaman (atas → bawah)

```
┌──────────────────────────────────────────────────────────────┐
│ HEADER (sticky, putih): logo │ brand │ cutoff chip │ [tema]  │
│   pencarian kode header │ Masuk/Daftar (authbar kanan)       │
├──────────────────────────────────────────────────────────────┤
│ HERO (banner.svg sbg background + overlay navy→teal)         │
│   Eyebrow: KAIZEN • CONTINUOUS IMPROVEMENT                   │
│   H1: Ide Anda, Perbaikan Kita                               │
│   Sub: Satu kartu penjelasan singkat (teks terang di overlay)│
│   [Ajukan Saran] [⌕ Lacak Semua Saran]  (hero-actions)       │
│   strip KPI publik (dinamis dari API):                       │
│     41 saran masuk │ 12 diimplementasikan │ Rp… dicairkan     │
├──────────────────────────────────────────────────────────────┤
│ FORMULIR (2fr)                    │ PANEL SAMPING (1fr)       │
│  judul + petunjuk singkat         │  Cara Kerja — 4 Langkah   │
│  Nama* │ Departemen*              │   (Submit → Keputusan →   │
│  Tema* │ (grid 2 kolom)           │    Implementasi → Reward) │
│  Kondisi*                         │  Jadwal Periode           │
│  Foto (opsional, terkompres)      │   Cutoff 25 • Rapat 7 •   │
│  Ide*                             │   Pengumuman 10           │
│  Keuntungan*                      │                          │
│  [Kirim Saran — emas]             │                          │
├──────────────────────────────────────────────────────────────┤
│ LOG PENGAJUAN TERAKHIR (tabel full-width)                    │
│  Kode │ Judul │ Pengusul │ Departemen │ Tema │ Status │ Tgl │
│  pemilih baris 5/10/20/50 • pagination • sort terbaru→lama   │
│  klik baris → modal detail (timeline 4 langkah + reward)     │
├──────────────────────────────────────────────────────────────┤
│ FOOTER ramping: nama perusahaan • tagline • tahun            │
└──────────────────────────────────────────────────────────────┘
Modal: hasil lacak (dari header) • detail saran
```

## Hero dengan banner yang sudah ada

- `banner.svg` dipakai sebagai **background** section hero:
  `background-image` + `background-size: cover` +
  `background-position: center`, tinggi minimum ±320px desktop /
  ±240px mobile. Jangan `<img>` biasa yang tingginya alami —
  itulah kelemahan versi lama (banner raksasa memakan layar).
- **Overlay gradien** navy ink → teal-dark (kiri lebih pekat
  ~72% → kanan ~35%) di atas gambar supaya teks putih selalu
  kontras (target rasio ≥4.5:1 untuk teks kecil). Aksen kiri
  emas 6px seperti strip aksi saat ini.
- Isi hero: eyebrow kecil uppercase (chip program yang sudah
  ada), H1 "Ide Anda, Perbaikan Kita", satu kalimat sub,
  dua CTA (primer emas "Ajukan Saran" → scroll ke form;
  sekunder outline putih "Lihat & Lacak Semua Saran" →
  `/monitor`). Pencarian kode **tidak** diduplikasi di hero —
  cukup di header; CTA lacak di hero memfokuskan kolom header.
- **Strip KPI publik** di kaki hero (data agregat dari
  `GET /api/suggestions` yang sudah publik): total saran masuk,
  selesai diimplementasikan, total reward dicairkan. Ini memberi
  bukti sosial tanpa membuka data sensitif. Angka di-mask
  sesuai aturan yang sudah ada (tidak ada NIK).

## Design system (pakai ulang token rebuild8)

- Token `:root` yang sudah ada (ink `#0b1f3a`, teal, emas aksen,
  slate) — tidak membuat token baru. Mode gelap & toggle tema
  ikut berfungsi karena halaman dibangun di atas token yang sama.
- Ritme padat: padding kartu 12-14px, target sentuh ≥40px,
  radius 14px, bayangan tipis. Tipografi: H1 hero 28-34px/800,
  H2 section 20-22px, label form 13px tebal.
- Aksen atas kartu: formulir teal, kartu log ink, modal lacak emas.

## Aturan produk yang wajib tetap dijaga (AGENTS.md)

- Workflow 4 langkah apa adanya; tidak ada field lama yang kembali.
- Skor kelengkapan **tidak tampil** di form/kartu sukses/log publik.
- Tanpa nav staf di `/`; tombol Dashboard hanya untuk Komite/Admin.
- Satu pintu lacak: pencarian header → modal. Tidak ada kartu
  "Lacak Saran" terpisah.
- Role hanya ditampilkan (badge dari sesi), penegakan 401/403 di server.

## Responsif & aksesibilitas

- ≤1024px: grid form+panel menjadi satu kolom (panel di bawah form).
- ≤640px: hero 240px, CTA full-width bertumpuk, brand satu baris
  (subjudul hilang); tabel log menyembunyikan kolom Departemen/
  Tema/Tanggal dan bisa digeser horizontal di dalam bingkainya.
- Alt/teks alternatif untuk banner bersifat dekoratif
  (`aria-hidden` pada background) karena teks hero adalah konten
  aslinya; CTA adalah tombol asli; fokus terlihat emas;
  `prefers-reduced-motion` dihormati.

## Request pemulihan & pengembangan

Frontend terakhir (rebuild8 + toggle tema) utuh di commit
`c216126`. Rekomendasi ini dibangun di atasnya: kembalikan
`public/` dari commit itu, lalu ubah halaman `/` menjadi hero
banner + struktur di atas — tanpa menyentuh halaman lain dan
tanpa menyentuh backend.

## Verifikasi saat dibangun nanti

Playwright (desktop 1440 + mobile 390): overflow 0px, target
sentuh ≥40px, kontras teks hero di atas banner ter-overlay,
submit via UI → kartu sukses, klik baris log → modal detail,
grid KPI hero cocok dengan agregat API, mode gelap/terang +
toggle tetap berfungsi, console bersih (di luar probe auth 401).
