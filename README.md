# Suggestion System IPP — PT Injeksi Plastik Pasifik

Sistem Saran Perbaikan: karyawan mengajukan ide perbaikan, komite menilai
dengan skor standar, pelaksanaan diverifikasi efektivitasnya, lalu pengusul
diberi reward. Versi go-live (Node.js zero-dependency + Postgres Neon +
Render Free), mengikuti pola aplikasi Visitor Induction IPP yang sudah live
di https://visit.ptipp.app.

> **Your Idea, Our Improvement — Together for Continuous Improvement**

## Jalankan lokal

```bash
npm install   # hanya perlu bila DATABASE_URL dipakai (package pg)
npm start     # atau: node server.js
# Buka http://localhost:3000
```

Tanpa `DATABASE_URL`, data tersimpan di `data/db.json` (JSON lokal).
File ini **tidak bertahan** di hosting gratis (filesystem ephemeral),
jadi di production `DATABASE_URL` wajib di-set.

## Skema singkat (sesuai dokumen skema final yang disetujui)

**7 kategori:** Safety / K3, Kualitas, Efisiensi & Biaya, Produktivitas,
Lingkungan (5R), Tempat Kerja & Lainnya, Lainnya.

**Workflow 8 tahap:** Pengajuan → Registrasi & Verifikasi Awal (Admin, 2 hari
kerja) → Review Atasan Langsung (3 hari kerja) → Penilaian Komite (rapat
2 minggu sekali) → Keputusan (Diterima / Revisi / Ditunda / Belum Diterima)
→ Persetujuan & Pelaksanaan (Manajemen + PIC, maks. 30 hari kerja)
→ Evaluasi & Verifikasi Efektivitas (PIC + Quality/HSE, 30 hari setelah
pelaksanaan, 90 hari untuk penghematan besar) → Reward & Penutupan
(Admin + HRD/GA).

**Penilaian komite (skor 100):** Manfaat 30, Penghematan 20, Kemudahan 20,
Kreativitas 15, Replikasi 15. Patokan: 80-100 Sangat Baik, 60-79 Baik,
40-59 Cukup (revisi/tunda), di bawah 40 Belum Diterima.

**Cutoff bulanan:** pengajuan tanggal 1-25 ikut periode bulan itu; tanggal
26 sampai akhir bulan otomatis masuk periode bulan berikutnya. Rapat komite
paling lambat tanggal 7, pengumuman tanggal 10 bulan berikutnya. Pembayaran
reward Terbukti paling lambat tanggal 25 bulan berikutnya via HRD/payroll.

**Verifikasi 3 lapis (wajib):** (1) Verifikasi awal Admin + Atasan, 2-3 hari
— kelengkapan, duplikat, kebenaran kondisi lapangan; (2) Verifikasi
kelayakan Komite + HSE; (3) Verifikasi efektivitas PIC + Quality/HSE.
Tidak efektif: reward turun ke level Diterima. Efektif sebagian: reward
Terbukti dibayar proporsional. Penghematan uang wajib diverifikasi
Finance/GA.

**Reward:**
| Tingkat | Nominal |
|---|---|
| Partisipasi | Rp5.000 - Rp15.000 voucher/poin, dari skor kelengkapan 0-6 (0-1 = Rp0, dikembalikan maks. 7 hari kerja; 2 = Rp5.000; 3-4 = Rp10.000; 5-6 = Rp15.000). Dinilai Admin di Verifikasi Lapis 1, dapat diaudit. Maks. 2 saran berbayar per orang per bulan. |
| Diterima — Baik (60-79) | Rp100.000 + sertifikat |
| Diterima — Sangat Baik (80-100) | Rp200.000 + sertifikat |
| Terbukti berdampak | Tambahan: hemat < Rp5 jt/thn Rp250.000; Rp5-20 jt/thn Rp750.000; > Rp20 jt/thn 5% maks. Rp3.000.000; Safety risiko tinggi Rp500.000 flat (dinilai HSE) |
| Terbaik Bulanan | Juara 1 Rp150.000, Juara 2 Rp100.000, Juara 3 Rp50.000 + sertifikat |
| Terbaik Tahunan | Juara 1 Rp300.000, Juara 2 Rp200.000, Juara 3 Rp100.000 + piagam |
| Saran tim (maks. 3 orang) | Reward dibagi rata |

## API

| Method & path | Keterangan |
|---|---|
| `GET /healthz` | `{"ok":true,"store":"postgres"\|"json"}` |
| `GET /api/scheme` | Kategori, workflow, skor, reward, cutoff, verifikasi |
| `GET /api/suggestions?q=&status=&category=&period=` | Daftar saran (terbaru dulu) |
| `POST /api/suggestions` | Buat saran; nomor registrasi `SS-IPP-YYYYMM-001` per periode, skor kelengkapan dihitung otomatis di server (tidak ditampilkan ke pengusul) |
| `GET /api/suggestions/:id` | Detail satu saran |
| `PATCH /api/suggestions/:id` | Ubah status, skor komite (5 kriteria + total otomatis), PIC, penghematan terverifikasi, flag safety, verifikasi efektivitas |
| `PUT /api/suggestions/:id` | Revisi pengusul (status Diajukan/Verifikasi/Revisi saja): kode registrasi tetap, skor kelengkapan dihitung ulang, status kembali ke Verifikasi |
| `DELETE /api/suggestions/:id` | Hapus saran |
| `GET /api/export.csv` | Unduh CSV semua saran |

## Halaman

- `/` — halaman pengusul: banner campaign, formulir Ajukan Saran.
  Skor kelengkapan dan estimasi reward Partisipasi TIDAK ditampilkan ke
  pengusul saat mengisi formulir maupun di kartu sukses (hanya kode
  registrasi, judul, dan periode); skor tetap dihitung server dan terlihat
  di panel Admin & Komite. Bukti pendukung diunggah sebagai file gambar
  (JPG/PNG/WebP, maks. 2 MB) atau tautan valid; skor kelengkapan memakai
  jumlah kata minimal dan menolak teks filler. NIK di daftar/detail hanya
  tampil 4 digit terakhir; Admin melihat NIK lengkap di panel Admin &
  Komite. Departemen memakai dropdown standar (11 pilihan: Produksi,
  Quality, Warehouse Material, Warehouse Finished Goods, Delivery,
  Purchase, Marketing, Engineering, HR/GA, PPIC, Lainnya — bila pilih
  Lainnya, isi nama departemen di kolom teks). Kategori ada 7 pilihan
  (termasuk Lainnya). Field Shift sudah dihapus. Saran berstatus Revisi
  bisa dilengkapi lewat tombol revisi di detail tanpa membuat nomor
  registrasi baru. Nav disembunyikan di halaman ini (seperti Visitor:
  tamu/pengusul hanya melihat alurnya).
- `/monitor` — Daftar Saran (pencarian, filter status/kategori, detail +
  timeline 8 tahap, rincian reward).
- `/skema` — Skema & Reward lengkap.
- `/admin` — Admin & Komite: ubah status, nilai 5 kriteria komite,
  isi PIC/jadwal/biaya, penghematan terverifikasi, flag safety, dan
  verifikasi efektivitas. Reward terhitung otomatis.

Logo IPP dan banner campaign tertanam sebagai data URI (base64) di dalam
`public/index.html` dan `public/assets/banner.svg`, supaya tampil live
tanpa file PNG terpisah. Favicon asli IPP diserve byte-for-byte dari
konstanta base64 di `server.js` (`/favicon.ico`).

## Go-live: Neon + Render + Cloudflare DNS

Gratis, tanpa kartu — sama seperti Visitor Induction IPP.

### 1. Neon (database)

1. Buka https://neon.tech, login dengan akun yang sama seperti Visitor
   (`visitor_ptipp` sudah ada). Buat **database baru** di project yang
   sama, atau buat project baru khusus Suggestion System — keduanya bisa.
   Saran: buat database baru bernama `suggestion_ipp` di project yang
   sudah ada, supaya pengelolaannya satu tempat.
2. Di dashboard Neon, klik **Connect**, pilih **Pooled connection**,
   salin connection string-nya.
3. **Jangan kirim connection string di chat atau commit ke GitHub.**
   Connection string hanya dimasukkan langsung sebagai environment
   variable di Render (langkah 2).

### 2. Render (hosting)

1. Buka https://render.com → **New → Web Service** → pilih repo
   `sevilladevy/suggestion-system-ipp`, branch `main`.
2. Render membaca `render.yaml`: Node, plan Free, `npm install`,
   `node server.js`.
3. Di **Environment**, tambah `DATABASE_URL` dan tempel connection
   string **pooled** Neon dari langkah 1. Jangan isi di `render.yaml`
   (file itu hanya mendeklarasikan kuncinya, nilainya diisi di dashboard).
4. Deploy. Cek log: server berjalan dengan `(postgres)`. Cek
   `https://<nama-service>.onrender.com/healthz` — harus membalas
   `{"ok":true,"store":"postgres"}`.
5. Render Free tidur setelah tidak dipakai (cold start beberapa detik
   pada kunjungan pertama) — sama seperti Visitor.

### 3. Cloudflare DNS + custom domain

Subdomain yang diusulkan: **`saran.ptipp.app`**

1. Di Cloudflare (DNS `ptipp.app`), tambah CNAME `saran` → alamat
   Render service (`<nama-service>.onrender.com`), mode **DNS only**
   (proxy dimatikan, awan abu-abu) — sama seperti `visit.ptipp.app`.
2. Di Render → service → **Settings → Custom Domain** → tambah
   `saran.ptipp.app`, ikuti verifikasi DNS sampai statusnya verified.
3. Uji `https://saran.ptipp.app`, `/healthz`, dan kirim 1 saran uji
   (lalu hapus dari Admin bila tidak diperlukan).

### Tabel Postgres

Dibuat otomatis saat server pertama kali jalan
(`CREATE TABLE IF NOT EXISTS suggestions` di `server.js`). Production
mulai **kosong** — tidak ada data contoh yang di-seed.
