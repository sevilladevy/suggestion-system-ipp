# CHANGELOG — Suggestion System IPP

Riwayat perubahan penting. Tanggal dalam WIB (Asia/Jakarta).

## 2026-12-12 — Ringkasan jadi pusat grafik + Pil Tab; Antrian Review dipisah (`fresh36`)

- Atas pertanyaan mengapa Ringkasan dan Antrian Review sama persis:
  keduanya dulu memetakan ke `#dash-view-dashboard` yang sama.
  Sekarang **Antrian Review punya view sendiri** (`#dash-view-queue`)
  berisi 3 kartu antrian kerja; Ringkasan tidak lagi menampilkan
  antrian tersebut.
- **Ringkasan lebih informatif & full chart**:
  - grafik batang distribusi 7 tema improvement,
  - **donut chart alur saran** (conic-gradient) dengan 5 segmen
    (Menunggu, Disetujui, Implementasi, Reward, Belum Diterima)
    + legenda berwarna dan angka di tengah,
  - strip KPI & jadwal periode tetap di atas.
- **Pil Tab "Menunggu / Approved / Implementasi"** di kartu Sorotan
  Saran: tiap tab menyaring data dan menampilkan sampai 8 saran
  terbaru dengan status badge + tombol Proses yang membuka panel
  review. Tab aktif & jumlah per kelompok diperbarui langsung.
- Terverifikasi Playwright dengan data uji: donut `conic-gradient`
  7 saran, 5 legenda, 7 batang tema, 3 tab berfungsi (Menunggu 1,
  Approved 6, Implementasi 2); Antrian Review terbukti sebagai view
  terpisah dengan 3 kartu; regresi UI 24/24 PASS. Aset `fresh36`.

## 2026-12-12 — Sidebar penuh tinggi + sticky, PDF lengkap (`fresh35`)

- **Sidebar Command Center**: `.ops-shell` kini `align-items:stretch`;
  rail dibungkus `.ops-rail-slot` yang mengisi penuh tinggi kolom
  kiri, sementara panel `.ops-rail` tetap `position:sticky` setinggi
  viewport. Terverifikasi Playwright: bawah slot = bawah konten
  (1036px = 1036px, beda 0) dan rail tetap menempel setelah scroll.
  Di HP slot ditinggikan 0 agar tidak menyisakan ruang kosong saat
  rail menjadi drawer fixed.
- **Redundansi**: tombol "Main Page" duplikat di header atas admin
  dihapus (listener JS-nya ikut dibersihkan); tombol "Lihat Main
  Page" di kaki sidebar tetap satu-satunya jalur pulang.
- **PDF lebih lengkap**: `getLogoBuffer()` sekarang membaca
  `public/assets/logo-ipp.png` (fallback data-URI lama) — mengatasi
  logo yang hilang setelah header beralih ke berkas aset. Ditambah
  baris **Komentar Komite** (`committee_reason`, maks. 2 baris).
  Tanda tangan kini hanya 2 kolom: **Pengusul** dan **Komite** —
  Atasan Langsung dan Admin dihapus.
- Terverifikasi Playwright + PyMuPDF: PDF 1 halaman A4, 1 image
  (logo), teks memuat "Komentar Komite" dan isinya, tidak memuat
  "Atasan Langsung"/"Admin"; regresi Command Center 28/28 dan UI
  24/24 PASS; tanpa page error. Aset naik versi `fresh35`.

## 2026-12-11 — Field periode jadi dropdown list (`fresh34`)

- Atas permintaan, kelima field periode yang semula `<input>` kini
  `<select>`: filter Monitor (`#filter-period`), filter tabel Admin
  (`#dash-period`), pilih periode Pemenang (`#award-period`),
  filter Pemenang (`#award-filter-period`), dan Laporan
  (`#report-period`).
- Opsi dibangun otomatis dari data yang ada (saran, penghargaan)
  plus 12 bulan terakhir; opsi Bulanan ditampilkan dengan nama
  bulan Indonesia, opsi Tahunan berupa tahun, dan filter menyertakan
  "Semua periode". Pilihan lama dipertahankan saat daftar diisi
  ulang; `#award-period` otomatis beralih antara opsi bulanan/
  tahunan saat jenis diubah.
- Daftar pemenang kini mengambil semua awards sekali lalu difilter
  di klien, supaya opsi periode tidak menyusut mengikuti filter.
- Terverifikasi Playwright: kelima elemen `SELECT` dengan 12-14
  opsi,memilih periode di Monitor menghasilkan `2026-12`, admin &
  award dropdown terisi, tanpa page error; regresi UI 24/24 PASS.
  Aset naik versi `fresh34`.

## 2026-12-11 — Logo IPP asli di rail sidebar Command Center (`fresh33`)

- Atas permintaan: placeholder teks `IPP` berbentuk diamond di
  `#admin-dashboard > aside.ops-rail > div.ops-rail-head` diganti
  dengan gambar aset `/assets/logo-ipp.png` (logo resmi IPP yang
  sudah ada di project). Gaya `.ops-logo` disesuaikan untuk
  `object-fit:contain` dengan latar putih di atas rail gelap.
- Terverifikasi Playwright: elemen `<img>` ditemukan, termuat
  (`complete`, 468×534 natural) dan tampil 38×38px di rail;
  screenshot rail admin diperiksa. Aset naik versi `fresh33`.

## 2026-12-11 — Skor kelengkapan dibatalkan; Rp5.000 hanya untuk saran disetujui (`fresh32`)

- Atas permintaan: **penilaian berbasis Skor Kelengkapan dibatalkan**.
  `participationReward` di server kini hanya menerima `status` dan
  mengembalikan **Rp5.000 hanya bila status `Disetujui`/`Selesai`**;
  semua status lain (Diajukan/Verifikasi/Revisi/Belum Diterima)
  mendapat **Rp0**. Rumus client `computeRewards` disamakan persis.
- Skor tidak lagi ditampilkan di mana pun: panel review Komite/Admin
  (meta kini menampilkan status), tabel Rincian Reward di modal detail
  (baris pertama kini "Status Saran"), PDF (baris "Skor Kelengkapan"
  diganti "Status Saran"), ekspor CSV (kolom skor dihapus), dan
  halaman Skema (judul jadi "Reward Partisipasi — Saran Disetujui").
  `GET /api/scheme` kini mengembalikan tabel partisipasi berstatus,
  bukan tier skor, dan `completeness_items` dikosongkan.
- Kolom `completeness_score` di database **tetap ada** untuk data lama
  (tidak ada migrasi/reset), tetapi tidak dipakai untuk reward/penilaian
  dan tidak dikirim ke tampilan. Total reward dihitung ulang saat data
  dibaca (`viewSuggestion`), jadi data live tidak perlu diubah manual.
- Dokumentasi diselaraskan: `AGENTS.md`, `README.md`, `docs/SKILL.md`,
  `docs/SKILL-BACKEND.md`, `skills/backend-api/SKILL.md`.
- Verifikasi Playwright + API: Diajukan skor 6 → Rp0; Ditolak → Rp0;
  Disetujui → Rp5.000; Selesai (Admin) → Rp5.000; Komite tetap 403
  saat mencoba status Selesai; skema & CSV tanpa skor; halaman Skema,
  Admin, dan drawer review tanpa teks skor; PDF 200 (3.423 byte);
  regresi UI 24/24 & Command Center 28/28 PASS. Aset `fresh32`.

## 2026-12-11 — Halaman `/admin` dibangun ulang dari nol: Command Center (`fresh31`)

- Atas permintaan, seluruh markup dan logika halaman admin
  **ditulis ulang dari nol** memakai namespace gaya `.ops-*`
  (gaya lama `.dash-*` tidak dipakai lagi di sini sehingga tidak
  ada tumpukan override).
- **Shell baru**: sidebar sticky yang bisa di-collapse jadi ikon
  (preferensi tersimpan) dan berubah jadi drawer di HP; header
  atas sticky berisi breadcrumb, judul, periode, role badge,
  pencarian cepat kode saran, dan aksi Main Page/Keluar;
  `#mainnav` tidak lagi tampil di halaman ini (navigasi cukup
  satu sistem, sidebar).
- **Ruang Kerja**: Ringkasan (7 KPI + jadwal + distribusi tema +
  rasio status + 3 antrian, dalam grid padat tanpa ruang kosong),
  Antrian Review, Semua Saran (cari/filter/sortir/**baris
  dinamis 5/10/20/50**/pagination/Ekspor CSV), dan Akun Saya
  (ubah password).
- **Panel review kini drawer kanan** — perbandingan kondisi vs
  ide + foto, komentar, Approve/Reject, Implementasi, Reward,
  Simpan, Unduh PDF, Hapus (Admin). Bisa dibuka dari tombol
  Proses di tabel/antrian, pencarian kode cepat, atau ID;
  ditutup via tombol, backdrop, dan Esc.
- **Administrasi (Admin-only)**: Kelola Pengguna, Pemenang
  Terbaik, Laporan, Pengaturan Reward, Import CSV dengan
  konfirmasi destruktif. Komite tidak melihat/mengaksesnya —
  server tetap menegakkan 401/403.
- Verifikasi Playwright **28/28 PASS** (Komite & Admin × desktop
  & mobile-gelap): login per role, KPI, antrian, tabel dinamis,
  review+simpan, drawer Esc, collapse, semua modul admin,
  mobile drawer & overflow 0px, tanpa page error. Regresi
  halaman `/`, `/login`, `/register`, `/beranda` tetap lolos.
  Aset naik versi `fresh31`.

## 2026-12-11 — Area pasca-login dibangun ulang: Beranda Pengusul baru + dashboard staf modern (`fresh29`)

- **Role Pengusul** kini punya halaman khusus **Beranda Pengusul**
  (`/beranda`, sebelumnya tidak ada halaman pasca-login):
  shell sidebar sendiri (sticky + bisa collapse di desktop,
  drawer di HP), sapaan + periode berjalan, 5 kartu KPI milik
  sendiri, dan tabel **Saran Saya** kaya fitur — cari, filter
  status, **baris per halaman dinamis (5/10/20/50)**, pagination,
  urut terbaru dulu, tombol Detail per baris. Login sebagai
  pengusul (atau membuka `/` saat sudah login) langsung diarahkan
  ke sini; tombol header "Saran Saya" dan "Beranda" ikut ke sini.
- **Komite/Admin**: dashboard diperbarui dengan sidebar modern
  (gradien ink, menu pil emas aktif, scrollbar tipis); tabel
  Semua Saran mendapat pemilih **baris dinamis** yang sama.
  Sidebar di kedua shell bisa di-collapse menjadi ikon saja
  (tersimpan) dan menjadi drawer di HP.
- Server mendaftarkan rute `/beranda` sebagai jalur tab SPA
  (satu baris di daftar `TAB_PATHS` server) agar dapat dibuka
  langsung dari ponsel tanpa 404.
- Terverifikasi Playwright per role: user → redirect `/beranda`,
  KPI & tabel tampil, ubah baris 10→5 benar-benar 5 baris +
  pagination, collapse kedua sidebar berfungsi, komite → `/admin`
  dengan tabel dinamis, mobile overflow 0px, tanpa page error.
  Aset naik versi `fresh28`.

## 2026-12-11 — Auth desktop mengisi viewport: ruang kosong hilang (`fresh28`)

- Atas laporan "terlalu banyak space kosong" di desktop: kartu
  auth kini melebar mengikuti layar (`max-width 1320px`) dan
  setinggi viewport (`min-height: calc(100vh - 128px)` di
  ≥861px) — poster mengisi panel kiri penuh dan panel form
  terpusat vertikal, sisa ruang bawah hanya ±51px pada layar
  1920×1080 (sebelumnya kartu 1160px mengambang pendek di
  tengah lautan kosong).
- Eyebrow kecil di atas poster dihapus dari tampilan karena
  tertutup ikon-ikon poster di semua ukuran.
- Terverifikasi Playwright 1920×1080: kartu 1320×952px,
  overflow 0; login/register & tombol header dinamis tetap
  PASS. Aset naik versi `fresh29`.

## 2026-12-11 — Hapus chip peran & tautan kembali dari halaman auth (`fresh27`)

- Atas permintaan: tiga chip peran di bawah tombol kirim
  ("Pengusul daftar sendiri dengan NIK", "Komite menilai
  Approve / Reject", "Administrator akses penuh") dan tautan
  "← Kembali ke Main Page" **dihapus** dari halaman
  Login/Register. Panel form kini berakhir langsung di tombol
  Masuk/Daftar; navigasi pulang tetap lewat tombol header
  dinamis **Beranda**.
- Terverifikasi Playwright: halaman auth tanpa kedua elemen;
  login, tab register, dan tombol header dinamis tetap bekerja.
  Aset naik versi `fresh27`.

## 2026-12-11 — Halaman Login/Register diubah 100%: split-screen poster penuh (`fresh26`)

- Atas permintaan perubahan total (bukan variasi kartu strip
  sebelumnya): layout auth kini **split-screen** — poster IPP
  mengisi panel kiri setinggi kartu (600px, wajah & judul poster
  utuh terlihat) dengan headline sambutan di dasarnya; panel
  kanan berlatar permukaan berisi logo, judul, segmented,
  formulir, chip peran, dan tautan kembali.
- Di ≤860px panel poster menjadi banner atas 240px dan formulir
  mengalir di bawahnya satu kolom (terverifikasi mobile gelap
  overflow 0px, teks headline tetap terbaca di atas poster).
- Perilaku tidak berubah: tab Masuk/Daftar, validasi, dan tombol
  header dinamis Beranda ↔ Masuk/Daftar tetap berfungsi —
  terverifikasi Playwright (login, register terlihat, klik
  Beranda, status login). Aset naik versi `fresh26`.

## 2026-12-11 — Poster IPP menjadi hero halaman Login/Register (`fresh25`)

- Atas permintaan: poster "IPP Suggestion System Poster"
  (1254×1254) dari Downloads dimasukkan ke project sebagai
  `public/assets/ipp-suggestion-poster.png` (2,23MB) plus versi
  terkompresnya — **WebP 1200px/245KB** (utama) dan JPG 356KB
  (fallback) — dan dipakai sebagai hero strip kartu auth
  menggantikan banner lebar sebelumnya.
- Strip banner auth ditinggikan (200→300px desktop, 190px mobile;
  fokus gambar 30% ke atas agar wajah & judul poster terbaca),
  headline overlay menjadi "Selamat Datang — Your Idea, Our
  Improvement.", dan eyebrow disembunyikan di layar kecil agar
  tidak tertutup wajah pada poster.
- Terverifikasi Playwright: desktop terang & mobile gelap
  menampilkan poster dengan teks terbaca, register berfungsi,
  tombol header dinamis tetap benar, tanpa page error. Aset
  naik versi `fresh25`.

## 2026-12-11 — Halaman login/register dibangun ulang dari nol: kartu melayang + strip banner (`fresh24`)

- Atas ketidaksukaan terhadap desain auth sebelumnya
  (split-hero vertikal), halaman Masuk/Daftar **ditulis ulang
  dari nol** dengan konsep berbeda: satu kartu melayang
  `.auth2-card` dengan **strip banner IPP di bagian atas**
  (WebP + fallback JPG, overlay gradien, headline
  "Your Idea, Our Improvement."), logo IPP dan judul di badan
  kartu, segmented Masuk/Daftar, formulir register dua kolom,
  chip peran pengguna, dan tautan kembali.
- Tombol primer dibuat menonjol: **emas penuh** "Masuk →" /
  "Daftar Sekarang →" setinggi 52px dengan bayangan kuning.
- Perilaku tidak berubah (ID form/auth sama): tab register,
  validasi, dan tombol header dinamis Beranda/Masuk-Daftar
  tetap bekerja — terverifikasi Playwright (desktop terang,
  mobile gelap: overflow 0px, tanpa page error; screenshot
  ketiga bentuk diperiksa manual). Aset naik versi `fresh24`.

## 2026-12-11 — Halaman login/register didesain ulang fresh + hero; tombol header dinamis (`fresh23`)

- Halaman auth dibangun ulang mengikuti bahasa desain beranda:
  layout **split hero** — panel banner IPP (WebP + fallback JPG,
  overlay navy, headline "Your Idea, Our Improvement.", daftar
  peran) di samping kartu form dengan logo IPP asli; form
  register kini grid dua kolom (satu kolom di HP).
- Responsif: ≤860px hero menjadi banner atas kompak (poin peran
  disembunyikan), ≤560px form satu kolom. Terverifikasi
  Playwright desktop terang, mobile gelap (overflow 0px), dan
  screenshot diperiksa — teks di atas banner terbaca di kedua tema.
- **Tombol header dinamis** (`#btn-auth-entry`): berlabel
  **"Masuk / Daftar"** untuk tamu di halaman non-auth, dan
  **"Beranda"** (klik → `/`) saat sudah login atau sedang berada
  di halaman login/register — diperbarui pada setiap pindah tab
  dan perubahan sesi. Aset naik versi `fresh23`.

## 2026-12-11 — Header sticky & proper di semua perangkat/mode (`fresh22`)

- Akar masalah sticky tidak bekerja: `overflow-x:hidden` pada
  `html,body` memblokir `position:sticky` di Chrome — header
  ikut ter-scroll pergi. Diganti `overflow-x:clip` (dengan
  fallback `hidden`) via `@supports`, yang mempertahankan
  sticky sekaligus mencegah overflow horizontal.
- Header kini **satu baris konsisten 57px** di desktop, tablet,
  dan HP pada kedua tema: `flex-wrap:nowrap`, brand dengan
  ellipsis, subjudul brand disembunyikan di HP, tombol header
  `white-space:nowrap` (teks "Masuk / Daftar" tidak lagi
  membungkus dua baris dan menaikkan tinggi header).
- Bayangan header menguat saat halaman di-scroll (kelas
  `.scrolled` via listener scroll pasif); offset sticky
  dihitung ulang saat resize, load, dan fonts siap.
- Terverifikasi Playwright khusus header: 6 konteks
  (1440/768/390px × terang/gelap) — tinggi 57px semua,
  posisi menempel di `top=0` setelah scroll 900px, overflow
  0px; regresi penuh tetap **24/24 PASS**. Aset `fresh22`.

## 2026-12-11 — Skill profesional diimpor dari GitHub + audit proaktif (`fresh16`)

- Jawaban atas keluhan "design harus diminta berulang kali":
  pendekatan sebelumnya reaktif per masukan. Kini standar
  profesional diimpor dan **wajib dipakai proaktif** pada setiap
  perubahan UI (terkunci di `AGENTS.md`):
  - `skills/frontend-design/` — dari `anthropics/skills` (resmi):
    arah desain visual, tipografi, anti-template generik.
  - `skills/ui-ux-audit/` — dari `brumley-agents/claude-ui-ux-audit-skill`:
    audit Playwright 3 viewport + axe WCAG + Lighthouse,
    punch-list P0/P1.
  - `skills/webapp-testing/` — dari `anthropics/skills`:
    toolkit uji Playwright (screenshot, log, verifikasi fungsi).
  - `skills/backend-api/` — adaptasi lokal dari kontrak backend
    project ini (kandidat eksternal khusus Supabase/Go/.NET tidak
    cocok dengan stack Node + Postgres). Indeks: `skills/README.md`.
  - Semua berkas impor divetting (frontmatter dibaca; tidak ada
    perintah destruktif/kredensial — hanya cek curl localhost).
- Perbaikan proaktif dari audit yang sama: KPI hero kini
  menempel di dasar kolom teks sejajar kartu banner
  (`margin-top:auto`). Regresi Playwright tetap PASS; aset `fresh16`.

## 2026-12-11 — Perbaiki mobile: kolom tunggal penuh, font input 16px (`fresh20`)

- Laporan pengguna: di smartphone formulir terjepit dua kartu
  kiri-kanan dan tidak nyaman diisi. Terukur via Playwright
  (390px): `.fresh-main` ternyata masih **2 kolom (260px + 96px)**
  — aturan kolom `clamp(260px,24vw,340px)` dari `fresh8` berada
  di luar media query dan menimpa aturan 1 kolom mobile, sehingga
  rail hanya 96px dan formulir 260px; font input juga 13px
  (memicu zoom otomatis iOS saat fokus).
- Perbaikan: aturan kolom proporsional dipindah ke dalam
  `@media (min-width:1025px)`; ≤768px ditegaskan satu kolom,
  **font input 16px** (anti-zoom), target sentuh tombol 48px.
- Terverifikasi Playwright ulang: HP 390px kini satu kolom
  370px penuh — formulir tampil pertama selebar layar, rail
  (langkah, jadwal, pelacakan) mengalir di bawahnya; tablet
  768px sama (736px). Regresi penuh tetap **24/24 PASS**.
  Aset naik versi `fresh20`.

## 2026-12-10 — Redesign modal lacak: modern, eye-catching, compact (`fresh19`)

- Atas permintaan, mengikuti skill `frontend-design` yang
  terimpor: modal hasil pelacakan didesain ulang — lebar
  680px, radius 20px, aksen atas emas 6px, bayangan dalam,
  padding dalam kompak.
- Timeline 4 langkah kini **horizontal** di desktop (garis
  penghubung + penanda nomor, langkah selesai teal, langkah
  aktif emas) dan menjadi grid 2 kolom di layar kecil.
- Detail usulan tampil sebagai **ubin-ubin ringkas** dua kolom
  berlatarkan permukaan dengan label kecil; tombol Tutup
  berbentuk pil emas. Satu cacat dari screenshot pertama
  (judul saran ikut ter-uppercase oleh gaya heading modal)
  diperbaiki sebelum rilis.
- Terverifikasi Playwright: modal tampil benar (timeline 4
  langkah mendatar, detail 8 ubin, tanpa skor/rincian reward),
  Esc menutup, tanpa page error. Aset naik versi `fresh19`.

## 2026-12-10 — Ganti baris NIK (****) menjadi Nama Pengusul di detail publik (`fresh18`)

- Atas permintaan: baris detail "NIK — ****" pada modal hasil
  pelacakan diganti menjadi **"Nama Pengusul"** berisi nama
  pengusul; perubahan yang sama diterapkan pada modal detail
  Monitor agar konsisten. Header panel review staf tidak berubah
  (Komite/Admin tetap melihat NIK termask di konteks penilaian).
- Aset naik versi `fresh18`. Terverifikasi Playwright: modal
  pelacakan menampilkan "Nama Pengusul — Penguji Modal Lacak"
  tanpa label/bintang NIK; regresi pelacakan tetap PASS.

## 2026-12-10 — Hasil pelacakan sebagai modal dialog detail, tanpa skor & rincian reward (`fresh17`)

- Atas permintaan: hasil **Kartu Pelacakan SS** kini tampil
  sebagai **modal dialog** (`#track-modal` + backdrop, tombol
  Tutup ×, tombol Tutup di kaki modal, klik backdrop, dan Esc)
  berisi informasi detail — judul & meta, badge, timeline 4
  langkah, dan Detail Usulan (NIK termask, tema, kondisi, ide,
  keuntungan, foto, komentar Komite, implementasi).
- **Dihapus dari hasil pelacakan**: baris kv "Reward" dan seluruh
  tabel **Rincian Reward** (Skor Kelengkapan, Keputusan Komite,
  Implementasi, Reward, Total) — pengusul kini tidak melihat
  skor/reward sebelum keputusan, sesuai aturan penyembunyian
  skor. Kartu input di rail tetap seperti sebelumnya.
- Selama pengerjaan ditemukan & diperbaiki kerusakan struktur
  DOM warisan dari penyambungan sebelumnya (satu `</div>`
  berlebih menutup `.fresh-main` lebih awal sehingga
  `#form-card` menjadi anak ke-3 `#tab-submit` dan ikut
  tersembunyi oleh aturan log; modal sempat terdampar di dalam
  dashboard admin yang tersembunyi). `index.html` dipulihkan
  dari commit struktur-terakhir-benar (`fresh16`) lalu
  perubahan modal diterapkan bersih di atasnya.
- Verifikasi Playwright: modal terlihat dengan timeline 4 +
  detail 8 item, tanpa kata Skor/Rincian Reward/baris Reward;
  Esc menutup; regresi penuh **24/24 PASS** (skrip uji
  diperbarui ke kartu pelacakan). Aset naik versi `fresh17`.

## 2026-12-11 — Header didesain ulang ringkas: hapus chip program, chip cutoff & badge role atas (`fresh21`)

- Atas permintaan: dari `<header class="topbar">` dihapus
  `span.program-chip` ("Kaizen • Continuous Improvement"),
  `span.cutoff-chip#top-cutoff-chip`, dan
  `span#top-role-badge`. Kode JS pengisinya ikut dibersihkan
  (`updateCutoffChip` + blok badge role di `updateAuthUI`).
- Header kini satu baris bersih: logo + brand di kiri;
  notifikasi antrian (staf), ikon tema, status login, dan
  tombol **Masuk / Daftar** di kanan. Info cutoff tetap
  tersedia di kartu Jadwal Periode & dashboard.
- Terverifikasi: cross-check ID 197 referensi terpenuhi,
  Playwright regresi **24/24 PASS**, screenshot header
  satu baris tanpa ketiga elemen. Aset naik versi `fresh21`.

## 2026-12-10 — Semua field input berwarna putih (`fresh15`)

- Atas permintaan: latar semua `input`/`textarea`/`select`
  kini **putih** (`#fff`) di tema terang; di tema gelap field
  juga putih dengan teks gelap (`#16222f`) agar tetap terbaca
  kontras — termasuk keadaan fokus. Tombol pilih berkas
  dibedakan dengan latar permukaan agar tetap terlihat di
  atas field putih.
- Terverifikasi screenshot Playwright terang & gelap: seluruh
  field formulir, kode lacak, dan pencarian tampil putih
  dengan teks terbaca jelas di kedua tema. Aset `fresh15`.

## 2026-12-10 — Baris Nama/Departemen dibungkus fieldset juga (`fresh14`)

- Atas pertanyaan inkonsistensi (`#suggest-form > div` tidak
  berkartu seperti grup lain): baris Nama + Departemen (termasuk
  field "Departemen Lainnya" yang muncul kondisional) kini
  dibungkus `<fieldset class="fresh-group">` sendiri dengan
  legend pil kuning **"Profil Pengusul"** — seragam dengan
  "01 Kategori & Kondisi" dan "02 Usulan Anda". Formulir kini
  tiga grup berkartu yang konsisten; ID & nama field tidak
  berubah sehingga seluruh perilaku form tetap.
- Terverifikasi screenshot Playwright: tiga grup fieldset
  berlegend pil kuning tampil seragam; penjajaran bawah kartu
  pembungkus rail vs `#form-card` tetap PASS. Aset `fresh14`.

## 2026-12-10 — Hapus KPI "reward dicairkan" dari hero (`fresh13`)

- Atas permintaan: angka reward dicairkan (Rp) di strip KPI hero
  halaman `/` dihapus — hero kini hanya menampilkan total saran
  masuk dan yang sudah diimplementasikan. Perhitungan JS yang
  mengisi KPI tersebut ikut dibersihkan; rincian reward per saran
  tetap ada di kartu pelacakan, detail, dan dashboard staf.
- Aset naik versi `fresh13`; screenshot Playwright memastikan
  hero tampil dengan dua KPI saja.

## 2026-12-10 — Label `<legend>` dibungkus bentuk pil border kuning (`fresh12`)

- Atas permintaan: `<legend>` grup formulir ("01 Kategori &
  Kondisi", "02 Usulan Anda") kini berbentuk **pil kuning**:
  latar emas `--amber`, border 2px kuning tua `#d9a400`,
  `border-radius:999px`, padding 4px 14px, bayangan lembut,
  teks navy kontras di kedua tema (nomor di mode gelap ikut
  navy agar terbaca di atas emas).
- Terukur via Playwright: latar legend `rgb(242,183,5)`
  (emas) dengan padding 4px 14px; screenshot formulir
  menunjukkan kedua label pil kuning duduk rapi di garis
  border fieldset sebagai penanda grup.
- Aset naik versi `fresh12`.

## 2026-12-10 — Perbaiki label fieldset "01/02" yang tertembus garis border (`fresh11`)

- Penyebab (terukur via Playwright): `<legend>` pada grup
  formulir segaris persis dengan border atas `<fieldset>`
  (top legenda = top fieldset, 730px) tetapi latarnya
  **transparan** `rgba(0,0,0,0)`, sehingga garis border 1px
  berjalan menembus teks "01 Kategori & Kondisi" dan
  "02 Usulan Anda" — terlihat seperti tumpang tindih.
- Perbaikan: legend diberi latar sama dengan fieldset
  (`var(--surface)`, mengikuti tema) + `margin-left:6px`,
  sehingga garis border putus rapi di belakang teks (label
  melayang standar). Terverifikasi: latar legend kini
  `rgb(242,245,249)` identik dengan fieldset, dan screenshot
  formulir menunjukkan label duduk bersih di garis border.
- Aset naik versi `fresh11`.

## 2026-12-10 — Tiga kartu rail dibungkus satu kartu; bawahnya sejajar `#form-card` (`fresh10`)

- Ketiga kartu di dalam `aside.fresh-rail` (Cara Kerja, Jadwal
  Periode, Pelacakan Saran) kini berada di dalam **satu kartu
  pembungkus** `.fresh-rail-wrap` yang mengisi penuh tinggi aside
  (`flex:1`); kartu pelacakan sebagai anak terakhir ikut mengisi
  (`flex:1`) sampai dasar kartu pembungkus.
- Terverifikasi Playwright (viewport 1440px): bawah kartu
  pembungkus **sejajar persis dengan bawah `#form-card`**
  (keduanya 1459px dari atas dokumen, beda 0px) dan screenshot
  menunjukkan satu panel kiri utuh di samping formulir.
- Aset naik versi `fresh10`.

## 2026-12-10 — Aside & kartu sukses sejajar: timpa aturan grid warisan + stretch (`fresh9`)

- Penyebab tidak sejajarnya `#tab-submit > div.fresh-main > aside`
  dan `#success-card` (ditemukan dengan pengukuran bounding-box
  Playwright): aturan layout lama `#tab-submit #success-card
  { grid-column: 1/-1 }` masih berlaku dari CSS rebuild8, sehingga
  kartu sukses selalu membentang satu baris penuh **di bawah**
  aside (lebar 1408px, beda baris) — bukan di kolom formulir.
  Ditambah `.fresh-main` memakai `align-items:start`, item hanya
  setinggi isinya: aside (3 kartu) jauh lebih tinggi dari kartu
  sukses yang pendek, jadi bawahnya tidak akan bertemu.
- Perbaikan: `#tab-submit #success-card{grid-column:2}`
  (mengalahkan aturan warisan) + `.fresh-main{align-items:stretch}`
  dan kartu formulir/sukses `height:100%`, margin sukses
  dinetralkan. Terverifikasi Playwright sesudah submit UI:
  aside & kartu sukses **atas dan bawah sejajar persis**
  (915px keduanya, beda 0px), kartu sukses kembali di kolom
  formulir (lebar 1054px di viewport 1440px).
- Aset naik versi `fresh9`.

## 2026-12-10 — Rail tanpa sticky/scroll internal; kolom proporsional terhadap layar (`fresh8`)

- Penjelasan & perbaikan atas pertanyaan layout rail:
  `.fresh-main` semula memakai kolom tetap `280px`, sehingga
  aside & kartunya hanya selebar 280px (komponen di dalamnya
  sebenarnya sudah stretch 100% dari kolom flex-nya); dan scroll
  internal ditambahkan karena rail dibuat `sticky` padahal
  tingginya melebihi viewport setelah kartu pelacakan masuk —
  sticky setinggi itu membuat bagian bawahnya tak terjangkau.
- Kini: kolom rail proporsional `clamp(260px, 24vw, 340px)`
  (melebar mengikuti layar, maks 340px), `position:static`
  pada rail (sticky dihapus), `max-height`/`overflow` dinetralkan
  (`none`/`visible` di ≥1025px), dan tiap kartu rail ditegaskan
  `width:100%`. Halaman yang meng-scroll adalah jendela browser
  seperti biasa — tidak ada lagi scroll di dalam scroll.
- Verifikasi Playwright: pelacakan via kartu tetap lengkap
  (timeline 4 + detail 9 + reward 5 baris, tanpa page error)
  dan screenshot menunjukkan rail mengalir penuh mengikuti
  halaman. Aset naik versi `fresh8`.

## 2026-12-10 — Card Pelacakan SS pindah ke dalam rail kiri `#tab-submit > div.fresh-main > aside` (`fresh7`)

- `#track-card` dipindahkan dari blok terpisah di bawah halaman
  menjadi kartu ketiga di dalam `aside.fresh-rail` (sesudah Cara
  Kerja & Jadwal Periode), di kolom yang sama dengan formulir —
  pelacakan kini satu kolom dengan konteksnya, bukan kartu
  full-width di bawah log.
- Rail kini bisa di-scroll sendiri di desktop
  (`max-height` viewport + `overflow-y:auto`, hanya ≥1025px)
  karena hasil lacak yang panjang akan memanjangkan rail;
  hasil lacak tidak lagi menggeser halaman (`scrollIntoView`
  dihapus — kolom kode tetap terlihat saat hasil tampil).
- Referensi JS mati dibersihkan (handler pencarian header,
  listener backdrop/tombol × modal lama). Aturan
  `#tab-submit > div:nth-child(3)` tetap menunjuk kartu log
  yang tersembunyi karena kartu pelacakan kini bukan anak
  langsung `#tab-submit`. Aset naik versi `fresh7`.
- Verifikasi Playwright: kartu di dalam aside terlihat, header
  tetap tanpa pencarian, div ke-3 tetap `display:none`, lacak
  kode uji menampilkan timeline 4 + detail 9 item + reward 5
  baris tanpa page error; cross-check ID 199 referensi terpenuhi.

## 2026-12-10 — Snapshot semua halaman: toggle 2 tema, kontras 0 temuan, layout compact (`fresh6`)

- **Snapshot Playwright lengkap**: 4 rute publik + admin, desktop
  1440px & mobile 390px, tema terang & gelap (20 screenshot di
  folder temp sesi uji). Overflow horizontal **0px** di semua
  konteks.
- **Toggle tema kini 2 pilihan saja**: siklus **Gelap ↔ Terang**
  (ikon ☾/☀, tooltip nama mode). Boot inline menyelesaikan
  pilihan tersimpan, atau preferensi sistem bila belum pernah
  memilih — mode "Otomatis" dihapus dari UI dan logika.
- **Audit kontras otomatis** (rasio WCAG, latar dikompositkan
  berlapis): temuan nyata diperbaiki — label rail & nomor legend
  formuler di mode gelap (teal → terang `#7dd3d8`), warna legend
  & tombol nav staf yang tadinya navy-di-atas-navy (→ token teks),
  badge KOMITE digelapkan (`teal-dark`). Hasil akhir: **0 temuan
  di bawah ambang di 8 konteks (~660 sampel teks)**.
- **Compact**: kartu Cutoff di Skema kini membentang penuh
  (tidak menyisakan kotak kosong kanan-bawah); padding auth/gate
  dan hero dirapatkan; placeholder memakai token muted yang
  kontras di kedua tema.
- Script boot tema di `<head>` dan seluruh halaman (header,
  kartu, tabel, sidebar, modal) patuh pada `data-theme` yang sama.

## 2026-12-10 — Hapus lacak di header; Card Pelacakan SS lengkap di halaman (`fresh5`)

- Form pencarian kode di header (`#global-search`) **dihapus** —
  header kini hanya brand, chip Kaizen/cutoff, notifikasi staf,
  badge role, ikon tema, dan tombol Masuk/Daftar. Handler JS yang
  bergantung padanya sudah tidak aktif (guard null tetap aman).
- Di halaman `/` kini ada **Card Pelacakan SS** yang selalu
  terlihat di bawah formulir (aksen atas emas, label "Pelacakan
  Saran"): input kode + tombol **⌕ Lacak**, dan hasil lengkapnya
  memuat judul & meta, badge status/tema, **timeline 4 langkah**,
  **Detail Usulan** (NIK termask, tema, kondisi, ide, keuntungan,
  foto bukti, komentar Komite, implementasi, reward), **Rincian
  Reward**, serta tombol Tutup / Lengkapi-Revisi / Unduh PDF bila
  berhak. Hasil otomatis ter-scroll ke tampilan.
- Modal lacak lama diubah fungsinya: kartu bukan lagi modal
  (tanpa backdrop/input tersembunyi); tombol "Lacak Saran Ini" di
  kartu sukses kini mengisi kartu pelacakan langsung. Teks petunjuk
  rail jadwal & kartu sukses diperbarui menunjuk kartu ini.
  Posisi kartu sengaja setelah kartu log (yang disembunyikan),
  sehingga aturan `#tab-submit > div:nth-child(3)` tetap menunjuk
  kartu log, bukan kartu pelacakan.
- Verifikasi Playwright khusus: header tanpa `#global-search`,
  kartu terlihat, div ke-3 tetap `display:none`; buat saran uji
  `SS-IPP-202612-001` → lacak via kartu → hasil tampil dengan
  timeline 4, detail 9 item, reward 5 baris; tanpa page error.
  Aset naik versi `fresh5`.

## 2026-12-10 — Sembunyikan log di halaman utama + tombol langsung ke daftar (`fresh4`)

- `#tab-submit > div:nth-child(3)` (kartu "Log Pengajuan
  Terakhir" di halaman `/`) **disembunyikan** via CSS
  `display:none` — elemen tetap di DOM dan JS log tetap aman,
  hanya tidak tampil. Halaman `/` kini selesai di formulir.
- Tombol emas **"Lihat Daftar Sumbang Saran"** ditambahkan di
  hero (di bawah paragraf) yang langsung membuka halaman daftar
  lengkap (`/monitor`) lewat mekanisme `data-goto` yang sudah ada.
- Aset naik versi `fresh4`. Verifikasi Playwright khusus:
  elemen ke-3 terkonfirmasi kartu log dengan computed
  `display:none`, tombol terlihat, dan klik tombol mendarat di
  `/monitor` dengan tab daftar aktif; regresi penuh tetap PASS.

## 2026-12-10 — Header ringkas: toggle tema ikon saja + satu tombol Masuk/Daftar (`fresh3`)

- Toggle tema kini **ikon saja** (◐ Otomatis / ☾ Gelap / ☀ Terang;
  nama mode hanya di tooltip `title`). Label teks dihapus;
  `applyThemeMode` tidak lagi bergantung pada elemen label.
- Tombol **Masuk** dan **Daftar** digabung menjadi satu tombol
  `#btn-auth-entry` ("Masuk / Daftar") yang membuka halaman auth
  dalam mode Masuk (tab Daftar tetap ada di dalamnya). Referensi
  lama `#btn-login`/`#btn-register` dibersihkan dari JS.
- Listener mati untuk tombol hero "Lacak Kode Saya" (sudah dihapus
  di `fresh2`) dibersihkan. Aset naik versi `fresh3`.
- Verifikasi Playwright: regresi tetap **24/24 PASS**; siklus tema
  (Otomatis→Gelap→Terang, persistensi reload) tetap PASS;
  screenshot header diperiksa (satu tombol Masuk/Daftar + ikon
  tema di kanan atas); cross-check ID 201 referensi terpenuhi.

## 2026-12-10 — Hero fresh tanpa tombol CTA (`fresh2`)

- Atas permintaan: tiga tombol hero ("Mulai Ajukan Saran",
  "Lihat Semua Saran", "Lacak Kode Saya") **dihapus** — hero kini
  hanya judul besar, paragraf singkat, strip KPI publik, dan kartu
  banner IPP. Formulir langsung di bawahnya menjadi satu-satunya
  ajakan bertindak; pelacakan tetap lewat pencarian header.
- Aset naik versi `fresh2`. Verifikasi Playwright ulang tetap
  **24/24 PASS**; screenshot desktop diperiksa (hero bersih tanpa
  tombol, KPI tetap terisi dari API).

## 2026-12-10 — Halaman `/` dibangun ulang dari nol dengan UI fresh (`fresh1`)

- Mengoreksi pendekatan sebelumnya (memulihkan UI lama + hero):
  markup halaman `/` kini **ditulis ulang dari nol** dengan
  komposisi editorial baru, bukan memakai kembali struktur lama:
  - **Hero split**: kolom teks besar ("Ide Anda, Perbaikan
    *Kita*." dengan aksen emas) + CTA + KPI publik di kiri;
    banner IPP asli (WebP `<picture>` + fallback JPG) sebagai
    kartu media di kanan dengan caption — bukan background.
  - **Formulir bertahap**: grup berfieldset bernomor
    ("01 Kategori & Kondisi", "02 Usulan Anda"), baris Nama +
    Departemen di atasnya, tombol Kirim emas full-width.
  - **Rail kiri lengket** (desktop): *Cara Kerja 4 Langkah*
    bernomor 01-04 dan *Jadwal Periode* ringkas.
  - Tabel Log Pengajuan tidak berubah fungsi (baris dinamis,
    pagination, terbaru dulu, klik → modal detail).
- ID & nama field formulir dipertahankan persis (kontrak
  `app.js`), sehingga seluruh perilaku (kompresi foto, revisi,
  sukses, modal lacak) tidak berubah. Aset naik versi `fresh1`.
- Satu cacat layout dari screenshot pertama (grid CSS lama
  `#form-card form` membuat fieldset miring bertumpuk) diperbaiki
  dengan override ber-ID sebelum rilis.
- Verifikasi Playwright: **24/24 PASS** desktop + mobile;
  screenshot desktop/mobile diperiksa manual (hero, form
  bertahap, rail, dan log terbaca bersih); data uji dibersihkan.

## 2026-12-10 — Halaman `/` dibangun: hero banner IPP + KPI publik + logo berkas (`rebuild9`)

- Fondasi frontend terakhir (rebuild8 + toggle tema, commit
  `c216126`) dipulihkan ke `public/`, lalu halaman `/` dibangun
  sesuai `docs/REKOMENDASI-UI-UX-HOME.md`:
  - **Hero banner**: `ipp-suggestion-banner.webp` (232KB, `<source>`
    WebP) dengan fallback `.jpg` (350KB) sebagai latar `cover`,
    overlay gradien navy→teal (lebih pekat di mobile), eyebrow
    Kaizen, H1 "Ide Anda, Perbaikan Kita", CTA Ajukan Saran /
    Lihat & Lacak / Lacak dengan kode, dan **strip KPI publik
    dinamis** (total saran, sudah diimplementasikan, reward
    dicairkan — dihitung dari `GET /api/suggestions` saat tabel
    log dimuat).
  - Logo header kini berkas asli `/assets/logo-ipp.png`
    (bukan data-URI tertanam; HTML menyusut 154→39 ribu karakter);
    set favicon terhubung di `<head>`. Aset naik versi `rebuild9`.
  - Di bawah hero tetap: grid formulir + panel langkah/jadwal,
    tabel Log Pengajuan (baris dinamis, pagination, terbaru dulu).
- Backend & halaman lain tidak diubah (dipulihkan apa adanya dari
  rebuild8); aturan produk tetap (tanpa nav staf di `/`, skor
  tidak tampil ke pengusul, satu pintu lacak via header).
- Verifikasi Playwright: **24/24 PASS** (desktop + mobile) —
  screenshot desktop menunjukkan hero terbaca jelas di atas
  banner; mobile memakai overlay lebih pekat setelah temuan
  screenshot pertama. Data uji lokal dibersihkan.

## 2026-12-10 — Semua halaman dikosongkan (blank) — tahap awal build ulang berikutnya

- Atas permintaan eksplisit: `public/index.html` ditulis ulang
  menjadi halaman kosong minimal (hanya doctype/head/title, body
  kosong, tanpa referensi aset) dan `public/app.js` +
  `public/styles.css` dikosongkan (0 byte). **Seluruh halaman UI
  (`/`, `/monitor`, `/skema`, `/login`, `/register`, `/admin`)
  kini tampil blank.**
- Backend (`server.js`), seluruh API, dan **data live tidak diubah**
  — terverifikasi lokal: `/healthz` tetap `{"ok":true,...}`,
  `GET /api/scheme` tetap merespons, keenam rute UI mengembalikan
  halaman kosong yang sama (227 byte).
- Frontend `rebuild8` tetap utuh di commit sebelumnya
  (`c216126`) dan dapat dipulihkan kapan saja dari riwayat git
  (`git checkout <commit> -- public/` atau revert commit ini).

## 2026-12-10 — Toggle tema di header: Otomatis → Gelap → Terang (`rebuild8`)

- Tombol tema baru di header (`#theme-toggle`, ikon ◐/☾/☀ + label):
  klik berputar **Otomatis → Gelap → Terang → Otomatis**. Mode
  Otomatis mengikuti `prefers-color-scheme` sistem dan berubah
  langsung saat sistem berganti; pilihan manual disimpan di
  `localStorage` (`ippTheme`) dan berlaku lagi saat halaman dibuka.
- Script boot inline di `<head>` menerapkan tema tersimpan sebelum
  render pertama (tanpa kedipan). CSS dark kini memakai
  `:root[data-theme="dark"]` (token + komponen) menggantikan blok
  `@media (prefers-color-scheme)` lama yang dihapus — pilihan
  "Terang" manual tidak lagi kalah oleh media query sistem gelap.
- Verifikasi Playwright: siklus penuh teruji — awal Otomatis/terang
  (sistem terang) → klik: Gelap tersimpan (body `rgb(13,24,38)`) →
  klik: Terang → reload: persistensi Terbukti → klik: kembali
  Otomatis; regresi UI tetap **24/24 PASS**.

## 2026-12-10 — Semua rekomendasi audit diimplementasikan: header rapi, mode gelap, fokus modal, print (`rebuild7`)

- **Header**: `authbar` kini `margin-left:auto` (grup Masuk/Daftar
  selalu rata kanan saat membungkus — tidak lagi tercecer di baris
  bawah kiri); chip program disembunyikan ≤1280px dan status auth
  ≤1080px; brand satu baris dengan ellipsis di mobile.
- **Tabel log mobile**: kolom Departemen ikut disembunyikan (≤640px)
  selain Tema & Tanggal — konten inti Kode/Judul/Pengusul/Status
  terbaca tanpa menghimpit.
- **Mode gelap** (`prefers-color-scheme: dark`): token permukaan
  gelap + header navy gelap; dua cacat temuan screenshot diperbaiki
  — `--ink` tidak lagi dibalik (chip & nomor langkah tetap terbaca)
  dan `.table-wrap` memakai `var(--card)` (sebelumnya putih menyilaukan
  di mode gelap). Terverifikasi Playwright `colorScheme: dark`:
  body `rgb(13,24,38)`, kartu `rgb(21,36,56)`.
- **Aksesibilitas**: skip-link "Lewati ke konten utama";
  fokus keyboard otomatis ke tombol/kolom pertama saat modal lacak,
  detail, dan review terbuka (terverifikasi: `activeElement` =
  `detail-close-top`); tombol file dipercantik via
  `::file-selector-button`; `prefers-reduced-motion` mematikan
  transisi/transform; `@media print` menyembunyikan chrome aplikasi.
- Verifikasi: Playwright ulang **24/24 PASS** (overflow 0px, target
  sentuh ≥40px, submit UI, modal dari header, review Komite) +
  cek mode gelap & fokus modal; aset naik versi `rebuild7`.

## 2026-12-10 — Verifikasi UI/UX Playwright: bug rute `/login` + target sentuh (`rebuild5`)

- Uji browser otomatis (Playwright 1.65.2, Chromium, desktop 1440px +
  mobile 390px) menemukan bug nyata: `showTab('login'|'register')`
  mencari `#tab-login`/`#tab-register` yang tidak ada (section-nya
  `#tab-auth`) sehingga navigasi langsung ke `/login` menampilkan
  halaman kosong. Diperbaiki dengan pemetaan section eksplisit di
  `showTab`.
- Target sentuh di bawah 40px dinaikkan ke ≥40px: tombol kecil
  header (36→40), chip notifikasi (38→40), tombol collapse sidebar
  (32→40).
- Perbaikan mobile dari screenshot audit: judul brand satu baris
  (subjudul disembunyikan di ≤640px) dan kolom Tema/Tanggal pada
  tabel Log Pengajuan disembunyikan di layar kecil agar konten inti
  terbaca tanpa menghimpit.
- Hasil akhir: **24 cek PASS, 0 FAIL** — overflow horizontal 0px di
  desktop & mobile, tidak ada kontrol tertutup overlay, form→submit
  UI terbit kode, modal lacak dari header (timeline 4 langkah) +
  Esc menutup, monitor & skema terisi, login Komite → dashboard →
  modal review → simpan berhasil; satu-satunya bunyi console adalah
  probe `GET /api/auth/me` 401 sebelum login (memang diharapkan).
  Screenshot audit disimpan di luar repo (folder temp sesi uji).

## 2026-12-10 — Tabel Log Pengajuan di halaman utama (`rebuild2`)

- Ruang kosong bawah halaman pengusul kini terisi kartu **Log
  Pengajuan Terakhir**: tabel Kode, Judul, Pengusul, Departemen,
  Tema, Status, Tanggal — diisi dari `GET /api/suggestions`, diurutkan
  **terbaru → terlama** (`created_at` desc), dengan **total saran**
  pada chip judul.
- Baris per halaman **dinamis** (pemilih 5/10/20/50, default 10) +
  pagination Sebelumnya/Berikutnya; ganti ukuran baris kembali ke
  halaman 1. Tabel dimuat ulang saat halaman dibuka, tombol Muat
  Ulang, dan otomatis sesudah pengajuan baru berhasil.
- Klik baris membuka modal detail yang sama seperti Monitor; karena
  itu modal detail **dipindahkan keluar dari tab Monitor** ke level
  halaman (sebelumnya klik dari halaman utama tidak terlihat karena
  tab-nya nonaktif). Aset naik versi ke `?v=20261210-rebuild2`.
- Verifikasi lokal: `node --check` lolos; cross-check ID 198 referensi
  terpenuhi tanpa duplikat; 12 saran uji dibuat via API → total
  baris 12, urutan desc benar (terbaru `SS-IPP-202612-012`), semua
  penanda tabel & modal terkonfirmasi di HTML tersaji; data uji
  dibersihkan.

## 2026-12-10 — Build ulang total semua halaman dari nol (frontend `rebuild1`) + skill Frontend/Backend

- `public/index.html`, `public/app.js`, `public/styles.css` **ditulis
  ulang dari nol** (bukan ditambal): design system "IPP Professional"
  satu token di `:root` tanpa lapisan override; SPA dengan rute `/`,
  `/monitor`, `/skema`, `/login`, `/register`, `/admin`; tanpa banner;
  pelacakan hanya dari pencarian header dengan hasil modal; detail
  saran & review Komite sebagai modal; form pengusul ringkas dengan
  panel samping (langkah + jadwal); dashboard staf sidebar gelap yang
  bisa collapse/drawer dengan KPI, jadwal, breakdown, antrian,
  tabel Semua Saran, modal review perbandingan sebelum/sesudah,
  Terbaik, Pengguna, Laporan, Import, Pengaturan Reward, dan form
  ubah password sendiri.
- Semua fitur lama dipertahankan di atas API yang sama (`server.js`
  tidak diubah): submit + kompresi foto, revisi, PDF, ekspor CSV,
  auth & multi-role, awards dinamis, reward-settings, import CSV.
- Dokumentasi: `docs/SKILL-FRONTEND.md` dan `docs/SKILL-BACKEND.md`
  baru; `docs/SKILL.md` jadi indeks yang menunjuk keduanya;
  `AGENTS.md` diperbarui (struktur baru + aturan cache-busting aset
  `?v=YYYYMMDD-<tag>` wajib setiap perubahan CSS/JS).
- Verifikasi: `node --check` lolos; keseimbangan kurung CSS 0;
  cross-check otomatis ID (setiap ID yang dirujuk `app.js` ada di
  `index.html`); uji lokal JSON fallback per role via API (healthz,
  scheme, login komite/admin, submit, lacak by kode, PATCH review,
  PDF, reward-settings 403 untuk Komite, awards) — angka di entri
  commit/deploy.

## 2026-12-10 — Hapus duplikasi Lacak Saran: satu pintu (header), hasil sebagai modal

- Kartu "#track-card" sebagai blok halaman **dihapus**: kolom kode +
  tombol Lacak di kartu itu duplikasi pencarian global di header.
- Hasil lacak (timeline 4 langkah, rincian reward, tombol Revisi/PDF)
  kini tampil sebagai **modal** (`track-modal` + backdrop, Tutup ×,
  Esc, klik backdrop) yang dibuka dari pencarian header; input kode
  di modal menjadi hidden dan hanya diisi dari header.
- Tombol hero "Lacak dengan kode registrasi" kini memfokuskan kolom
  pencarian header (bukan lagi anchor ke kartu); kartu sukses kirim
  mendapat tombol "⌕ Lacak Saran Ini" yang langsung membuka modal
  berisi saran yang baru terkirim.
- Referensi JS ke tombol lama (`#track-btn`) dibersihkan; aset versi
  `?v=20261210-prof2`.
- Verifikasi lokal: `node --check` lolos, keseimbangan kurung CSS 0,
  `/healthz` `{"ok":true,"store":"json"}`; halaman tidak lagi memuat
  `#track-btn`, memuat `track-modal`/`success-track`/
  `hero-track-focus`; buat saran uji → `SS-IPP-202612-001` → lookup
  kode yang dipakai modal menemukan saran itu (status Diajukan);
  data uji lokal dibersihkan.

## 2026-12-10 — Professional rebuild v4: header terang, hero strip, cache-busting

- Akar keluhan "tidak ada perubahan": aset dimuat tanpa versi sehingga
  browser memakai `styles.css`/`app.js` lama dari cache, dan lapisan
  sebelumnya hanya mengubah padding. Kini link aset memakai query
  versi (`?v=20261210-prof1`) — terverifikasi server menyajikan kedua
  aset berversi dengan **200**; setiap rilis desain berikutnya wajib
  menaikkan versi ini.
- Topbar diubah struktural: navy gelap → **putih bersih** (teks navy,
  chip program teal-muda, chip cutoff kuning pucat, pencarian global
  terang, tombol auth outline putih) — pola aplikasi profesional.
- Hero main page menjadi **strip aksi ramping** (judul & paragraf
  hero disembunyikan; tiga tombol aksi pengusul tetap); kartu
  Formulir beraksen atas teal dan judul lebih besar, kartu Lacak
  beraksen atas emas — formulir langsung menjadi fokus halaman.
- Kepala tabel teal gelap; kartu KPI dashboard beraksen kiri berwarna
  per segmen (pengganti garis atas generik).
- Verifikasi lokal: keseimbangan kurung CSS 0, `/healthz`
  `{"ok":true,"store":"json"}`, HTML memuat link berversi, CSS & JS
  berversi tersaji 200; data uji lokal dibersihkan.

## 2026-12-10 — Layout padat v3: buang ruang kosong & redundansi, aksen berani

- Banner gambar raksasa di main page **disembunyikan** (elemen tetap
  di DOM) — ruang vertikal terbesar di halaman pengusul hilang.
- Hero main page diringkas menjadi strip judul + aksi (gradasi navy →
  teal, aksen kiri emas); **stepper langkah di hero disembunyikan**
  karena alur 4 langkah sudah dijelaskan di tab Skema & Reward dan
  muncul lagi di timeline Lacak Saran (redundansi dihapus).
- Kartu "Peran Komite" di tab Skema **disembunyikan** (isinya duplikasi
  kartu alur 4 langkah + teks panel Komite); kartu "Saran Terbaru" di
  Dashboard **disembunyikan** (duplikasi tabel Semua Saran + antrian).
- Ritme semua halaman dirapatkan: padding kartu 18→12px, kotak input/
  tombol min-height 48→44px (target sentuh tetap aman), padding
  tabel & timeline dipadatkan, margin heading & kartu dipangkas,
  layout Dashboard menjadi grid rapat satu kolom dengan gap 10px.
- Eye-catching: tombol "Kirim Saran" kini **emas** dengan teks navy;
  angka KPI dashboard diberi warna per segmen (total navy, menunggu
  oranye, approve/implementasi/reward hijau, reject merah).
- Verifikasi lokal: keseimbangan kurung CSS 0; `/healthz`
  `{"ok":true,"store":"json"}`; penanda layout padat & kartu tersembunyi
  tersaji dari server; data uji lokal dibersihkan.

## 2026-12-10 — Redesign total UI/UX "IPP Command" (sistem desain baru)

- Seluruh permukaan visual diatur ulang sebagai satu sistem desain
  ("IPP Command"): token `:root` baru (navy ink `#0b1f3a`, teal aksi,
  emas khusus aksen status/prestasi, slate terang, radius 14px,
  elevasi tipis); lapisan final `REDESIGN TOTAL 2026` di `styles.css`
  menggantikan token & permukaan lama tanpa mengubah ID/perilaku JS.
- Header: solid ink tanpa gradient, garis emas bawah, chip program
  & cutoff menjadi outline di atas navy; brand uppercase mikro.
- Hero main page menjadi panel gelap dengan **stepper 4 langkah**
  (garis penghubung + penomoran) dan tombol aksi cepat pengusul
  (Lihat & Lacak Semua Saran, Panduan Skema, Lacak dengan kode) —
  bukan nav staf, sesuai aturan main page.
- Layout desktop: formulir + kartu Lacak Saran berdampingan (kartu
  Lacak sticky); tab Skema & Reward dua kolom. Header tabel ink
  uppercase, zebra lembut, hover teal; timeline tracking dengan
  penanda nomor & garis bersih; sidebar dashboard ink + menu pill
  emas; modal review aksen atas emas; `:focus-visible` jelas.
- Aturan produk tidak berubah: workflow 4 langkah, skor kelengkapan
  tetap tersembunyi dari pengusul, role ditegakkan server, PDF tetap
  1 halaman A4.
- Verifikasi lokal: keseimbangan kurung CSS 0, `node --check` lolos,
  `/healthz` `{"ok":true,"store":"json"}`, HTML/CSS baru tersaji dari
  server; data uji lokal dibersihkan sesudah pengujian.

## 2026-12-10 — Antarmuka modern: header cutoff + pencarian global, sidebar lengkap, breakdown dashboard, modal review

- Header sticky: chip **cutoff** periode berjalan (tanggal 25 • 17.00,
  dihitung dinamis), **pencarian global** kode saran (format
  `SS-IPP-YYYYMM-NNN` langsung melacak; teks lain membuka Daftar Saran
  dengan kata kunci terisi), badge **role aktif** dari sesi server
  (bukan pemilih role client — role tetap ditegakkan server), dan chip
  **notifikasi** jumlah saran menunggu keputusan untuk Komite/Admin
  (klik membuka antrian Kelola & Review Komite).
- Sidebar dashboard: menu kini meliputi Dashboard Overview, Formulir
  Pengajuan, Lacak Saran / Monitoring, Kelola & Review Komite, Semua
  Saran, Terbaik, Kelola Pengguna, Laporan, Import, Pengaturan Reward,
  dan Panduan Skema (collapsible/drawer di HP tetap seperti sebelumnya).
- Dashboard: **banner jadwal** (cutoff 25, rapat komite maks. tanggal 7,
  pengumuman tanggal 10 — bulan dihitung dinamis) dan **breakdown
  visual** distribusi 7 tema improvement + rasio status (Disetujui,
  Implementasi Sudah, Reward Sudah, Menunggu, Belum Diterima).
- Review Komite kini **modal dialog** (backdrop, tombol Tutup, Esc)
  dengan perbandingan **Kondisi Saat Ini + foto bukti** vs **Ide
  Perbaikan + Keuntungan**; NIK di header panel kini termask (sama
  seperti detail saran). Tombol **Unduh PDF Formulir** di panel review
  dan **Unduh Ringkasan (CSV)** di tabel Semua Saran.
- Hero main page: langkah lama 5 tahap diganti alur 4 langkah
  (Submit → Keputusan Komite → Implementasi → Reward).
- Verifikasi lokal (JSON fallback, `node --check` lolos): `/healthz`
  `{"ok":true,"store":"json"}`; login `comitte` OK; buat saran →
  `SS-IPP-202612-001`; PATCH Approve + Implementasi Sudah → reward
  partisipasi Rp5.000; PDF 1 saran terunduh (68.315 byte,
  `application/pdf`); `GET /api/admin/reward-settings` sebagai Komite
  tetap **403**.

## 2026-12-10 — Reward Terbaik Bulanan/Tahunan DINAMIS (diatur Admin)

- Program juara Terbaik Bulanan/Tahunan **dihidupkan lagi** setelah
  sempat dibatalkan — kini nominalnya **dinamis, diatur Admin**, bukan
  hardcode.
- Baru: tabel `reward_settings` (Postgres) / `db.reward_settings`
  (JSON fallback). Default: Bulanan Juara 1/2/3 = Rp100.000 / 75.000 /
  50.000; Tahunan = Rp300.000 / 200.000 / 100.000.
- Baru: endpoint Admin-only `GET/PUT /api/admin/reward-settings`
  (401 tanpa login, 403 non-Admin; validasi bilangan bulat >= 0;
  update parsial tidak mereset nominal lain).
- Baru: panel Admin **Pengaturan Reward** (6 input nominal + Simpan +
  Kembalikan ke Default) dan menu **Terbaik** (pilih pemenang Juara 1-3
  dari saran Approve + Implementasi Sudah) di sidebar Admin saja.
- Endpoint `/api/awards` dihidupkan lagi: `GET` (publik, daftar
  pemenang + nominal dari pengaturan saat ini), `POST` (Admin, validasi
  pemenang + 409 bila peringkat/saran duplikat), `DELETE` (Admin).
- `/api/scheme` kini mengembalikan nominal bulanan/tahunan dari
  pengaturan; tab Skema & Reward menampilkannya secara dinamis.
- Detail saran pemenang menampilkan baris Terbaik + nominalnya; Total
  Reward = Partisipasi + Terbaik. PDF formulir ikut menampilkan baris
  Terbaik (tetap 1 halaman A4).
- Partisipasi flat Rp5.000 (Ditolak Rp0) tidak berubah dan tidak dibuat
  dinamis. Workflow tetap 4 langkah; Komite tetap hanya komentar +
  Approve/Reject + Implementasi/Reward Sudah/Belum.
- Dokumentasi: `AGENTS.md` (baru), `docs/SKILL.md` (baru),
  `CHANGELOG.md` (baru), `README.md` diperbarui (fitur, role, reward
  dinamis, API).

## 2026-12-10 — Redesain 100% compact (commit 7369596)

- Relayout penuh: compact (padding kartu 12px, baris tabel 40-44px),
  dashboard informatif (7 kartu statistik bisa diklik, 3 antrian),
  sticky header + sticky sidebar (collapsible, drawer di HP),
  tabel Semua Saran kaya fitur (search, filter, sorting per kolom,
  pagination 10/halaman, Approve/Reject cepat per baris), /monitor
  sorting + pagination, Kelola Pengguna (cari/filter/urutkan,
  Nonaktifkan + Reset Password per baris), badge role per role, tombol
  "Saran Saya" untuk Pengusul. Live terverifikasi.

## 2026-12-10 — Akun demo comitte & user

- Akun `comitte` (role Komite) dan `user` (role Pengusul) dibuat live di
  Kelola Pengguna (keduanya Aktif). Seed `ensureSeedAccounts()` di
  `server.js` membuat keduanya otomatis di database baru bila belum ada
  (tidak menimpa password yang sudah ada). Password demo lemah — ganti
  setelah dipakai. Form mensyaratkan password min. 8 karakter.

## 2026-12-10 — Redesain 5 halaman (commit 08f27999)

- `/login` dan `/register` jadi kartu auth terpusat dengan segmented
  Masuk/Daftar dan catatan peran; `/monitor` filter 5 field + kartu
  saran baru; `/skema` stepper 4 langkah + kartu tema; `/admin` gate
  rapi untuk Pengusul + badge role. Main page (`/`) tidak disentuh.

## 2026-12-10 — Penyederhanaan workflow 4 langkah (commit 8fc7d21)

- Alur disederhanakan dari 8 tahap menjadi 4 langkah: Submit → Keputusan
  Komite (Approve/Reject) → Implementasi (Sudah/Belum) → Reward
  (Sudah/Belum). Field baru `implementation_status` dan `reward_status`.
- Komite hanya: komentar, Approve/Reject, Implementasi Sudah/Belum,
  Reward Sudah/Belum. Dihapus dari panel: skor komite 5 kriteria (100),
  PIC, jadwal, biaya, penghematan terverifikasi, verifikasi efektivitas,
  flag safety (server menolak field itu 403).
- **Terbaik Bulanan/Tahunan dibatalkan** (menu, endpoint 410, nominal
  dihapus dari semua tampilan). Reward Diterima/Terbukti dihapus karena
  tidak ada lagi skor komite. Total reward = partisipasi saja.
- Partisipasi tetap flat Rp5.000 bila layak (skor >= 2); Ditolak Rp0.
- Untuk 41 data import: Selesai → implementasi 'sudah', lainnya
  'belum'; reward_status 'belum' untuk semua baris.

## 2026-12-10 — Import 41 Sumbang Saran lama (commit 7d4042f)

- Reset DB + import 41 saran dari `Sumbang_Saran_Import.csv` (Excel
  6 Nov – 9 Des 2026): Disetujui 19, Selesai 15, Diajukan 4, Belum
  Diterima 3; total partisipasi Rp190.000 (cocok dengan Excel).
  Format import diubah dari JSON menjadi **CSV saja**. Ditolak mendapat
  Rp0 (perbaikan `participationReward()`).

## 2026-12-10 — Form 6 field (commit 2e9ca4f)

- Formulir pengusul disederhanakan menjadi 6 field (Nama, Departemen,
  Tema, Kondisi, Ide, Keuntungan) karena keterbatasan pemahaman
  karyawan. Dihapus dari form: NIK, Judul, Cara Pelaksanaan, Estimasi
  Penghematan/Waktu, Saran Tim. Judul auto-generated dari Ide Perbaikan;
  skor kelengkapan 0-6 dihitung dari 6 field.

## 2026-12-10 — Full-width & reward bulanan/tahunan (commit 31c45a4, 1392402a)

- Layout full width (kolom 1120/1240px dihapus), responsive semua mode.
- Reward Terbaik diubah ke Bulanan 100/75/50 ribu, Tahunan 300/200/100
  ribu (sebelum dibatalkan di 8fc7d21).

## 2026-12-09 — Dashboard Admin eksklusif (commit 741cb47)

- Dashboard Admin/Komite eksklusif: sidebar navy, badge ADMINISTRATOR
  emas, 8 kartu statistik, 3 antrian kerja. UI seluruh aplikasi
  dimodernisasi.

## 2026-12-09 — Role login + Generate PDF (commit b808c88, 0ae303b)

- Login berbasis role (User/Komite/Admin): NIK + password, hash scrypt,
  cookie sesi HMAC, 401/403 ditegakkan server. Admin pertama dari env
  Render; Komite hanya dibuat Admin.
- Generate PDF formulir submitted, lalu ditulis ulang jadi **1 halaman
  A4 portrait** (foto thumbnail maks 140x100 pt). Gambar bukti
  auto-compress di browser (maks 1000 px, JPEG 0.75, target ~200 KB);
  server menolak > 250 KB.

## 2026-12-09 — Go-live Neon + Render (commit 71acd2d)

- Versi go-live: Node.js + Postgres (Neon Free `suggestion_ipp`) +
  Render Free, custom domain **ss.ptipp.app** (Cloudflare CNAME DNS
  only). `/healthz` = `{"ok":true,"store":"postgres"}`.
- Sebelumnya: skema & workflow 8 tahap, reward partisipasi 5-15 ribu,
  Diterima, Terbukti, Terbaik — sebagian besar sudah diganti oleh
  perubahan di atas.
