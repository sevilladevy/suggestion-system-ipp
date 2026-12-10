# Suggestion System IPP — PT Injeksi Plastik Pasifik

Sistem Saran Perbaikan (alur sederhana 4 langkah): karyawan mengajukan ide
perbaikan, komite memutuskan Approve/Reject, implementasi dicatat
Sudah/Belum, reward dicatat Sudah/Belum. Versi go-live (Node.js
zero-dependency + Postgres Neon + Render Free), mengikuti pola aplikasi
Visitor Induction IPP yang sudah live di https://visit.ptipp.app.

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

**Alur sederhana — 4 langkah:** (1) Pengusul submit saran → (2) Komite
memutuskan Approve / Reject → (3) Implementasi dicatat Sudah / Belum →
(4) Reward dicatat Sudah / Belum.

**Peran Komite (hanya ini):** memberi komentar, memutuskan Approve/Reject,
memperbarui Status Implementasi Sudah/Belum, dan memperbarui Status Reward
Sudah/Belum. Komite TIDAK LAGI menilai 5 kriteria skor komite (total 100),
mengisi PIC/jadwal/biaya, penghematan terverifikasi, verifikasi efektivitas,
atau flag safety — field-field itu dihapus dari panel Komite dan Admin
(kolom database lama dipertahankan supaya data lama tidak rusak, tapi tidak
ditampilkan/diedit lagi di mana pun).

**Cutoff bulanan:** pengajuan tanggal 1-25 ikut periode bulan itu; tanggal
26 sampai akhir bulan otomatis masuk periode bulan berikutnya. Rapat komite
paling lambat tanggal 7, pengumuman tanggal 10 bulan berikutnya.
Implementasi dilakukan setelah Approve, maks. 30 hari kerja.

**Reward:**
| Tingkat | Nominal |
|---|---|
| Partisipasi | Rp5.000 flat (voucher/poin) bila saran layak, dari skor kelengkapan 0-6 (0-1 = Rp0, dikembalikan maks. 7 hari kerja; 2-6 = Rp5.000). Saran yang **ditolak (status Belum Diterima) tidak mendapat reward partisipasi (Rp0)**, berapapun skor kelengkapannya. Dinilai Admin di Verifikasi Lapis 1, dapat diaudit. Maks. 2 saran berbayar per orang per bulan. |
| Terbaik Bulanan | **Dinamis — diatur Admin** di menu Pengaturan Reward (default: Juara 1 Rp100.000, Juara 2 Rp75.000, Juara 3 Rp50.000). Pemenang dipilih Admin dari saran yang sudah Approve dan Implementasi Sudah. |
| Terbaik Tahunan | **Dinamis — diatur Admin** di menu Pengaturan Reward (default: Juara 1 Rp300.000, Juara 2 Rp200.000, Juara 3 Rp100.000). Pemenang dipilih Admin dari saran yang sudah Approve dan Implementasi Sudah. |
| Total Reward | **= Partisipasi + Terbaik (bila saran itu pemenang).** Reward Diterima (dulu Rp100.000/200.000 dari skor komite) dan Terbukti (dulu Rp250.000/750.000/5%/Rp500.000 safety) **tidak lagi dipakai** karena tidak ada lagi skor komite yang menentukannya — dihapus dari Skema, detail saran, dan PDF. |

**Program juara Terbaik Bulanan/Tahunan (dihidupkan lagi 2026-12-10 dengan nominal dinamis):** sempat dibatalkan 2026-12-10 (commit 8fc7d21), lalu dihidupkan lagi atas permintaan Riza dengan nominal yang **bisa diubah Admin** lewat menu **Pengaturan Reward** (bukan hardcode). Nominal default = nilai yang dulu disetujui (Bulanan 100/75/50 ribu, Tahunan 300/200/100 ribu). Perubahan nominal berlaku untuk periode berikutnya; pemenang yang sudah dipilih memakai nominal dari pengaturan saat ini. Menu **Terbaik** (pilih pemenang) dan **Pengaturan Reward** hanya ada di sidebar Admin. Endpoint pemilihan juara: `POST /api/awards` (Admin), `GET /api/awards` (publik, daftar pemenang + nominal), `DELETE /api/awards/:id` (Admin).

**Status saran (nilai lama dipertahankan supaya data import tidak rusak):**
Diajukan = menunggu keputusan Komite; Disetujui = Approve (implementasi
masih Belum); Selesai = Approve + Implementasi Sudah; Belum Diterima =
Reject. Status lama lain (Verifikasi, Review Atasan, Penilaian Komite,
Revisi, Ditunda, Pelaksanaan, Evaluasi) bila masih ada di data lama
ditampilkan apa adanya, tapi tidak lagi bisa dipilih di panel — pilihan
status di panel hanya Approve → Disetujui dan Reject → Belum Diterima,
plus toggle Implementasi dan Reward.

## Login berbasis role

Ada 3 role, dan pembatasannya ditegakkan di **server** (bukan hanya
sembunyikan tombol di client). Endpoint sensitif mengembalikan 401 bila
belum login dan 403 bila role tidak cukup.

| Role | Cara dapat akun | Yang boleh dilakukan |
|---|---|---|
| **User (Pengusul)** | Daftar sendiri (Nama, NIK, Departemen, password). Username = NIK. | Ajukan saran (boleh juga tanpa login lewat QR), lihat Skema & Reward, lacak saran miliknya (filter "Hanya saran saya"), revisi saran miliknya bila status Diajukan/Verifikasi/Revisi, unduh PDF Formulir saran miliknya, lihat Daftar Saran publik (NIK tetap tersensor). |
| **Komite (Tim Penilai)** | Hanya dibuat oleh Admin di Kelola Pengguna — tidak bisa daftar sendiri. Wajib login. | Semua fitur User, plus: lihat semua saran, beri komentar, putuskan Approve/Reject, update Status Implementasi Sudah/Belum, update Status Reward Sudah/Belum, lihat rincian reward terhitung (read-only), export CSV. **Tidak boleh:** hapus saran, kelola pengguna, ubah skor komite/PIC/jadwal/penghematan terverifikasi/verifikasi efektivitas (field itu sudah tidak ada di panel dan server menolak bila dikirim lewat API). |
| **Admin (HRD/GA + IT)** | Akun pertama dari env `SUGGESTION_ADMIN_USER` / `SUGGESTION_ADMIN_PASSWORD`; akun tambahan hanya dibuat Admin yang sudah login. | Semua fitur Komite, plus: verifikasi awal, Kelola Pengguna (buat/nonaktifkan akun, reset password), hapus saran, Import Data Lama (CSV), Laporan Ringkas per periode, **Pengaturan Reward** (ubah nominal Terbaik Bulanan/Tahunan), **Terbaik** (pilih pemenang Juara 1-3), export CSV. Admin juga tidak lagi mengisi skor komite/PIC/penghematan/efektivitas (panel sama sederhananya dengan Komite). |

**Cara login pertama kali (Admin):** sebelum deploy, set 3 env var di
Render — `SESSION_SECRET` (secret acak panjang, misal hasil
`node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`),
`SUGGESTION_ADMIN_USER`, dan `SUGGESTION_ADMIN_PASSWORD`. Saat server
pertama kali jalan, akun Admin itu dibuat otomatis (bila belum ada) dan
password-nya disimpan sebagai hash scrypt. **Jangan kirim password itu di
chat dan jangan commit file `.env`.** Bila env itu tidak di-set, login
admin tidak bisa dibuat otomatis. Setelah login sebagai Admin, buat akun
Komite di Kelola Pengguna (username bebas, misal `komite1`), lalu Komite
login dengan username + password itu. Pengusul daftar sendiri dari halaman
utama (tombol Daftar) dengan NIK sebagai username.

**Akun demo (dibuat otomatis saat server mulai, bila username belum ada):**
`comitte` / `comitte123` (role Komite) dan `user` / `user123` (role User).
Akun ini dibuat oleh `ensureSeedAccounts()` di `server.js` dan hanya
dibuat bila belum ada — password yang sudah ada tidak pernah ditimpa.
**Password demo ini lemah dan mudah ditebak: ganti segera setelah dipakai**
(Admin > Kelola Pengguna > Reset Password, atau pengguna sendiri lewat
Ganti Password). `user123` hanya 7 karakter — di bawah minimum 8 karakter
di form pendaftaran — tapi tetap bisa login karena seed dibuat langsung di
server dan login tidak memeriksa panjang password.

Teknis: password disimpan HANYA sebagai hash scrypt (Node `crypto`,
tidak ada password default di kode). Sesi memakai cookie `httpOnly` +
token HMAC stateless (user id + token version + expiry 7 hari,
ditandatangani `SESSION_SECRET`); ganti password / nonaktifkan akun
menaikkan token version sehingga token lama tidak berlaku. Saran yang
diajukan saat login dikaitkan ke akun pengusul; saran anonim (tanpa login)
dikaitkan bila NIK-nya sama saat pengusul login.

## Generate PDF Formulir Submitted

Tombol **Unduh PDF Formulir** ada di Detail Saran (untuk pemilik yang
login, serta Komite/Admin untuk saran apapun) dan di kartu sukses setelah
submit. Endpoint `GET /api/suggestions/:id/pdf` (login sebagai pemilik /
Komite / Admin, atau token unduhan 1 jam yang diberikan saat submit anonim)
menghasilkan PDF A4 yang diunduh sebagai `<kode>.pdf`.

Isi PDF: kop IPP (logo ter-embed), judul "Formulir Saran Perbaikan
(Submitted)", Kode Registrasi, Periode, Tanggal Pengajuan, Status, Data
Pengusul (Nama, NIK — tersensor kecuali untuk Admin, Departemen), Judul
(otomatis dari awal Ide Perbaikan), Tema Improvement, Kondisi Saat Ini,
Ide Perbaikan, Keuntungan / Benefit, Foto/Bukti
(thumbnail bila file gambar, tautan bila hanya tautan), Alur sederhana
4 langkah dengan tahap saat ini ditandai, Skor Kelengkapan + Keputusan
Komite + Status Implementasi/Reward + Rincian Reward (partisipasi, plus
baris Terbaik bila saran ini pemenang),
dan baris tanda tangan Pengusul / Atasan Langsung / Komite / Admin. PDF
dibuat dengan `pdfkit` (murni JS, tanpa native build, tanpa layanan
online). PDF selalu 1 halaman: field panjang di-truncate, alur dibuat
grid 1x4, gambar bukti hanya thumbnail kecil (maks. 140x100 pt),
tanda tangan 1 baris 4 kolom.

**Kompresi gambar otomatis:** foto bukti dikompres di browser (canvas)
SEBELUM disimpan ke database — resize maks. 1000 px, convert ke JPEG
kualitas 0.75 (PNG kecil <=100 KB dipertahankan), target hasil maks. ~200 KB,
batas keras server 250 KB per gambar (lebih dari itu ditolak 400). Ukuran
sebelum vs sesudah kompresi ditampilkan di formulir
("Foto dikompres 1,8 MB -> 142 KB"). Gambar lama yang melebihi 250 KB tetap
bisa dibuka PDF-nya, tapi tidak di-embed penuh — PDF menampilkan catatan
untuk melihat bukti di aplikasi.

## API

| Method & path | Keterangan | Akses |
|---|---|---|
| `GET /healthz` | `{"ok":true,"store":"postgres"\|"json"}` | Publik |
| `GET /api/scheme` | Kategori, alur 4 langkah, peran komite, reward, cutoff | Publik |
| `GET /api/suggestions?q=&status=&category=&period=&mine=1` | Daftar saran (terbaru dulu); `mine=1` hanya saran milik akun yang login | Publik; `mine=1` wajib login |
| `POST /api/suggestions` | Buat saran; nomor registrasi `SS-IPP-YYYYMM-001` per periode, skor kelengkapan dihitung otomatis di server (tidak ditampilkan ke pengusul). Boleh tanpa login (QR). | Publik |
| `GET /api/suggestions/:id` | Detail satu saran (NIK disensor kecuali Admin) | Publik |
| `GET /api/suggestions/:id/pdf` | Unduh PDF Formulir Submitted | Pemilik / Komite / Admin, atau token unduhan 1 jam |
| `PATCH /api/suggestions/:id` | Komite: komentar + Approve/Reject + status Implementasi/Reward (field lama seperti skor, PIC, penghematan, efektivitas ditolak 403). Admin: sama seperti Komite, plus komentar atasan dan ubah isi saran. | Komite/Admin |
| `PUT /api/suggestions/:id` | Revisi pengusul (status Diajukan/Verifikasi/Revisi saja): kode registrasi tetap, skor kelengkapan dihitung ulang, status kembali ke Verifikasi | Login + pemilik/Admin |
| `DELETE /api/suggestions/:id` | Hapus saran | Admin |
| `GET /api/export.csv` | Unduh CSV semua saran | Komite/Admin |
| `POST /api/auth/register` | Daftar akun Pengusul (username = NIK) | Publik |
| `POST /api/auth/login` | Login (cookie sesi httpOnly) | Publik |
| `POST /api/auth/logout` | Keluar (hapus cookie sesi) | Login |
| `GET /api/auth/me` | Akun yang sedang login | Login |
| `POST /api/auth/change-password` | Ganti password sendiri | Login |
| `GET /api/auth/users` | Daftar pengguna | Admin |
| `POST /api/auth/users` | Buat akun (komite/admin/user) | Admin |
| `PATCH /api/auth/users/:id` | Nonaktifkan/aktifkan, ubah role, reset password | Admin |
| `GET /api/awards?type=&period=` | Daftar pemenang Terbaik + nominal (diambil dari Pengaturan Reward saat ini) | Publik |
| `POST /api/awards` | Pilih pemenang: body `{ type: "monthly"\|"yearly", period: "2026-12" / "2026", rank: 1-3, suggestion_id }`. Saran harus sudah Approve dan Implementasi Sudah. Duplikat peringkat atau saran yang sama di periode yang sama → 409. | Admin |
| `DELETE /api/awards/:id` | Hapus pemenang | Admin |
| `GET /api/admin/reward-settings` | Nominal Terbaik saat ini: `{ monthly: {1,2,3}, yearly: {1,2,3} }` | Admin |
| `PUT /api/admin/reward-settings` | Ubah nominal Terbaik (bilangan bulat >= 0). Menerima bentuk nested `{ monthly: {1,2,3}, yearly: {1,2,3} }` atau flat `{ monthly_1, ... }`; field yang tidak dikirim tetap memakai nilai lama. | Admin |
| `GET /api/report?period=YYYY-MM` | Laporan ringkas per periode | Admin |
| `POST /api/admin/import` | **Reset DB + Import data lama (CSV saja).** Body teks CSV mentah (`Content-Type: text/csv`) atau JSON `{ "csv": "...teks csv..." }`. Header CSV wajib: code,period,name,nik,department,category,title,current_condition,proposal,benefit,supervisor_comment,committee_reason,committee_decision,status,created_at,effectiveness,committee_total,completeness_score,implementation_status,reward_status. Header lama 18 kolom (tanpa 2 kolom terakhir) tetap diterima: implementation_status default 'belum' (kecuali status Selesai → 'sudah'), reward_status default 'belum'. Validasi semua baris dulu; bila ada yang tidak valid, data lama TIDAK dihapus. Bila valid: hapus semua suggestions & awards (users/akun dipertahankan), lalu insert baris dengan code/period/created_at/status/score dari file. Kembalikan `{ imported, by_status, total_participation_reward }`. | Admin |

## Import data lama (Reset DB + Import)

Data Sumbang Saran lama (Excel, 6 Nov – 9 Des 2026, 41 saran) sudah
dipetakan ke file CSV `Sumbang_Saran_Import.csv` (41 baris, kode
SS-IPP-202611-001 s.d. 037 dan SS-IPP-202612-001 s.d. 004; Disetujui 19,
Selesai 15, Diajukan 4, Belum Diterima 3; total reward partisipasi
Rp190.000). File CSV ini **tidak di-commit ke repo** (berisi nama
karyawan) — Admin mengunggahnya lewat UI.

Cara pakai (live): login sebagai Admin → dashboard → menu **Import Data
Lama** → pilih file CSV → periksa ringkasan (jumlah, rentang tanggal,
per status, total reward) → klik **Reset & Import** dan konfirmasi.
Bagian/Departemen data lama dipertahankan apa adanya (teks bebas, mis.
"Warehouse", "QA STAFF"), tidak dipaksa ke dropdown 11. Manajemen Comment
masuk ke Komentar Atasan sekaligus Alasan Keputusan. Skor komite tetap 0
(Excel tidak punya skor komite) dan efektivitas tetap "belum" — data lama
tidak diklaim efektif terverifikasi. Nilai default migrasi untuk
implementation_status/reward_status: status Selesai → implementasi
'sudah', status lain → 'belum'; reward_status 'belum' untuk SEMUA baris
import (nominal Rp5.000 di Excel hanya menunjukkan nilai reward, bukan
bukti sudah dibayar — bila ada yang sudah dibayar, Admin bisa mengubahnya
lewat panel Komite/Admin).

## Halaman

- `/` — halaman pengusul: banner campaign, formulir Ajukan Saran.
  Formulir baru (2026-12-10, disederhanakan agar mudah dipahami karyawan)
  hanya 6 field: Nama, Bagian/Departemen (dropdown 11 pilihan: Produksi,
  Quality, Warehouse Material, Warehouse Finished Goods, Delivery,
  Purchase, Marketing, Engineering, HR/GA, PPIC, Lainnya — bila pilih
  Lainnya, isi nama departemen di kolom teks), Tema Improvement (dropdown
  7 pilihan: Safety, Quality, Cost, Delivery, Productivity, Moral,
  Environment), Kondisi Saat Ini Yang Perlu Diperbaiki (textarea + foto
  opsional di field ini), Ide Perbaikan, Keuntungan / Benefit Setelah
  Perbaikan. Field lama yang dihapus dari formulir: NIK, Judul Saran,
  Cara Pelaksanaan, Estimasi Penghematan/Waktu, Saran Tim. Judul dibuat
  otomatis server dari 60 karakter pertama Ide Perbaikan; NIK tidak lagi
  diminta — bila pengusul login, NIK diambil dari akunnya (Nama juga
  terisi otomatis dari akun), bila anonim NIK kosong dan tetap tampil
  tersensor di Admin.
  Skor kelengkapan dan estimasi reward Partisipasi TIDAK ditampilkan ke
  pengusul saat mengisi formulir maupun di kartu sukses (hanya kode
  registrasi, judul, dan periode); skor tetap dihitung server dan terlihat
  di panel Admin & Komite. Skor kelengkapan baru (0-6): 1 poin per field —
  Nama, Departemen, Tema, Kondisi memadai (min. 5 kata), Ide memadai
  (min. 5 kata), Keuntungan memadai (min. 3 kata); foto tidak lagi
  dihitung. Foto bukti diunggah sebagai file gambar (JPG/PNG/WebP,
  otomatis dikompres di browser maks. 250 KB) atau tautan valid; teks
  asal-asalan (filler) tetap ditolak. NIK di daftar/detail hanya
  tampil 4 digit terakhir; Admin melihat NIK lengkap di panel Admin &
  Komite. Field Shift sudah dihapus. Saran berstatus Revisi
  bisa dilengkapi lewat tombol revisi di detail tanpa membuat nomor
  registrasi baru. Nav disembunyikan di halaman ini (seperti Visitor:
  tamu/pengusul hanya melihat alurnya).
  Pemetaan kategori lama ke tema baru (saran lama tetap tampil):
  Safety/K3 -> Safety, Kualitas -> Quality, Efisiensi & Biaya -> Cost,
  Produktivitas -> Productivity, Lingkungan (5R) -> Environment,
  Tempat Kerja & Lainnya -> Moral, Lainnya -> Lainnya. Filter Tema di
  Daftar Saran dan dashboard Admin mencakup saran lama lewat pemetaan ini.
## Main page vs halaman staf

**Main page (`/`, untuk pengusul/karyawan umum) — yang tampil:**
banner campaign + logo IPP, hero "Ide Anda, Perbaikan Kita" + 5 langkah,
info cutoff tanggal 25 pukul 17.00, Formulir Saran Perbaikan lengkap,
Lacak Saran by Kode (masukkan kode registrasi untuk melihat status +
alur 4 langkah + rincian reward saran itu saja), tombol Masuk/Daftar di
header, dan tautan teks "Lihat Skema & Reward" di footer. **Nav staf
(`body > nav`) TIDAK tampil di main page sama sekali** — nav sudah
`hidden` di HTML sejak awal (bukan hanya disembunyikan JS setelah load,
supaya tidak berkedip) dan tidak ada `button.active` di tab pengusul.

**Yang TIDAK tampil di main page:** Daftar Saran lengkap, panel Admin &
Komite, tabel Skema & Reward lengkap, filter status/kategori, Export CSV,
Kelola Pengguna, dan Laporan — semua itu hanya di halaman staf:

- `/login` dan `/register` — halaman Masuk / Daftar Akun sebagai tab
  sendiri (bukan lagi kartu kecil terselip di main page): kartu terpusat
  maks. 480px dengan logo IPP, judul "Masuk" / "Daftar Akun", segmented
  control Masuk | Daftar Akun, field NIK + password (+ Nama/Departemen
  di register) dengan label di atas input, tombol submit full-width,
  pesan error dekat field, catatan peran (Pengusul daftar sendiri,
  Komite dibuat Admin, Administrator akses penuh), dan tautan kembali
  ke Main Page. Nav staf disembunyikan di kedua halaman ini, sama
  seperti main page. Setelah login, Admin/Komite langsung masuk
  dashboard, Pengusul tetap di main page.
- `/monitor` — Daftar Saran dengan judul halaman + badge role yang
  aktif (Publik / Pengusul / Komite / Administrator) dan hitungan
  "N saran". Filter dalam satu bar filter-card: Cari, Status, Tema,
  Departemen, Periode (YYYY-MM). Kartu saran: chip kode, badge status,
  badge tema, judul, nama • departemen • periode • tanggal, dan baris
  bawah berisi pil Implementasi Sudah/Belum, Reward Sudah/Belum, dan
  total reward. Klik kartu membuka detail dengan alur 4 langkah.
- `/skema` — Skema & Reward sebagai kartu-kartu visual: alur 4 langkah
  sebagai stepper horizontal (Submit → Keputusan Komite → Implementasi
  → Reward), 7 Tema Improvement sebagai kartu dengan contoh, Peran
  Komite sebagai kartu, tabel Reward Partisipasi flat Rp5.000 (skor
  2-6, Ditolak Rp0) dengan baris Rp5.000 disorot, tabel Reward Terbaik
  Bulanan/Tahunan dengan nominal **dinamis dari Pengaturan Reward**
  (diambil live dari `/api/scheme`), dan Cutoff Periode Bulanan. Tidak
  ada lagi skor komite 100, atau reward Diterima/Terbukti.
- `/admin` — **Dashboard Admin/Komite eksklusif** (wajib login role
  Komite/Admin; tanpa login hanya tampil gate login berupa kartu
  terpusat dengan logo IPP, deskripsi, dan tombol Masuk; pengusul biasa
  yang login dan membuka /admin melihat pesan yang menjelaskan bahwa
  halaman ini hanya untuk Komite dan Admin, bukan gate "login dulu"). **Admin/Komite
  tidak perlu mengetik `/admin` manual:** setelah login berhasil dari
  tombol Masuk di mana pun, otomatis diarahkan ke dashboard; bila sudah
  login lalu membuka `ss.ptipp.app` (root `/`), juga langsung masuk
  dashboard. Pengusul biasa (role User) tetap di main page `/` setelah
  login/daftar. Tombol **Dashboard Admin** (atau Dashboard Komite) di
  header hanya tampil bila sudah login sebagai staf — tamu yang belum
  login tidak melihatnya dan main page tetap bersih tanpa nav staf. Tampilannya jelas
  berbeda dari main page: sidebar navy gelap di kiri (logo IPP, badge
  role `ADMINISTRATOR` emas atau `KOMITE`, nama + username yang login,
  deskripsi peran di bawah nama — Admin: akses penuh, Komite:
  penilaian — menu Dashboard / Antrian Penilaian / Semua Saran /
  **Terbaik** (Admin) / Kelola Pengguna / Laporan / Import Data Lama /
  **Pengaturan Reward** (Admin), tombol Lihat Main Page dan Keluar), badge role
  yang sama juga tampil di header dashboard dan di panel penilaian.
  Konten utama berlatar abu-abu muda, **full width** (mengisi sisa lebar
  layar di samping sidebar). Isinya: header
  tanggal dan periode berjalan (cutoff
  tanggal 25 pukul 17.00), 7 kartu statistik yang dihitung otomatis
  (Total Saran, Menunggu Keputusan, Approve, Reject, Implementasi Sudah,
  Reward Sudah, Total Reward Terhitung — klik kartu untuk memfilter
  tabel), 3 kartu antrian kerja (Menunggu Keputusan Komite, Approved
  tapi Belum Diimplementasikan, Implementasi Sudah tapi Reward Belum,
  masing-masing dengan tombol Proses), Saran Terbaru, dan tabel Semua
  Saran (cari, filter status/kategori/departemen/periode; klik baris
  membuka panel penilaian sederhana: komentar komite, tombol Approve /
  Reject, dropdown Implementasi Sudah/Belum, dropdown Reward Sudah/Belum,
  tombol Simpan, hapus saran untuk Admin). Menu Kelola Pengguna dan
  Laporan hanya tampil untuk Admin — Komite tidak melihat menu tersebut
  (pembatasan juga ditegakkan di server: komite tidak boleh hapus saran,
  kelola pengguna, atau mengubah field di luar yang diizinkan). Sidebar bisa **di-collapse /
  expand** lewat tombol `‹` di atas sidebar (desktop/tablet): saat
  diciutkan sidebar menyempit jadi hanya ikon menu (±72px) dan konten
  utama melebar; preferensi collapse tersimpan di `localStorage` sehingga
  tetap setelah refresh. Di HP sidebar menjadi drawer: tombol "☰ Menu"
  di header dashboard membuka sidebar dari kiri dengan backdrop
  (toggle collapse tidak berlaku di sana).

## Desain & responsive (seluruh aplikasi) — redesain 100% compact (2026-12-10)

Densitas dinaikkan di semua halaman: padding kartu 12px, jarak section
10px, input/tombol tinggi 44px, baris tabel 40-44px, header tabel sticky
di dalam wadah scroll (maks. 560px). Dashboard informatif: 7 kartu
statistik yang bisa diklik (Total, Menunggu Keputusan, Approve, Reject,
Implementasi Sudah, Reward Sudah, Total Reward), 3 antrian kerja, tabel
Semua Saran dengan kolom Kode, Judul, Pengusul, Departemen, Status,
Implementasi, Reward, Total, dan **Aksi** (Lihat, Approve cepat, Reject
cepat) — lengkap dengan search, filter (Status/Tema/Departemen/Periode),
**sorting per kolom (klik header)**, dan **pagination 10 baris/halaman**.
Daftar Saran (/monitor) punya sorting (Terbaru/Terlama/Judul A–Z/Reward
terbesar) dan pagination 12 kartu/halaman. Kelola Pengguna jadi tabel
kaya fitur: cari, filter role, urutkan (Nama/Username/Role/Terbaru),
aksi Nonaktifkan/Aktifkan dan Reset Password per baris. Ada loading
state ("Memuat…") dan empty state yang rapi di daftar/tabel.
**Sidebar dashboard di HP jadi drawer**: tombol "☰ Menu" di header
dashboard membuka sidebar dari kiri dengan backdrop; di desktop/tablet
sidebar tetap sticky dan bisa di-collapse ke ikon (±72px, preferensi di
localStorage). Perbedaan per role: Administrator badge emas + semua menu;
Komite badge teal + menu terbatas (tanpa Kelola Pengguna, Import,
Laporan, Hapus); Pengusul badge abu + tombol header "Saran Saya" dan
filter "Hanya saran saya" di Daftar Saran. Isi hero main page dan
formulir 6 field tidak diubah.

Satu bahasa desain modern yang sama di semua halaman: palet navy/teal
IPP, header compact, kartu radius 16px dengan shadow halus, tombol
primary teal yang jelas, badge status kontras, tipografi rapi tanpa
ruang kosong berlebihan. **Layout full width:** konten mengisi lebar
layar penuh dengan padding samping 16px di HP, 24px di tablet, 32px di
desktop, dan 40px di monitor sangat lebar (≥1600px) — tidak ada lagi
kolom sempit terpusat (dulu maks 1120px, dashboard 1240px). Padding
kartu dan jarak antar-section dirapatkan. Field input: label di atas
input, tinggi konsisten 44-48px, field pendek berpasangan dalam 2 kolom
di tablet dan 3 kolom di desktop lebar (formulir baru 6 field, 1 kolom
di HP), textarea dengan tinggi yang pas, select sama tinggi dengan input
teks, tombol submit full-width di HP. Daftar saran tampil 2 kolom di
desktop (3 kolom di monitor sangat lebar) dan 1 kolom di HP/tablet;
kategori Skema tampil 2-3 kolom di layar lebar. Banner dibatasi
tingginya di HP supaya tidak memakan setengah layar. Tabel memakai
scroll horizontal yang rapi di HP; sidebar Admin menjadi drawer dari
kiri (tombol "☰ Menu") di bawah lebar 860px. **Header (topbar) sticky di semua halaman** (menempel di atas saat scroll, dengan efek glass/blur halus) dan **sidebar dashboard juga sticky** di bawah header + nav staf, sehingga menu tetap terlihat saat konten utama di-scroll; tinggi offset-nya dihitung JS dari tinggi header/nav sebenarnya supaya tidak ada konten yang tertutup. Sentuhan futuristik (tetap identitas IPP navy/teal + emas): tombol primary gradient teal dengan hover lift, kartu statistik dengan aksen gradient tipis di atas dan hover lift, badge role dengan glow halus, item menu aktif ber-gradient emas, transisi halus 150-200ms, focus ring jelas. Diuji di lebar 360px (HP), 768px (tablet), dan 1280px
(desktop): tidak ada horizontal scroll dan tidak ada teks terpotong.
Setelah perubahan full width, diuji lagi di 360px, 768px, 1280px, dan
1920px: konten mengisi lebar layar di semua mode tanpa horizontal scroll.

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
   Tambah juga `SESSION_SECRET` (secret acak panjang),
   `SUGGESTION_ADMIN_USER`, dan `SUGGESTION_ADMIN_PASSWORD` untuk akun
   Admin pertama — lihat bagian "Login berbasis role" di atas. Tanpa
   ketiganya, login Admin tidak bisa dibuat otomatis.
4. Deploy. Cek log: server berjalan dengan `(postgres)`. Cek
   `https://<nama-service>.onrender.com/healthz` — harus membalas
   `{"ok":true,"store":"postgres"}`.
5. Render Free tidur setelah tidak dipakai (cold start beberapa detik
   pada kunjungan pertama) — sama seperti Visitor.

### 3. Cloudflare DNS + custom domain

Subdomain yang dipakai sekarang: **`ss.ptipp.app`** (dulu diusulkan `saran.ptipp.app`)

1. Di Cloudflare (DNS `ptipp.app`), tambah CNAME `ss` → alamat
   Render service (`<nama-service>.onrender.com`), mode **DNS only**
   (proxy dimatikan, awan abu-abu) — sama seperti `visit.ptipp.app`.
2. Di Render → service → **Settings → Custom Domain** → tambah
   `ss.ptipp.app`, ikuti verifikasi DNS sampai statusnya verified.
3. Uji `https://ss.ptipp.app`, `/healthz`, dan kirim 1 saran uji
   (lalu hapus dari Admin bila tidak diperlukan).

### Tabel Postgres

Dibuat otomatis saat server pertama kali jalan
(`CREATE TABLE IF NOT EXISTS suggestions` di `server.js`). Production
mulai **kosong** — tidak ada data contoh yang di-seed.
