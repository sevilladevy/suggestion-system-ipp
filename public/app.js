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
function acceptedReward(total) {
  if (total >= 80) return 200000;
  if (total >= 60) return 100000;
  return 0;
}
function provenReward(s) {
  if (s.effectiveness !== 'efektif' && s.effectiveness !== 'efektif_sebagian') return 0;
  let amount = 0;
  if (s.high_risk_safety) amount = 500000;
  else {
    const v = Number(s.verified_savings) || 0;
    if (v <= 0) amount = 0;
    else if (v < 5000000) amount = 250000;
    else if (v <= 20000000) amount = 750000;
    else amount = Math.min(Math.round(v * 0.05), 3000000);
  }
  if (s.effectiveness === 'efektif_sebagian') amount = Math.round(amount / 2);
  return amount;
}
function computeRewards(s) {
  const p = participationReward(Number(s.completeness_score) || 0, s.status);
  const a = acceptedReward(Number(s.committee_total) || 0);
  const v = provenReward(s);
  return { participation: p, accepted: a, proven: v, total: p + a + v };
}
function bandLabel(total) {
  if (total >= 80) return 'Sangat Baik';
  if (total >= 60) return 'Baik';
  if (total >= 40) return 'Cukup (revisi / tunda)';
  return 'Belum dapat diterima';
}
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
const TAB_PATHS = { submit: '/', list: '/monitor', scheme: '/skema', admin: '/admin' };
function showTab(name, push) {
  if (!['submit', 'list', 'scheme', 'admin'].includes(name)) name = 'submit';
  const nav = $('.mainnav');
  // Di halaman pengusul (/) nav disembunyikan sepenuhnya — tidak ada
  // button.active di main page. Nav hanya tampil di halaman staf.
  // nav sudah hidden di HTML sejak awal (tanpa menunggu JS) supaya tidak
  // berkedip saat load; di sini hanya diputuskan tampil/tidak per tab.
  if (nav) {
    if (name === 'submit') {
      nav.setAttribute('hidden', '');
      nav.style.display = 'none';
    } else {
      nav.removeAttribute('hidden');
      nav.style.display = 'flex';
    }
  }
  $$('.mainnav button').forEach((x) => x.classList.toggle('active', name !== 'submit' && x.dataset.tab === name));
  $$('.tab').forEach((t) => t.classList.remove('active'));
  $('#tab-' + name).classList.add('active');
  if (name === 'list') loadList();
  if (name === 'scheme') renderScheme();
  if (name === 'admin') { applyRoleVisibility(); if (isStaff()) loadDashboard(); if (isAdmin()) { loadUsers(); loadAwards(); } }
  if (push && history.replaceState) history.replaceState(null, '', TAB_PATHS[name]);
  window.scrollTo({ top: 0 });
  requestAnimationFrame(syncStickyOffsets);
}
$$('.mainnav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.goto, true)));
(function initTab() {
  const fromPath = { '/admin': 'admin', '/monitor': 'monitor', '/monitoring': 'monitor', '/daftar': 'list', '/skema': 'scheme', '/ajukan': 'submit' }[location.pathname];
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
  const astat = $('#admin-status');
  astat.innerHTML = scheme.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  const ascores = $('#admin-scores');
  ascores.innerHTML = scheme.score_criteria.map((c) => `
    <label>${escapeHtml(c.name)} (maks. ${c.max})
      <input type="number" min="0" max="${c.max}" value="0" data-score="${c.id}">
    </label>`).join('');
  $$('#admin-scores input').forEach((i) => i.addEventListener('input', updateAdminPreview));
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
    `<p><b>${escapeHtml(c.name)}</b><br><span class="muted">${escapeHtml(c.example)}</span></p>`).join('');
  $('#scheme-workflow').innerHTML = scheme.workflow.map((w) =>
    `<li data-n="${w.n}"><b>${w.n}. ${escapeHtml(w.name)}</b> — ${escapeHtml(w.actor)}<br><span class="muted">${escapeHtml(w.sla)}</span></li>`).join('');
  $('#scheme-scores').innerHTML = scheme.score_criteria.map((c) =>
    `<tr><td>${escapeHtml(c.name)}</td><td>${c.max}</td></tr>`).join('');
  $('#scheme-participation').innerHTML = scheme.participation_table.map((r) =>
    `<tr><td>${escapeHtml(r.score)}</td><td>${fmtRp(r.reward)}</td><td>${escapeHtml(r.note)}</td></tr>`).join('') +
    scheme.completeness_items.map((it, i) => `<tr><td colspan="3">${i + 1}. ${escapeHtml(it)} — 1 poin</td></tr>`).join('');
  $('#scheme-participation-note').textContent = scheme.participation_note;
  const rw = scheme.rewards;
  $('#scheme-rewards').innerHTML = `
    <tr><td>Diterima — Baik (skor 60-79)</td><td>${fmtRp(rw.diterima_baik.reward)} + sertifikat</td><td>${escapeHtml(rw.diterima_baik.note)}</td></tr>
    <tr><td>Diterima — Sangat Baik (skor 80-100)</td><td>${fmtRp(rw.diterima_sangat_baik.reward)} + sertifikat</td><td>${escapeHtml(rw.diterima_sangat_baik.note)}</td></tr>
    ${rw.terbukti.map((t) => `<tr><td>Terbukti berdampak — ${escapeHtml(t.condition)}</td><td>${typeof t.reward === 'number' ? fmtRp(t.reward) : escapeHtml(t.reward)}</td><td>${escapeHtml(t.note || 'Tambahan di atas reward Diterima, setelah verifikasi efektivitas lolos.')}</td></tr>`).join('')}
    <tr><td>Terbaik Bulanan</td><td>Juara 1: ${fmtRp(rw.terbaik_bulanan[0].reward)} • Juara 2: ${fmtRp(rw.terbaik_bulanan[1].reward)} • Juara 3: ${fmtRp(rw.terbaik_bulanan[2].reward)} + sertifikat</td><td>3 pengusul terbaik per bulan, diumumkan resmi.</td></tr>
    <tr><td>Terbaik Tahunan</td><td>Juara 1: ${fmtRp(rw.terbaik_tahunan[0].reward)} • Juara 2: ${fmtRp(rw.terbaik_tahunan[1].reward)} • Juara 3: ${fmtRp(rw.terbaik_tahunan[2].reward)} + piagam</td><td>3 pengusul terbaik per tahun, piagam dari manajemen.</td></tr>`;
  const c = scheme.cutoff;
  $('#scheme-cutoff').innerHTML = `
    <tr><td><b>Cutoff pengajuan</b></td><td>${escapeHtml(c.pengajuan)}</td></tr>
    <tr><td><b>Rapat komite</b></td><td>${escapeHtml(c.rapat_komite)}</td></tr>
    <tr><td><b>Pengumuman</b></td><td>${escapeHtml(c.pengumuman)}</td></tr>
    <tr><td><b>Pelaksanaan</b></td><td>${escapeHtml(c.pelaksanaan)}</td></tr>
    <tr><td><b>Pembayaran reward Terbukti</b></td><td>${escapeHtml(c.pembayaran_terbukti)}</td></tr>`;
  $('#scheme-verification').innerHTML = scheme.verification.map((v) =>
    `<p><b>Lapis ${v.lapis} — ${escapeHtml(v.name)}</b> (${escapeHtml(v.actor)})<br>${escapeHtml(v.detail)}</p>`).join('');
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
  const mineWrap = $('#filter-mine-wrap');
  if (mineWrap) mineWrap.classList.toggle('hidden', !currentUser);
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
function applyRoleVisibility() {
  const staff = isStaff();
  const admin = isAdmin();
  // Panel Admin & Komite hanya untuk Komite/Admin.
  const gate = $('#admin-gate');
  if (gate) gate.classList.toggle('hidden', staff);
  const panelWrap = $('#admin-panel');
  if (panelWrap && !staff) panelWrap.classList.add('hidden');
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
    const meta = $('#dash-meta');
    if (meta) {
      const now = new Date();
      meta.textContent = `${now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • Periode berjalan ${dashPeriodLabel(dashPeriodFor(now))} • Cutoff pengajuan tanggal 25 pukul 17.00`;
    }
  }
  // Field khusus Admin disembunyikan + dinonaktifkan untuk Komite.
  $$('[data-admin-only]').forEach((el) => {
    const isCard = el.id === 'users-card' || el.id === 'awards-card' || el.id === 'report-card' || el.id === 'import-card';
    if (isCard) { el.classList.toggle('hidden', !admin); return; }
    el.classList.toggle('hidden', !admin);
    el.querySelectorAll('input, select, textarea, button').forEach((i) => { i.disabled = !admin; });
  });
  const exp = $('#export-csv');
  if (exp) exp.disabled = !staff;
  // Bila staf sudah login dan sedang di tab admin, muat data dashboard.
  if (staff && $('#tab-admin') && $('#tab-admin').classList.contains('active')) loadDashboard();
}
function showAuth(mode) {
  $('#auth-card').classList.remove('hidden');
  $('#auth-title').textContent = mode === 'register' ? 'Daftar Akun Pengusul' : 'Masuk';
  $('#login-form').classList.toggle('hidden', mode !== 'login');
  $('#register-form').classList.toggle('hidden', mode !== 'register');
  $('#form-card').classList.add('hidden');
  $('#success-card').classList.add('hidden');
  showTab('submit', false);
  $('#auth-card').scrollIntoView({ behavior: 'smooth' });
}
$('#btn-login').addEventListener('click', () => showAuth('login'));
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
    $('#auth-card').classList.add('hidden');
    $('#form-card').classList.remove('hidden');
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
    $('#auth-card').classList.add('hidden');
    $('#form-card').classList.remove('hidden');
    updateAuthUI(); loadList();
  } catch (err) { $('#register-error').textContent = err.message; }
});

// --- Lacak Saran by Kode (main page, tanpa membuka Daftar Saran) ---
async function trackByCode() {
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
    $('#track-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>` +
      (s.high_risk_safety ? ' <span class="badge red">Safety Risiko Tinggi</span>' : '');
    $('#track-timeline').innerHTML = renderTimeline(s);
    const r = computeRewards(s);
    $('#track-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Skor Komite</td><td>${s.committee_total} / 100 (${bandLabel(s.committee_total)})</td><td>Diterima: ${fmtRp(r.accepted)}</td></tr>
    <tr><td>Terbukti Berdampak</td><td>${s.effectiveness === 'efektif' ? 'Efektif' : (s.effectiveness === 'efektif_sebagian' ? 'Efektif sebagian (50%)' : 'Belum terbukti')}</td><td>${fmtRp(r.proven)}</td></tr>
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
    const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
    $('#track-revise').classList.toggle('hidden', !canRevise);
    $('#track-pdf').classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
    $('#track-result').classList.remove('hidden');
    $('#track-result').scrollIntoView({ behavior: 'smooth' });
  } catch (e) { $('#track-error').textContent = e.message; }
}
$('#track-btn').addEventListener('click', trackByCode);
$('#track-code').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); trackByCode(); } });
$('#track-close').addEventListener('click', () => $('#track-result').classList.add('hidden'));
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
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (status) params.set('status', status);
  if (category) params.set('category', category);
  const mineBox = $('#filter-mine');
  if (mineBox && mineBox.checked && currentUser) params.set('mine', '1');
  suggestions = await api('/api/suggestions' + (params.toString() ? '?' + params.toString() : ''));
  const el = $('#suggestion-list');
  if (!suggestions.length) {
    el.innerHTML = '<p class="muted">Belum ada saran. Jadilah yang pertama mengajukan.</p>';
    return;
  }
  el.innerHTML = suggestions.map((s) => `
    <div class="suggestion" data-id="${s.id}">
      <h3>${escapeHtml(s.title)}</h3>
      <div>${statusBadge(s.status)} <span class="badge teal">${escapeHtml(categoryName(s.category))}</span> <span class="badge">${escapeHtml(s.code)}</span></div>
      <div class="meta">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • Periode ${escapeHtml(s.period_label)} • ${fmtDate(s.created_at)}</div>
      <div class="meta">Skor komite: <b>${s.committee_total}/100</b> • Reward: <b>${fmtRp(s.total_reward)}</b></div>
    </div>`).join('');
  $$('#suggestion-list .suggestion').forEach((card) => card.addEventListener('click', () => openDetail(Number(card.dataset.id))));
}
$('#refresh-list').addEventListener('click', loadList);
$('#filter-q').addEventListener('input', loadList);
$('#filter-status').addEventListener('change', loadList);
$('#filter-category').addEventListener('change', loadList);
$('#filter-mine').addEventListener('change', loadList);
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
  $('#detail-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>` +
    (s.high_risk_safety ? ' <span class="badge red">Safety Risiko Tinggi</span>' : '');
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
    ['Komentar Atasan', s.supervisor_comment || '-'], ['Dukungan Atasan', s.supervisor_support === true ? 'Mendukung' : (s.supervisor_support === false ? 'Tidak mendukung' : '-')],
    ['Keputusan Komite', s.committee_decision || '-'], ['Alasan Keputusan', s.committee_reason || '-'],
    ['PIC Pelaksana', s.pic || '-'], ['Jadwal', s.schedule || '-'],
    ['Perkiraan Biaya', s.cost_estimate != null ? fmtRp(s.cost_estimate) : '-'],
    ['Penghematan Terverifikasi', s.verified_savings != null ? fmtRp(s.verified_savings) + ' /tahun' : '-'],
    ['Verifikasi Efektivitas', ({ belum: 'Belum diverifikasi', efektif: 'Efektif', efektif_sebagian: 'Efektif sebagian', tidak_efektif: 'Tidak efektif' })[s.effectiveness] || s.effectiveness],
    ['Catatan Efektivitas', s.effectiveness_note || '-'],
  ].map(([k, v, raw]) => `<div><b>${escapeHtml(k)}</b><br>${raw ? v : escapeHtml(v)}</div>`).join('');
  const reviseBtn = $('#detail-revise');
  const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
  if (reviseBtn) reviseBtn.classList.toggle('hidden', !canRevise);
  const pdfBtn = $('#detail-pdf');
  if (pdfBtn) pdfBtn.classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
  $('#detail-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Skor Komite</td><td>${s.committee_total} / 100 (${bandLabel(s.committee_total)})</td><td>Diterima: ${fmtRp(r.accepted)}</td></tr>
    <tr><td>Terbukti Berdampak</td><td>${s.effectiveness === 'efektif' ? 'Efektif' : (s.effectiveness === 'efektif_sebagian' ? 'Efektif sebagian (50%)' : 'Belum terbukti')}</td><td>${fmtRp(r.proven)}</td></tr>
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
  $('#detail-card').scrollIntoView({ behavior: 'smooth' });
}
$('#detail-close').addEventListener('click', () => $('#detail-card').classList.add('hidden'));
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

// --- Admin & Komite ---
function adminScoresFromInputs() {
  const o = {};
  $$('#admin-scores input').forEach((i) => { o[i.dataset.score] = Math.round(Number(i.value) || 0); });
  return o;
}
function updateAdminPreview() {
  if (!currentAdmin) return;
  const scores = adminScoresFromInputs();
  const total = Object.values(scores).reduce((a, b) => a + b, 0);
  $('#admin-total').textContent = total;
  $('#admin-band').textContent = `(${bandLabel(total)})`;
  const preview = {
    ...currentAdmin, ...scores, committee_total: total,
    verified_savings: Number($('#admin-savings').value) || null,
    high_risk_safety: $('#admin-safety').checked,
    effectiveness: $('#admin-effectiveness').value,
  };
  const r = computeRewards(preview);
  $('#admin-reward-preview').textContent =
    `Partisipasi ${fmtRp(r.participation)} + Diterima ${fmtRp(r.accepted)} + Terbukti ${fmtRp(r.proven)} = ${fmtRp(r.total)}`;
}
['admin-savings', 'admin-safety', 'admin-effectiveness'].forEach((id) => {
  document.getElementById(id).addEventListener('input', updateAdminPreview);
  document.getElementById(id).addEventListener('change', updateAdminPreview);
});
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
  $('#admin-title').textContent = `${s.code} — ${s.title}`;
  $('#admin-meta').textContent = `${s.name} • NIK ${s.nik || '-'} • ${s.department} • ${categoryName(s.category)} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6`;
  $('#admin-status').value = s.status;
  $('#admin-supervisor').value = s.supervisor_comment || '';
  $('#admin-support').checked = s.supervisor_support === true;
  $$('#admin-scores input').forEach((i) => { i.value = s[i.dataset.score] || 0; });
  $('#admin-decision').value = s.committee_decision || '';
  $('#admin-reason').value = s.committee_reason || '';
  $('#admin-pic').value = s.pic || '';
  $('#admin-schedule').value = s.schedule || '';
  $('#admin-cost').value = s.cost_estimate != null ? s.cost_estimate : '';
  $('#admin-savings').value = s.verified_savings != null ? s.verified_savings : '';
  $('#admin-safety').checked = !!s.high_risk_safety;
  $('#admin-effectiveness').value = s.effectiveness || 'belum';
  $('#admin-eff-note').value = s.effectiveness_note || '';
  updateAdminPreview();
}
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
  // Komite hanya boleh kirim skor + keputusan + status (server juga menolak field lain).
  const patch = isAdmin() ? {
    status: $('#admin-status').value,
    supervisor_comment: $('#admin-supervisor').value,
    supervisor_support: $('#admin-support').checked,
    ...adminScoresFromInputs(),
    committee_decision: $('#admin-decision').value,
    committee_reason: $('#admin-reason').value,
    pic: $('#admin-pic').value,
    schedule: $('#admin-schedule').value,
    cost_estimate: $('#admin-cost').value === '' ? null : Number($('#admin-cost').value),
    verified_savings: $('#admin-savings').value === '' ? null : Number($('#admin-savings').value),
    high_risk_safety: $('#admin-safety').checked,
    effectiveness: $('#admin-effectiveness').value,
    effectiveness_note: $('#admin-eff-note').value,
  } : {
    status: $('#admin-status').value,
    ...adminScoresFromInputs(),
    committee_decision: $('#admin-decision').value,
    committee_reason: $('#admin-reason').value,
  };
  try {
    const s = await api(`/api/suggestions/${currentAdmin.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    currentAdmin = s;
    loadAdmin(s);
    if (isStaff()) loadDashboard();
    alert(`Tersimpan. Total reward: ${fmtRp(s.total_reward)} (Partisipasi ${fmtRp(s.participation_reward)} + Diterima ${fmtRp(s.accepted_reward)} + Terbukti ${fmtRp(s.proven_reward)})`);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-delete').addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!isAdmin()) { $('#admin-error').textContent = 'Hanya Admin yang boleh menghapus saran.'; return; }
  if (!confirm(`Hapus saran ${currentAdmin.code}?`)) return;
  await api(`/api/suggestions/${currentAdmin.id}`, { method: 'DELETE' });
  currentAdmin = null;
  $('#admin-panel').classList.add('hidden');
  $('#admin-empty').classList.remove('hidden');
  if (isStaff()) loadDashboard();
});

// --- Kelola Pengguna (Admin) ---
async function loadUsers() {
  if (!isAdmin()) return;
  try {
    const users = await api('/api/auth/users');
    $('#user-list').innerHTML = users.map((u) => `
      <div class="suggestion" data-id="${u.id}">
        <b>${escapeHtml(u.name)}</b> — ${escapeHtml(u.username)} • ${roleLabel(u.role)} • ${escapeHtml(u.department || '-')} • ${u.active ? 'Aktif' : 'Nonaktif'}
        <div class="row" style="margin-top:8px">
          <button class="secondary" data-act="toggle">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
          <button class="secondary" data-act="reset">Reset Password</button>
        </div>
      </div>`).join('') || '<p class="muted">Belum ada pengguna.</p>';
    $$('#user-list .suggestion').forEach((card) => {
      const id = Number(card.dataset.id);
      card.querySelector('[data-act="toggle"]').addEventListener('click', async () => {
        const u = users.find((x) => x.id === id);
        try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }); loadUsers(); }
        catch (e) { alert(e.message); }
      });
      card.querySelector('[data-act="reset"]').addEventListener('click', async () => {
        const pw = prompt('Password baru untuk pengguna ini (min. 8 karakter):');
        if (!pw) return;
        try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ password: pw }) }); alert('Password berhasil direset.'); }
        catch (e) { alert(e.message); }
      });
    });
  } catch (e) { $('#user-list').innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
}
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

// --- Terbaik Bulanan/Tahunan (Admin) ---
async function loadAwards() {
  if (!isAdmin()) return;
  try {
    const awards = await api('/api/awards');
    const rows = await api('/api/suggestions?period=');
    const byId = {};
    rows.forEach((r) => { byId[r.id] = r; });
    $('#award-list').innerHTML = awards.map((a) => {
      const s = byId[a.suggestion_id];
      return `<div class="suggestion" data-id="${a.id}">
        <b>${a.type === 'bulanan' ? 'Bulanan' : 'Tahunan'} ${escapeHtml(a.period)} — Juara ${a.rank}</b> — ${s ? escapeHtml(s.code + ' — ' + s.title) : 'Saran #' + a.suggestion_id}
        <div class="row" style="margin-top:8px"><button class="secondary" data-act="del">Hapus</button></div>
      </div>`;
    }).join('') || '<p class="muted">Belum ada juara yang ditetapkan.</p>';
    $$('#award-list .suggestion').forEach((card) => {
      card.querySelector('[data-act="del"]').addEventListener('click', async () => {
        try { await api(`/api/awards/${card.dataset.id}`, { method: 'DELETE' }); loadAwards(); }
        catch (e) { alert(e.message); }
      });
    });
  } catch (e) { $('#award-list').innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
}
$('#award-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#award-error').textContent = '';
  const f = new FormData(e.target);
  try {
    const rows = await api('/api/suggestions?q=' + encodeURIComponent(f.get('code')));
    const s = rows.find((x) => x.code === String(f.get('code')).trim()) || rows[0];
    if (!s) throw new Error('Saran tidak ditemukan');
    await api('/api/awards', { method: 'POST', body: JSON.stringify({ type: f.get('type'), period: f.get('period'), rank: Number(f.get('rank')), suggestion_id: s.id }) });
    e.target.reset();
    loadAwards();
    alert('Juara berhasil ditetapkan.');
  } catch (err) { $('#award-error').textContent = err.message; }
});

// --- Laporan Ringkas (Admin) ---
$('#report-load').addEventListener('click', async () => {
  const period = $('#report-period').value.trim();
  try {
    const r = await api('/api/report' + (period ? `?period=${encodeURIComponent(period)}` : ''));
    const kv = (obj) => Object.entries(obj).map(([k, v]) => `${escapeHtml(k)}: <b>${v}</b>`).join('<br>') || '-';
    $('#report-output').innerHTML = `
      <p><b>Periode ${escapeHtml(r.period_label)}</b> — Total saran: <b>${r.total}</b> • Selesai: <b>${r.selesai}</b></p>
      <p><b>Per Status</b><br>${kv(r.by_status)}</p>
      <p><b>Per Departemen</b><br>${kv(r.by_department)}</p>
      <p><b>Per Tema Improvement</b><br>${Object.entries(r.by_category).map(([k, v]) => `${escapeHtml(categoryName(k))}: <b>${v}</b>`).join('<br>') || '-'}</p>
      <p>Total penghematan terverifikasi: <b>${fmtRp(r.total_verified_savings)}</b><br>Total reward terhitung: <b>${fmtRp(r.total_reward)}</b></p>`;
  } catch (e) { $('#report-output').innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
});

// --- Dashboard Admin/Komite (/admin) ---
const DASH_QUEUES = [
  { key: 'verifikasi', title: 'Menunggu Verifikasi Awal', statuses: ['Diajukan', 'Verifikasi'], hint: 'Verifikasi kelengkapan oleh Admin (2 hari kerja).' },
  { key: 'penilaian', title: 'Menunggu Penilaian Komite', statuses: ['Review Atasan', 'Penilaian Komite'], hint: 'Review atasan (3 hari) lalu dinilai komite.' },
  { key: 'efektivitas', title: 'Perlu Verifikasi Efektivitas', statuses: ['Disetujui', 'Pelaksanaan', 'Evaluasi'], hint: 'Disetujui/dilaksanakan, lalu diverifikasi efektivitasnya.' },
];
function dashQueueOf(s) {
  for (const q of DASH_QUEUES) if (q.statuses.includes(s.status)) return q.key;
  return null;
}
async function loadDashboard() {
  if (!isStaff()) return;
  try { dashSuggestions = await api('/api/suggestions'); }
  catch (_) { dashSuggestions = []; }
  renderDashStats();
  renderDashQueues();
  renderDashRecent();
  renderDashTable();
}
function renderDashStats() {
  const rows = dashSuggestions;
  const inStatuses = (list) => (s) => list.includes(s.status);
  const stats = [
    { key: 'total', label: 'Total Saran Masuk', value: rows.length, sub: 'semua periode' },
    { key: 'verifikasi', label: 'Menunggu Verifikasi', value: rows.filter(inStatuses(['Diajukan', 'Verifikasi'])).length, sub: 'Diajukan + Verifikasi' },
    { key: 'penilaian', label: 'Menunggu Penilaian Komite', value: rows.filter(inStatuses(['Review Atasan', 'Penilaian Komite'])).length, sub: 'Review Atasan + Penilaian' },
    { key: 'pelaksanaan', label: 'Dalam Pelaksanaan', value: rows.filter(inStatuses(['Disetujui', 'Pelaksanaan'])).length, sub: 'Disetujui + Pelaksanaan' },
    { key: 'efektivitas', label: 'Menunggu Verifikasi Efektivitas', value: rows.filter((s) => s.status === 'Evaluasi').length, sub: 'tahap Evaluasi' },
    { key: 'selesai', label: 'Selesai', value: rows.filter((s) => s.status === 'Selesai').length, sub: 'saran ditutup' },
    { key: 'savings', label: 'Penghematan Terverifikasi', value: fmtRp(rows.reduce((a, s) => a + (Number(s.verified_savings) || 0), 0)), sub: 'Rp/tahun, terverifikasi Finance/GA' },
    { key: 'reward', label: 'Total Reward Terhitung', value: fmtRp(rows.reduce((a, s) => a + (Number(s.total_reward) || 0), 0)), sub: 'Partisipasi + Diterima + Terbukti' },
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
    verifikasi: ['Diajukan', 'Verifikasi'],
    penilaian: ['Review Atasan', 'Penilaian Komite'],
    pelaksanaan: ['Disetujui', 'Pelaksanaan'],
    efektivitas: ['Evaluasi'],
    selesai: ['Selesai'],
    savings: null,
    reward: null,
  };
  dashFilter.statuses = map[key] || null;
  dashFilter.status = '';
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
    const items = dashSuggestions.filter((s) => q.statuses.includes(s.status));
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
    dashFilter.statuses = q.statuses.slice();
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
  const rows = dashFilteredRows();
  tb.innerHTML = rows.length ? rows.map((s) => `
    <tr data-id="${s.id}">
      <td><b>${escapeHtml(s.code)}</b></td>
      <td>${escapeHtml(s.title)}</td>
      <td>${escapeHtml(s.name)}</td>
      <td>${escapeHtml(s.department)}</td>
      <td>${statusBadge(s.status)}</td>
      <td>${s.committee_total}/100</td>
      <td>${fmtRp(s.total_reward)}</td>
    </tr>`).join('') : `<tr><td colspan="7" class="muted">Tidak ada saran yang cocok dengan filter.</td></tr>`;
  $$('#dash-table tr[data-id]').forEach((tr) => tr.addEventListener('click', () => dashProcess(Number(tr.dataset.id))));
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
  const cols = ['code', 'period', 'name', 'nik', 'department', 'category', 'title', 'current_condition', 'proposal', 'benefit', 'supervisor_comment', 'committee_reason', 'committee_decision', 'status', 'created_at', 'effectiveness', 'committee_total', 'completeness_score'];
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
  if (header.length !== cols.length || !cols.every((c, idx) => header[idx] === c)) {
    throw new Error('Header CSV tidak sesuai. Header harus: ' + cols.join(','));
  }
  return nonEmpty.slice(1).map((r) => {
    const obj = {};
    cols.forEach((c, idx) => { obj[c] = r[idx] === undefined ? '' : r[idx]; });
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
  const ok = confirm(`RESET & IMPORT DATA LAMA\n\nIni akan MENGHAPUS semua saran & penghargaan yang ada sekarang (${dashSuggestions.length} saran) dan menggantinya dengan ${importRows.length} saran dari file ini.\nTotal reward partisipasi: ${fmtRp(s.total)}.\nAkun pengguna (Admin/Komite/User) TIDAK dihapus.\n\nLanjutkan?`);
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
function switchDashView(view) {
  const map = { dashboard: 'dash-view-dashboard', queue: 'dash-view-dashboard', all: 'dash-view-all', users: 'dash-view-users', awards: 'dash-view-awards', report: 'dash-view-report', import: 'dash-view-import' };
  dashView = map[view] ? view : 'dashboard';
  $$('.dash-view').forEach((v) => v.classList.add('hidden'));
  const target = document.getElementById(map[dashView]);
  if (target) target.classList.remove('hidden');
  $$('.dash-menu button').forEach((b) => b.classList.toggle('active', b.dataset.dashView === view));
  if (dashView === 'all') renderDashTable();
  if (dashView === 'users') loadUsers();
  if (dashView === 'awards') loadAwards();
  if (dashView === 'queue') {
    const q = $('#dash-queues');
    if (q) q.scrollIntoView({ behavior: 'smooth' });
  }
  const titles = { dashboard: 'Dashboard', queue: 'Antrian Penilaian', all: 'Semua Saran', users: 'Kelola Pengguna', awards: 'Terbaik & Reward', report: 'Laporan', import: 'Import Data Lama' };
  const t = $('#dash-title');
  if (t && currentUser) t.textContent = (isAdmin() ? 'Dashboard Administrator' : 'Dashboard Komite') + ' — ' + (titles[view] || 'Dashboard');
}
$$('.dash-menu button').forEach((b) => b.addEventListener('click', () => switchDashView(b.dataset.dashView)));
$('#dash-main-page').addEventListener('click', () => showTab('submit', true));
$('#dash-main-page-top').addEventListener('click', () => showTab('submit', true));
$('#dash-q').addEventListener('input', () => { dashFilter.q = $('#dash-q').value.trim(); dashFilter.statuses = null; renderDashTable(); });
$('#dash-status').addEventListener('change', () => { dashFilter.status = $('#dash-status').value; dashFilter.statuses = null; renderDashTable(); });
$('#dash-category').addEventListener('change', () => { dashFilter.category = $('#dash-category').value; renderDashTable(); });
$('#dash-department').addEventListener('change', () => { dashFilter.department = $('#dash-department').value; renderDashTable(); });
$('#dash-period').addEventListener('change', () => { dashFilter.period = $('#dash-period').value.trim(); renderDashTable(); });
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
  initDashCollapsed();
  syncStickyOffsets();
  // Staf yang sudah login (session masih hidup) dan membuka root '/'
  // langsung diarahkan ke dashboard — tidak perlu mengetik /admin.
  // Pengusul biasa dan tamu tetap di main page. Tombol "Lihat Main Page"
  // di dashboard tetap bisa kembali ke '/' karena ini hanya berlaku
  // sekali saat halaman pertama kali dimuat.
  if (isStaff() && location.pathname === '/') showTab('admin', true);
})();
