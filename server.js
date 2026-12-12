// Suggestion System — PT Injeksi Plastik Pasifik (IPP)
// Sistem Saran Perbaikan (alur sederhana 4 langkah): karyawan mengajukan
// ide, komite memutuskan Approve/Reject, implementasi dicatat Sudah/Belum,
// reward dicatat Sudah/Belum. Reward partisipasi = flat Rp5.000 HANYA bila
// saran Disetujui/Selesai — skor kelengkapan tidak dipakai lagi.
//
// Penyimpanan data (dipilih otomatis saat server mulai):
//   - Bila env DATABASE_URL di-set  -> Postgres (Neon Free).
//     Dipakai di production (rencana: https://saran.ptipp.app,
//     hosting Render Free). Koneksi memakai SSL, cocok untuk Neon / Render.
//   - Bila DATABASE_URL tidak di-set -> file JSON lokal data/db.json.
//     Dipakai untuk jalan lokal. File ini TIDAK bertahan di hosting gratis
//     (filesystem ephemeral), jadi di production DATABASE_URL wajib di-set.
//
// Jalankan lokal:  node server.js        (atau: npm start)
// Buka:            http://localhost:3000
// Perintah lain:   npm install           (hanya perlu bila DATABASE_URL dipakai;
//                                          package pg murni JavaScript, tanpa native build)
//
// Skema yang dipakai (alur sederhana, disetujui Riza 2026-12-10):
//   - 7 Tema Improvement, alur 4 langkah: Submit -> Keputusan Komite
//     (Approve/Reject) -> Implementasi (Sudah/Belum) -> Reward (Sudah/Belum).
//   - Cutoff bulanan tanggal 25 pukul 17.00; rapat komite maks tanggal 7,
//     pengumuman tanggal 10, implementasi maks 30 hari kerja.
//   - Reward: partisipasi flat Rp5.000 HANYA bila Disetujui/Selesai (skor dibatalkan);
//     saran yang ditolak (Reject) Rp0. Program juara Terbaik
//     Bulanan/Tahunan dihidupkan lagi 2026-12-10 dengan nominal DINAMIS
//     yang diatur Admin (Pengaturan Reward) — sempat dibatalkan
//     2026-12-10, lalu dihidupkan lagi atas permintaan Riza.
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { URL } = require('url');
let PDFDocument = null;
try { PDFDocument = require('pdfkit'); } catch (_) { PDFDocument = null; }

const PORT = process.env.PORT || 3000;
const DATABASE_URL = (process.env.DATABASE_URL || '').trim();
// Secret untuk menandatangani token sesi (HMAC). WAJIB di-set di Render
// sebagai SESSION_SECRET. Bila tidak di-set, dibuat acak saat start dan
// semua sesi menjadi tidak persisten antar-restart (diperingatkan di log).
const SESSION_SECRET = (process.env.SESSION_SECRET || '').trim() || crypto.randomBytes(32).toString('hex');
const SESSION_SECRET_FROM_ENV = Boolean((process.env.SESSION_SECRET || '').trim());
const ADMIN_BOOT_USER = (process.env.SUGGESTION_ADMIN_USER || '').trim();
const ADMIN_BOOT_PASS = process.env.SUGGESTION_ADMIN_PASSWORD || '';
const SESSION_MAX_AGE_MS = 7 * 24 * 3600 * 1000; // 7 hari
const DATA_DIR = path.join(__dirname, 'data');
const DB_FILE = path.join(DATA_DIR, 'db.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---------------------------------------------------------------------------
// Skema (satu sumber kebenaran — dipakai server dan dikirim ke frontend)
// ---------------------------------------------------------------------------
// Tema Improvement (formulir baru, 7 pilihan — menggantikan kategori lama).
// Saran baru hanya menyimpan 7 tema ini. Saran lama yang masih menyimpan
// kategori lama dipetakan saat dibaca (LEGACY_CATEGORY_MAP) supaya tetap
// tampil dan tetap bisa difilter dengan tema barunya.
const CATEGORIES = [
  { id: 'safety', name: 'Safety', example: 'Membuat kerja lebih aman: APD, pelindung mesin, jalur evakuasi, mencegah kecelakaan.' },
  { id: 'quality', name: 'Quality', example: 'Mengurangi cacat produk dan membuat hasil kerja lebih bagus dan konsisten.' },
  { id: 'cost', name: 'Cost', example: 'Menghemat biaya: material, listrik, dan waktu ganti mold (changeover).' },
  { id: 'delivery', name: 'Delivery', example: 'Pengiriman dan aliran barang lebih cepat dan tepat waktu.' },
  { id: 'productivity', name: 'Productivity', example: 'Kerja lebih cepat dan mudah: layout, jig/alat bantu, langkah proses lebih sedikit.' },
  { id: 'moral', name: 'Moral', example: 'Semangat dan kenyamanan kerja: suasana kerja, komunikasi, kerja sama tim.' },
  { id: 'environment', name: 'Environment', example: 'Lingkungan kerja lebih bersih dan rapi: scrap, limbah, 5R, hemat energi.' },
];
// Kategori lama -> tema baru. 'safety' sudah sama; 'lainnya' tetap 'lainnya'.
const LEGACY_CATEGORY_MAP = {
  safety: 'safety', kualitas: 'quality', efisiensi: 'cost', produktivitas: 'productivity',
  lingkungan: 'environment', 'tempat-kerja': 'moral', lainnya: 'lainnya',
};
function themeName(id) {
  const mapped = LEGACY_CATEGORY_MAP[String(id || '')] || String(id || '');
  const c = CATEGORIES.find((x) => x.id === mapped);
  if (c) return c.name;
  return mapped === 'lainnya' ? 'Lainnya' : (mapped || '-');
}
// Semua id (baru + lama) yang berarti satu tema — dipakai filter daftar.
function categoryIdsForFilter(themeId) {
  const ids = [themeId];
  for (const [oldId, newId] of Object.entries(LEGACY_CATEGORY_MAP)) {
    if (newId === themeId && !ids.includes(oldId)) ids.push(oldId);
  }
  return ids;
}
function isValidTheme(id) {
  return CATEGORIES.some((c) => c.id === id) || id === 'lainnya';
}

// Alur sederhana 4 langkah (menggantikan workflow 8 tahap).
// Tahap yang ditampilkan ke pengusul (s.stage): 1 = Submit (belum diputuskan),
// 2 = Keputusan Komite, 3 = Implementasi, 4 = Reward, 5 = selesai semua.
const WORKFLOW = [
  { n: 1, name: 'Submit Saran', actor: 'Pengusul', sla: 'Kapan saja' },
  { n: 2, name: 'Keputusan Komite', actor: 'Komite', sla: 'Approve / Reject' },
  { n: 3, name: 'Implementasi', actor: 'Komite / Admin', sla: 'Sudah / Belum' },
  { n: 4, name: 'Reward', actor: 'Komite / Admin', sla: 'Sudah / Belum' },
];

const STATUSES = ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite', 'Disetujui', 'Revisi', 'Ditunda', 'Belum Diterima', 'Pelaksanaan', 'Evaluasi', 'Selesai'];

// Tahap alur sederhana (1-4, 5 = semua selesai) dari status + status
// implementasi/reward. Status lama (Verifikasi, Review Atasan, dsb.)
// tetap dipetakan apa adanya supaya data lama tidak rusak.
function simpleStage(s) {
  if (s.reward_status === 'sudah') return 5;
  if (s.status === 'Belum Diterima') return 2;
  if (['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite', 'Revisi', 'Ditunda'].includes(s.status)) return 2;
  if (['Pelaksanaan', 'Evaluasi'].includes(s.status)) return 3;
  // Disetujui / Selesai
  return s.implementation_status === 'sudah' ? 4 : 3;
}

// Skor kelengkapan Partisipasi (0-6): 1 poin per item yang terpenuhi, tanpa
// poin setengah, agar konsisten antar-saran. Dinilai Admin di Verifikasi
// Lapis 1 dan dapat diaudit.
// Rumus ini IDENTIK dengan yang di public/app.js — tiap item wajib lolos
// jumlah kata minimal DAN panjang minimal, dan teks filler ditolak
// (satu karakter berulang, atau kata yang sama diulang-ulang). Poin bukti
// hanya dihitung untuk file gambar valid atau tautan http(s) valid,
// bukan teks bebas seperti "ada foto".
function wordCount(text) {
  const t = String(text || '').trim();
  if (!t) return 0;
  return t.split(/\s+/).filter(Boolean).length;
}
function isFillerText(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const squashed = t.replace(/\s+/g, '');
  // Rasio karakter unik HANYA untuk teks pendek (<=30 karakter tanpa spasi):
  // pada teks panjang, alfabet Indonesia hanya ~26 huruf sehingga rasionya
  // pasti kecil (<0,12) meski teksnya sah — cek ini pada teks panjang akan
  // salah menandai semua saran yang detail sebagai filler. Teks panjang
  // dinilai lewat pengulangan kata di bawah.
  if (squashed.length >= 4 && squashed.length <= 30) {
    const uniq = new Set(squashed.toLowerCase()).size;
    if (uniq / squashed.length < 0.12) return true;
  }
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    const uniqWords = new Set(words).size;
    if (uniqWords / words.length < 0.5) return true;
    // Semua kata hanya satu huruf yang diulang ("aaaa bbbb cccc").
    if (words.every((w) => /^(.)\1+$/.test(w))) return true;
  }
  return false;
}
function textOk(text, minWords, minChars) {
  const t = String(text || '').trim();
  return t.length >= minChars && wordCount(t) >= minWords && !isFillerText(t);
}
const MAX_IMAGE_BYTES = 250 * 1024; // batas gambar bukti di database (auto-compressed di client)
function isValidImageDataUri(v) {
  if (typeof v !== 'string') return false;
  const m = v.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return false;
  const bytes = Math.floor(m[2].length * 3 / 4);
  return bytes >= 20 && bytes <= MAX_IMAGE_BYTES;
}
function isValidUrl(v) {
  try {
    const u = new URL(String(v).trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch (_) { return false; }
}
function attachmentOk(v) { return isValidImageDataUri(v) || isValidUrl(v); }
// Skor kelengkapan Partisipasi (0-6) dari 6 field formulir baru — 1 poin
// per field: Nama terisi, Departemen terisi, Tema terpilih, Kondisi memadai
// (min. 5 kata / 20 karakter, bukan filler), Ide memadai (min. 5 kata /
// 20 karakter, bukan filler), Keuntungan memadai (min. 3 kata / 10 karakter,
// bukan filler). Foto TIDAK lagi dihitung (opsional). Rumus ini IDENTIK
// dengan yang di public/app.js.
function completenessScore(d) {
  let s = 0;
  if (String(d.name || '').trim().length >= 2) s++;      // 1. Nama terisi
  if (String(d.department || '').trim()) s++;            // 2. Departemen terisi
  if (d.category && isValidTheme(d.category)) s++;       // 3. Tema Improvement terpilih
  if (textOk(d.current_condition, 5, 20)) s++;           // 4. Kondisi saat ini memadai
  if (textOk(d.proposal, 5, 20)) s++;                    // 5. Ide perbaikan memadai
  if (textOk(d.benefit, 3, 10)) s++;                     // 6. Keuntungan/benefit memadai
  return s;
}
// Judul saran dibuat otomatis dari awal Ide Perbaikan (maks. 60 karakter,
// dipotong di batas kata) supaya daftar, detail, PDF, dan CSV tetap punya
// judul tanpa pengusul harus mengisinya.
function autoTitle(proposal) {
  const clean = String(proposal || '').replace(/\s+/g, ' ').trim();
  if (!clean) return '-';
  if (clean.length <= 60) return clean;
  const cut = clean.slice(0, 60);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > 40 ? cut.slice(0, lastSpace) : cut).trim() + '...';
}
// Validasi satu textarea wajib: HANYA teks asal-asalan (filler) yang ditolak.
// Teks pendek tapi sah tetap diterima — ia hanya mendapat 0 poin pada item
// itu di skor kelengkapan (bukan ditolak), supaya skor 0-6 dan tier reward
// partisipasi tetap bermakna. Teks panjang yang sah tidak ditandai filler
// (isFillerText hanya menilai pengulangan kata pada teks panjang).
function validateTextField(value, label) {
  const v = String(value || '').trim();
  if (!v) return `${label} wajib diisi`;
  if (isFillerText(v)) return `${label} tidak boleh diisi asal-asalan, tulis dengan jelas`;
  return null;
}
function maskNik(nik) {
  const v = String(nik || '');
  if (!v) return '-';
  if (v.length <= 4) return '****';
  return '****' + v.slice(-4);
}

// ---------------------------------------------------------------------------
// Autentikasi berbasis role: user (pengusul), komite (tim penilai), admin.
// - Username = NIK (untuk pengusul) atau username yang dibuat Admin.
// - Password HANYA disimpan sebagai hash scrypt (Node crypto), tidak pernah
//   plaintext dan tidak ada password default di kode.
// - Sesi memakai cookie httpOnly + token HMAC (secret dari env
//   SESSION_SECRET). Token stateless: user.id + token_version + expiry,
//   ditandatangani HMAC-SHA256. Mengganti password / menonaktifkan akun
//   menaikkan token_version sehingga token lama tidak berlaku lagi.
// - Akun admin pertama dibuat dari env SUGGESTION_ADMIN_USER /
//   SUGGESTION_ADMIN_PASSWORD (lihat ensureBootstrapAdmin di bawah).
// ---------------------------------------------------------------------------
function normalizeUser(row) {
  if (!row) return null;
  return {
    id: Number(row.id),
    username: row.username,
    name: row.name,
    nik: row.nik || '',
    department: row.department || '',
    role: row.role || 'user',
    active: row.active === true || row.active === 1 || row.active === 't',
    token_version: Number(row.token_version) || 0,
    password_hash: row.password_hash || '',
    created_at: toIso(row.created_at),
    updated_at: toIso(row.updated_at),
  };
}
function publicUser(u) {
  if (!u) return null;
  const { password_hash, ...rest } = u;
  return rest;
}
function normalizeAward(row) {
  if (!row) return null;
  return { id: Number(row.id), type: row.type, period: row.period, rank: Number(row.rank), suggestion_id: Number(row.suggestion_id), created_at: toIso(row.created_at) };
}
function hashPassword(password) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(password), salt, 64, { N: 16384, r: 8, p: 1 });
  return `scrypt$16384$8$1$${salt.toString('hex')}$${hash.toString('hex')}`;
}
function verifyPassword(password, stored) {
  try {
    const parts = String(stored || '').split('$');
    if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
    const [, N, r, p, saltHex, hashHex] = parts;
    const hash = crypto.scryptSync(String(password), Buffer.from(saltHex, 'hex'), 64, { N: Number(N), r: Number(r), p: Number(p) });
    return crypto.timingSafeEqual(hash, Buffer.from(hashHex, 'hex'));
  } catch (_) { return false; }
}
function hmacHex(data) {
  return crypto.createHmac('sha256', SESSION_SECRET).update(String(data)).digest('hex');
}
function signSessionToken(user) {
  const expiry = Date.now() + SESSION_MAX_AGE_MS;
  const payload = `${user.id}.${user.token_version || 0}.${expiry}`;
  const sig = hmacHex(payload);
  return Buffer.from(`${payload}.${sig}`).toString('base64url');
}
function verifySessionToken(token) {
  try {
    const decoded = Buffer.from(String(token || ''), 'base64url').toString('utf8');
    const parts = decoded.split('.');
    if (parts.length !== 4) return null;
    const [id, tokenVersion, expiry, sig] = parts;
    const payload = `${id}.${tokenVersion}.${expiry}`;
    const expected = Buffer.from(hmacHex(payload), 'utf8');
    const actual = Buffer.from(sig, 'utf8');
    if (expected.length !== actual.length || !crypto.timingSafeEqual(expected, actual)) return null;
    if (Number(expiry) < Date.now()) return null;
    return { id: Number(id), token_version: Number(tokenVersion) };
  } catch (_) { return null; }
}
function signPdfToken(suggestionId) {
  const expiry = Date.now() + 3600 * 1000; // 1 jam, untuk unduhan setelah submit anonim
  const payload = `pdf.${suggestionId}.${expiry}`;
  return Buffer.from(`${payload}.${hmacHex(payload)}`).toString('base64url');
}
function verifyPdfToken(token, suggestionId) {
  try {
    const decoded = Buffer.from(String(token || ''), 'base64url').toString('utf8');
    const parts = decoded.split('.');
    if (parts.length !== 4 || parts[0] !== 'pdf') return false;
    const [, id, expiry, sig] = parts;
    if (Number(id) !== Number(suggestionId)) return false;
    if (Number(expiry) < Date.now()) return false;
    const payload = `pdf.${id}.${expiry}`;
    const expected = Buffer.from(hmacHex(payload), 'utf8');
    const actual = Buffer.from(sig, 'utf8');
    return expected.length === actual.length && crypto.timingSafeEqual(expected, actual);
  } catch (_) { return false; }
}
function parseCookies(req) {
  const out = {};
  const header = req.headers.cookie || '';
  header.split(';').forEach((part) => {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  });
  return out;
}
async function getAuthUser(req) {
  const token = parseCookies(req).ss_session;
  if (!token) return null;
  const v = verifySessionToken(token);
  if (!v) return null;
  const user = await store.getUser(v.id);
  if (!user || !user.active) return null;
  if (Number(user.token_version || 0) !== Number(v.token_version)) return null;
  return user;
}
function setSessionCookie(res, user, req) {
  const secure = (req.headers['x-forwarded-proto'] || '') === 'https';
  const attrs = [`ss_session=${signSessionToken(user)}`, 'HttpOnly', 'Path=/', 'SameSite=Lax', `Max-Age=${Math.floor(SESSION_MAX_AGE_MS / 1000)}`];
  if (secure) attrs.push('Secure');
  res.setHeader('Set-Cookie', attrs.join('; '));
}
function clearSessionCookie(res) {
  res.setHeader('Set-Cookie', 'ss_session=; HttpOnly; Path=/; SameSite=Lax; Max-Age=0');
}
// Mengembalikan user bila login, bila tidak mengirim 401/403 dan null.
async function requireAuth(req, res, roles) {
  const user = await getAuthUser(req);
  if (!user) { sendJson(res, 401, { error: 'Silakan login dulu' }); return null; }
  if (roles && roles.length && !roles.includes(user.role)) { sendJson(res, 403, { error: 'Role Anda tidak berhak melakukan tindakan ini' }); return null; }
  return user;
}
function isOwnerOf(user, s) {
  if (!user || !s) return false;
  if (user.role === 'admin') return true;
  if (s.owner_user_id && Number(s.owner_user_id) === Number(user.id)) return true;
  const un = String(user.nik || user.username || '').toLowerCase();
  if (!un) return false;
  return [s.nik, s.owner_nik].some((v) => v && String(v).toLowerCase() === un);
}
// Tampilan saran ke client: NIK lengkap hanya untuk Admin; untuk role lain
// NIK disensor. is_owner / can_pdf dihitung dari viewer agar UI tahu
// tombol Revisi dan Unduh PDF boleh tampil atau tidak.
function viewSuggestion(s, viewer) {
  if (!s) return null;
  const out = { ...s };
  if (!(viewer && viewer.role === 'admin')) out.nik = maskNik(s.nik);
  out.is_owner = isOwnerOf(viewer, s);
  out.can_pdf = Boolean(viewer && (viewer.role === 'admin' || viewer.role === 'komite' || out.is_owner));
  return out;
}
async function ensureBootstrapAdmin() {
  if (!ADMIN_BOOT_USER || !ADMIN_BOOT_PASS) {
    console.log('SUGGESTION_ADMIN_USER/PASSWORD belum di-set: akun admin awal tidak dibuat otomatis. Set kedua env var di Render untuk login admin pertama.');
    return;
  }
  const existing = await store.getUserByUsername(ADMIN_BOOT_USER);
  if (existing) return;
  await store.createUser({
    username: ADMIN_BOOT_USER,
    name: ADMIN_BOOT_USER,
    nik: /^[A-Za-z0-9]{4,20}$/.test(ADMIN_BOOT_USER) ? ADMIN_BOOT_USER : '',
    department: '',
    role: 'admin',
    password_hash: hashPassword(ADMIN_BOOT_PASS),
    active: true,
  });
  console.log('Akun admin awal dibuat dari env SUGGESTION_ADMIN_USER (username tidak ditampilkan di log ini).');
}

// Akun demo yang diminta Riza (2026-12-10): "comitte" (role komite) dan
// "user" (role user). Dibuat otomatis saat server mulai BILA username
// belum ada di database; bila sudah ada, password yang sudah diset
// TIDAK pernah ditimpa (ganti password lewat Admin > Kelola Pengguna >
// Reset Password, atau lewat Ganti Password sendiri setelah login).
// PERINGATAN: password di bawah ini lemah dan sengaja mudah diingat
// untuk keperluan demo/uji — ganti segera setelah dipakai, terutama
// sebelum akun dipakai di luar tim internal. "user123" hanya 7 karakter
// (di bawah minimum 8 karakter di form) — seed ini sengaja melewati
// validasi form karena password dibuat langsung di server; login
// sendiri tidak memeriksa panjang password, jadi tetap bisa masuk.
const SEED_ACCOUNTS = [
  { username: 'comitte', name: 'Komite SS', nik: '', department: '', role: 'komite', password: 'comitte123' },
  { username: 'user', name: 'Pengusul', nik: 'user', department: '', role: 'user', password: 'user123' },
];
async function ensureSeedAccounts() {
  for (const a of SEED_ACCOUNTS) {
    const existing = await store.getUserByUsername(a.username);
    if (existing) continue;
    await store.createUser({
      username: a.username,
      name: a.name,
      nik: a.nik,
      department: a.department,
      role: a.role,
      password_hash: hashPassword(a.password),
      active: true,
    });
    console.log(`Akun demo dibuat: ${a.username} (role ${a.role}).`);
  }
}

// ---------------------------------------------------------------------------
// Generate PDF Formulir Saran (Submitted) — pdfkit (murni JS, tanpa native
// build). PROFESIONAL & COMPACT: selalu 1 halaman A4 portrait (595x842 pt,
// margin 36 pt). Semua field panjang di-truncate ke jumlah baris maksimum,
// gambar bukti hanya thumbnail kecil (maks 140x100 pt), timeline dibuat
// grid 2x4, tanda tangan 1 baris 4 kolom. Logo IPP diambil dari data URI
// yang sudah tertanam di public/index.html, bukan dari internet.
const PDF_IMAGE_MAX_BYTES = MAX_IMAGE_BYTES; // gambar lama yang lebih besar tidak di-embed
function pdfTextSafe(v) {
  return String(v ?? '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\u2013|\u2014/g, '-').replace(/\u2022/g, '-');
}
function getLogoBuffer() {
  try {
    // Sumber utama: berkas logo asli di public/assets (header sudah memakai
    // berkas ini, bukan data-URI). Fallback untuk deploy lama yang masih
    // menyimpan logo tertanam di index.html.
    const file = path.join(PUBLIC_DIR, 'assets', 'logo-ipp.png');
    if (fs.existsSync(file)) return fs.readFileSync(file);
    const html = fs.readFileSync(path.join(PUBLIC_DIR, 'index.html'), 'utf8');
    const m = html.match(/<img class="logo" src="data:image\/png;base64,([A-Za-z0-9+/=]+)"/);
    return m ? Buffer.from(m[1], 'base64') : null;
  } catch (_) { return null; }
}
function pdfImageBytes(att) {
  const m = String(att || '').match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return { mime: '', bytes: 0, buf: null };
  return { mime: m[1], bytes: Math.floor(m[2].length * 3 / 4), buf: Buffer.from(m[2], 'base64') };
}
// Bungkus teks ke maks. maxLines baris, masing-masing maks. cpl karakter;
// baris terakhir diberi ellipsis bila teks masih bersisa.
function wrapTrunc(text, maxLines, cpl) {
  const clean = String(text == null || text === '' ? '-' : text).replace(/\s+/g, ' ').trim() || '-';
  const words = clean.split(' ');
  const lines = [];
  let cur = '';
  let idx = 0;
  for (; idx < words.length; idx++) {
    const w = words[idx];
    const cand = cur ? cur + ' ' + w : w;
    if (cand.length <= cpl) { cur = cand; continue; }
    if (cur) lines.push(cur);
    if (lines.length >= maxLines) break;
    if (w.length > cpl) {
      let rest = w;
      while (rest.length > cpl && lines.length < maxLines) { lines.push(rest.slice(0, cpl)); rest = rest.slice(cpl); }
      cur = rest;
      if (lines.length >= maxLines) { idx++; break; }
    } else cur = w;
  }
  if (lines.length < maxLines && cur) lines.push(cur);
  const consumed = lines.join(' ').length;
  // Ada sisa kata yang belum masuk (atau kata terakhir terpotong).
  const overflow = idx < words.length || clean.length > lines.join(' ').length;
  if (overflow && lines.length) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] = (last.length > cpl - 1 ? last.slice(0, cpl - 1) : last).replace(/\s+$/, '') + '...';
  }
  return lines.slice(0, maxLines);
}
function generateSuggestionPdf(s, viewer) {
  if (!PDFDocument) throw new Error('Library PDF (pdfkit) belum ter-install. Jalankan: npm install');
  const isAdmin = viewer && viewer.role === 'admin';
  const nikShown = isAdmin ? (s.nik || '-') : maskNik(s.nik);
  const catName = themeName(s.category);
  const r = computeRewards(s);
  const today = new Date().toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' });
  const created = s.created_at ? new Date(s.created_at).toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
  const stage = Number(s.stage) || 1;
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ size: 'A4', margin: 36, info: { Title: `Formulir Saran Perbaikan ${s.code}`, Author: 'PT Injeksi Plastik Pasifik' } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
    const M = 36, PW = 595, PH = 842, W = PW - 2 * M, BOTTOM = PH - M;
    const NAVY = '#0f2a4a', TEAL = '#0e7c7b', GREY = '#5b6b7c', LINE = '#d9dee6', LIGHT = '#eef2f6';
    const fmtRpShort = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');
    let y = M;
    const hline = (yy, color) => { doc.moveTo(M, yy).lineTo(M + W, yy).strokeColor(color || LINE).lineWidth(0.6).stroke(); };
    const section = (title) => {
      doc.font('Helvetica-Bold').fontSize(8.5).fillColor(NAVY).text(pdfTextSafe(title.toUpperCase()), M, y, { lineBreak: false });
      y += 11; hline(y); y += 5;
    };
    const drawLines = (lines, x, yy, size, color, bold, lh) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(size).fillColor(color);
      lines.forEach((ln, i) => doc.text(pdfTextSafe(ln), x, yy + i * lh, { width: W, lineBreak: false }));
      return yy + lines.length * lh;
    };
    // --- Header: logo kiri, identitas tengah, kode + status kanan ---
    const logo = getLogoBuffer();
    if (logo) { try { doc.image(logo, M, y + 2, { fit: [34, 28] }); } catch (_) { /* lanjut tanpa logo */ } }
    doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text('PT INJEKSI PLASTIK PASIFIK', M + 42, y + 2, { lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor(GREY).text('Suggestion System  -  Your Idea, Our Improvement', M + 42, y + 17, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(8).fillColor(TEAL).text('FORMULIR SARAN PERBAIKAN', M + 42, y + 29, { lineBreak: false });
    doc.font('Helvetica-Bold').fontSize(11).fillColor(NAVY).text(pdfTextSafe(s.code || '-'), M + W - 170, y + 2, { width: 170, align: 'right', lineBreak: false });
    doc.font('Helvetica').fontSize(8).fillColor(GREY).text('Status: ' + pdfTextSafe(s.status || '-'), M + W - 170, y + 17, { width: 170, align: 'right', lineBreak: false });
    doc.font('Helvetica').fontSize(7.5).fillColor(GREY).text('Periode: ' + pdfTextSafe(s.period_label || '-'), M + W - 170, y + 29, { width: 170, align: 'right', lineBreak: false });
    y += 44; hline(y, NAVY); y += 8;
    // --- Info ringkas: 2 baris x 3 kolom ---
    const infoCell = (col, label, value) => {
      const x = M + col * (W / 3);
      doc.font('Helvetica-Bold').fontSize(6.5).fillColor(GREY).text(pdfTextSafe(label.toUpperCase()), x, y, { lineBreak: false });
      const lines = wrapTrunc(value, 1, 30);
      doc.font('Helvetica').fontSize(8.5).fillColor('#1c2733').text(pdfTextSafe(lines[0]), x, y + 9, { width: W / 3 - 8, lineBreak: false });
    };
    infoCell(0, 'Kode Registrasi', s.code || '-');
    infoCell(1, 'Periode', s.period_label || '-');
    infoCell(2, 'Tanggal Pengajuan', created);
    y += 24;
    infoCell(0, 'Pengusul', s.name || '-');
    infoCell(1, 'NIK', nikShown);
    infoCell(2, 'Departemen', s.department || '-');
    y += 26; hline(y); y += 7;
    // --- Isi saran: label kiri 108 pt, nilai kanan, tiap field dibatasi baris ---
    section('Isi Saran');
    const kv = (label, value, maxLines, cpl) => {
      const lines = wrapTrunc(value, maxLines, cpl || 86);
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY).text(pdfTextSafe(label), M, y, { width: 104, lineBreak: false });
      const endY = drawLines(lines, M + 112, y, 8.5, '#1c2733', false, 11);
      y = Math.max(endY, y + 11) + 4;
    };
    kv('Judul Saran (otomatis)', s.title, 2);
    kv('Tema Improvement', catName, 1);
    kv('Kondisi Saat Ini', s.current_condition, 4);
    kv('Ide Perbaikan', s.proposal, 4);
    kv('Keuntungan / Benefit', s.benefit, 3);
    y += 2;
    // --- Bukti: teks kiri, thumbnail kecil kanan (140x100) ---
    section('Foto / Bukti Pendukung');
    const att = String(s.attachment || '');
    const img = att.startsWith('data:image/') ? pdfImageBytes(att) : { mime: '', bytes: 0, buf: null };
    if (img.buf && img.mime !== 'webp' && img.bytes <= PDF_IMAGE_MAX_BYTES) {
      const label = pdfTextSafe(s.attachment_name || 'Bukti pendukung (gambar terlampir)');
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text(label, M, y, { width: W - 150, lineBreak: false });
      doc.font('Helvetica').fontSize(7.5).fillColor(GREY).text('Gambar dikompres sebelum disimpan (maks. 250 KB).', M, y + 11, { width: W - 150, lineBreak: false });
      try { doc.image(img.buf, M + W - 140, y - 2, { fit: [140, 100] }); } catch (_) {
        doc.rect(M + W - 140, y - 2, 140, 100).strokeColor(LINE).stroke();
        doc.font('Helvetica').fontSize(7.5).fillColor(GREY).text('Bukti gambar tidak dapat ditampilkan di PDF.', M + W - 136, y + 40, { width: 132, align: 'center' });
      }
      y += 104;
    } else if (img.buf) {
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text('Bukti gambar tersimpan di aplikasi — lihat di ss.ptipp.app (file asli melebihi 250 KB atau format WebP).', M, y, { width: W });
      y += 22;
    } else if (att) {
      const lines = wrapTrunc(att, 1, 100);
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text(pdfTextSafe(lines[0]), M, y, { width: W, lineBreak: false });
      y += 13;
    } else {
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text('-', M, y, { lineBreak: false });
      y += 13;
    }
    y += 2;
    // --- Timeline: alur sederhana 4 langkah, 1 baris x 4 kolom ---
    section('Alur Sederhana (4 Langkah)');
    const SHORT = ['Submit', 'Keputusan Komite', 'Implementasi', 'Reward'];
    const cellW = W / 4, cellH = 28;
    WORKFLOW.forEach((w, i) => {
      const col = i % 4, row = 0;
      const x = M + col * cellW, yy = y + row * cellH;
      const done = w.n < stage, cur = w.n === stage;
      doc.rect(x + 1, yy, cellW - 2, cellH - 2).fillColor(cur ? NAVY : (done ? '#dcefee' : LIGHT)).fill();
      doc.rect(x + 1, yy, cellW - 2, cellH - 2).strokeColor(LINE).lineWidth(0.5).stroke();
      doc.font('Helvetica-Bold').fontSize(7.5).fillColor(cur ? '#ffffff' : NAVY)
        .text(pdfTextSafe(w.n + '. ' + SHORT[i] + (cur ? '  *' : '')), x + 5, yy + 8, { width: cellW - 10, lineBreak: false });
    });
    y += cellH + 5;
    // --- Penilaian & Reward: tabel ringkas ---
    section('Penilaian & Reward');
    const rewardRow = (c1, c2, c3) => {
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text(pdfTextSafe(c1), M, y, { width: 180, lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text(pdfTextSafe(c2), M + 185, y, { width: 150, lineBreak: false });
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY).text(pdfTextSafe(c3), M + 340, y, { width: W - 340, align: 'right', lineBreak: false });
      y += 15; hline(y); y += 4;
    };
    rewardRow('Status Saran', s.status || '-', 'Partisipasi: ' + fmtRpShort(r.participation_reward));
    if (s.best_award) rewardRow('Terbaik', s.best_award.label, fmtRpShort(s.best_award.amount));
    rewardRow('Keputusan Komite', s.committee_decision || (s.status === 'Disetujui' || s.status === 'Selesai' ? 'Approve' : (s.status === 'Belum Diterima' ? 'Reject' : 'Belum diputuskan')), '');
    if (String(s.committee_reason || '').trim()) {
      doc.font('Helvetica-Bold').fontSize(8).fillColor(NAVY).text('Komentar Komite', M, y, { width: 104, lineBreak: false });
      doc.font('Helvetica').fontSize(8).fillColor('#1c2733').text(pdfTextSafe(wrapTrunc(s.committee_reason, 2, 108).join(' ')), M + 112, y, { width: W - 112, lineBreak: false });
      y += 17; hline(y); y += 4;
    }
    rewardRow('Implementasi', (s.implementation_status === 'sudah' ? 'Sudah' : 'Belum'), '');
    rewardRow('Reward', (s.reward_status === 'sudah' ? 'Sudah' : 'Belum'), '');
    rewardRow('Total Reward', s.best_award ? 'Partisipasi + Terbaik' : 'Partisipasi saja', fmtRpShort(r.total_reward));
    y += 2;
    // --- Tanda tangan: cukup Pengusul & Komite ---
    section('Tanda Tangan');
    const sigs = [['Pengusul', s.name || ''], ['Komite', '']];
    const sigW = W / 2;
    sigs.forEach(([label, name], i) => {
      const x = M + i * sigW;
      doc.font('Helvetica').fontSize(7.5).fillColor(GREY).text(pdfTextSafe(label), x, y, { width: sigW - 8, align: 'center', lineBreak: false });
      doc.moveTo(x + 8, y + 26).lineTo(x + sigW - 8, y + 26).strokeColor('#1c2733').lineWidth(0.6).stroke();
      if (name) {
        const nm = wrapTrunc(name, 1, 22)[0];
        doc.font('Helvetica').fontSize(7.5).fillColor('#1c2733').text(pdfTextSafe(nm), x, y + 30, { width: sigW - 8, align: 'center', lineBreak: false });
      }
    });
    y += 46;
    // --- Footer tetap di bawah halaman ---
    hline(BOTTOM - 14);
    doc.font('Helvetica').fontSize(7).fillColor(GREY)
      .text(pdfTextSafe('Dokumen dibuat otomatis oleh Suggestion System IPP pada ' + today + '  |  Kode: ' + (s.code || '-') + '  |  Halaman 1 dari 1'), M, BOTTOM - 10, { width: W, align: 'center', lineBreak: false });
    doc.end();
  });
}

// Daftar standar departemen (dipakai validasi server dan dropdown
// formulir; dikirim ke frontend lewat /api/scheme).
// Field Shift sudah dihapus atas permintaan Riza (2026-12-09) — kolom
// `shift` di database lama tetap ada, tapi tidak lagi dipakai/ditampilkan.
const DEPARTMENTS = ['Produksi', 'Quality', 'Warehouse Material', 'Warehouse Finished Goods', 'Delivery', 'Purchase', 'Marketing', 'Engineering', 'HR/GA', 'PPIC', 'Lainnya'];
function resolveDepartment(department, other) {
  const d = String(department || '').trim();
  if (!DEPARTMENTS.includes(d)) return { error: 'Departemen tidak dikenal' };
  if (d === 'Lainnya') {
    const o = String(other || '').trim();
    if (!o) return { error: 'Departemen Lainnya wajib diisi' };
    if (o.length > 100) return { error: 'Departemen Lainnya maks. 100 karakter' };
    return { value: o };
  }
  return { value: d };
}
function validateAttachmentUpload(attachment) {
  const v = String(attachment || '');
  if (!v) return null;
  if (v.startsWith('data:')) {
    if (!isValidImageDataUri(v)) return 'File bukti harus gambar JPEG/PNG/WebP maks. 250 KB (otomatis dikompres sebelum disimpan)';
  }
  return null;
}
function participationReward(status) {
  // Reward partisipasi FLAT Rp5.000 HANYA untuk saran yang DISETUJUI
  // (status 'Disetujui' / 'Selesai'). Skor kelengkapan TIDAK dipakai lagi
  // sebagai dasar penilaian/pemberian hadiah. Saran masih menunggu
  // keputusan, revisi, atau ditolak (Belum Diterima) = Rp0.
  if (status === 'Disetujui' || status === 'Selesai') return 5000;
  return 0;
}
function computeRewards(s) {
  const participation = participationReward(s.status);
  // Alur sederhana: tidak ada lagi reward Diterima (skor komite) atau
  // Terbukti (efektivitas). Total reward = partisipasi + juara Terbaik
  // (bila saran ini pemenang; best_reward diisi enrichWithBestAwards).
  const best = Number(s.best_reward) || 0;
  return {
    participation_reward: participation,
    accepted_reward: 0,
    proven_reward: 0,
    best_reward: best,
    total_reward: participation + best,
  };
}

// Cutoff bulanan: saran masuk tanggal 1-25 ikut periode bulan itu;
// tanggal 26 sampai akhir bulan otomatis masuk periode bulan berikutnya.
function periodFor(date) {
  const d = date instanceof Date ? date : new Date(date);
  let y = d.getFullYear();
  let m = d.getMonth() + 1; // 1-12
  if (d.getDate() > 25 || (d.getDate() === 25 && d.getHours() >= 17)) { m++; if (m > 12) { m = 1; y++; } }
  return `${y}-${String(m).padStart(2, '0')}`;
}
const MONTH_NAMES = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
function periodLabel(period) {
  const [y, m] = (period || '').split('-');
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTH_NAMES[idx]} ${y}` : period;
}

// ---------------------------------------------------------------------------
// Pengaturan nominal reward Terbaik Bulanan/Tahunan — DINAMIS, diatur Admin.
// Dibatalkan Riza 2026-12-10 (commit 8fc7d21), dihidupkan lagi 2026-12-10
// dengan nominal yang bisa diubah Admin lewat panel Pengaturan Reward
// (bukan lagi hardcode). Default = nilai yang dulu disetujui Riza.
// Partisipasi flat Rp5.000 TIDAK dinamis dan tidak ada di sini.
// ---------------------------------------------------------------------------
const DEFAULT_REWARD_SETTINGS = {
  monthly: { 1: 100000, 2: 75000, 3: 50000 },
  yearly: { 1: 300000, 2: 200000, 3: 100000 },
};
const REWARD_SETTING_KEYS = ['monthly_1', 'monthly_2', 'monthly_3', 'yearly_1', 'yearly_2', 'yearly_3'];
function rewardSettingsFromFlat(flat) {
  const out = {
    monthly: { 1: DEFAULT_REWARD_SETTINGS.monthly[1], 2: DEFAULT_REWARD_SETTINGS.monthly[2], 3: DEFAULT_REWARD_SETTINGS.monthly[3] },
    yearly: { 1: DEFAULT_REWARD_SETTINGS.yearly[1], 2: DEFAULT_REWARD_SETTINGS.yearly[2], 3: DEFAULT_REWARD_SETTINGS.yearly[3] },
  };
  for (const k of REWARD_SETTING_KEYS) {
    if (flat && flat[k] !== undefined && flat[k] !== null) out[k.split('_')[0]][Number(k.split('_')[1])] = Number(flat[k]);
  }
  return out;
}
function rewardSettingsToFlat(s) {
  return {
    monthly_1: s.monthly[1], monthly_2: s.monthly[2], monthly_3: s.monthly[3],
    yearly_1: s.yearly[1], yearly_2: s.yearly[2], yearly_3: s.yearly[3],
  };
}
function rewardSettingsToList(s) {
  return {
    monthly: [1, 2, 3].map((rank) => ({ rank, amount: Number(s.monthly[rank]) || 0 })),
    yearly: [1, 2, 3].map((rank) => ({ rank, amount: Number(s.yearly[rank]) || 0 })),
  };
}
// Validasi body pengaturan dari client (menerima bentuk nested
// {monthly:{1,2,3}, yearly:{1,2,3}} atau flat {monthly_1, ...}).
// Field yang tidak dikirim tetap memakai nilai `current` (bukan default),
// supaya update parsial tidak mereset nominal lain.
// Mengembalikan {settings} atau {error}.
function normalizeRewardSettingsInput(b, current) {
  const raw = {};
  if (b && typeof b === 'object') {
    for (const k of REWARD_SETTING_KEYS) if (b[k] !== undefined) raw[k] = b[k];
    for (const [grp, key] of [['monthly', 'monthly'], ['yearly', 'yearly']]) {
      if (b[grp] && typeof b[grp] === 'object') {
        for (const rank of [1, 2, 3]) if (b[grp][rank] !== undefined) raw[`${key}_${rank}`] = b[grp][rank];
      }
    }
  }
  if (!Object.keys(raw).length) return { error: 'Tidak ada nominal yang dikirim' };
  const base = current || DEFAULT_REWARD_SETTINGS;
  const merged = {
    monthly: { ...base.monthly },
    yearly: { ...base.yearly },
  };
  for (const k of Object.keys(raw)) {
    const n = Number(raw[k]);
    if (!Number.isFinite(n) || !Number.isInteger(n) || n < 0 || n > 100000000) {
      return { error: `Nominal ${k} harus bilangan bulat >= 0 (maks. Rp100.000.000)` };
    }
    const [grp, rank] = k.split('_');
    merged[grp][Number(rank)] = n;
  }
  return { settings: merged };
}
function bestAwardLabel(a) {
  if (!a) return '';
  const kind = a.type === 'monthly' ? 'Bulanan' : 'Tahunan';
  return `Juara ${a.rank} ${kind} (${a.period})`;
}

const SCHEME = {
  categories: CATEGORIES,
  workflow: WORKFLOW,
  statuses: STATUSES,
  departments: DEPARTMENTS,
  completeness_items: [], // skor kelengkapan dibatalkan untuk penilaian & reward
  participation_table: [
    { score: 'Disetujui / Selesai', reward: 5000, note: 'Flat Rp5.000 (voucher / poin) — diberikan hanya untuk saran yang disetujui Komite' },
    { score: 'Diajukan / Verifikasi', reward: 0, note: 'Belum ada keputusan Komite — belum mendapat reward partisipasi' },
    { score: 'Belum Diterima', reward: 0, note: 'Saran ditolak Komite — tidak mendapat reward partisipasi' },
  ],
  participation_note: 'Skor kelengkapan tidak dipakai lagi untuk penilaian maupun reward. Reward partisipasi Rp5.000 hanya untuk saran yang disetujui Komite (Disetujui / Selesai); saran yang masih menunggu keputusan atau ditolak mendapat Rp0.',
  rewards: {},
  cutoff: {
    pengajuan: 'Tanggal 25 pukul 17.00. Saran masuk tanggal 1-25 dinilai pada periode bulan itu; tanggal 26 sampai akhir bulan otomatis masuk periode bulan berikutnya.',
    rapat_komite: 'Komite memutuskan Approve / Reject, paling lambat tanggal 7 bulan berikutnya.',
    pengumuman: 'Tanggal 10 bulan berikutnya.',
    pelaksanaan: 'Implementasi dilakukan setelah Approve, maks. 30 hari kerja.',
    pembayaran_reward: 'Reward partisipasi Rp5.000 dibayar setelah saran dinyatakan layak (Approve).',
  },
  peran_komite: [
    { name: 'Komentar', detail: 'Komite menulis komentar pada saran (alasan, catatan, tindak lanjut).' },
    { name: 'Keputusan Approve / Reject', detail: 'Komite memutuskan saran diterima (Approve) atau ditolak (Reject). Saran yang ditolak tidak mendapat reward partisipasi.' },
    { name: 'Status Implementasi', detail: 'Komite memperbarui apakah saran sudah diimplementasikan (Sudah / Belum).' },
    { name: 'Status Reward', detail: 'Komite memperbarui apakah reward partisipasi sudah diberikan (Sudah / Belum).' },
  ],
};

// ---------------------------------------------------------------------------
// Penyimpanan JSON lokal (dipakai bila DATABASE_URL tidak di-set)
// ---------------------------------------------------------------------------
const EMPTY_SUGGESTION = {
  name: '', nik: '', department: '', shift: '', title: '', category: '',
  current_condition: '', proposal: '', benefit: '', implementation: '',
  attachment: '', attachment_name: '', attachment_type: '',
  is_team: false, team_members: '',
  estimated_savings: null, estimated_time_saved: null,
};
function defaultSuggestion() {
  return {
    ...EMPTY_SUGGESTION,
    status: 'Diajukan', supervisor_comment: '', supervisor_support: null,
    score_benefit: 0, score_savings: 0, score_ease: 0, score_creativity: 0,
    score_replication: 0, committee_total: 0, committee_decision: '',
    committee_reason: '', pic: '', schedule: '', cost_estimate: null,
    verified_savings: null, high_risk_safety: false,
    effectiveness: 'belum', effectiveness_note: '',
    implementation_status: 'belum', reward_status: 'belum',
  };
}
function toIso(value) {
  if (value === null || value === undefined) return null;
  return value instanceof Date ? value.toISOString() : new Date(value).toISOString();
}
function num(v, dflt) {
  const n = Number(v);
  return Number.isFinite(n) ? n : dflt;
}
function normalizeSuggestion(row) {
  const s = { ...defaultSuggestion(), ...row };
  delete s.shift; // Field Shift dihapus dari tampilan/API (kolom DB lama tetap ada).
  if (s.category) s.category = LEGACY_CATEGORY_MAP[s.category] || s.category; // kategori lama -> tema baru
  s.id = Number(row.id);
  s.owner_user_id = row.owner_user_id === null || row.owner_user_id === undefined ? null : Number(row.owner_user_id);
  s.owner_nik = row.owner_nik || '';
  s.is_team = row.is_team === true || row.is_team === 1 || row.is_team === 't';
  s.high_risk_safety = row.high_risk_safety === true || row.high_risk_safety === 1 || row.high_risk_safety === 't';
  // Alur sederhana: status implementasi/reward. Baris lama (termasuk 41
  // data import) yang belum punya kolom ini: Selesai -> implementasi
  // 'sudah', yang lain 'belum'; reward selalu 'belum' (nominal Rp5.000 di
  // Excel bukan bukti sudah dibayar).
  s.implementation_status = row.implementation_status === 'sudah' ? 'sudah' : (s.status === 'Selesai' ? 'sudah' : 'belum');
  s.reward_status = row.reward_status === 'sudah' ? 'sudah' : 'belum';
  s.completeness_score = num(row.completeness_score, 0);
  s.committee_total = num(row.committee_total, 0);
  ['score_benefit', 'score_savings', 'score_ease', 'score_creativity', 'score_replication'].forEach((k) => { s[k] = num(row[k], 0); });
  s.estimated_savings = row.estimated_savings === null || row.estimated_savings === undefined || row.estimated_savings === '' ? null : num(row.estimated_savings, null);
  s.estimated_time_saved = row.estimated_time_saved === null || row.estimated_time_saved === undefined || row.estimated_time_saved === '' ? null : num(row.estimated_time_saved, null);
  s.cost_estimate = row.cost_estimate === null || row.cost_estimate === undefined || row.cost_estimate === '' ? null : num(row.cost_estimate, null);
  s.verified_savings = row.verified_savings === null || row.verified_savings === undefined || row.verified_savings === '' ? null : num(row.verified_savings, null);
  s.created_at = toIso(row.created_at);
  s.updated_at = toIso(row.updated_at);
  const r = computeRewards(s);
  s.participation_reward = r.participation_reward;
  s.accepted_reward = r.accepted_reward;
  s.proven_reward = r.proven_reward;
  s.total_reward = r.total_reward;
  s.stage = simpleStage(s);
  s.period_label = periodLabel(s.period);
  return s;
}

function loadJsonDb() {
  fs.mkdirSync(DATA_DIR, { recursive: true });
  try {
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    const db = JSON.parse(raw);
    if (Array.isArray(db.suggestions)) {
      // Migrasi: database JSON lama belum punya users/awards.
      if (!Array.isArray(db.users)) db.users = [];
      if (!db.nextUserId) db.nextUserId = db.users.length + 1;
      if (!Array.isArray(db.awards)) db.awards = [];
      if (!db.nextAwardId) db.nextAwardId = db.awards.length + 1;
      if (!db.reward_settings || typeof db.reward_settings !== 'object') db.reward_settings = rewardSettingsToFlat(DEFAULT_REWARD_SETTINGS);
      return db;
    }
  } catch (_) { /* file belum ada / rusak -> baru */ }
  const db = { suggestions: [], nextSuggestionId: 1, users: [], nextUserId: 1, awards: [], nextAwardId: 1, reward_settings: rewardSettingsToFlat(DEFAULT_REWARD_SETTINGS) };
  fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  return db;
}

function createJsonStore() {
  let db = loadJsonDb();
  const save = () => fs.writeFileSync(DB_FILE, JSON.stringify(db, null, 2));
  const makeCode = (period) => {
    const seq = db.suggestions.filter((x) => x.period === period).length + 1;
    return `SS-IPP-${period.replace('-', '')}-${String(seq).padStart(3, '0')}`;
  };
  return {
    kind: 'json',
    init: async () => {},
    listSuggestions: async (f) => {
      let rows = [...db.suggestions];
      if (f.owner_user_id) rows = rows.filter((x) => Number(x.owner_user_id) === Number(f.owner_user_id) || (f.owner_nik && x.owner_nik && String(x.owner_nik).toLowerCase() === String(f.owner_nik).toLowerCase()) || (f.owner_nik && x.nik && String(x.nik).toLowerCase() === String(f.owner_nik).toLowerCase()));
      if (f.status) rows = rows.filter((x) => x.status === f.status);
      if (f.category) { const ids = categoryIdsForFilter(f.category); rows = rows.filter((x) => ids.includes(LEGACY_CATEGORY_MAP[x.category] || x.category)); }
      if (f.period) rows = rows.filter((x) => x.period === f.period);
      if (f.q) {
        const q = f.q.toLowerCase();
        rows = rows.filter((x) => [x.code, x.title, x.name, x.department].join(' ').toLowerCase().includes(q));
      }
      rows.sort((a, b) => b.created_at.localeCompare(a.created_at));
      return rows.map(normalizeSuggestion);
    },
    getSuggestion: async (id) => {
      const row = db.suggestions.find((x) => x.id === Number(id));
      return row ? normalizeSuggestion(row) : null;
    },
    createSuggestion: async (data) => {
      const now = new Date();
      const period = periodFor(now);
      const base = { ...defaultSuggestion(), ...data };
      const s = {
        ...base,
        id: db.nextSuggestionId++,
        code: makeCode(period),
        period,
        created_at: now.toISOString(),
        updated_at: now.toISOString(),
      };
      s.completeness_score = completenessScore(s);
      db.suggestions.push(s); save();
      return normalizeSuggestion(s);
    },
    updateSuggestion: async (id, patch) => {
      const row = db.suggestions.find((x) => x.id === Number(id));
      if (!row) return null;
      Object.assign(row, patch);
      row.committee_total = ['score_benefit', 'score_savings', 'score_ease', 'score_creativity', 'score_replication']
        .reduce((a, k) => a + num(row[k], 0), 0);
      row.updated_at = new Date().toISOString();
      save();
      return normalizeSuggestion(row);
    },
    deleteSuggestion: async (id) => {
      const before = db.suggestions.length;
      db.suggestions = db.suggestions.filter((x) => x.id !== Number(id));
      if (db.suggestions.length === before) return false;
      save();
      return true;
    },
    // Reset DB + Import data lama (hanya dipanggil endpoint Admin
    // /api/admin/import, SETELAH semua baris tervalidasi). Hapus semua
    // suggestions dan awards, PERTAHANKAN users/akun. Baris yang masuk
    // memakai code/period/created_at/status/score dari file import —
    // tidak di-generate ulang.
    resetAndImport: async (rows) => {
      const now = new Date().toISOString();
      db.suggestions = rows.map((r, i) => {
        const base = { ...defaultSuggestion(), ...r };
        base.id = i + 1;
        base.completeness_score = Number(r.completeness_score) || completenessScore(base);
        base.created_at = toIso(r.created_at) || now;
        base.updated_at = now;
        return base;
      });
      db.nextSuggestionId = db.suggestions.length + 1;
      db.awards = [];
      db.nextAwardId = 1;
      save();
      return db.suggestions.map(normalizeSuggestion);
    },
    // --- Pengguna (akun login) ---
    listUsers: async () => [...db.users].sort((a, b) => a.id - b.id).map(normalizeUser),
    getUser: async (id) => {
      const u = db.users.find((x) => x.id === Number(id));
      return u ? normalizeUser(u) : null;
    },
    getUserByUsername: async (username) => {
      const u = db.users.find((x) => String(x.username).toLowerCase() === String(username || '').trim().toLowerCase());
      return u ? normalizeUser(u) : null;
    },
    createUser: async (data) => {
      const u = { ...data, id: db.nextUserId++, created_at: new Date().toISOString(), updated_at: new Date().toISOString() };
      db.users.push(u); save();
      return normalizeUser(u);
    },
    updateUser: async (id, patch) => {
      const u = db.users.find((x) => x.id === Number(id));
      if (!u) return null;
      Object.assign(u, patch);
      u.updated_at = new Date().toISOString();
      save();
      return normalizeUser(u);
    },
    // --- Penghargaan Terbaik (dipilih Admin; nominal dari Pengaturan Reward) ---
    listAwards: async (f) => {
      let rows = [...db.awards];
      if (f.type) rows = rows.filter((x) => x.type === f.type);
      if (f.period) rows = rows.filter((x) => x.period === f.period);
      rows.sort((a, b) => (a.period + a.type + a.rank).localeCompare(b.period + b.type + b.rank));
      return rows.map(normalizeAward);
    },
    createAward: async (data) => {
      const a = { ...data, id: db.nextAwardId++, created_at: new Date().toISOString() };
      db.awards.push(a); save();
      return normalizeAward(a);
    },
    deleteAward: async (id) => {
      const before = db.awards.length;
      db.awards = db.awards.filter((x) => x.id !== Number(id));
      if (db.awards.length === before) return false;
      save();
      return true;
    },
    // --- Pengaturan nominal reward Terbaik (diatur Admin) ---
    getRewardSettings: async () => rewardSettingsFromFlat(db.reward_settings || {}),
    setRewardSettings: async (settings) => {
      db.reward_settings = rewardSettingsToFlat(settings);
      save();
      return rewardSettingsFromFlat(db.reward_settings);
    },
  };
}

// ---------------------------------------------------------------------------
// Penyimpanan Postgres (dipakai bila DATABASE_URL di-set — Neon Free)
// ---------------------------------------------------------------------------
function createPgStore() {
  let Pool;
  try {
    ({ Pool } = require('pg'));
  } catch (e) {
    throw new Error('DATABASE_URL di-set tapi package "pg" belum ter-install. Jalankan: npm install');
  }
  // SSL wajib untuk Neon / Render. Pool sengaja kecil (maks. 5 koneksi):
  // Neon Free membatasi jumlah koneksi, dan aplikasi ini hanya jalan di satu
  // instance Render Free. Pakai connection string *pooled* Neon
  // (host ...-pooler....neon.tech) supaya koneksi dikelola PgBouncer Neon.
  const pool = new Pool({
    connectionString: DATABASE_URL,
    ssl: { rejectUnauthorized: false },
    max: 5,
    idleTimeoutMillis: 30000,
    connectionTimeoutMillis: 10000,
  });
  pool.on('error', (err) => console.error('Postgres pool error:', err.message));

  const COLS = ['code', 'name', 'nik', 'department', 'shift', 'title', 'category', 'owner_user_id', 'owner_nik',
    'current_condition', 'proposal', 'benefit', 'implementation', 'attachment',
    'attachment_name', 'attachment_type', 'estimated_savings', 'estimated_time_saved',
    'is_team', 'team_members', 'completeness_score', 'period', 'status',
    'supervisor_comment', 'supervisor_support', 'score_benefit', 'score_savings',
    'score_ease', 'score_creativity', 'score_replication', 'committee_total',
    'committee_decision', 'committee_reason', 'pic', 'schedule', 'cost_estimate',
    'verified_savings', 'high_risk_safety', 'effectiveness', 'effectiveness_note',
    'implementation_status', 'reward_status'];
  return {
    kind: 'postgres',
    init: async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS suggestions (
          id SERIAL PRIMARY KEY,
          code TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          nik TEXT NOT NULL DEFAULT '',
          department TEXT NOT NULL,
          shift TEXT NOT NULL DEFAULT '',
          title TEXT NOT NULL,
          category TEXT NOT NULL,
          current_condition TEXT NOT NULL,
          proposal TEXT NOT NULL,
          benefit TEXT NOT NULL,
          implementation TEXT NOT NULL DEFAULT '',
          attachment TEXT NOT NULL DEFAULT '',
          attachment_name TEXT NOT NULL DEFAULT '',
          attachment_type TEXT NOT NULL DEFAULT '',
          estimated_savings NUMERIC,
          estimated_time_saved NUMERIC,
          is_team BOOLEAN NOT NULL DEFAULT FALSE,
          team_members TEXT NOT NULL DEFAULT '',
          completeness_score INT NOT NULL DEFAULT 0,
          period TEXT NOT NULL,
          status TEXT NOT NULL DEFAULT 'Diajukan',
          supervisor_comment TEXT NOT NULL DEFAULT '',
          supervisor_support BOOLEAN,
          score_benefit INT NOT NULL DEFAULT 0,
          score_savings INT NOT NULL DEFAULT 0,
          score_ease INT NOT NULL DEFAULT 0,
          score_creativity INT NOT NULL DEFAULT 0,
          score_replication INT NOT NULL DEFAULT 0,
          committee_total INT NOT NULL DEFAULT 0,
          committee_decision TEXT NOT NULL DEFAULT '',
          committee_reason TEXT NOT NULL DEFAULT '',
          pic TEXT NOT NULL DEFAULT '',
          schedule TEXT NOT NULL DEFAULT '',
          cost_estimate NUMERIC,
          verified_savings NUMERIC,
          high_risk_safety BOOLEAN NOT NULL DEFAULT FALSE,
          effectiveness TEXT NOT NULL DEFAULT 'belum',
          effectiveness_note TEXT NOT NULL DEFAULT '',
          implementation_status TEXT NOT NULL DEFAULT 'belum',
          reward_status TEXT NOT NULL DEFAULT 'belum',
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS users (
          id SERIAL PRIMARY KEY,
          username TEXT NOT NULL UNIQUE,
          name TEXT NOT NULL,
          nik TEXT NOT NULL DEFAULT '',
          department TEXT NOT NULL DEFAULT '',
          role TEXT NOT NULL DEFAULT 'user',
          password_hash TEXT NOT NULL,
          active BOOLEAN NOT NULL DEFAULT TRUE,
          token_version INT NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS awards (
          id SERIAL PRIMARY KEY,
          type TEXT NOT NULL,
          period TEXT NOT NULL,
          rank INT NOT NULL,
          suggestion_id INT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
          UNIQUE(type, period, rank)
        );
      `);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS reward_settings (
          key TEXT PRIMARY KEY,
          value INT NOT NULL,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
        );
      `);
      // Nominal default Terbaik (disetujui Riza): hanya diisi bila key
      // belum ada, supaya nominal yang sudah diubah Admin tidak tertimpa
      // saat server restart / redeploy.
      const defaults = rewardSettingsToFlat(DEFAULT_REWARD_SETTINGS);
      for (const [k, v] of Object.entries(defaults)) {
        await pool.query(`INSERT INTO reward_settings (key, value) VALUES ($1, $2) ON CONFLICT (key) DO NOTHING`, [k, v]);
      }
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS owner_user_id INT`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS owner_nik TEXT NOT NULL DEFAULT ''`);
      await pool.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS token_version INT NOT NULL DEFAULT 0`);
      // Migrasi aman untuk database yang sudah dibuat sebelum kolom baru ada.
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS attachment_name TEXT NOT NULL DEFAULT ''`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS attachment_type TEXT NOT NULL DEFAULT ''`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS estimated_savings NUMERIC`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS estimated_time_saved NUMERIC`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS implementation_status TEXT NOT NULL DEFAULT 'belum'`);
      await pool.query(`ALTER TABLE suggestions ADD COLUMN IF NOT EXISTS reward_status TEXT NOT NULL DEFAULT 'belum'`);
      // Production mulai kosong: tidak ada seed data contoh.
    },
    listSuggestions: async (f) => {
      const where = [];
      const params = [];
      if (f.owner_user_id) { params.push(Number(f.owner_user_id)); params.push(String(f.owner_nik || '')); where.push(`(owner_user_id = $${params.length - 1} OR (owner_nik <> '' AND lower(owner_nik) = lower($${params.length})) OR (nik <> '' AND lower(nik) = lower($${params.length})))`); }
      if (f.status) { params.push(f.status); where.push(`status = $${params.length}`); }
      if (f.category) { params.push(categoryIdsForFilter(f.category)); where.push(`category = ANY($${params.length})`); }
      if (f.period) { params.push(f.period); where.push(`period = $${params.length}`); }
      if (f.q) { params.push(`%${f.q}%`); where.push(`(code ILIKE $${params.length} OR title ILIKE $${params.length} OR name ILIKE $${params.length} OR department ILIKE $${params.length})`); }
      const sql = `SELECT * FROM suggestions${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC`;
      const { rows } = await pool.query(sql, params);
      return rows.map(normalizeSuggestion);
    },
    getSuggestion: async (id) => {
      const { rows } = await pool.query('SELECT * FROM suggestions WHERE id = $1', [Number(id)]);
      return rows[0] ? normalizeSuggestion(rows[0]) : null;
    },
    createSuggestion: async (data) => {
      const now = new Date();
      const period = periodFor(now);
      const base = { ...defaultSuggestion(), ...data };
      const score = completenessScore(base);
      for (let attempt = 0; attempt < 5; attempt++) {
        const { rows: c } = await pool.query('SELECT COUNT(*)::int AS c FROM suggestions WHERE period = $1', [period]);
        const code = `SS-IPP-${period.replace('-', '')}-${String(c[0].c + 1 + attempt).padStart(3, '0')}`;
        try {
          const vals = { ...base, code, period, completeness_score: score };
          const cols = COLS;
          const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
          const { rows } = await pool.query(
            `INSERT INTO suggestions (${cols.join(', ')}) VALUES (${placeholders}) RETURNING *`,
            cols.map((k) => vals[k] === undefined ? null : vals[k])
          );
          return normalizeSuggestion(rows[0]);
        } catch (e) {
          if (e.code === '23505') continue; // kode sudah dipakai, coba nomor berikut
          throw e;
        }
      }
      throw new Error('Gagal membuat nomor registrasi unik, coba lagi');
    },
    updateSuggestion: async (id, patch) => {
      const cur = await pool.query('SELECT * FROM suggestions WHERE id = $1', [Number(id)]);
      if (!cur.rows[0]) return null;
      const merged = { ...cur.rows[0], ...patch };
      merged.committee_total = ['score_benefit', 'score_savings', 'score_ease', 'score_creativity', 'score_replication']
        .reduce((a, k) => a + num(merged[k], 0), 0);
      const sets = [];
      const params = [];
      COLS.forEach((k) => {
        if (k in patch || k === 'committee_total') {
          params.push(merged[k] === undefined ? null : merged[k]);
          sets.push(`${k} = $${params.length}`);
        }
      });
      sets.push('updated_at = NOW()');
      const { rows } = await pool.query(
        `UPDATE suggestions SET ${sets.join(', ')} WHERE id = $${params.length + 1} RETURNING *`,
        [...params, Number(id)]
      );
      return rows[0] ? normalizeSuggestion(rows[0]) : null;
    },
    deleteSuggestion: async (id) => {
      const { rowCount } = await pool.query('DELETE FROM suggestions WHERE id = $1', [Number(id)]);
      return rowCount > 0;
    },
    // Reset DB + Import data lama — lihat keterangan di store JSON di atas.
    // Satu transaksi: TRUNCATE suggestions & awards (RESTART IDENTITY),
    // lalu INSERT semua baris dengan code/period/created_at dari file.
    resetAndImport: async (rows) => {
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query('TRUNCATE suggestions, awards RESTART IDENTITY CASCADE');
        const now = new Date().toISOString();
        for (const r of rows) {
          const base = { ...defaultSuggestion(), ...r };
          base.completeness_score = Number(r.completeness_score) || completenessScore(base);
          const vals = { ...base, created_at: toIso(r.created_at) || now, updated_at: now };
          const cols = [...COLS, 'created_at', 'updated_at'];
          const placeholders = cols.map((_, i) => `$${i + 1}`).join(', ');
          await client.query(
            `INSERT INTO suggestions (${cols.join(', ')}) VALUES (${placeholders})`,
            cols.map((k) => vals[k] === undefined ? null : vals[k])
          );
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
      const { rows: inserted } = await pool.query('SELECT * FROM suggestions ORDER BY created_at');
      return inserted.map(normalizeSuggestion);
    },
    listUsers: async () => {
      const { rows } = await pool.query('SELECT * FROM users ORDER BY id');
      return rows.map(normalizeUser);
    },
    getUser: async (id) => {
      const { rows } = await pool.query('SELECT * FROM users WHERE id = $1', [Number(id)]);
      return rows[0] ? normalizeUser(rows[0]) : null;
    },
    getUserByUsername: async (username) => {
      const { rows } = await pool.query('SELECT * FROM users WHERE lower(username) = lower($1)', [String(username || '').trim()]);
      return rows[0] ? normalizeUser(rows[0]) : null;
    },
    createUser: async (data) => {
      const { rows } = await pool.query(
        `INSERT INTO users (username, name, nik, department, role, password_hash, active, token_version)
         VALUES ($1,$2,$3,$4,$5,$6,$7,0) RETURNING *`,
        [data.username, data.name, data.nik || '', data.department || '', data.role, data.password_hash, data.active !== false]
      );
      return normalizeUser(rows[0]);
    },
    updateUser: async (id, patch) => {
      const sets = [];
      const params = [];
      for (const k of ['name', 'nik', 'department', 'role', 'password_hash', 'active', 'token_version']) {
        if (k in patch) { params.push(patch[k]); sets.push(`${k} = $${params.length}`); }
      }
      if (!sets.length) return null;
      sets.push('updated_at = NOW()');
      const { rows } = await pool.query(
        `UPDATE users SET ${sets.join(', ')} WHERE id = $${params.length + 1} RETURNING *`,
        [...params, Number(id)]
      );
      return rows[0] ? normalizeUser(rows[0]) : null;
    },
    listAwards: async (f) => {
      const where = [];
      const params = [];
      if (f.type) { params.push(f.type); where.push(`type = $${params.length}`); }
      if (f.period) { params.push(f.period); where.push(`period = $${params.length}`); }
      const { rows } = await pool.query(
        `SELECT * FROM awards${where.length ? ' WHERE ' + where.join(' AND ') : ''} ORDER BY period, type, rank`, params);
      return rows.map(normalizeAward);
    },
    createAward: async (data) => {
      const { rows } = await pool.query(
        `INSERT INTO awards (type, period, rank, suggestion_id) VALUES ($1,$2,$3,$4) RETURNING *`,
        [data.type, data.period, Number(data.rank), Number(data.suggestion_id)]
      );
      return normalizeAward(rows[0]);
    },
    deleteAward: async (id) => {
      const { rowCount } = await pool.query('DELETE FROM awards WHERE id = $1', [Number(id)]);
      return rowCount > 0;
    },
    // --- Pengaturan nominal reward Terbaik (diatur Admin) ---
    getRewardSettings: async () => {
      const { rows } = await pool.query('SELECT key, value FROM reward_settings');
      const flat = {};
      rows.forEach((r) => { flat[r.key] = Number(r.value); });
      return rewardSettingsFromFlat(flat);
    },
    setRewardSettings: async (settings) => {
      const flat = rewardSettingsToFlat(settings);
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        for (const [k, v] of Object.entries(flat)) {
          await client.query(
            `INSERT INTO reward_settings (key, value, updated_at) VALUES ($1, $2, NOW())
             ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
            [k, v]
          );
        }
        await client.query('COMMIT');
      } catch (e) {
        await client.query('ROLLBACK');
        throw e;
      } finally {
        client.release();
      }
      return settings;
    },
  };
}

// ---------------------------------------------------------------------------
// HTTP server — API sama untuk kedua penyimpanan
// ---------------------------------------------------------------------------
function sendJson(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}
function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5e6) req.destroy(); });
    req.on('end', () => { try { resolve(data ? JSON.parse(data) : {}); } catch (e) { reject(e); } });
    req.on('error', reject);
  });
}
// Body mentah sebagai teks (dipakai endpoint import CSV — bukan JSON).
function readRawBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > 5e6) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}
const IMPORT_CSV_COLUMNS = ['code', 'period', 'name', 'nik', 'department', 'category', 'title', 'current_condition', 'proposal', 'benefit', 'supervisor_comment', 'committee_reason', 'committee_decision', 'status', 'created_at', 'effectiveness', 'committee_total', 'completeness_score', 'implementation_status', 'reward_status'];
// Header lama (18 kolom, tanpa implementation_status/reward_status) tetap
// bisa dibaca — 2 kolom itu default 'belum' (kecuali status Selesai ->
// implementasi 'sudah').
const IMPORT_CSV_COLUMNS_OLD = IMPORT_CSV_COLUMNS.slice(0, 18);
// Parser CSV (RFC 4180, zero-dependency): field berkutip boleh berisi
// koma, tanda kutip ganda (""), dan baris baru. Kutip yang tidak
// seimbang atau header yang tidak cocok -> throw Error dengan pesan
// yang jelas. Mengembalikan array objek (satu per baris data).
function parseCsv(text) {
  if (typeof text !== 'string') throw new Error('File CSV harus berupa teks');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const rows = [];
  let row = [], field = '', inQuotes = false, i = 0;
  const pushField = () => { row.push(field); field = ''; };
  const pushRow = () => { pushField(); rows.push(row); row = []; };
  while (i < text.length) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') { field += '"'; i += 2; }
        else { inQuotes = false; i++; }
      } else { field += ch; i++; }
    } else if (ch === '"') {
      if (field === '') { inQuotes = true; i++; }
      else { field += ch; i++; }
    } else if (ch === ',') { pushField(); i++; }
    else if (ch === '\r') { if (text[i + 1] === '\n') i++; pushRow(); i++; }
    else if (ch === '\n') { pushRow(); i++; }
    else { field += ch; i++; }
  }
  if (inQuotes) throw new Error('CSV tidak valid: ada tanda kutip yang tidak ditutup');
  if (field !== '' || row.length) pushRow();
  const nonEmpty = rows.filter((r) => r.some((v) => String(v).trim() !== ''));
  if (!nonEmpty.length) throw new Error('File CSV kosong');
  const header = nonEmpty[0].map((h) => String(h).trim());
  const cols = IMPORT_CSV_COLUMNS.every((c, idx) => header[idx] === c) && header.length === IMPORT_CSV_COLUMNS.length
    ? IMPORT_CSV_COLUMNS
    : (IMPORT_CSV_COLUMNS_OLD.every((c, idx) => header[idx] === c) && header.length === IMPORT_CSV_COLUMNS_OLD.length
      ? IMPORT_CSV_COLUMNS_OLD : null);
  if (!cols) {
    throw new Error('Header CSV tidak sesuai. Header harus: ' + IMPORT_CSV_COLUMNS.join(','));
  }
  return nonEmpty.slice(1).map((r) => {
    const obj = {};
    cols.forEach((c, idx) => { obj[c] = r[idx] === undefined ? '' : r[idx]; });
    return obj;
  });
}
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml' };

// Favicon asli IPP (favicon.ico yang diunggah Riza) tertanam sebagai base64,
// karena file .ico biner tidak bisa di-push lewat konektor GitHub.
const FAVICON_ICO_BASE64 = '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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAKAAAADAAAABgAAAAAQAgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAADGxsYSzci8ip+SJHCiiwALAAAAAAAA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AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA==';

const store = DATABASE_URL ? createPgStore() : createJsonStore();

// Field yang masih boleh diubah lewat PATCH (alur sederhana). Field lama
// (skor komite, PIC, jadwal, biaya, penghematan, safety, efektivitas)
// TIDAK lagi ada di sini — kolom DB-nya dipertahankan, tapi tidak
// ditampilkan/diedit lagi di mana pun.
const PATCHABLE = ['status', 'supervisor_comment', 'supervisor_support',
  'committee_decision', 'committee_reason',
  'implementation_status', 'reward_status',
  'title', 'category',
  'current_condition', 'proposal', 'benefit', 'implementation', 'attachment',
  'attachment_name', 'attachment_type', 'estimated_savings', 'estimated_time_saved'];
// Field lama yang sudah tidak dipakai — bila ada yang mencoba mengirimnya,
// server menolak (403) supaya alur sederhana tidak bisa dilewati lewat API.
const REMOVED_FIELDS = ['score_benefit', 'score_savings', 'score_ease', 'score_creativity',
  'score_replication', 'pic', 'schedule', 'cost_estimate', 'verified_savings',
  'high_risk_safety', 'effectiveness', 'effectiveness_note'];
// Field yang boleh diubah pengusul lewat revisi (PUT) — bukan data identitas
// maupun penilaian komite; revisi mengembalikan status ke Verifikasi.
const REVISABLE = ['name', 'category', 'department', 'current_condition', 'proposal', 'benefit',
  'attachment', 'attachment_name', 'attachment_type'];
const REVISABLE_STATUSES = ['Diajukan', 'Verifikasi', 'Revisi'];
// Validasi bersama untuk pengajuan baru (POST) dan revisi (PUT).
// Validasi satu baris import data lama (dipakai endpoint /api/admin/import).
// Mengembalikan null bila valid, atau pesan error. Validasi SEMUA baris
// dulu sebelum reset — bila ada satu baris tidak valid, data lama TIDAK
// dihapus. Department sengaja TIDAK dipaksa ke dropdown 11 (data lama
// memakai teks bebas, mis. "Warehouse", "QA STAFF") — disimpan apa adanya.
function validateImportRow(r, index, seenCodes) {
  const label = `Baris ${index + 1}`;
  if (!r || typeof r !== 'object') return `${label}: bukan objek saran`;
  const name = String(r.name || '').trim();
  if (!name) return `${label}: Nama wajib diisi`;
  if (name.length > 100) return `${label}: Nama maks. 100 karakter`;
  const dept = String(r.department || '').trim();
  if (!dept) return `${label}: Bagian/Departemen wajib diisi`;
  if (dept.length > 100) return `${label}: Bagian/Departemen maks. 100 karakter`;
  const cat = String(r.category || '').trim().toLowerCase();
  if (!CATEGORIES.some((c) => c.id === cat)) return `${label}: Tema Improvement tidak dikenal (${r.category})`;
  for (const [k, max] of [['current_condition', 2000], ['proposal', 2000], ['benefit', 1000]]) {
    const v = String(r[k] || '').trim();
    if (!v) return `${label}: ${k} wajib diisi`;
    if (v.length > max) return `${label}: ${k} maks. ${max} karakter`;
  }
  if (!STATUSES.includes(r.status)) return `${label}: Status tidak dikenal (${r.status})`;
  const code = String(r.code || '').trim();
  if (!/^SS-IPP-\d{6}-\d{3}$/.test(code)) return `${label}: Kode registrasi tidak valid (${code})`;
  if (seenCodes.has(code)) return `${label}: Kode registrasi duplikat (${code})`;
  seenCodes.add(code);
  const period = String(r.period || '').trim();
  if (!/^\d{4}-\d{2}$/.test(period)) return `${label}: Periode tidak valid (${period})`;
  if (code.slice(7, 13) !== period.replace('-', '')) return `${label}: Kode ${code} tidak cocok dengan periode ${period}`;
  const created = new Date(r.created_at);
  if (!r.created_at || Number.isNaN(created.getTime())) return `${label}: Tanggal pengajuan tidak valid`;
  if (r.completeness_score !== undefined && r.completeness_score !== null) {
    const sc = Number(r.completeness_score);
    if (!Number.isInteger(sc) || sc < 0 || sc > 6) return `${label}: Skor kelengkapan harus 0-6`;
  }
  for (const k of ['implementation_status', 'reward_status']) {
    if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '' && !['belum', 'sudah'].includes(String(r[k]).trim())) {
      return `${label}: ${k} harus 'belum' atau 'sudah'`;
    }
  }
  return null;
}
function validateFormInput(b, isRevision) {
  const textLen = (k, max) => {
    if (k in b && b[k] !== undefined && b[k] !== null && String(b[k]).length > max) return `Field ${k} maks. ${max} karakter`;
    return null;
  };
  for (const [k, max] of [['name', 100], ['current_condition', 2000], ['proposal', 2000], ['benefit', 1000]]) {
    const e = textLen(k, max); if (e) return { error: e };
  }
  if ('department' in b) {
    const r = resolveDepartment(b.department, b.department_other);
    if (r.error) return { error: r.error };
  }
  if ('category' in b && b.category && !isValidTheme(b.category)) return { error: 'Tema Improvement tidak dikenal' };
  const attErr = validateAttachmentUpload(b.attachment);
  if (attErr) return { error: attErr };
  return {};
}

// Tambahkan info juara Terbaik ke saran (bila saran itu pemenang):
// best_award {type, period, rank, amount, label}, best_reward (nominal
// dari pengaturan saat ini — bukan hardcode), dan total_reward =
// partisipasi + best_reward. Bila satu saran menang di lebih dari satu
// kategori, yang dipakai adalah nominal terbesar.
async function enrichWithBestAwards(rows) {
  const list = Array.isArray(rows) ? rows : [rows];
  if (!list.length) return Array.isArray(rows) ? [] : null;
  const [awards, settings] = await Promise.all([store.listAwards({}), store.getRewardSettings()]);
  const bySuggestion = {};
  for (const a of awards) {
    const amount = Number((settings[a.type] || {})[a.rank]) || 0;
    const entry = { ...a, amount, label: bestAwardLabel(a) };
    const cur = bySuggestion[a.suggestion_id];
    if (!cur || entry.amount > cur.amount) bySuggestion[a.suggestion_id] = entry;
  }
  const out = list.map((s) => {
    const best = bySuggestion[s.id] || null;
    const bestReward = best ? best.amount : 0;
    return {
      ...s,
      best_award: best ? { type: best.type, period: best.period, rank: best.rank, amount: best.amount, label: best.label } : null,
      best_reward: bestReward,
      total_reward: (Number(s.participation_reward) || 0) + bestReward,
    };
  });
  return Array.isArray(rows) ? out : out[0];
}

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`);
    const p = url.pathname;

    if (p === '/healthz' && req.method === 'GET') {
      return sendJson(res, 200, { ok: true, store: store.kind });
    }
    if (p === '/api/scheme' && req.method === 'GET') {
      const settings = await store.getRewardSettings();
      return sendJson(res, 200, { ...SCHEME, rewards: rewardSettingsToList(settings) });
    }
    if (p === '/api/suggestions' && req.method === 'GET') {
      const viewer = await getAuthUser(req);
      const mine = url.searchParams.get('mine') === '1';
      if (mine && !viewer) return sendJson(res, 401, { error: 'Silakan login dulu untuk melihat saran Anda' });
      const rows = await store.listSuggestions({
        status: url.searchParams.get('status') || '',
        category: url.searchParams.get('category') || '',
        period: url.searchParams.get('period') || '',
        q: url.searchParams.get('q') || '',
        owner_user_id: mine ? viewer.id : '',
        owner_nik: mine ? (viewer.nik || viewer.username) : '',
      });
      const enriched = await enrichWithBestAwards(rows.map((r) => viewSuggestion(r, viewer)));
      return sendJson(res, 200, enriched);
    }
    if (p === '/api/suggestions' && req.method === 'POST') {
      const viewer = await getAuthUser(req); // pengajuan anonim tetap boleh (QR pabrik)
      const b = await readBody(req);
      // Nama: dari form, atau dari akun bila pengusul login (tanpa ditanya lagi).
      const name = String(b.name || '').trim() || (viewer ? String(viewer.name || '').trim() : '');
      const required = ['department', 'category', 'current_condition', 'proposal', 'benefit'];
      if (!name) return sendJson(res, 400, { error: 'Nama wajib diisi' });
      for (const k of required) {
        if (!b[k] || !String(b[k]).trim()) return sendJson(res, 400, { error: `Field ${k} wajib diisi` });
      }
      for (const [k, label] of [['current_condition', 'Kondisi Saat Ini'], ['proposal', 'Ide Perbaikan'], ['benefit', 'Keuntungan / Benefit']]) {
        const e = validateTextField(b[k], label);
        if (e) return sendJson(res, 400, { error: e });
      }
      const verr = validateFormInput(b, false);
      if (verr.error) return sendJson(res, 400, { error: verr.error });
      const dept = resolveDepartment(b.department, b.department_other);
      const proposal = String(b.proposal).trim().slice(0, 2000);
      const s = await store.createSuggestion({
        name: name.slice(0, 100), nik: viewer ? (viewer.nik || viewer.username || '') : '',
        department: dept.value,
        title: autoTitle(proposal), category: b.category,
        current_condition: String(b.current_condition).trim().slice(0, 2000),
        proposal,
        benefit: String(b.benefit).trim().slice(0, 1000),
        implementation: '',
        attachment: String(b.attachment || '').trim(),
        attachment_name: String(b.attachment_name || '').trim().slice(0, 200),
        attachment_type: String(b.attachment_type || '').trim().slice(0, 100),
        estimated_savings: null,
        estimated_time_saved: null,
        is_team: false, team_members: '',
        owner_user_id: viewer ? viewer.id : null,
        owner_nik: viewer ? (viewer.nik || viewer.username) : '',
      });
      const out = viewSuggestion(s, viewer);
      out.pdf_token = signPdfToken(s.id);
      return sendJson(res, 201, out);
    }
    const oneMatch = p.match(/^\/api\/suggestions\/(\d+)$/);
    if (oneMatch && req.method === 'GET') {
      const viewer = await getAuthUser(req);
      const s = await store.getSuggestion(Number(oneMatch[1]));
      if (!s) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      return sendJson(res, 200, await enrichWithBestAwards(viewSuggestion(s, viewer)));
    }
    if (oneMatch && req.method === 'PUT') {
      // Revisi pengusul: WAJIB login dan harus pemilik saran (atau Admin).
      // Hanya bila status masih Diajukan/Verifikasi/Revisi. Kode registrasi
      // tetap, skor kelengkapan dihitung ulang, status kembali ke Verifikasi.
      // Revisi memakai 6 field formulir baru (tanpa judul/NIK/tim/estimasi).
      const viewer = await requireAuth(req, res);
      if (!viewer) return;
      const cur = await store.getSuggestion(Number(oneMatch[1]));
      if (!cur) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      if (!isOwnerOf(viewer, cur)) return sendJson(res, 403, { error: 'Hanya pemilik saran atau Admin yang boleh merevisi saran ini' });
      if (!REVISABLE_STATUSES.includes(cur.status)) {
        return sendJson(res, 400, { error: `Saran berstatus ${cur.status} sudah tidak bisa direvisi` });
      }
      const b = await readBody(req);
      for (const k of ['name', 'current_condition', 'proposal', 'benefit']) {
        if (k in b && (!b[k] || !String(b[k]).trim())) return sendJson(res, 400, { error: `Field ${k} wajib diisi` });
      }
      for (const [k, label] of [['current_condition', 'Kondisi Saat Ini'], ['proposal', 'Ide Perbaikan'], ['benefit', 'Keuntungan / Benefit']]) {
        if (k in b) {
          const e = validateTextField(b[k], label);
          if (e) return sendJson(res, 400, { error: e });
        }
      }
      const verr = validateFormInput(b, true);
      if (verr.error) return sendJson(res, 400, { error: verr.error });
      const patch = {};
      for (const k of REVISABLE) if (k in b) patch[k] = b[k];
      if ('name' in patch) patch.name = String(patch.name).trim().slice(0, 100);
      if ('current_condition' in patch) patch.current_condition = String(patch.current_condition).trim().slice(0, 2000);
      if ('proposal' in patch) {
        patch.proposal = String(patch.proposal).trim().slice(0, 2000);
        patch.title = autoTitle(patch.proposal); // judul otomatis mengikuti ide
      }
      if ('benefit' in patch) patch.benefit = String(patch.benefit).trim().slice(0, 1000);
      if ('attachment' in patch) patch.attachment = String(patch.attachment || '').trim();
      if ('attachment_name' in patch) patch.attachment_name = String(patch.attachment_name || '').trim().slice(0, 200);
      if ('attachment_type' in patch) patch.attachment_type = String(patch.attachment_type || '').trim().slice(0, 100);
      if ('department' in patch) {
        const r = resolveDepartment(patch.department, b.department_other);
        if (r.error) return sendJson(res, 400, { error: r.error });
        patch.department = r.value;
      }
      const merged = { ...cur, ...patch };
      patch.completeness_score = completenessScore(merged);
      patch.status = 'Verifikasi';
      const s = await store.updateSuggestion(Number(oneMatch[1]), patch);
      if (!s) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      return sendJson(res, 200, viewSuggestion(s, viewer));
    }
    if (oneMatch && req.method === 'PATCH') {
      // Alur sederhana — Komite hanya boleh: komentar (committee_reason),
      // keputusan (committee_decision), Approve/Reject (status), update
      // Implementasi Sudah/Belum, dan update Reward Sudah/Belum. Admin
      // boleh itu semua, plus komentar atasan dan ubah isi saran. Field
      // lama (skor komite, PIC, penghematan, efektivitas, safety) ditolak
      // 403 untuk semua role.
      const viewer = await requireAuth(req, res, ['komite', 'admin']);
      if (!viewer) return;
      const b = await readBody(req);
      const removed = Object.keys(b).filter((k) => REMOVED_FIELDS.includes(k));
      if (removed.length) return sendJson(res, 403, { error: `Field ${removed.join(', ')} sudah tidak dipakai di alur sederhana.` });
      const KOMITE_FIELDS = ['status', 'committee_decision', 'committee_reason', 'implementation_status', 'reward_status'];
      if (viewer.role === 'komite') {
        const forbidden = Object.keys(b).filter((k) => !KOMITE_FIELDS.includes(k));
        if (forbidden.length) return sendJson(res, 403, { error: `Komite tidak boleh mengubah: ${forbidden.join(', ')}.` });
        if (b.status && !['Disetujui', 'Belum Diterima'].includes(b.status)) return sendJson(res, 403, { error: 'Komite hanya boleh Approve (Disetujui) atau Reject (Belum Diterima)' });
      }
      const patch = {};
      for (const k of PATCHABLE) if (k in b) patch[k] = b[k];
      if (patch.status && !STATUSES.includes(patch.status)) return sendJson(res, 400, { error: 'Status tidak dikenal' });
      for (const k of ['implementation_status', 'reward_status']) {
        if (k in patch && !['belum', 'sudah'].includes(patch[k])) return sendJson(res, 400, { error: `${k} harus 'belum' atau 'sudah'` });
      }
      // Keputusan komite mengikuti status bila tidak diisi eksplisit.
      if (patch.status === 'Disetujui' && !patch.committee_decision) patch.committee_decision = 'Diterima';
      if (patch.status === 'Belum Diterima' && !patch.committee_decision) patch.committee_decision = 'Ditolak';
      // Bila admin mengubah isi saran, hitung ulang skor kelengkapan juga.
      if (['title', 'current_condition', 'proposal', 'benefit', 'implementation', 'attachment'].some((k) => k in patch)) {
        const cur = await store.getSuggestion(Number(oneMatch[1]));
        if (cur) patch.completeness_score = completenessScore({ ...cur, ...patch });
      }
      const s = await store.updateSuggestion(Number(oneMatch[1]), patch);
      if (!s) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      return sendJson(res, 200, viewSuggestion(s, viewer));
    }
    if (oneMatch && req.method === 'DELETE') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const ok = await store.deleteSuggestion(Number(oneMatch[1]));
      if (!ok) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/export.csv' && req.method === 'GET') {
      const viewer = await requireAuth(req, res, ['komite', 'admin']);
      if (!viewer) return;
      const rows = await store.listSuggestions({
        status: url.searchParams.get('status') || '',
        category: url.searchParams.get('category') || '',
        period: url.searchParams.get('period') || '',
        q: '',
      });
      const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
      const lines = [['Kode', 'Periode', 'Nama', 'NIK', 'Departemen', 'Judul', 'Tema Improvement', 'Status', 'Implementasi', 'Reward', 'Reward Total'].join(',')];
      rows.forEach((r) => lines.push([r.code, r.period, r.name, maskNik(r.nik), r.department, r.title, themeName(r.category), r.status, r.implementation_status === 'sudah' ? 'Sudah' : 'Belum', r.reward_status === 'sudah' ? 'Sudah' : 'Belum', r.total_reward].map(esc).join(',')));
      res.writeHead(200, { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="saran-ipp.csv"' });
      return res.end('\ufeff' + lines.join('\n'));
    }


    // --- Autentikasi & pengguna ---
    if (p === '/api/auth/register' && req.method === 'POST') {
      const b = await readBody(req);
      const name = String(b.name || '').trim();
      const nik = String(b.nik || '').trim();
      const password = String(b.password || '');
      if (!name) return sendJson(res, 400, { error: 'Nama wajib diisi' });
      if (!/^[A-Za-z0-9]{4,20}$/.test(nik)) return sendJson(res, 400, { error: 'NIK hanya boleh huruf/angka, 4-20 karakter' });
      if (password.length < 8) return sendJson(res, 400, { error: 'Password minimal 8 karakter' });
      const dept = resolveDepartment(b.department, b.department_other);
      if (dept.error) return sendJson(res, 400, { error: dept.error });
      const existing = await store.getUserByUsername(nik);
      if (existing) return sendJson(res, 409, { error: 'NIK ini sudah terdaftar. Silakan login.' });
      const u = await store.createUser({ username: nik, name: name.slice(0, 100), nik, department: dept.value, role: 'user', password_hash: hashPassword(password), active: true });
      setSessionCookie(res, u, req);
      return sendJson(res, 201, publicUser(u));
    }
    if (p === '/api/auth/login' && req.method === 'POST') {
      const b = await readBody(req);
      const u = await store.getUserByUsername(String(b.username || '').trim());
      if (!u || !u.active || !verifyPassword(String(b.password || ''), u.password_hash)) {
        return sendJson(res, 401, { error: 'Username atau password salah, atau akun nonaktif' });
      }
      setSessionCookie(res, u, req);
      return sendJson(res, 200, publicUser(u));
    }
    if (p === '/api/auth/logout' && req.method === 'POST') {
      clearSessionCookie(res);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/auth/me' && req.method === 'GET') {
      const viewer = await requireAuth(req, res);
      if (!viewer) return;
      return sendJson(res, 200, publicUser(viewer));
    }
    if (p === '/api/auth/change-password' && req.method === 'POST') {
      const viewer = await requireAuth(req, res);
      if (!viewer) return;
      const b = await readBody(req);
      if (!verifyPassword(String(b.current_password || ''), viewer.password_hash)) return sendJson(res, 401, { error: 'Password lama salah' });
      if (String(b.new_password || '').length < 8) return sendJson(res, 400, { error: 'Password baru minimal 8 karakter' });
      const u = await store.updateUser(viewer.id, { password_hash: hashPassword(String(b.new_password)), token_version: Number(viewer.token_version || 0) + 1 });
      setSessionCookie(res, u, req);
      return sendJson(res, 200, { ok: true });
    }
    if (p === '/api/auth/users' && req.method === 'GET') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const users = await store.listUsers();
      return sendJson(res, 200, users.map(publicUser));
    }
    if (p === '/api/auth/users' && req.method === 'POST') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const b = await readBody(req);
      const username = String(b.username || '').trim();
      const role = String(b.role || '');
      if (!username || !/^[A-Za-z0-9._-]{3,30}$/.test(username)) return sendJson(res, 400, { error: 'Username 3-30 karakter (huruf/angka/titik/underscore/dash)' });
      if (!['user', 'komite', 'admin'].includes(role)) return sendJson(res, 400, { error: 'Role harus user, komite, atau admin' });
      if (role === 'user' && !/^[A-Za-z0-9]{4,20}$/.test(username)) return sendJson(res, 400, { error: 'Untuk role user, username harus berupa NIK (huruf/angka 4-20 karakter)' });
      if (!String(b.name || '').trim()) return sendJson(res, 400, { error: 'Nama wajib diisi' });
      if (String(b.password || '').length < 8) return sendJson(res, 400, { error: 'Password minimal 8 karakter' });
      const existing = await store.getUserByUsername(username);
      if (existing) return sendJson(res, 409, { error: 'Username sudah dipakai' });
      let department = '';
      if (b.department) {
        const dept = resolveDepartment(b.department, b.department_other);
        if (dept.error) return sendJson(res, 400, { error: dept.error });
        department = dept.value;
      }
      try {
        const u = await store.createUser({
          username, name: String(b.name).trim().slice(0, 100),
          nik: String(b.nik || (role === 'user' ? username : '')).trim(),
          department, role, password_hash: hashPassword(String(b.password)), active: true,
        });
        return sendJson(res, 201, publicUser(u));
      } catch (e) {
        if (e.code === '23505') return sendJson(res, 409, { error: 'Username sudah dipakai' });
        throw e;
      }
    }
    const userMatch = p.match(/^\/api\/auth\/users\/(\d+)$/);
    if (userMatch && req.method === 'PATCH') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const target = await store.getUser(Number(userMatch[1]));
      if (!target) return sendJson(res, 404, { error: 'Pengguna tidak ditemukan' });
      const b = await readBody(req);
      const patch = {};
      if ('name' in b) patch.name = String(b.name || '').trim().slice(0, 100);
      if ('department' in b && b.department) {
        const dept = resolveDepartment(b.department, b.department_other);
        if (dept.error) return sendJson(res, 400, { error: dept.error });
        patch.department = dept.value;
      }
      if ('role' in b) {
        if (!['user', 'komite', 'admin'].includes(b.role)) return sendJson(res, 400, { error: 'Role tidak dikenal' });
        if (Number(target.id) === Number(viewer.id) && b.role !== viewer.role) return sendJson(res, 403, { error: 'Admin tidak boleh mengubah role dirinya sendiri' });
        patch.role = b.role;
      }
      if ('active' in b) {
        if (Number(target.id) === Number(viewer.id) && b.active === false) return sendJson(res, 403, { error: 'Admin tidak boleh menonaktifkan dirinya sendiri' });
        if (b.active === false && target.role === 'admin') {
          const admins = (await store.listUsers()).filter((x) => x.role === 'admin' && x.active && x.id !== target.id);
          if (!admins.length) return sendJson(res, 403, { error: 'Tidak boleh menonaktifkan admin aktif terakhir' });
        }
        patch.active = b.active === true;
      }
      if ('password' in b && b.password) {
        if (String(b.password).length < 8) return sendJson(res, 400, { error: 'Password minimal 8 karakter' });
        patch.password_hash = hashPassword(String(b.password));
        patch.token_version = Number(target.token_version || 0) + 1; // sesi lama pengguna itu tidak berlaku lagi
      }
      const u = await store.updateUser(target.id, patch);
      return sendJson(res, 200, publicUser(u));
    }

    // --- Program juara Terbaik Bulanan/Tahunan — DIHIDUPKAN LAGI
    // 2026-12-10 dengan nominal DINAMIS (diatur Admin di Pengaturan
    // Reward, bukan hardcode). Sebelumnya dibatalkan (commit 8fc7d21).
    // Admin memilih pemenang dari saran yang sudah Approve DAN
    // Implementasi Sudah; nominal pemenang diambil dari pengaturan
    // saat ini. GET publik (daftar pemenang), POST/DELETE hanya Admin.
    if (p === '/api/awards' && req.method === 'GET') {
      const settings = await store.getRewardSettings();
      const rows = await store.listAwards({
        type: url.searchParams.get('type') || '',
        period: url.searchParams.get('period') || '',
      });
      const out = [];
      for (const a of rows) {
        const s = await store.getSuggestion(a.suggestion_id);
        out.push({
          ...a,
          amount: Number((settings[a.type] || {})[a.rank]) || 0,
          label: bestAwardLabel(a),
          suggestion_code: s ? s.code : '',
          suggestion_title: s ? s.title : '',
          suggestion_name: s ? s.name : '',
        });
      }
      return sendJson(res, 200, out);
    }
    if (p === '/api/awards' && req.method === 'POST') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const b = await readBody(req);
      const type = String(b.type || '').trim();
      const period = String(b.period || '').trim();
      const rank = Number(b.rank);
      const suggestionId = Number(b.suggestion_id);
      if (!['monthly', 'yearly'].includes(type)) return sendJson(res, 400, { error: 'type harus "monthly" (Bulanan) atau "yearly" (Tahunan)' });
      if (type === 'monthly' && !/^\d{4}-(0[1-9]|1[0-2])$/.test(period)) return sendJson(res, 400, { error: 'Periode bulanan harus format YYYY-MM (contoh: 2026-12)' });
      if (type === 'yearly' && !/^\d{4}$/.test(period)) return sendJson(res, 400, { error: 'Periode tahunan harus format YYYY (contoh: 2026)' });
      if (![1, 2, 3].includes(rank)) return sendJson(res, 400, { error: 'Juara harus 1, 2, atau 3' });
      if (!Number.isInteger(suggestionId) || suggestionId <= 0) return sendJson(res, 400, { error: 'suggestion_id tidak valid' });
      const s = await store.getSuggestion(suggestionId);
      if (!s) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      // Pemenang harus sudah Approve DAN Implementasi Sudah.
      if (!['Disetujui', 'Selesai'].includes(s.status) || s.implementation_status !== 'sudah') {
        return sendJson(res, 400, { error: 'Pemenang harus saran yang sudah Approve dan Implementasi Sudah' });
      }
      const existing = await store.listAwards({ type, period });
      if (existing.some((x) => x.rank === rank)) return sendJson(res, 409, { error: `Juara ${rank} ${type === 'monthly' ? 'Bulanan' : 'Tahunan'} periode ${period} sudah ada` });
      if (existing.some((x) => x.suggestion_id === suggestionId)) return sendJson(res, 409, { error: 'Saran ini sudah menjadi pemenang pada periode dan jenis yang sama' });
      try {
        const a = await store.createAward({ type, period, rank, suggestion_id: suggestionId });
        const settings = await store.getRewardSettings();
        return sendJson(res, 201, { ...a, amount: Number((settings[type] || {})[rank]) || 0, label: bestAwardLabel(a), suggestion_code: s.code, suggestion_title: s.title, suggestion_name: s.name });
      } catch (e) {
        if (e.code === '23505') return sendJson(res, 409, { error: 'Juara untuk periode ini sudah ada' });
        throw e;
      }
    }
    const awardMatch = p.match(/^\/api\/awards\/(\d+)$/);
    if (awardMatch && req.method === 'DELETE') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const ok = await store.deleteAward(Number(awardMatch[1]));
      if (!ok) return sendJson(res, 404, { error: 'Penghargaan tidak ditemukan' });
      return sendJson(res, 200, { ok: true });
    }

    // --- Laporan ringkas (Admin) ---
    if (p === '/api/report' && req.method === 'GET') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const period = url.searchParams.get('period') || periodFor(new Date());
      const rows = await store.listSuggestions({ status: '', category: '', period, q: '' });
      const byStatus = {}, byDepartment = {}, byCategory = {};
      let totalReward = 0, implemented = 0, rewarded = 0;
      rows.forEach((r) => {
        byStatus[r.status] = (byStatus[r.status] || 0) + 1;
        byDepartment[r.department] = (byDepartment[r.department] || 0) + 1;
        byCategory[r.category] = (byCategory[r.category] || 0) + 1;
        if (r.implementation_status === 'sudah') implemented++;
        if (r.reward_status === 'sudah') rewarded++;
        totalReward += Number(r.total_reward) || 0;
      });
      return sendJson(res, 200, { period, period_label: periodLabel(period), total: rows.length, by_status: byStatus, by_department: byDepartment, by_category: byCategory, total_reward: totalReward, selesai: byStatus['Selesai'] || 0, implemented, rewarded });
    }

    // --- Pengaturan nominal reward Terbaik (HANYA Admin) ---
    // GET/PUT /api/admin/reward-settings. Nominal berlaku untuk periode
    // berikutnya; pemenang yang sudah dipilih memakai nominal dari
    // pengaturan saat ini (dinamis, bukan hardcode).
    if (p === '/api/admin/reward-settings' && req.method === 'GET') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const settings = await store.getRewardSettings();
      return sendJson(res, 200, { monthly: settings.monthly, yearly: settings.yearly, flat: rewardSettingsToFlat(settings) });
    }
    if (p === '/api/admin/reward-settings' && req.method === 'PUT') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const b = await readBody(req);
      const current = await store.getRewardSettings();
      const v = normalizeRewardSettingsInput(b, current);
      if (v.error) return sendJson(res, 400, { error: v.error });
      const saved = await store.setRewardSettings(v.settings);
      return sendJson(res, 200, { monthly: saved.monthly, yearly: saved.yearly, flat: rewardSettingsToFlat(saved) });
    }

    // --- Reset DB + Import data lama (HANYA Admin) ---
    // POST /api/admin/import — body teks CSV mentah (Content-Type
    // text/csv / text/plain) ATAU JSON { "csv": "...teks csv..." }.
    // Format import adalah CSV saja (bukan JSON). Validasi SEMUA baris
    // dulu; bila ada yang tidak valid, data lama TIDAK dihapus (400 +
    // pesan baris yang bermasalah). Bila valid: hapus semua suggestions
    // & awards (users/akun dipertahankan), lalu insert baris import
    // dengan code/period/created_at/status/score dari file (tidak
    // di-generate ulang).
    if (p === '/api/admin/import' && req.method === 'POST') {
      const viewer = await requireAuth(req, res, ['admin']);
      if (!viewer) return;
      const raw = await readRawBody(req);
      let csvText = raw;
      if (raw.trim().startsWith('{')) {
        try {
          const parsed = JSON.parse(raw);
          if (typeof parsed.csv !== 'string' || !parsed.csv.trim()) {
            return sendJson(res, 400, { error: 'Format import adalah CSV. Kirim teks CSV mentah atau JSON { "csv": "...teks csv..." }' });
          }
          csvText = parsed.csv;
        } catch (e) {
          return sendJson(res, 400, { error: 'Body tidak valid: kirim teks CSV mentah atau JSON { "csv": "...teks csv..." }' });
        }
      }
      let list;
      try { list = parseCsv(csvText); }
      catch (e) { return sendJson(res, 400, { error: e.message }); }
      if (!list.length) return sendJson(res, 400, { error: 'File import harus berisi daftar saran (tidak kosong)' });
      if (list.length > 500) return sendJson(res, 400, { error: 'File import maks. 500 saran' });
      const seenCodes = new Set();
      for (let i = 0; i < list.length; i++) {
        const err = validateImportRow(list[i], i, seenCodes);
        if (err) return sendJson(res, 400, { error: err });
      }
      const rows = list.map((r) => {
        const proposal = String(r.proposal).trim().slice(0, 2000);
        const base = { ...defaultSuggestion(), ...r };
        return {
          ...base,
          name: String(r.name).trim().slice(0, 100),
          nik: String(r.nik || '').trim(),
          department: String(r.department).trim().slice(0, 100),
          title: String(r.title || '').trim() || autoTitle(proposal),
          category: String(r.category).trim().toLowerCase(),
          current_condition: String(r.current_condition).trim().slice(0, 2000),
          proposal,
          benefit: String(r.benefit).trim().slice(0, 1000),
          supervisor_comment: String(r.supervisor_comment || '').trim(),
          committee_reason: String(r.committee_reason || '').trim(),
          committee_decision: String(r.committee_decision || '').trim(),
          status: r.status,
          code: String(r.code).trim(),
          period: String(r.period).trim(),
          created_at: new Date(r.created_at).toISOString(),
          completeness_score: (r.completeness_score === undefined || r.completeness_score === null)
            ? completenessScore(base) : Number(r.completeness_score),
          committee_total: Number(r.committee_total) || 0,
          effectiveness: ['belum', 'efektif', 'efektif_sebagian', 'tidak_efektif'].includes(r.effectiveness) ? r.effectiveness : 'belum',
          implementation_status: String(r.implementation_status || '').trim() === 'sudah' ? 'sudah' : (r.status === 'Selesai' ? 'sudah' : 'belum'),
          reward_status: String(r.reward_status || '').trim() === 'sudah' ? 'sudah' : 'belum',
          owner_user_id: null,
          owner_nik: '',
        };
      });
      const inserted = await store.resetAndImport(rows);
      const byStatus = {};
      let totalParticipation = 0;
      inserted.forEach((s) => {
        byStatus[s.status] = (byStatus[s.status] || 0) + 1;
        totalParticipation += Number(s.participation_reward) || 0;
      });
      return sendJson(res, 200, { imported: inserted.length, by_status: byStatus, total_participation_reward: totalParticipation });
    }

    // --- PDF Formulir Saran (Submitted) ---
    const pdfMatch = p.match(/^\/api\/suggestions\/(\d+)\/pdf$/);
    if (pdfMatch && req.method === 'GET') {
      const raw = await store.getSuggestion(Number(pdfMatch[1]));
      if (!raw) return sendJson(res, 404, { error: 'Saran tidak ditemukan' });
      const s = await enrichWithBestAwards(raw);
      let viewer = await getAuthUser(req);
      let allowed = false;
      if (viewer && (viewer.role === 'admin' || viewer.role === 'komite' || isOwnerOf(viewer, s))) allowed = true;
      if (!allowed && url.searchParams.get('token') && verifyPdfToken(url.searchParams.get('token'), s.id)) allowed = true;
      if (!allowed) {
        if (!viewer) return sendJson(res, 401, { error: 'Silakan login dulu untuk mengunduh PDF saran ini' });
        return sendJson(res, 403, { error: 'PDF ini hanya boleh diunduh pemilik saran, Komite, atau Admin' });
      }
      try {
        const buf = await generateSuggestionPdf(s, viewer);
        res.writeHead(200, {
          'Content-Type': 'application/pdf',
          'Content-Disposition': `attachment; filename="${s.code}.pdf"`,
          'Content-Length': buf.length,
        });
        return res.end(buf);
      } catch (e) {
        console.error('Gagal membuat PDF:', e.message);
        return sendJson(res, 500, { error: 'Gagal membuat PDF: ' + e.message });
      }
    }

    // File statis. Jalur tab (/admin, /monitor) membuka index.html
    // dengan tab yang sesuai — bukan 404.
    const TAB_PATHS = ['/admin', '/monitor', '/monitoring', '/ajukan', '/daftar', '/skema', '/login', '/register', '/beranda'];
    if (p === '/favicon.ico') {
      const buf = Buffer.from(FAVICON_ICO_BASE64, 'base64');
      res.writeHead(200, { 'Content-Type': 'image/x-icon', 'Content-Length': buf.length });
      return res.end(buf);
    }
    let filePath;
    if (TAB_PATHS.includes(p)) {
      filePath = path.join(PUBLIC_DIR, 'index.html');
    } else {
      filePath = path.join(PUBLIC_DIR, p === '/' ? 'index.html' : decodeURIComponent(p));
    }
    if (!filePath.startsWith(PUBLIC_DIR)) { res.writeHead(403); return res.end(); }
    if (fs.existsSync(filePath) && fs.statSync(filePath).isDirectory()) filePath = path.join(filePath, 'index.html');
    if (!fs.existsSync(filePath)) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Tidak ditemukan'); }
    res.writeHead(200, { 'Content-Type': MIME[path.extname(filePath)] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  } catch (e) {
    console.error(e);
    sendJson(res, 500, { error: String(e.message || e) });
  }
});

(async () => {
  try {
    await store.init();
    if (!SESSION_SECRET_FROM_ENV) console.warn('PERINGATAN: SESSION_SECRET tidak di-set — token sesi memakai secret acak dan tidak persisten antar-restart. Set SESSION_SECRET di Render.');
    await ensureBootstrapAdmin();
    await ensureSeedAccounts();
  } catch (e) {
    console.error('Gagal menyiapkan penyimpanan data:', e.message);
    if (DATABASE_URL) {
      console.error('Periksa DATABASE_URL di Render (Neon) lalu deploy ulang. Server tidak dijalankan.');
      process.exit(1);
    }
    throw e;
  }
  server.listen(PORT, () => console.log(`Suggestion System IPP (${store.kind}) berjalan di http://localhost:${PORT}`));
})();
