// Frontend Suggestion System IPP — memakai API di server.js
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

let scheme = null;
let suggestions = [];
let currentDetail = null;
let currentAdmin = null;
let editingId = null;
let attachmentFile = { data: '', name: '', type: '' };
let currentUser = null;
let lastCreatedId = null;
let lastPdfToken = null;

// --- Dashboard Admin/Komite (/admin) ---
let dashSuggestions = [];
let dashFilter = { q: '', statuses: null, status: '', category: '', department: '', period: '' };
let dashView = 'dashboard';
let dashSort = { key: 'created_at', dir: 'desc' };
let dashPage = 1;
const DASH_PAGE_SIZE = 10;
let listSort = 'new';
let listPage = 1;
const LIST_PAGE_SIZE = 12;
let usersCache = [];
let usersFilter = { q: '', role: '', sort: 'name' };

// Urutkan baris berdasarkan kunci; dipakai tabel dashboard & pengguna.
function sortRows(rows, key, dir) {
  const d = dir === 'asc' ? 1 : -1;
  const val = (r) => {
    if (key === 'total_reward') return Number(r.total_reward) || 0;
    if (key === 'created_at') return new Date(r.created_at || 0).getTime();
    return String(r[key] ?? '').toLowerCase();
  };
  return [...rows].sort((a, b) => {
    const va = val(a), vb = val(b);
    if (va < vb) return -1 * d;
    if (va > vb) return 1 * d;
    return 0;
  });
}
// HTML pager kecil: "Menampilkan X–Y dari Z • Halaman p/n" + Sebelumnya/Berikutnya.
function renderPager(el, page, pageSize, total, onPage) {
  if (!el) return;
  const pages = Math.max(1, Math.ceil(total / pageSize));
  const cur = Math.min(Math.max(1, page), pages);
  const from = total ? (cur - 1) * pageSize + 1 : 0;
  const to = Math.min(total, cur * pageSize);
  el.innerHTML = `<span class="page-info">Menampilkan ${from}–${to} dari ${total} • Halaman ${cur}/${pages}</span>
    <button type="button" class="secondary pager-btn" data-pg="prev" ${cur <= 1 ? 'disabled' : ''}>‹ Sebelumnya</button>
    <button type="button" class="secondary pager-btn" data-pg="next" ${cur >= pages ? 'disabled' : ''}>Berikutnya ›</button>`;
  el.querySelectorAll('.pager-btn').forEach((b) => b.addEventListener('click', () => {
    onPage(b.dataset.pg === 'prev' ? cur - 1 : cur + 1);
  }));
}
const MONTH_NAMES_ID = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'];
function dashPeriodFor(d) {
  let y = d.getFullYear(), m = d.getMonth() + 1;
  if (d.getDate() > 25 || (d.getDate() === 25 && d.getHours() >= 17)) { m++; if (m > 12) { m = 1; y++; } }
  return `${y}-${String(m).padStart(2, '0')}`;
}
function dashPeriodLabel(p) {
  const [y, m] = String(p || '').split('-');
  const idx = Number(m) - 1;
  return idx >= 0 && idx < 12 ? `${MONTH_NAMES_ID[idx]} ${y}` : p;
}

const DEPARTMENTS_FALLBACK = ['Produksi', 'Quality', 'Warehouse Material', 'Warehouse Finished Goods', 'Delivery', 'Purchase', 'Marketing', 'Engineering', 'HR/GA', 'PPIC', 'Lainnya'];
function maskNik(nik) {
  const v = String(nik || '');
  if (!v) return '-';
  if (v.length <= 4) return '****';
  return '****' + v.slice(-4);
}

async function api(path, opts) {
  const res = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan');
  return data;
}
function isStaff() { return currentUser && (currentUser.role === 'komite' || currentUser.role === 'admin'); }
function isAdmin() { return currentUser && currentUser.role === 'admin'; }
function roleLabel(role) { return { user: 'Pengusul', komite: 'Komite', admin: 'Admin' }[role] || role; }
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
function fmtRp(n) {
  return 'Rp' + Number(n || 0).toLocaleString('id-ID');
}
function fmtDate(iso) {
  if (!iso) return '-';
  return new Date(iso).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}

// --- Rumus kelengkapan & reward (SAMA PERSIS dengan server.js) ---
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
function isValidImageDataUri(v) {
  if (typeof v !== 'string') return false;
  const m = v.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  if (!m) return false;
  const bytes = Math.floor(m[2].length * 3 / 4);
  return bytes >= 20 && bytes <= 250 * 1024;
}
function isValidUrl(v) {
  try {
    const u = new URL(String(v).trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch (_) { return false; }
}
function attachmentOk(v) { return isValidImageDataUri(v) || isValidUrl(v); }
function participationReward(score, status) {
  // FLAT Rp5.000 bila saran layak (skor kelengkapan >= 2); skor 0-1 = Rp0.
  // Saran yang DITOLAK (status 'Belum Diterima') tidak mendapat reward
  // partisipasi (Rp0) — berapapun skor kelengkapannya.
  if (score <= 1) return 0;
  if (status === 'Belum Diterima') return 0;
  return 5000;
}
function computeRewards(s) {
  // Alur sederhana: tidak ada lagi reward Diterima (skor komite) atau
  // Terbukti (efektivitas). Total reward = partisipasi + juara Terbaik
  // (bila saran ini pemenang; best_reward diisi server dari pengaturan
  // saat ini — bukan hardcode).
  const p = participationReward(Number(s.completeness_score) || 0, s.status);
  const best = Number(s.best_reward) || 0;
  return { participation: p, accepted: 0, proven: 0, best, total: p + best };
}
function implLabel(v) { return v === 'sudah' ? 'Sudah' : 'Belum'; }
function statusBadge(status) {
  const map = {
    'Selesai': 'green', 'Disetujui': 'green', 'Pelaksanaan': 'teal',
    'Evaluasi': 'teal', 'Penilaian Komite': 'amber', 'Review Atasan': 'amber',
    'Verifikasi': 'amber', 'Revisi': 'amber', 'Ditunda': 'grey',
    'Belum Diterima': 'red', 'Diajukan': 'grey',
  };
  return `<span class="badge ${map[status] || 'grey'}">${escapeHtml(status)}</span>`;
}
const LEGACY_THEME_MAP = { safety: 'safety', kualitas: 'quality', efisiensi: 'cost', produktivitas: 'productivity', lingkungan: 'environment', 'tempat-kerja': 'moral', lainnya: 'lainnya' };
function categoryName(id) {
  const mapped = LEGACY_THEME_MAP[String(id || '')] || String(id || '');
  const c = (scheme?.categories || []).find((x) => x.id === mapped);
  if (c) return c.name;
  return mapped === 'lainnya' ? 'Lainnya' : (mapped || '-');
}

// --- Sticky header/sidebar: ukur tinggi header + nav staf yang sedang
// tampil, simpan ke CSS var supaya sidebar dashboard menempel tepat di
// bawahnya (tidak tertutup header/nav) di semua lebar layar. ---
function syncStickyOffsets() {
  const topbar = $('.topbar');
  const nav = $('.mainnav');
  const topH = topbar ? Math.ceil(topbar.getBoundingClientRect().height) : 68;
  const navVisible = nav && !nav.hidden && nav.style.display !== 'none' && nav.offsetHeight > 0;
  const navH = navVisible ? Math.ceil(nav.getBoundingClientRect().height) : 0;
  const root = document.documentElement.style;
  root.setProperty('--topbar-h', topH + 'px');
  root.setProperty('--dash-top', (topH + navH + 12) + 'px');
}
window.addEventListener('resize', syncStickyOffsets);

// --- Sidebar dashboard bisa di-collapse/expand (preferensi tersimpan) ---
const DASH_COLLAPSED_KEY = 'ipp-dash-collapsed';
function applyDashCollapsed(collapsed) {
  const dash = $('#admin-dashboard');
  if (!dash) return;
  dash.classList.toggle('collapsed', !!collapsed);
  const btn = $('#dash-collapse');
  if (btn) {
    btn.textContent = collapsed ? '›' : '‹';
    btn.setAttribute('aria-expanded', String(!collapsed));
    btn.title = collapsed ? 'Lebarkan sidebar' : 'Ciutkan sidebar';
  }
  try { localStorage.setItem(DASH_COLLAPSED_KEY, collapsed ? '1' : '0'); } catch (_) {}
}
function initDashCollapsed() {
  let collapsed = false;
  try { collapsed = localStorage.getItem(DASH_COLLAPSED_KEY) === '1'; } catch (_) {}
  // Di HP sidebar jadi menu atas — collapse tidak diterapkan di sana.
  if (window.innerWidth <= 860) collapsed = false;
  applyDashCollapsed(collapsed);
}

// --- Tabs — nav hanya tampil di halaman staf (/monitor, /admin) ---
const TAB_PATHS = { submit: '/', list: '/monitor', scheme: '/skema', admin: '/admin', login: '/login', register: '/register' };
function showTab(name, push) {
  if (!['submit', 'list', 'scheme', 'admin', 'login', 'register'].includes(name)) name = 'submit';
  const nav = $('.mainnav');
  // Di halaman pengusul (/) dan halaman auth (/login, /register) nav
  // disembunyikan sepenuhnya — tidak ada button.active di main page.
  // Nav hanya tampil di halaman staf (/monitor, /skema, /admin).
  // nav sudah hidden di HTML sejak awal (tanpa menunggu JS) supaya tidak
  // berkedip saat load; di sini hanya diputuskan tampil/tidak per tab.
  if (nav) {
    if (name === 'submit' || name === 'login' || name === 'register') {
      nav.setAttribute('hidden', '');
      nav.style.display = 'none';
    } else {
      nav.removeAttribute('hidden');
      nav.style.display = 'flex';
    }
  }
  $$('.mainnav button').forEach((x) => x.classList.toggle('active', !['submit', 'login', 'register'].includes(name) && x.dataset.tab === name));
  $$('.tab').forEach((t) => t.classList.remove('active'));
  const tabId = (name === 'login' || name === 'register') ? 'tab-auth' : 'tab-' + name;
  $('#' + tabId).classList.add('active');
  if (name === 'login' || name === 'register') setAuthMode(name);
  if (name === 'list') loadList();
  if (name === 'scheme') renderScheme();
  if (name === 'admin') { applyRoleVisibility(); if (isStaff()) loadDashboard(); if (isAdmin()) { loadUsers(); } }
  if (push && history.replaceState) history.replaceState(null, '', TAB_PATHS[name]);
  window.scrollTo({ top: 0 });
  requestAnimationFrame(syncStickyOffsets);
}
$$('.mainnav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.goto, true)));
(function initTab() {
  const fromPath = { '/admin': 'admin', '/monitor': 'list', '/monitoring': 'list', '/daftar': 'list', '/skema': 'scheme', '/ajukan': 'submit', '/login': 'login', '/register': 'register' }[location.pathname];
  const fromHash = (location.hash || '').replace('#', '');
  showTab(fromPath || fromHash || 'submit', false);
})();

// --- Skema ---
async function loadScheme() {
  scheme = await api('/api/scheme');
  const sel = $('#category-select');
  sel.innerHTML = '<option value="">— Pilih tema —</option>' + scheme.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const fcat = $('#filter-category');
  fcat.innerHTML = '<option value="">Semua tema</option>' + scheme.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const departments = scheme.departments || DEPARTMENTS_FALLBACK;
  const dsel = $('#department-select');
  if (dsel) dsel.innerHTML = '<option value="">— Pilih departemen —</option>' + departments
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  if (dsel) dsel.addEventListener('change', toggleDepartmentOther);
  toggleDepartmentOther();
  const rsel = $('#register-department');
  if (rsel) {
    rsel.innerHTML = '<option value="">— Pilih departemen —</option>' + departments
      .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    rsel.addEventListener('change', () => {
      const wrap = $('#register-department-other-wrap');
      const other = $('#register-department-other');
      if (!wrap) return;
      const isOther = rsel.value === 'Lainnya';
      wrap.classList.toggle('hidden', !isOther);
      if (other) other.required = isOther;
      if (!isOther && other) other.value = '';
    });
  }
  const usel = $('#user-department');
  if (usel) usel.innerHTML = '<option value="">— (opsional) —</option>' + departments
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  const fstat = $('#filter-status');
  fstat.innerHTML = '<option value="">Semua status</option>' + scheme.statuses
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  // Filter tabel dashboard Admin (isinya sama dengan filter Daftar Saran).
  const dstat = $('#dash-status');
  if (dstat) dstat.innerHTML = '<option value="">Semua status</option>' + scheme.statuses
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  const dcat = $('#dash-category');
  if (dcat) dcat.innerHTML = '<option value="">Semua tema</option>' + scheme.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const ddept = $('#dash-department');
  if (ddept) ddept.innerHTML = '<option value="">Semua departemen</option>' + departments
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  const fdept = $('#filter-department');
  if (fdept) fdept.innerHTML = '<option value="">Semua departemen</option>' + departments
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  // Panel penilaian sederhana tidak memakai skor komite lagi.
}
function toggleDepartmentOther() {
  const dsel = $('#department-select');
  const wrap = $('#department-other-wrap');
  const other = $('#department-other');
  if (!dsel || !wrap) return;
  const isOther = dsel.value === 'Lainnya';
  wrap.classList.toggle('hidden', !isOther);
  if (other) other.required = isOther;
  if (!isOther && other) other.value = '';
}
function renderScheme() {
  if (!scheme) return;
  $('#scheme-categories').innerHTML = scheme.categories.map((c) =>
    `<div class="theme-card"><span class="theme-ico">${escapeHtml(c.name.charAt(0))}</span><div><b>${escapeHtml(c.name)}</b><span class="muted">${escapeHtml(c.example)}</span></div></div>`).join('');
  $('#scheme-workflow').innerHTML = scheme.workflow.map((w) =>
    `<div class="flow-step"><span class="flow-num">${w.n}</span><b>${escapeHtml(w.name)}</b><span class="muted">${escapeHtml(w.actor)}</span><span class="flow-sla">${escapeHtml(w.sla)}</span></div>`).join('');
  $('#scheme-komite').innerHTML = (scheme.peran_komite || []).map((v) =>
    `<div class="role-card"><b>${escapeHtml(v.name)}</b><span class="muted">${escapeHtml(v.detail)}</span></div>`).join('');
  $('#scheme-participation').innerHTML = scheme.participation_table.map((r) =>
    `<tr><td>${escapeHtml(r.score)}</td><td>${fmtRp(r.reward)}</td><td>${escapeHtml(r.note)}</td></tr>`).join('') +
    scheme.completeness_items.map((it, i) => `<tr><td colspan="3">${i + 1}. ${escapeHtml(it)} — 1 poin</td></tr>`).join('');
  $('#scheme-participation-note').textContent = scheme.participation_note;
  // Reward Terbaik Bulanan/Tahunan — nominal DINAMIS dari /api/scheme
  // (diatur Admin di Pengaturan Reward). Partisipasi tetap flat Rp5.000.
  const rw = scheme.rewards || {};
  const rows = [];
  (rw.monthly || []).forEach((r) => rows.push(`<tr><td>Terbaik Bulanan — Juara ${r.rank}</td><td>${fmtRp(r.amount)}</td><td>Saran Approve + Implementasi Sudah, dipilih Admin per periode bulanan.</td></tr>`));
  (rw.yearly || []).forEach((r) => rows.push(`<tr><td>Terbaik Tahunan — Juara ${r.rank}</td><td>${fmtRp(r.amount)}</td><td>Saran Approve + Implementasi Sudah, dipilih Admin per periode tahunan.</td></tr>`));
  rows.push(`<tr><td>Total Reward</td><td>Partisipasi + Terbaik (bila menang)</td><td>Saran yang ditolak (Reject) tidak mendapat reward (Rp0).</td></tr>`);
  rows.push(`<tr><td>Status Reward</td><td>Dicatat Sudah / Belum oleh Komite</td><td>Reward partisipasi sudah diberikan atau belum.</td></tr>`);
  $('#scheme-rewards').innerHTML = rows.join('');
  const c = scheme.cutoff;
  $('#scheme-cutoff').innerHTML = `
    <tr><td><b>Cutoff pengajuan</b></td><td>${escapeHtml(c.pengajuan)}</td></tr>
    <tr><td><b>Rapat komite</b></td><td>${escapeHtml(c.rapat_komite)}</td></tr>
    <tr><td><b>Pengumuman</b></td><td>${escapeHtml(c.pengumuman)}</td></tr>
    <tr><td><b>Pelaksanaan</b></td><td>${escapeHtml(c.pelaksanaan)}</td></tr>
    <tr><td><b>Pembayaran reward</b></td><td>${escapeHtml(c.pembayaran_reward)}</td></tr>`;
}

// --- Formulir: skor kelengkapan live ---
function formData() {
  const f = new FormData($('#suggest-form'));
  return {
    name: f.get('name') || '', department: f.get('department') || '',
    category: f.get('category') || '', current_condition: f.get('current_condition') || '',
    proposal: f.get('proposal') || '', benefit: f.get('benefit') || '',
    attachment: attachmentFile.data || (f.get('attachment') || ''),
  };
}
function renderAttachmentPreview() {
  const box = $('#attachment-preview');
  if (!box) return;
  if (attachmentFile.data) {
    box.classList.remove('hidden');
    $('#attachment-preview-img').src = attachmentFile.data;
    const kb = Math.round(attachmentFile.data.length * 3 / 4 / 1024);
    $('#attachment-preview-name').textContent = `${attachmentFile.name} (${kb} KB)`;
    const info = $('#attachment-info');
    if (info) info.textContent = attachmentFile.compressionInfo || '';
  } else {
    box.classList.add('hidden');
    $('#attachment-preview-img').removeAttribute('src');
    $('#attachment-preview-name').textContent = '';
    const info2 = $('#attachment-info');
    if (info2) info2.textContent = '';
  }
}
$('#attachment-file').addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  $('#form-error').textContent = '';
  if (!file) return;
  const okTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!okTypes.includes(file.type)) {
    $('#form-error').textContent = 'File bukti harus gambar JPG, PNG, atau WebP.';
    e.target.value = '';
    return;
  }
  try {
    attachmentFile = await compressImageFile(file);
    renderAttachmentPreview();
  } catch (err) {
    $('#form-error').textContent = err.message || 'Gagal mengompres file bukti.';
    e.target.value = '';
    attachmentFile = { data: '', name: '', type: '' };
    renderAttachmentPreview();
  }
});
// Kompresi gambar otomatis di browser (canvas) SEBELUM disimpan ke database:
// resize maks 1000 px (jaga rasio), convert ke JPEG kualitas 0.75 (PNG kecil
// <=100 KB dipertahankan apa adanya), target hasil maks ~200 KB, batas keras
// server 250 KB. Bila setelah 2x percobaan masih >250 KB, tolak file itu.
function readFileAsDataURL(blob) {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result || ''));
    r.onerror = () => reject(new Error('Gagal membaca file bukti.'));
    r.readAsDataURL(blob);
  });
}
function loadImageBitmap(file) {
  if (window.createImageBitmap) return createImageBitmap(file);
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => { URL.revokeObjectURL(url); resolve(img); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('File gambar tidak dapat dibaca.')); };
    img.src = url;
  });
}
async function compressImageFile(file) {
  const origKB = Math.round(file.size / 1024);
  // PNG kecil sudah hemat: pertahankan apa adanya (transparansi aman).
  if (file.type === 'image/png' && file.size <= 100 * 1024) {
    const data = await readFileAsDataURL(file);
    return { data, name: file.name, type: file.type, originalKB: origKB, compressedKB: origKB, compressionInfo: 'Foto ' + origKB + ' KB (sudah kecil, tidak dikompres).' };
  }
  const img = await loadImageBitmap(file);
  const w0 = img.width || img.naturalWidth, h0 = img.height || img.naturalHeight;
  if (!w0 || !h0) throw new Error('File gambar tidak dapat dibaca.');
  for (const cfg of [[1000, 0.75], [800, 0.6]]) {
    const maxDim = cfg[0], quality = cfg[1];
    const scale = Math.min(1, maxDim / Math.max(w0, h0));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(w0 * scale));
    canvas.height = Math.max(1, Math.round(h0 * scale));
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((res) => canvas.toBlob(res, 'image/jpeg', quality));
    if (!blob) continue;
    if (blob.size <= 200 * 1024) {
      const data = await readFileAsDataURL(blob);
      const kb = Math.round(blob.size / 1024);
      const origLabel = origKB >= 1024 ? (origKB / 1024).toFixed(1) + ' MB' : origKB + ' KB';
      return { data, name: file.name.replace(/\.[^.]+$/, '') + '.jpg', type: 'image/jpeg', originalKB: origKB, compressedKB: kb, compressionInfo: 'Foto dikompres ' + origLabel + ' -> ' + kb + ' KB (maks. 1000 px, JPEG ' + Math.round(quality * 100) + '%).' };
    }
  }
  throw new Error('Foto masih lebih dari 250 KB setelah dikompres. Pilih foto lain yang lebih kecil / resolusi lebih rendah.');
}
$('#attachment-remove').addEventListener('click', () => {
  attachmentFile = { data: '', name: '', type: '' };
  $('#attachment-file').value = '';
  renderAttachmentPreview();
});
$('#cancel-revise').addEventListener('click', () => {
  editingId = null;
  resetForm();
});
function resetForm() {
  $('#suggest-form').reset();
  attachmentFile = { data: '', name: '', type: '' };
  renderAttachmentPreview();
  $('#submit-btn').textContent = 'Kirim Saran';
  $('#form-title').textContent = 'Formulir Saran Perbaikan';
  $('#cancel-revise').classList.add('hidden');
  toggleDepartmentOther();
}
function prefillFormForRevision(s) {
  const f = $('#suggest-form');
  f.name.value = s.name || '';
  const depts = scheme.departments || DEPARTMENTS_FALLBACK;
  const stdDepts = depts.filter((d) => d !== 'Lainnya');
  // Departemen lama (di luar daftar baru) dianggap sebagai "Lainnya".
  if (stdDepts.includes(s.department)) {
    f.department.value = s.department;
    f.department_other.value = '';
  } else if (s.department) {
    f.department.value = 'Lainnya';
    f.department_other.value = s.department;
  } else {
    f.department.value = '';
    f.department_other.value = '';
  }
  toggleDepartmentOther();
  f.category.value = s.category || '';
  f.current_condition.value = s.current_condition || '';
  f.proposal.value = s.proposal || '';
  f.benefit.value = s.benefit || '';
  if (s.attachment && String(s.attachment).startsWith('data:image/')) {
    attachmentFile = { data: s.attachment, name: s.attachment_name || 'bukti.png', type: s.attachment_type || 'image/png', originalKB: Math.round(s.attachment.length * 3 / 4 / 1024), compressedKB: Math.round(s.attachment.length * 3 / 4 / 1024), compressionInfo: '' };
    f.attachment.value = '';
  } else {
    attachmentFile = { data: '', name: '', type: '' };
    f.attachment.value = s.attachment || '';
  }
  $('#attachment-file').value = '';
  renderAttachmentPreview();
  editingId = s.id;
  $('#submit-btn').textContent = 'Simpan Revisi';
  $('#form-title').textContent = `Revisi Saran — ${s.code}`;
  $('#cancel-revise').classList.remove('hidden');
  $('#success-card').classList.add('hidden');
  $('#form-card').classList.remove('hidden');
  showTab('submit', true);
  $('#form-card').scrollIntoView({ behavior: 'smooth' });
}
$('#suggest-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#form-error').textContent = '';
  const f = new FormData(e.target);
  if (f.get('department') === 'Lainnya' && !String(f.get('department_other') || '').trim()) { $('#form-error').textContent = 'Departemen Lainnya wajib diisi.'; return; }
  const body = {
    name: f.get('name'), department: f.get('department'), department_other: f.get('department_other') || '',
    category: f.get('category'),
    current_condition: f.get('current_condition'), proposal: f.get('proposal'),
    benefit: f.get('benefit'),
    attachment: attachmentFile.data || (f.get('attachment') || ''),
    attachment_name: attachmentFile.name || '', attachment_type: attachmentFile.type || '',
  };
  try {
    let s;
    if (editingId) {
      const revisable = (({ name, category, department, department_other, current_condition, proposal, benefit, attachment, attachment_name, attachment_type }) =>
        ({ name, category, department, department_other, current_condition, proposal, benefit, attachment, attachment_name, attachment_type }))(body);
      s = await api(`/api/suggestions/${editingId}`, { method: 'PUT', body: JSON.stringify(revisable) });
      editingId = null;
      $('#submit-btn').textContent = 'Kirim Saran';
      $('#form-title').textContent = 'Formulir Saran Perbaikan';
      $('#cancel-revise').classList.add('hidden');
    } else {
      s = await api('/api/suggestions', { method: 'POST', body: JSON.stringify(body) });
    }
    lastCreatedId = s.id;
    lastPdfToken = s.pdf_token || null;
    const trackInput = $('#track-code');
    if (trackInput) trackInput.value = s.code;
    $('#form-card').classList.add('hidden');
    $('#success-card').classList.remove('hidden');
    $('#success-code').textContent = s.code;
    $('#success-detail').textContent = `${s.title} • Periode ${s.period_label}`;
    $('#success-pdf').classList.remove('hidden');
    $('#success-card').scrollIntoView({ behavior: 'smooth' });
  } catch (err) { $('#form-error').textContent = err.message; }
});
$('#new-suggestion').addEventListener('click', () => {
  $('#success-card').classList.add('hidden');
  $('#form-card').classList.remove('hidden');
  resetForm();
});

// --- Autentikasi & role ---
async function loadMe() {
  try { currentUser = await api('/api/auth/me'); }
  catch (_) { currentUser = null; }
}
function updateAuthUI() {
  const st = $('#auth-status');
  if (st) st.textContent = currentUser
    ? `Masuk sebagai ${currentUser.name} (${roleLabel(currentUser.role)})`
    : 'Belum login — pengajuan tanpa login tetap bisa';
  $('#btn-login').classList.toggle('hidden', !!currentUser);
  $('#btn-register').classList.toggle('hidden', !!currentUser);
  $('#btn-logout').classList.toggle('hidden', !currentUser);
  // Tombol Dashboard di header — HANYA untuk Komite/Admin yang login.
  // Tamu yang belum login tidak melihatnya, dan main page tetap bersih
  // tanpa nav staf (nav hanya tampil di halaman staf lewat showTab).
  const dashBtn = $('#btn-dashboard');
  if (dashBtn) {
    dashBtn.classList.toggle('hidden', !isStaff());
    dashBtn.textContent = isAdmin() ? 'Dashboard Admin' : 'Dashboard Komite';
  }
  const mineBtn = $('#btn-mine');
  if (mineBtn) mineBtn.classList.toggle('hidden', !(currentUser && currentUser.role === 'user'));
  const mineWrap = $('#filter-mine-wrap');
  if (mineWrap) mineWrap.classList.toggle('hidden', !currentUser);
  const listBadge = $('#list-role-badge');
  if (listBadge) {
    listBadge.textContent = currentUser ? `${roleLabel(currentUser.role)}: ${currentUser.name}` : 'Publik — daftar terbuka untuk semua';
    listBadge.className = 'role-badge ' + (isAdmin() ? 'gold' : isStaff() ? 'teal' : 'grey');
  }
  // Badge role aktif di header — hanya menampilkan role sesi yang sebenarnya
  // (role ditegakkan server; tidak ada pemilih role di client).
  const topRole = $('#top-role-badge');
  if (topRole) {
    topRole.classList.toggle('hidden', !currentUser);
    topRole.textContent = currentUser ? roleLabel(currentUser.role) : '';
    topRole.className = 'role-badge ' + (isAdmin() ? 'gold' : isStaff() ? 'teal' : 'grey');
  }
  updateTopNotif();
  // Pengusul yang login: isi Nama otomatis dari akunnya (bila form masih kosong).
  if (currentUser && currentUser.name) {
    const nameInput = document.querySelector('#suggest-form [name="name"]');
    if (nameInput && !nameInput.value.trim()) nameInput.value = currentUser.name;
    const deptSel = $('#department-select');
    if (deptSel && !deptSel.value && currentUser.department) {
      const depts = scheme?.departments || DEPARTMENTS_FALLBACK;
      if (depts.includes(currentUser.department)) deptSel.value = currentUser.department;
      toggleDepartmentOther();
    }
  }
  applyRoleVisibility();
}
// --- Header: chip cutoff, pencarian global kode, notifikasi antrian ---
function updateCutoffChip() {
  const el = $('#top-cutoff-chip');
  if (!el) return;
  const now = new Date();
  const period = dashPeriodLabel(dashPeriodFor(now));
  el.textContent = `Cutoff 25 ${period.split(' ')[0]} • 17.00`;
  el.title = `Pengajuan periode ${period} ditutup tanggal 25 pukul 17.00; rapat komite maks. tanggal 7, pengumuman tanggal 10 bulan berikutnya.`;
}
function updateTopNotif() {
  const el = $('#top-notif');
  if (!el) return;
  const pending = isStaff()
    ? dashSuggestions.filter((s) => ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'].includes(s.status)).length
    : 0;
  el.classList.toggle('hidden', !(isStaff() && pending > 0));
  el.textContent = pending ? `⏳ ${pending} menunggu keputusan` : '';
}
const _topNotif = $('#top-notif');
if (_topNotif) _topNotif.addEventListener('click', () => { showTab('admin', true); switchDashView('queue'); });
const _globalSearch = $('#global-search');
if (_globalSearch) _globalSearch.addEventListener('submit', (e) => {
  e.preventDefault();
  const v = ($('#global-search-input').value || '').trim();
  if (!v) return;
  if (/^SS-IPP-\d{6}-\d{3}$/i.test(v)) {
    $('#track-code').value = v.toUpperCase();
    trackByCode();
  } else {
    showTab('list', true);
    const q = $('#filter-q');
    if (q) q.value = v;
    listPage = 1;
    loadList();
  }
});
const _heroTrackFocus = $('#hero-track-focus');
if (_heroTrackFocus) _heroTrackFocus.addEventListener('click', () => {
  const inp = $('#global-search-input');
  if (inp) { inp.focus(); inp.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
});
function applyRoleVisibility() {
  const staff = isStaff();
  const admin = isAdmin();
  // Panel Admin & Komite hanya untuk Komite/Admin.
  const gate = $('#admin-gate');
  if (gate) gate.classList.toggle('hidden', staff);
  const gateDesc = $('#admin-gate-desc');
  const gateLogin = $('#admin-gate-login');
  if (gateDesc) {
    gateDesc.textContent = !currentUser
      ? 'Panel ini hanya untuk Komite dan Admin. Silakan login dulu dengan akun Komite/Admin.'
      : `Anda login sebagai ${currentUser.name} (${roleLabel(currentUser.role)}). Halaman ini hanya untuk Komite dan Admin — hubungi Admin bila Anda perlu akses Komite.`;
  }
  if (gateLogin) gateLogin.classList.toggle('hidden', !!currentUser && !staff);
  const panelWrap = $('#admin-panel');
  if (panelWrap && !staff) {
    panelWrap.classList.add('hidden');
    const rc = $('#review-card');
    if (rc && rc.classList.contains('review-modal')) closeReviewModal();
  }
  // Dashboard eksklusif: hanya tampil untuk staf yang login; gate login
  // tetap tampil bila belum login. Mode dashboard melebarkan konten dan
  // menyembunyikan banner pengusul supaya tampilannya jelas berbeda.
  const dash = $('#admin-dashboard');
  if (dash) dash.classList.toggle('hidden', !staff);
  document.body.classList.toggle('dash-mode', staff && $('#tab-admin') && $('#tab-admin').classList.contains('active'));
  if (staff && currentUser) {
    const badge = $('#dash-role-badge');
    if (badge) {
      badge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE';
      badge.classList.toggle('komite', !admin);
    }
    const nm = $('#dash-user-name');
    if (nm) nm.textContent = currentUser.name || currentUser.username;
    const uid = $('#dash-user-id');
    if (uid) uid.textContent = `${currentUser.username}${currentUser.department ? ' • ' + currentUser.department : ''}`;
    const title = $('#dash-title');
    if (title) title.textContent = admin ? 'Dashboard Administrator' : 'Dashboard Komite';
    const roleDesc = $('#dash-role-desc');
    if (roleDesc) roleDesc.textContent = admin
      ? 'Akses penuh: verifikasi, pengguna, import, laporan, pengaturan reward, terbaik.'
      : 'Penilaian: komentar, Approve / Reject, implementasi & reward.';
    const headBadge = $('#dash-header-badge');
    if (headBadge) {
      headBadge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE';
      headBadge.className = 'role-badge ' + (admin ? 'gold' : 'teal');
    }
    const panelBadge = $('#panel-role-badge');
    if (panelBadge) {
      panelBadge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE';
      panelBadge.className = 'role-badge ' + (admin ? 'gold' : 'teal');
    }
    const meta = $('#dash-meta');
    if (meta) {
      const now = new Date();
      meta.textContent = `${now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • Periode berjalan ${dashPeriodLabel(dashPeriodFor(now))} • Cutoff pengajuan tanggal 25 pukul 17.00`;
    }
  }
  // Field khusus Admin disembunyikan + dinonaktifkan untuk Komite.
  $$('[data-admin-only]').forEach((el) => {
    const isCard = el.id === 'users-card' || el.id === 'report-card' || el.id === 'import-card';
    if (isCard) { el.classList.toggle('hidden', !admin); return; }
    el.classList.toggle('hidden', !admin);
    el.querySelectorAll('input, select, textarea, button').forEach((i) => { i.disabled = !admin; });
  });
  const exp = $('#export-csv');
  if (exp) exp.disabled = !staff;
  // Bila staf sudah login dan sedang di tab admin, muat data dashboard.
  if (staff && $('#tab-admin') && $('#tab-admin').classList.contains('active')) loadDashboard();
}
function setAuthMode(mode) {
  $('#auth-title').textContent = mode === 'register' ? 'Daftar Akun' : 'Masuk';
  const sub = $('#auth-subtitle');
  if (sub) sub.textContent = mode === 'register'
    ? 'Buat akun Pengusul dengan NIK — akun Komite hanya dibuat oleh Admin.'
    : 'Masuk dengan NIK (pengusul) atau username (komite/admin).';
  $('#login-form').classList.toggle('hidden', mode !== 'login');
  $('#register-form').classList.toggle('hidden', mode !== 'register');
  const tl = $('#auth-tab-login'), tr = $('#auth-tab-register');
  if (tl) tl.classList.toggle('active', mode === 'login');
  if (tr) tr.classList.toggle('active', mode === 'register');
}
function showAuth(mode) {
  showTab(mode === 'register' ? 'register' : 'login', true);
}
$('#btn-login').addEventListener('click', () => showAuth('login'));
const _mineBtn = $('#btn-mine');
if (_mineBtn) _mineBtn.addEventListener('click', () => {
  showTab('list', true);
  const mineBox = $('#filter-mine');
  if (mineBox) { mineBox.checked = true; }
  loadList();
});
const _dashBtn = $('#btn-dashboard');
if (_dashBtn) _dashBtn.addEventListener('click', () => showTab('admin', true));
const _collapseBtn = $('#dash-collapse');
if (_collapseBtn) _collapseBtn.addEventListener('click', () => {
  const dash = $('#admin-dashboard');
  applyDashCollapsed(dash ? !dash.classList.contains('collapsed') : false);
});
$('#btn-register').addEventListener('click', () => showAuth('register'));
$('#admin-gate-login').addEventListener('click', () => showAuth('login'));
$('#auth-tab-login').addEventListener('click', () => showAuth('login'));
$('#auth-tab-register').addEventListener('click', () => showAuth('register'));
async function doLogout() {
  try { await api('/api/auth/logout', { method: 'POST', body: '{}' }); } catch (_) {}
  currentUser = null; lastCreatedId = null; lastPdfToken = null;
  dashSuggestions = [];
  document.body.classList.remove('dash-mode');
  updateAuthUI(); loadList();
  showTab('submit', true);
}
$('#btn-logout').addEventListener('click', doLogout);
$('#dash-logout').addEventListener('click', doLogout);
$('#login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  const f = new FormData(e.target);
  try {
    currentUser = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: f.get('username'), password: f.get('password') }) });
    updateAuthUI(); loadList();
    // Admin/Komite tidak perlu mengetik /admin manual lagi: setelah
    // login berhasil langsung masuk dashboard. Pengusul tetap di main page.
    if (isStaff()) showTab('admin', true);
  } catch (err) { $('#login-error').textContent = err.message; }
});
$('#register-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#register-error').textContent = '';
  const f = new FormData(e.target);
  if (f.get('password') !== f.get('password2')) { $('#register-error').textContent = 'Password dan ulangi password tidak sama.'; return; }
  try {
    currentUser = await api('/api/auth/register', { method: 'POST', body: JSON.stringify({
      name: f.get('name'), nik: f.get('nik'), department: f.get('department'),
      department_other: f.get('department_other') || '', password: f.get('password'),
    }) });
    updateAuthUI(); loadList();
    showTab('submit', true);
  } catch (err) { $('#register-error').textContent = err.message; }
});

// --- Lacak Saran by Kode: satu pintu masuk (pencarian header), hasil tampil sebagai modal ---
function openTrackModal() {
  const card = $('#track-card'), bd = $('#track-backdrop');
  if (card) card.classList.remove('hidden');
  if (bd) bd.classList.remove('hidden');
}
function closeTrackModal() {
  const card = $('#track-card'), bd = $('#track-backdrop');
  if (card) card.classList.add('hidden');
  if (bd) bd.classList.add('hidden');
  $('#track-result').classList.add('hidden');
}
async function trackByCode() {
  openTrackModal();
  const code = $('#track-code').value.trim();
  $('#track-error').textContent = '';
  $('#track-result').classList.add('hidden');
  if (!code) { $('#track-error').textContent = 'Masukkan kode registrasi dulu.'; return; }
  try {
    const rows = await api('/api/suggestions?q=' + encodeURIComponent(code));
    const s = rows.find((x) => String(x.code || '').toUpperCase() === code.toUpperCase());
    if (!s) throw new Error('Kode tidak ditemukan, periksa kembali.');
    currentDetail = s;
    $('#track-title').textContent = s.title;
    $('#track-meta').textContent = `${s.code} \u2022 ${s.name} \u2022 ${s.department} \u2022 Periode ${s.period_label} \u2022 Diajukan ${fmtDate(s.created_at)}`;
    $('#track-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>`;
    $('#track-timeline').innerHTML = renderTimeline(s);
    const r = computeRewards(s);
    $('#track-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Keputusan Komite</td><td>${escapeHtml(s.committee_decision || (s.status === 'Disetujui' || s.status === 'Selesai' ? 'Approve' : (s.status === 'Belum Diterima' ? 'Reject' : 'Belum diputuskan')))}</td><td></td></tr>
    <tr><td>Implementasi</td><td>${implLabel(s.implementation_status)}</td><td></td></tr>
    <tr><td>Reward</td><td>${implLabel(s.reward_status)}</td><td></td></tr>
    ${s.best_award ? `<tr><td>Terbaik</td><td>${escapeHtml(s.best_award.label)}</td><td>${fmtRp(s.best_award.amount)}</td></tr>` : ''}
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
    const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
    $('#track-revise').classList.toggle('hidden', !canRevise);
    $('#track-pdf').classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
    $('#track-result').classList.remove('hidden');
  } catch (e) { $('#track-error').textContent = e.message; }
}
$('#track-close').addEventListener('click', closeTrackModal);
const _trackX = $('#track-x');
if (_trackX) _trackX.addEventListener('click', closeTrackModal);
const _successTrack = $('#success-track');
if (_successTrack) _successTrack.addEventListener('click', () => {
  const inp = $('#global-search-input');
  if (inp) inp.value = $('#success-code').textContent || '';
  trackByCode();
});
const _trackBd = $('#track-backdrop');
if (_trackBd) _trackBd.addEventListener('click', closeTrackModal);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    const tc = $('#track-card');
    if (tc && !tc.classList.contains('hidden')) closeTrackModal();
  }
});
$('#track-revise').addEventListener('click', () => { if (currentDetail) prefillFormForRevision(currentDetail); });
$('#track-pdf').addEventListener('click', () => {
  if (!currentDetail) return;
  let url = `/api/suggestions/${currentDetail.id}/pdf`;
  if (!currentUser && lastCreatedId === currentDetail.id && lastPdfToken) url += `?token=${encodeURIComponent(lastPdfToken)}`;
  window.location.href = url;
});

// --- Daftar saran ---
async function loadList() {
  const q = $('#filter-q').value.trim();
  const status = $('#filter-status').value;
  const category = $('#filter-category').value;
  const periodEl = $('#filter-period');
  const period = periodEl ? periodEl.value.trim() : '';
  const deptEl = $('#filter-department');
  const dept = deptEl ? deptEl.value : '';
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  if (period) params.set('period', period);
  const mineBox = $('#filter-mine');
  if (mineBox && mineBox.checked && currentUser) params.set('mine', '1');
  const el = $('#suggestion-list');
  if (el) el.innerHTML = '<p class="loading">Memuat daftar saran…</p>';
  suggestions = await api('/api/suggestions' + (params.toString() ? '?' + params.toString() : ''));
  // Filter Departemen di client: API tidak punya parameter department.
  // Departemen bebas (di luar dropdown) tetap cocok bila sama persis.
  let rows = suggestions;
  if (dept) rows = rows.filter((s) => s.department === dept);
  const sortEl = $('#filter-sort');
  if (sortEl) listSort = sortEl.value;
  if (listSort === 'old') rows = [...rows].sort((a, b) => new Date(a.created_at) - new Date(b.created_at));
  else if (listSort === 'title') rows = sortRows(rows, 'title', 'asc');
  else if (listSort === 'reward') rows = sortRows(rows, 'total_reward', 'desc');
  else rows = [...rows].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
  const cnt = $('#list-count');
  if (cnt) cnt.textContent = `${rows.length} saran${suggestions.length !== rows.length ? ` (dari ${suggestions.length})` : ''}`;
  const pages = Math.max(1, Math.ceil(rows.length / LIST_PAGE_SIZE));
  listPage = Math.min(Math.max(1, listPage), pages);
  const pageRows = rows.slice((listPage - 1) * LIST_PAGE_SIZE, listPage * LIST_PAGE_SIZE);
  renderPager($('#list-pager'), listPage, LIST_PAGE_SIZE, rows.length, (p) => { listPage = p; loadList(); });
  if (!rows.length) {
    el.innerHTML = '<div class="empty-state"><b>Belum ada saran yang cocok.</b><br>Ubah filter atau jadilah yang pertama mengajukan saran.</div>';
    return;
  }
  el.innerHTML = pageRows.map((s) => `
    <article class="suggestion" data-id="${s.id}">
      <div class="suggestion-top"><span class="code-chip">${escapeHtml(s.code)}</span>${statusBadge(s.status)}<span class="badge teal">${escapeHtml(categoryName(s.category))}</span></div>
      <h3>${escapeHtml(s.title)}</h3>
      <p class="meta">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • Periode ${escapeHtml(s.period_label)} • ${fmtDate(s.created_at)}</p>
      <div class="suggestion-foot">
        <span class="pill">Implementasi: <b>${implLabel(s.implementation_status)}</b></span>
        <span class="pill">Reward: <b>${implLabel(s.reward_status)}</b></span>
        <span class="suggestion-total">${fmtRp(s.total_reward)}</span>
      </div>
    </article>`).join('');
  $$('#suggestion-list .suggestion').forEach((card) => card.addEventListener('click', () => openDetail(Number(card.dataset.id))));

}
$('#refresh-list').addEventListener('click', loadList);
$('#filter-q').addEventListener('input', () => { listPage = 1; loadList(); });
$('#filter-status').addEventListener('change', () => { listPage = 1; loadList(); });
$('#filter-category').addEventListener('change', () => { listPage = 1; loadList(); });
$('#filter-department').addEventListener('change', () => { listPage = 1; loadList(); });
$('#filter-period').addEventListener('change', () => { listPage = 1; loadList(); });
$('#filter-sort').addEventListener('change', () => { listPage = 1; loadList(); });
$('#filter-mine').addEventListener('change', () => { listPage = 1; loadList(); });
$('#export-csv').addEventListener('click', () => {
  if (!isStaff()) { alert('Unduh CSV hanya untuk Komite dan Admin. Silakan login dulu.'); return; }
  window.location.href = '/api/export.csv';
});

function renderTimeline(s) {
  const stage = s.stage || 1;
  return (scheme?.workflow || []).map((w) => {
    const cls = w.n < stage ? 'done' : (w.n === stage ? 'current' : '');
    return `<li data-n="${w.n}" class="${cls}"><b>${w.n}. ${escapeHtml(w.name)}</b> — ${escapeHtml(w.actor)}<br><span class="muted">${escapeHtml(w.sla)}</span></li>`;
  }).join('');
}
function openDetail(id) {
  const s = suggestions.find((x) => x.id === id) || currentAdmin;
  if (!s) return;
  currentDetail = s;
  $('#detail-card').classList.remove('hidden');
  $('#detail-title').textContent = s.title;
  $('#detail-meta').textContent = `${s.code} • ${s.name} • ${s.department} • Periode ${s.period_label} • Diajukan ${fmtDate(s.created_at)}`;
  $('#detail-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>`;
  $('#detail-timeline').innerHTML = renderTimeline(s);
  const r = computeRewards(s);
  const attachmentHtml = (() => {
    const a = s.attachment || '';
    if (a.startsWith('data:image/')) return `<img src="${escapeHtml(a)}" alt="Bukti pendukung" style="max-width:240px;max-height:180px;border-radius:10px;border:1px solid var(--border)"><br><span class="muted">${escapeHtml(s.attachment_name || 'bukti')}</span>`;
    if (a && isValidUrl(a)) return `<a href="${escapeHtml(a)}" target="_blank" rel="noopener">${escapeHtml(a)}</a>`;
    return escapeHtml(a || '-');
  })();
  $('#detail-kv').innerHTML = [
    ['NIK', maskNik(s.nik)], ['Tema Improvement', categoryName(s.category)],
    ['Kondisi Saat Ini', s.current_condition], ['Ide Perbaikan', s.proposal],
    ['Keuntungan / Benefit', s.benefit],
    ['Foto / Bukti', attachmentHtml, true],
    ['Komentar Atasan', s.supervisor_comment || '-'],
    ['Keputusan Komite', s.committee_decision || '-'], ['Komentar Komite', s.committee_reason || '-'],
    ['Implementasi', implLabel(s.implementation_status)],
    ['Reward', implLabel(s.reward_status)],
  ].map(([k, v, raw]) => `<div><b>${escapeHtml(k)}</b><br>${raw ? v : escapeHtml(v)}</div>`).join('');
  const reviseBtn = $('#detail-revise');
  const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
  if (reviseBtn) reviseBtn.classList.toggle('hidden', !canRevise);
  const pdfBtn = $('#detail-pdf');
  if (pdfBtn) pdfBtn.classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
  $('#detail-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Keputusan Komite</td><td>${escapeHtml(s.committee_decision || (s.status === 'Disetujui' || s.status === 'Selesai' ? 'Approve' : (s.status === 'Belum Diterima' ? 'Reject' : 'Belum diputuskan')))}</td><td></td></tr>
    <tr><td>Implementasi</td><td>${implLabel(s.implementation_status)}</td><td></td></tr>
    <tr><td>Reward</td><td>${implLabel(s.reward_status)}</td><td></td></tr>
    ${s.best_award ? `<tr><td>Terbaik</td><td>${escapeHtml(s.best_award.label)}</td><td>${fmtRp(s.best_award.amount)}</td></tr>` : ''}
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
  $('#detail-card').scrollIntoView({ behavior: 'smooth' });
}
$('#detail-close').addEventListener('click', () => $('#detail-card').classList.add('hidden'));
const _dcTop = $('#detail-close-top');
if (_dcTop) _dcTop.addEventListener('click', () => $('#detail-card').classList.add('hidden'));
$('#detail-pdf').addEventListener('click', () => {
  if (!currentDetail) return;
  let url = `/api/suggestions/${currentDetail.id}/pdf`;
  if (!currentUser && lastCreatedId === currentDetail.id && lastPdfToken) url += `?token=${encodeURIComponent(lastPdfToken)}`;
  window.location.href = url;
});
$('#success-pdf').addEventListener('click', () => {
  if (!lastCreatedId) return;
  let url = `/api/suggestions/${lastCreatedId}/pdf`;
  if (lastPdfToken) url += `?token=${encodeURIComponent(lastPdfToken)}`;
  window.location.href = url;
});
$('#detail-revise').addEventListener('click', () => {
  if (currentDetail) prefillFormForRevision(currentDetail);
});
$('#detail-admin').addEventListener('click', () => {
  if (currentDetail) { showTab('admin', true); loadAdmin(currentDetail); }
});

// --- Panel Penilaian Komite (alir sederhana 4 langkah) ---
// Komite hanya boleh: komentar, Approve/Reject, update Implementasi
// Sudah/Belum, update Reward Sudah/Belum. Admin boleh itu semua, plus
// hapus saran, kelola pengguna, import, dan laporan. Tidak ada lagi skor
// 5 kriteria, PIC, jadwal, biaya, penghematan terverifikasi, efektivitas,
// atau flag safety di panel mana pun.
let adminDecision = '';
function updateAdminPreview() {
  if (!currentAdmin) return;
  const r = computeRewards(currentAdmin);
  $('#admin-reward-preview').textContent =
    `Partisipasi ${fmtRp(r.participation)} — Total reward ${fmtRp(r.total)}`;
}
function loadAdmin(s) {
  if (!isStaff()) {
    $('#admin-error').textContent = 'Login sebagai Komite atau Admin dulu untuk membuka panel ini.';
    showAuth('login');
    return;
  }
  currentAdmin = s;
  // Panel penilaian tinggal di view "Semua Saran" dashboard — pastikan
  // view itu yang tampil, dari mana pun loadAdmin dipanggil (antrian,
  // tabel dashboard, maupun tombol "Buka di Admin & Komite").
  switchDashView('all');
  $('#admin-empty').classList.add('hidden');
  $('#admin-panel').classList.remove('hidden');
  openReviewModal();
  $('#admin-title').textContent = `${s.code} — ${s.title}`;
  $('#admin-meta').textContent = `${s.name} • NIK ${maskNik(s.nik)} • ${s.department} • ${categoryName(s.category)} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6`;
  // Perbandingan sebelum (kondisi + foto) vs sesudah (ide + keuntungan).
  $('#admin-before').textContent = s.current_condition || '-';
  $('#admin-after').textContent = s.proposal || '-';
  $('#admin-benefit').textContent = s.benefit || '-';
  const att = s.attachment || '';
  $('#admin-before-photo').innerHTML = att.startsWith('data:image/')
    ? `<img src="${escapeHtml(att)}" alt="Foto kondisi saat ini" class="compare-photo"><div class="muted">${escapeHtml(s.attachment_name || 'bukti')}</div>`
    : (att && isValidUrl(att) ? `<a href="${escapeHtml(att)}" target="_blank" rel="noopener">Lihat foto bukti</a>` : '<span class="muted">Tidak ada foto bukti.</span>');
  adminDecision = s.status === 'Disetujui' || s.status === 'Selesai' ? 'Disetujui'
    : s.status === 'Belum Diterima' ? 'Belum Diterima' : '';
  syncDecisionButtons();
  $('#admin-reason').value = s.committee_reason || '';
  $('#admin-implementation').value = s.implementation_status || 'belum';
  $('#admin-reward-status').value = s.reward_status || 'belum';
  updateAdminPreview();
}
function openReviewModal() {
  const card = $('#review-card'), bd = $('#review-backdrop'), close = $('#admin-close');
  if (card) card.classList.add('review-modal');
  if (bd) bd.classList.remove('hidden');
  if (close) close.classList.remove('hidden');
}
function closeReviewModal() {
  const card = $('#review-card'), bd = $('#review-backdrop'), close = $('#admin-close');
  if (card) card.classList.remove('review-modal');
  if (bd) bd.classList.add('hidden');
  if (close) close.classList.add('hidden');
  $('#admin-panel').classList.add('hidden');
  $('#admin-empty').classList.remove('hidden');
  currentAdmin = null;
}
const _reviewBd = $('#review-backdrop');
if (_reviewBd) _reviewBd.addEventListener('click', closeReviewModal);
const _adminClose = $('#admin-close');
if (_adminClose) _adminClose.addEventListener('click', closeReviewModal);
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && $('#review-card') && $('#review-card').classList.contains('review-modal')) closeReviewModal();
});
const _adminPdf = $('#admin-pdf');
if (_adminPdf) _adminPdf.addEventListener('click', () => {
  if (currentAdmin) window.location.href = `/api/suggestions/${currentAdmin.id}/pdf`;
});
const _dashExport = $('#dash-export');
if (_dashExport) _dashExport.addEventListener('click', () => {
  const exp = $('#export-csv');
  if (exp) exp.click();
});
function syncDecisionButtons() {
  const ap = $('#admin-approve'), rj = $('#admin-reject');
  if (!ap || !rj) return;
  ap.classList.toggle('selected', adminDecision === 'Disetujui');
  rj.classList.toggle('selected', adminDecision === 'Belum Diterima');
}
$('#admin-approve').addEventListener('click', () => { adminDecision = 'Disetujui'; syncDecisionButtons(); });
$('#admin-reject').addEventListener('click', () => { adminDecision = 'Belum Diterima'; syncDecisionButtons(); });
$('#admin-load').addEventListener('click', async () => {
  const v = $('#admin-lookup').value.trim();
  if (!v) return;
  $('#admin-error').textContent = '';
  try {
    let s = null;
    if (/^\d+$/.test(v)) s = await api(`/api/suggestions/${v}`);
    else {
      const rows = await api('/api/suggestions?q=' + encodeURIComponent(v));
      s = rows.find((x) => x.code === v) || rows[0];
      if (!s) throw new Error('Saran tidak ditemukan');
    }
    loadAdmin(s);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-save').addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!isStaff()) { $('#admin-error').textContent = 'Login sebagai Komite atau Admin dulu.'; return; }
  $('#admin-error').textContent = '';
  if (!adminDecision) { $('#admin-error').textContent = 'Pilih Approve atau Reject dulu.'; return; }
  const patch = {
    status: adminDecision,
    committee_decision: adminDecision === 'Disetujui' ? 'Diterima' : 'Ditolak',
    committee_reason: $('#admin-reason').value,
    implementation_status: $('#admin-implementation').value,
    reward_status: $('#admin-reward-status').value,
  };
  try {
    const s = await api(`/api/suggestions/${currentAdmin.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    currentAdmin = s;
    loadAdmin(s);
    if (isStaff()) loadDashboard();
    alert(`Tersimpan. Keputusan: ${s.status} • Implementasi: ${implLabel(s.implementation_status)} • Reward: ${implLabel(s.reward_status)} • Total reward: ${fmtRp(s.total_reward)} (partisipasi)`);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-delete').addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!isAdmin()) { $('#admin-error').textContent = 'Hanya Admin yang boleh menghapus saran.'; return; }
  if (!confirm(`Hapus saran ${currentAdmin.code}?`)) return;
  await api(`/api/suggestions/${currentAdmin.id}`, { method: 'DELETE' });
  currentAdmin = null;
  closeReviewModal();
  if (isStaff()) loadDashboard();
});

// --- Kelola Pengguna (Admin) ---
async function loadUsers() {
  if (!isAdmin()) return;
  const listEl = $('#user-list');
  if (listEl) listEl.innerHTML = '<tr><td colspan="6" class="muted">Memuat pengguna…</td></tr>';
  try {
    usersCache = await api('/api/auth/users');
    renderUsersTable();
  } catch (e) {
    if (listEl) listEl.innerHTML = `<tr><td colspan="6" class="error">${escapeHtml(e.message)}</td></tr>`;
  }
}
function renderUsersTable() {
  const listEl = $('#user-list');
  if (!listEl) return;
  let rows = [...usersCache];
  const f = usersFilter;
  if (f.role) rows = rows.filter((u) => u.role === f.role);
  if (f.q) {
    const q = f.q.toLowerCase();
    rows = rows.filter((u) => `${u.name} ${u.username}`.toLowerCase().includes(q));
  }
  if (f.sort === 'username') rows = sortRows(rows, 'username', 'asc');
  else if (f.sort === 'role') rows = sortRows(rows, 'role', 'asc');
  else if (f.sort === 'new') rows = sortRows(rows, 'created_at', 'desc');
  else rows = sortRows(rows, 'name', 'asc');
  const cnt = $('#users-count');
  if (cnt) cnt.textContent = `${rows.length} pengguna`;
  listEl.innerHTML = rows.length ? rows.map((u) => `
    <tr data-id="${u.id}">
      <td><b>${escapeHtml(u.username)}</b></td>
      <td>${escapeHtml(u.name)}</td>
      <td>${escapeHtml(u.department || '-')}</td>
      <td><span class="badge ${u.role === 'admin' ? 'amber' : u.role === 'komite' ? 'teal' : 'grey'}">${roleLabel(u.role)}</span></td>
      <td><span class="badge ${u.active ? 'green' : 'grey'}">${u.active ? 'Aktif' : 'Nonaktif'}</span></td>
      <td><div class="row-actions">
        <button class="secondary btn-mini" data-act="toggle">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
        <button class="secondary btn-mini" data-act="reset">Reset Password</button>
      </div></td>
    </tr>`).join('') : '<tr><td colspan="6"><div class="empty-state"><b>Tidak ada pengguna yang cocok.</b><br>Ubah pencarian atau buat pengguna baru di atas.</div></td></tr>';
  $$('#user-list tr[data-id]').forEach((tr) => {
    const id = Number(tr.dataset.id);
    const u = usersCache.find((x) => x.id === id);
    tr.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
      try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }); loadUsers(); }
      catch (e) { alert(e.message); }
    });
    tr.querySelector('[data-act="reset"]').addEventListener('click', async () => {
      const pw = prompt('Password baru untuk pengguna ini (min. 8 karakter):');
      if (!pw) return;
      try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ password: pw }) }); alert('Password berhasil direset.'); }
      catch (e) { alert(e.message); }
    });
  });
}
const _usersQ = $('#users-q');
if (_usersQ) _usersQ.addEventListener('input', () => { usersFilter.q = _usersQ.value.trim(); renderUsersTable(); });
const _usersRole = $('#users-role');
if (_usersRole) _usersRole.addEventListener('change', () => { usersFilter.role = _usersRole.value; renderUsersTable(); });
const _usersSort = $('#users-sort');
if (_usersSort) _usersSort.addEventListener('change', () => { usersFilter.sort = _usersSort.value; renderUsersTable(); });

$('#user-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#user-error').textContent = '';
  const f = new FormData(e.target);
  try {
    await api('/api/auth/users', { method: 'POST', body: JSON.stringify({
      username: f.get('username'), name: f.get('name'), role: f.get('role'),
      department: f.get('department') || '', password: f.get('password'),
    }) });
    e.target.reset();
    loadUsers();
    alert('Pengguna berhasil dibuat.');
  } catch (err) { $('#user-error').textContent = err.message; }
});

// --- Laporan Ringkas (Admin) ---
$('#report-load').addEventListener('click', async () => {
  const period = $('#report-period').value.trim();
  try {
    const r = await api('/api/report' + (period ? `?period=${encodeURIComponent(period)}` : ''));
    const kv = (obj) => Object.entries(obj).map(([k, v]) => `${escapeHtml(k)}: <b>${v}</b>`).join('<br>') || '-';
    $('#report-output').innerHTML = `
      <div class="kv report-grid">
        <div><b>Periode</b><br>${escapeHtml(r.period_label)}</div>
        <div><b>Total Saran</b><br>${r.total}</div>
        <div><b>Selesai</b><br>${r.selesai}</div>
        <div><b>Implementasi Sudah</b><br>${r.implemented || 0}</div>
        <div><b>Reward Sudah</b><br>${r.rewarded || 0}</div>
        <div><b>Total Reward (partisipasi)</b><br>${fmtRp(r.total_reward)}</div>
      </div>
      <p style="margin-top:12px"><b>Per Status</b><br>${kv(r.by_status)}</p>
      <p><b>Per Departemen</b><br>${kv(r.by_department)}</p>
      <p><b>Per Tema Improvement</b><br>${Object.entries(r.by_category).map(([k, v]) => `${escapeHtml(categoryName(k))}: <b>${v}</b>`).join('<br>') || '-'}</p>`;
  } catch (e) { $('#report-output').innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
});

// --- Dashboard Admin/Komite (/admin) ---
const DASH_QUEUES = [
  { key: 'keputusan', title: 'Menunggu Keputusan Komite', match: (s) => ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'].includes(s.status), hint: 'Komite memutuskan Approve / Reject.' },
  { key: 'implementasi', title: 'Approved — Belum Diimplementasikan', match: (s) => (s.status === 'Disetujui' || s.status === 'Selesai') && s.implementation_status !== 'sudah', hint: 'Sudah Approve, implementasi masih Belum.' },
  { key: 'reward', title: 'Implementasi Sudah — Reward Belum', match: (s) => s.implementation_status === 'sudah' && s.reward_status !== 'sudah', hint: 'Implementasi selesai, reward belum diberikan.' },
];
function dashQueueOf(s) {
  for (const q of DASH_QUEUES) if (q.match(s)) return q.key;
  return null;
}
async function loadDashboard() {
  if (!isStaff()) return;
  try { dashSuggestions = await api('/api/suggestions'); }
  catch (_) { dashSuggestions = []; }
  renderDashStats();
  renderDashSchedule();
  renderDashBreakdown();
  updateTopNotif();
  renderDashQueues();
  renderDashRecent();
  renderDashTable();
}
function renderDashSchedule() {
  const el = $('#dash-schedule');
  if (!el) return;
  const now = new Date();
  const [py, pm] = dashPeriodFor(now).split('-').map(Number);
  const nextMonth = pm === 12 ? `${MONTH_NAMES_ID[0]} ${py + 1}` : `${MONTH_NAMES_ID[pm]} ${py}`;
  const item = (icon, label, value) => `<div class="schedule-item"><span class="schedule-ico">${icon}</span><div><b>${label}</b><br><span>${value}</span></div></div>`;
  el.innerHTML =
    item('▣', 'Cutoff pengajuan', `Tanggal 25 pukul 17.00 — periode ${MONTH_NAMES_ID[pm - 1]} ${py}`) +
    item('⚖', 'Rapat komite', `Paling lambat tanggal 7 ${nextMonth}`) +
    item('📢', 'Pengumuman', `Tanggal 10 ${nextMonth}`);
}
function barRow(label, value, max) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return `<div class="bar-row"><span class="bar-label">${escapeHtml(label)}</span><span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span><b>${value}</b></div>`;
}
function renderDashBreakdown() {
  const themeEl = $('#dash-breakdown-theme'), statusEl = $('#dash-breakdown-status');
  if (!themeEl || !statusEl) return;
  const rows = dashSuggestions;
  const cats = (scheme?.categories || []).map((c) => c.id);
  const themeCounts = cats.map((id) => ({ label: categoryName(id), value: rows.filter((s) => String(s.category) === id).length }));
  const maxTheme = Math.max(0, ...themeCounts.map((x) => x.value));
  themeEl.innerHTML = `<b>Per Tema Improvement (${rows.length} saran)</b>` +
    (themeCounts.length ? themeCounts.map((x) => barRow(x.label, x.value, maxTheme)).join('') : '<p class="muted">Data tema belum tersedia.</p>');
  const approved = rows.filter((s) => s.status === 'Disetujui' || s.status === 'Selesai').length;
  const implemented = rows.filter((s) => s.implementation_status === 'sudah').length;
  const rewarded = rows.filter((s) => s.reward_status === 'sudah').length;
  const rejected = rows.filter((s) => s.status === 'Belum Diterima').length;
  const pending = rows.length - approved - rejected;
  const maxStatus = Math.max(approved, implemented, rewarded, rejected, pending, 0);
  statusEl.innerHTML = `<b>Rasio Status Implementasi</b>` + [
    ['Disetujui / Selesai', approved],
    ['Implementasi Sudah', implemented],
    ['Reward Sudah', rewarded],
    ['Menunggu keputusan', Math.max(pending, 0)],
    ['Belum Diterima', rejected],
  ].map(([label, value]) => barRow(label, value, maxStatus)).join('');
}
function renderDashStats() {
  const rows = dashSuggestions;
  const stats = [
    { key: 'total', label: 'Total Saran Masuk', value: rows.length, sub: 'semua periode' },
    { key: 'keputusan', label: 'Menunggu Keputusan', value: rows.filter((s) => ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'].includes(s.status)).length, sub: 'belum diputuskan Komite' },
    { key: 'approve', label: 'Approve', value: rows.filter((s) => s.status === 'Disetujui' || s.status === 'Selesai').length, sub: 'Disetujui + Selesai' },
    { key: 'reject', label: 'Reject', value: rows.filter((s) => s.status === 'Belum Diterima').length, sub: 'Belum Diterima' },
    { key: 'implemented', label: 'Implementasi Sudah', value: rows.filter((s) => s.implementation_status === 'sudah').length, sub: 'sudah diimplementasikan' },
    { key: 'rewarded', label: 'Reward Sudah', value: rows.filter((s) => s.reward_status === 'sudah').length, sub: 'reward sudah diberikan' },
    { key: 'reward', label: 'Total Reward Terhitung', value: fmtRp(rows.reduce((a, s) => a + (Number(s.total_reward) || 0), 0)), sub: 'partisipasi + Terbaik' },
  ];
  const el = $('#dash-stats');
  if (!el) return;
  el.innerHTML = stats.map((st) => `
    <button type="button" class="dash-stat" data-stat="${st.key}">
      <span class="dash-stat-value">${escapeHtml(String(st.value))}</span>
      <span class="dash-stat-label">${escapeHtml(st.label)}</span>
      <span class="dash-stat-sub">${escapeHtml(st.sub)}</span>
    </button>`).join('');
  $$('#dash-stats .dash-stat').forEach((b) => b.addEventListener('click', () => setDashStatFilter(b.dataset.stat)));
}
function setDashStatFilter(key) {
  const map = {
    total: null,
    keputusan: ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'],
    approve: ['Disetujui', 'Selesai'],
    reject: ['Belum Diterima'],
    implemented: null,
    rewarded: null,
    reward: null,
  };
  dashFilter.statuses = map[key] || null;
  dashFilter.implementation_status = key === 'implemented' ? 'sudah' : null;
  dashFilter.reward_status = key === 'rewarded' ? 'sudah' : null;
  dashFilter.status = '';
  dashPage = 1;
  const sel = $('#dash-status');
  if (sel) sel.value = '';
  const note = $('#dash-filter-note');
  if (note) note.textContent = dashFilter.statuses ? `Filter aktif: status ${dashFilter.statuses.join(', ')} — ubah filter di atas untuk mengatur ulang.` : '';
  switchDashView('all');
}
function dashQueueItem(s) {
  return `<div class="dash-queue-item">
    <div><b>${escapeHtml(s.code)}</b> — ${escapeHtml(s.title)}</div>
    <div class="muted">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • Periode ${escapeHtml(s.period_label)}</div>
    <button type="button" class="secondary small" data-process="${s.id}">Proses</button>
  </div>`;
}
function renderDashQueues() {
  const el = $('#dash-queues');
  if (!el) return;
  el.innerHTML = `<div class="dash-queues">` + DASH_QUEUES.map((q) => {
    const items = dashSuggestions.filter((s) => q.match(s));
    return `<div class="card dash-queue">
      <h3>${escapeHtml(q.title)} <span class="badge amber">${items.length}</span></h3>
      <p class="muted">${escapeHtml(q.hint)}</p>
      ${items.length ? items.slice(0, 5).map(dashQueueItem).join('') : '<p class="muted">Tidak ada saran di antrian ini.</p>'}
      ${items.length > 5 ? `<button type="button" class="secondary small" data-queue-more="${q.key}">Lihat semua (${items.length})</button>` : ''}
    </div>`;
  }).join('') + `</div>`;
  $$('#dash-queues [data-process]').forEach((b) => b.addEventListener('click', () => dashProcess(Number(b.dataset.process))));
  $$('#dash-queues [data-queue-more]').forEach((b) => b.addEventListener('click', () => {
    const q = DASH_QUEUES.find((x) => x.key === b.dataset.queueMore);
    if (!q) return;
    if (q.key === 'keputusan') dashFilter.statuses = ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'];
    else if (q.key === 'implementasi') { dashFilter.statuses = ['Disetujui', 'Selesai']; dashFilter.implementation_status = 'belum'; }
    else if (q.key === 'reward') { dashFilter.implementation_status = 'sudah'; dashFilter.reward_status = 'belum'; }
    dashFilter.status = '';
    const sel = $('#dash-status'); if (sel) sel.value = '';
    switchDashView('all');
  }));
}
function renderDashRecent() {
  const el = $('#dash-recent');
  if (!el) return;
  const rows = [...dashSuggestions].sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 5);
  el.innerHTML = rows.length ? rows.map((s) => `
    <div class="dash-queue-item">
      <div><b>${escapeHtml(s.code)}</b> — ${escapeHtml(s.title)}</div>
      <div class="muted">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • ${fmtDate(s.created_at)}</div>
      <div>${statusBadge(s.status)}</div>
    </div>`).join('') : '<p class="muted">Belum ada saran.</p>';
  $$('#dash-recent .dash-queue-item').forEach((node, i) => {
    node.style.cursor = 'pointer';
    node.addEventListener('click', () => dashProcess(rows[i].id));
  });
}
function dashFilteredRows() {
  const f = dashFilter;
  return dashSuggestions.filter((s) => {
    if (f.statuses && !f.statuses.includes(s.status)) return false;
    if (f.status && s.status !== f.status) return false;
    if (f.implementation_status && s.implementation_status !== f.implementation_status) return false;
    if (f.reward_status && s.reward_status !== f.reward_status) return false;
    if (f.category && s.category !== f.category) return false;
    if (f.department && s.department !== f.department) return false;
    if (f.period && s.period !== f.period.trim()) return false;
    if (f.q) {
      const q = f.q.toLowerCase();
      const hay = `${s.code} ${s.title} ${s.name} ${s.department}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}
function renderDashTable() {
  const tb = $('#dash-table');
  if (!tb) return;
  const rows = sortRows(dashFilteredRows(), dashSort.key, dashSort.dir);
  const pages = Math.max(1, Math.ceil(rows.length / DASH_PAGE_SIZE));
  dashPage = Math.min(Math.max(1, dashPage), pages);
  const pageRows = rows.slice((dashPage - 1) * DASH_PAGE_SIZE, dashPage * DASH_PAGE_SIZE);
  renderPager($('#dash-pager'), dashPage, DASH_PAGE_SIZE, rows.length, (p) => { dashPage = p; renderDashTable(); });
  $$('#dash-table-head th[data-sort]').forEach((th) => {
    const k = th.dataset.sort;
    th.classList.toggle('sorted-asc', dashSort.key === k && dashSort.dir === 'asc');
    th.classList.toggle('sorted-desc', dashSort.key === k && dashSort.dir === 'desc');
  });
  tb.innerHTML = pageRows.length ? pageRows.map((s) => `
    <tr data-id="${s.id}">
      <td><b>${escapeHtml(s.code)}</b></td>
      <td>${escapeHtml(s.title)}</td>
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.department)}</td>
      <td>${statusBadge(s.status)}</td>
      <td>${implLabel(s.implementation_status)}</td>
      <td>${implLabel(s.reward_status)}</td>
      <td>${fmtRp(s.total_reward)}</td>
      <td><div class="row-actions">
        <button class="secondary btn-mini" data-act="view">Lihat</button>
        <button class="btn-mini ok" data-act="approve" title="Approve cepat">✓ Approve</button>
        <button class="btn-mini danger" data-act="reject" title="Reject cepat">✕ Reject</button>
      </div></td>
    </tr>`).join('') : `<tr><td colspan="9"><div class="empty-state"><b>Tidak ada saran yang cocok dengan filter.</b><br>Ubah filter atau reset lewat kartu statistik di atas.</div></td></tr>`;
  $$('#dash-table tr[data-id]').forEach((tr) => {
    const id = Number(tr.dataset.id);
    tr.querySelector('[data-act="view"]').addEventListener('click', (e) => { e.stopPropagation(); dashProcess(id); });
    tr.querySelector('[data-act="approve"]').addEventListener('click', (e) => { e.stopPropagation(); dashQuickDecision(id, 'Disetujui'); });
    tr.querySelector('[data-act="reject"]').addEventListener('click', (e) => { e.stopPropagation(); dashQuickDecision(id, 'Belum Diterima'); });
    tr.addEventListener('click', () => dashProcess(id));
  });
}
// Approve / Reject cepat langsung dari tabel — tanpa membuka panel.
// Komentar kosong; bila perlu alasan, buka panel lewat tombol Lihat.
async function dashQuickDecision(id, decision) {
  if (!isStaff()) return;
  try {
    await api(`/api/suggestions/${id}`, { method: 'PATCH', body: JSON.stringify({
      status: decision,
      committee_decision: decision === 'Disetujui' ? 'Diterima' : 'Ditolak',
    }) });
    loadDashboard();
  } catch (e) { alert(e.message); }
}
function dashProcess(id) {
  const s = dashSuggestions.find((x) => x.id === id) || suggestions.find((x) => x.id === id);
  if (!s) return;
  switchDashView('all');
  loadAdmin(s);
  const panel = $('#admin-panel');
  if (panel) panel.scrollIntoView({ behavior: 'smooth' });
}
// --- Import Data Lama / Reset DB (HANYA Admin) ---
// File CSV dari Admin (Sumbang_Saran_Import.csv). File hanya dibaca di
// browser, diurai dan divalidasi di sini untuk ringkasan, lalu teks CSV
// mentahnya dikirim ke POST /api/admin/import — server memvalidasi ulang
// SEMUA baris sebelum menghapus data lama. Format import adalah CSV saja.
let importRows = null;
let importCsvText = null;
// Parser CSV (RFC 4180) — cermin dari parseCsv() di server.js: field
// berkutip boleh berisi koma, kutip ganda (""), dan baris baru.
function parseCsvText(text) {
  if (typeof text !== 'string') throw new Error('File CSV harus berupa teks');
  if (text.charCodeAt(0) === 0xFEFF) text = text.slice(1);
  const cols = ['code', 'period', 'name', 'nik', 'department', 'category', 'title', 'current_condition', 'proposal', 'benefit', 'supervisor_comment', 'committee_reason', 'committee_decision', 'status', 'created_at', 'effectiveness', 'committee_total', 'completeness_score', 'implementation_status', 'reward_status'];
  const colsOld = cols.slice(0, 18);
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
  const useCols = (header.length === cols.length && cols.every((c, idx) => header[idx] === c)) ? cols
    : (header.length === colsOld.length && colsOld.every((c, idx) => header[idx] === c)) ? colsOld : null;
  if (!useCols) {
    throw new Error('Header CSV tidak sesuai. Header harus: ' + cols.join(','));
  }
  return nonEmpty.slice(1).map((r) => {
    const obj = {};
    useCols.forEach((c, idx) => { obj[c] = r[idx] === undefined ? '' : r[idx]; });
    return obj;
  });
}
function importSummary(rows) {
  const byStatus = {};
  let total = 0;
  let min = null, max = null;
  rows.forEach((r) => {
    byStatus[r.status] = (byStatus[r.status] || 0) + 1;
    total += participationReward(Number(r.completeness_score) || 0, r.status);
    const d = new Date(r.created_at);
    if (!Number.isNaN(d.getTime())) {
      if (!min || d < min) min = d;
      if (!max || d > max) max = d;
    }
  });
  return { byStatus, total, min, max };
}
function renderImportSummary() {
  const out = $('#import-summary');
  const btn = $('#import-run');
  if (!out) return;
  if (!importRows) {
    out.innerHTML = '<p class="muted">Belum ada file dipilih. Pilih file CSV import (mis. Sumbang_Saran_Import.csv).</p>';
    if (btn) btn.disabled = true;
    return;
  }
  const s = importSummary(importRows);
  const fmtD = (d) => d ? d.toLocaleDateString('id-ID', { day: 'numeric', month: 'short', year: 'numeric' }) : '-';
  out.innerHTML = `<p><b>${importRows.length} saran</b> • ${fmtD(s.min)} s.d. ${fmtD(s.max)}</p>
    <p>Per status: ${Object.entries(s.byStatus).map(([k, v]) => `${escapeHtml(k)}: ${v}`).join(' • ')}</p>
    <p>Total reward partisipasi (aturan baru, Ditolak = Rp0): <b>${fmtRp(s.total)}</b></p>`;
  if (btn) btn.disabled = false;
}
async function handleImportFile(file) {
  const errEl = $('#import-error');
  const setErr = (m) => { if (errEl) errEl.textContent = m || ''; };
  importRows = null;
  importCsvText = null;
  renderImportSummary();
  if (!file) return;
  if (!/\.csv$/i.test(file.name || '')) {
    setErr('File harus berformat CSV (.csv).');
    return;
  }
  let rows;
  try {
    const text = await file.text();
    rows = parseCsvText(text);
    importCsvText = text;
  } catch (e) {
    setErr(e.message || 'File CSV tidak bisa dibaca.');
    return;
  }
  if (!rows.length) {
    setErr('File harus berisi daftar saran (tidak kosong).');
    return;
  }
  const themes = (scheme && scheme.categories ? scheme.categories.map((c) => c.id) : ['safety', 'quality', 'cost', 'delivery', 'productivity', 'moral', 'environment']);
  const seen = new Set();
  for (let i = 0; i < rows.length; i++) {
    const r = rows[i] || {};
    const label = `Baris ${i + 1}`;
    if (!String(r.name || '').trim()) return setErr(`${label}: Nama wajib diisi`);
    if (!String(r.department || '').trim()) return setErr(`${label}: Bagian/Departemen wajib diisi`);
    if (!themes.includes(String(r.category || '').toLowerCase())) return setErr(`${label}: Tema Improvement tidak dikenal`);
    for (const k of ['current_condition', 'proposal', 'benefit']) {
      if (!String(r[k] || '').trim()) return setErr(`${label}: ${k} wajib diisi`);
    }
    const statuses = (scheme && scheme.statuses) || ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite', 'Disetujui', 'Revisi', 'Ditunda', 'Belum Diterima', 'Pelaksanaan', 'Evaluasi', 'Selesai'];
    if (!statuses.includes(r.status)) return setErr(`${label}: Status tidak dikenal (${r.status})`);
    if (!/^SS-IPP-\d{6}-\d{3}$/.test(String(r.code || ''))) return setErr(`${label}: Kode registrasi tidak valid`);
    if (seen.has(r.code)) return setErr(`${label}: Kode registrasi duplikat (${r.code})`);
    seen.add(r.code);
    if (Number.isNaN(new Date(r.created_at).getTime())) return setErr(`${label}: Tanggal pengajuan tidak valid`);
    for (const k of ['implementation_status', 'reward_status']) {
      if (r[k] !== undefined && r[k] !== null && String(r[k]).trim() !== '' && !['belum', 'sudah'].includes(String(r[k]).trim())) return setErr(`${label}: ${k} harus 'belum' atau 'sudah'`);
    }
  }
  setErr('');
  importRows = rows;
  renderImportSummary();
}
async function runImport() {
  const errEl = $('#import-error');
  const resEl = $('#import-result');
  if (!importRows || !importRows.length) return;
  const s = importSummary(importRows);
  const ok = confirm(`RESET & IMPORT DATA LAMA\n\nIni akan MENGHAPUS semua saran yang ada sekarang (${dashSuggestions.length} saran) dan menggantinya dengan ${importRows.length} saran dari file ini.\nTotal reward partisipasi: ${fmtRp(s.total)}.\nAkun pengguna (Admin/Komite/User) TIDAK dihapus.\n\nLanjutkan?`);
  if (!ok) return;
  if (errEl) errEl.textContent = '';
  if (resEl) resEl.innerHTML = '<p class="muted">Mengimpor…</p>';
  try {
    const res = await fetch('/api/admin/import', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'text/csv; charset=utf-8' }, body: importCsvText });
    const r = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(r.error || 'Import gagal');
    if (resEl) resEl.innerHTML = `<p class="ok-text">Import berhasil: ${r.imported} saran masuk.</p>
      <p>Per status: ${Object.entries(r.by_status || {}).map(([k, v]) => `${escapeHtml(k)}: ${v}`).join(' • ')}</p>
      <p>Total reward partisipasi: <b>${fmtRp(r.total_participation_reward)}</b></p>`;
    importRows = null;
    importCsvText = null;
    const input = $('#import-file');
    if (input) input.value = '';
    renderImportSummary();
    await loadDashboard();
  } catch (e) {
    if (errEl) errEl.textContent = e.message || 'Import gagal';
    if (resEl) resEl.innerHTML = '';
  }
}
// --- Pengaturan Reward & Terbaik Bulanan/Tahunan (hanya Admin) ---
// Nominal Terbaik dinamis: Admin mengubahnya di Pengaturan Reward,
// tersimpan di server (Postgres/JSON), dipakai /api/scheme, daftar
// pemenang, dan detail saran pemenang. Partisipasi flat Rp5.000 tidak
// diubah di sini.
const DEFAULT_REWARD_SETTINGS = { monthly: { 1: 100000, 2: 75000, 3: 50000 }, yearly: { 1: 300000, 2: 200000, 3: 100000 } };
async function loadRewardSettings() {
  if (!isAdmin()) return;
  const errEl = $('#reward-settings-error');
  const okEl = $('#reward-settings-ok');
  if (errEl) errEl.textContent = '';
  if (okEl) okEl.textContent = '';
  try {
    const s = await api('/api/admin/reward-settings');
    const set = (id, v) => { const el = $(id); if (el) el.value = v; };
    set('#rs-monthly-1', s.monthly[1]); set('#rs-monthly-2', s.monthly[2]); set('#rs-monthly-3', s.monthly[3]);
    set('#rs-yearly-1', s.yearly[1]); set('#rs-yearly-2', s.yearly[2]); set('#rs-yearly-3', s.yearly[3]);
  } catch (e) { if (errEl) errEl.textContent = e.message || 'Gagal memuat Pengaturan Reward'; }
}
async function saveRewardSettings(values) {
  const errEl = $('#reward-settings-error');
  const okEl = $('#reward-settings-ok');
  if (errEl) errEl.textContent = '';
  if (okEl) okEl.textContent = '';
  try {
    const body = values || {
      monthly: { 1: Number($('#rs-monthly-1').value), 2: Number($('#rs-monthly-2').value), 3: Number($('#rs-monthly-3').value) },
      yearly: { 1: Number($('#rs-yearly-1').value), 2: Number($('#rs-yearly-2').value), 3: Number($('#rs-yearly-3').value) },
    };
    const s = await api('/api/admin/reward-settings', { method: 'PUT', body: JSON.stringify(body) });
    scheme = await api('/api/scheme'); // Skema ikut memakai nominal baru
    renderScheme();
    if (okEl) okEl.textContent = 'Pengaturan Reward tersimpan. Berlaku untuk periode berikutnya.';
    return s;
  } catch (e) { if (errEl) errEl.textContent = e.message || 'Gagal menyimpan Pengaturan Reward'; return null; }
}
const _rsSave = $('#reward-settings-save');
if (_rsSave) _rsSave.addEventListener('click', () => saveRewardSettings());
const _rsReset = $('#reward-settings-reset');
if (_rsReset) _rsReset.addEventListener('click', async () => {
  if (!confirm('Kembalikan nominal Terbaik ke default (Bulanan 100/75/50 ribu, Tahunan 300/200/100 ribu)?')) return;
  await saveRewardSettings(DEFAULT_REWARD_SETTINGS);
  await loadRewardSettings();
});
function awardAmountFor(type, rank) {
  const list = (scheme?.rewards || {})[type] || [];
  const row = list.find((x) => Number(x.rank) === Number(rank));
  return row ? Number(row.amount) || 0 : 0;
}
function syncAwardAmountNote() {
  const note = $('#award-amount-note');
  if (!note) return;
  const type = $('#award-type') ? $('#award-type').value : 'monthly';
  const rank = $('#award-rank') ? $('#award-rank').value : '1';
  note.textContent = `Nominal pemenang mengikuti Pengaturan Reward saat ini: ${fmtRp(awardAmountFor(type, rank))} untuk Juara ${rank} ${type === 'monthly' ? 'Bulanan' : 'Tahunan'}.`;
}
async function loadAwardCandidates() {
  const sel = $('#award-suggestion');
  if (!sel) return;
  try {
    const [a, b] = await Promise.all([
      api('/api/suggestions?status=' + encodeURIComponent('Disetujui')),
      api('/api/suggestions?status=' + encodeURIComponent('Selesai')),
    ]);
    const rows = [...a, ...b]
      .filter((s) => s.implementation_status === 'sudah')
      .sort((x, y) => String(y.code).localeCompare(String(x.code)));
    sel.innerHTML = '<option value="">— Pilih saran —</option>' + rows.map((s) =>
      `<option value="${s.id}">${escapeHtml(s.code)} — ${escapeHtml(s.title)} (${escapeHtml(s.name)})</option>`).join('');
    if (!rows.length) sel.innerHTML = '<option value="">— Belum ada saran Approve + Implementasi Sudah —</option>';
  } catch (e) {
    sel.innerHTML = '<option value="">— Gagal memuat saran —</option>';
  }
}
async function loadAwards() {
  if (!isAdmin()) return;
  const errEl = $('#award-error');
  if (errEl) errEl.textContent = '';
  const listEl = $('#awards-list');
  if (listEl) listEl.innerHTML = '<tr><td colspan="6" class="muted">Memuat…</td></tr>';
  syncAwardAmountNote();
  await loadAwardCandidates();
  try {
    const type = $('#award-filter-type') ? $('#award-filter-type').value : '';
    const period = $('#award-filter-period') ? $('#award-filter-period').value.trim() : '';
    const q = new URLSearchParams();
    if (type) q.set('type', type);
    if (period) q.set('period', period);
    const rows = await api('/api/awards' + (String(q) ? '?' + String(q) : ''));
    if (!rows.length) {
      if (listEl) listEl.innerHTML = '<tr><td colspan="6" class="muted">Belum ada pemenang. Pilih pemenang di atas.</td></tr>';
      return;
    }
    if (listEl) listEl.innerHTML = rows.map((a) => `<tr>
      <td>${a.type === 'monthly' ? 'Bulanan' : 'Tahunan'}</td>
      <td>${escapeHtml(a.period)}</td>
      <td>Juara ${a.rank}</td>
      <td>${escapeHtml(a.suggestion_code)} — ${escapeHtml(a.suggestion_title)}<br><span class="muted">${escapeHtml(a.suggestion_name || '')}</span></td>
      <td>${fmtRp(a.amount)}</td>
      <td><button type="button" class="secondary small" data-award-del="${a.id}">Hapus</button></td>
    </tr>`).join('');
    $$('#awards-list [data-award-del]').forEach((btn) => btn.addEventListener('click', async () => {
      if (!confirm('Hapus pemenang ini?')) return;
      try {
        await api('/api/awards/' + btn.dataset.awardDel, { method: 'DELETE' });
        await loadAwards();
        await loadDashboard();
      } catch (e) { if (errEl) errEl.textContent = e.message || 'Gagal menghapus pemenang'; }
    }));
  } catch (e) {
    if (listEl) listEl.innerHTML = '';
    if (errEl) errEl.textContent = e.message || 'Gagal memuat daftar pemenang';
  }
}
const _awardSave = $('#award-save');
if (_awardSave) _awardSave.addEventListener('click', async () => {
  const errEl = $('#award-error');
  const okEl = $('#award-ok');
  if (errEl) errEl.textContent = '';
  if (okEl) okEl.textContent = '';
  const type = $('#award-type').value;
  let period = $('#award-period').value.trim();
  if (!period) period = type === 'monthly' ? dashPeriodFor(new Date()) : String(new Date().getFullYear());
  const rank = Number($('#award-rank').value);
  const suggestionId = Number($('#award-suggestion').value);
  if (!suggestionId) { if (errEl) errEl.textContent = 'Pilih saran pemenang dulu.'; return; }
  try {
    const a = await api('/api/awards', { method: 'POST', body: JSON.stringify({ type, period, rank, suggestion_id: suggestionId }) });
    if (okEl) okEl.textContent = `Pemenang tersimpan: ${a.label} — ${a.suggestion_code} (${fmtRp(a.amount)}).`;
    await loadAwards();
    await loadDashboard();
  } catch (e) { if (errEl) errEl.textContent = e.message || 'Gagal menyimpan pemenang'; }
});
const _awardType = $('#award-type');
if (_awardType) _awardType.addEventListener('change', () => {
  const p = $('#award-period');
  if (p && !p.value) p.placeholder = _awardType.value === 'monthly' ? 'Bulanan: 2026-12' : 'Tahunan: 2026';
  syncAwardAmountNote();
});
const _awardRank = $('#award-rank');
if (_awardRank) _awardRank.addEventListener('change', syncAwardAmountNote);
const _awardRefresh = $('#award-refresh');
if (_awardRefresh) _awardRefresh.addEventListener('click', loadAwards);

function switchDashView(view) {
  closeDashDrawer();
  const map = { dashboard: 'dash-view-dashboard', queue: 'dash-view-dashboard', all: 'dash-view-all', awards: 'dash-view-awards', users: 'dash-view-users', report: 'dash-view-report', import: 'dash-view-import', 'reward-settings': 'dash-view-reward-settings' };
  dashView = map[view] ? view : 'dashboard';
  $$('.dash-view').forEach((v) => v.classList.add('hidden'));
  const target = document.getElementById(map[dashView]);
  if (target) target.classList.remove('hidden');
  $$('.dash-menu button').forEach((b) => b.classList.toggle('active', b.dataset.dashView === view));
  if (dashView === 'all') renderDashTable();
  if (dashView === 'users') loadUsers();
  if (dashView === 'awards') loadAwards();
  if (dashView === 'reward-settings') loadRewardSettings();
  if (dashView === 'queue') {
    const q = $('#dash-queues');
    if (q) q.scrollIntoView({ behavior: 'smooth' });
  }
  const titles = { dashboard: 'Dashboard', queue: 'Antrian Penilaian', all: 'Semua Saran', awards: 'Terbaik Bulanan & Tahunan', users: 'Kelola Pengguna', report: 'Laporan', import: 'Import Data Lama', 'reward-settings': 'Pengaturan Reward' };
  const t = $('#dash-title');
  if (t && currentUser) t.textContent = (isAdmin() ? 'Dashboard Administrator' : 'Dashboard Komite') + ' — ' + (titles[view] || 'Dashboard');
}
$$('.dash-menu button').forEach((b) => b.addEventListener('click', () => switchDashView(b.dataset.dashView)));
function closeDashDrawer() {
  const d = $('#admin-dashboard');
  if (d) d.classList.remove('drawer-open');
  const bd = $('#dash-backdrop');
  if (bd) bd.classList.add('hidden');
}
const _menuToggle = $('#dash-menu-toggle');
if (_menuToggle) _menuToggle.addEventListener('click', () => {
  const d = $('#admin-dashboard');
  if (!d) return;
  const open = d.classList.toggle('drawer-open');
  const bd = $('#dash-backdrop');
  if (bd) bd.classList.toggle('hidden', !open);
});
const _backdrop = $('#dash-backdrop');
if (_backdrop) _backdrop.addEventListener('click', closeDashDrawer);
$('#dash-main-page').addEventListener('click', () => showTab('submit', true));
$('#dash-main-page-top').addEventListener('click', () => showTab('submit', true));
$$('#dash-table-head th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  const k = th.dataset.sort;
  if (dashSort.key === k) dashSort.dir = dashSort.dir === 'asc' ? 'desc' : 'asc';
  else dashSort = { key: k, dir: k === 'created_at' || k === 'total_reward' ? 'desc' : 'asc' };
  dashPage = 1;
  renderDashTable();
}));
$('#dash-q').addEventListener('input', () => { dashFilter.q = $('#dash-q').value.trim(); dashFilter.statuses = null; dashFilter.implementation_status = null; dashFilter.reward_status = null; dashPage = 1; renderDashTable(); });
$('#dash-status').addEventListener('change', () => { dashFilter.status = $('#dash-status').value; dashFilter.statuses = null; dashFilter.implementation_status = null; dashFilter.reward_status = null; dashPage = 1; renderDashTable(); });
$('#dash-category').addEventListener('change', () => { dashFilter.category = $('#dash-category').value; dashPage = 1; renderDashTable(); });
$('#dash-department').addEventListener('change', () => { dashFilter.department = $('#dash-department').value; dashPage = 1; renderDashTable(); });
$('#dash-period').addEventListener('change', () => { dashFilter.period = $('#dash-period').value.trim(); dashPage = 1; renderDashTable(); });
$('#dash-refresh').addEventListener('click', () => loadDashboard());
const _importFile = $('#import-file');
if (_importFile) _importFile.addEventListener('change', () => handleImportFile(_importFile.files[0]));
const _importRun = $('#import-run');
if (_importRun) _importRun.addEventListener('click', runImport);

// --- Init: login dulu, baru skema ---
(async () => {
  await loadMe();
  await loadScheme();
  updateAuthUI();
  updateCutoffChip();
  initDashCollapsed();
  syncStickyOffsets();
  // Staf yang sudah login (session masih hidup) dan membuka root '/'
  // langsung diarahkan ke dashboard — tidak perlu mengetik /admin.
  // Pengusul biasa dan tamu tetap di main page. Tombol "Lihat Main Page"
  // di dashboard tetap bisa kembali ke '/' karena ini hanya berlaku
  // sekali saat halaman pertama kali dimuat.
  if (isStaff() && location.pathname === '/') showTab('admin', true);
})();
