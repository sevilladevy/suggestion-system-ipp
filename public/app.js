/* Suggestion System IPP — frontend build ulang 2026-12-10 (prof1)
   SPA satu file: routing tab <-> path, semua data dari API server.js.
   Aturan produk (AGENTS.md): workflow 4 langkah; skor kelengkapan hanya
   terlihat staf; role ditegakkan server (401/403) — client hanya menampilkan. */
'use strict';
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];

/* ---------- State ---------- */
let scheme = null, currentUser = null;
let suggestions = [], currentDetail = null, currentAdmin = null;
let dashSuggestions = [], usersCache = [];
let lastCreatedId = null, lastPdfToken = null;
let listPage = 1, dashPage = 1, homeLogPage = 1;
let homeLogRows = [];
const PAGE_SIZE = 10;
const listFilter = { statuses: null };
const dashFilter = { statuses: null, implementation_status: null, reward_status: null, sort: 'code', sortDir: 1 };
const usersFilter = { q: '', role: '', sort: 'name' };
let adminDecision = '';
let editingId = null;
const attachmentFile = { data: '', name: '', compressionInfo: '' };
const DEPARTMENTS_FALLBACK = ['Produksi', 'Quality', 'Warehouse Material', 'Warehouse Finished Goods', 'Delivery', 'Purchase', 'Marketing', 'Engineering', 'HR/GA', 'PPIC', 'Lainnya'];
const MONTHS_ID = ['Januari','Februari','Maret','April','Mei','Juni','Juli','Agustus','September','Oktober','November','Desember'];
const PENDING_STATUSES = ['Diajukan', 'Verifikasi', 'Review Atasan', 'Penilaian Komite'];
const LEGACY_THEME_MAP = { safety: 'safety', kualitas: 'quality', efisiensi: 'cost', produktivitas: 'productivity', lingkungan: 'environment', 'tempat-kerja': 'moral', lainnya: 'lainnya' };

/* ---------- Helper ---------- */
async function api(path, opts) {
  const res = await fetch(path, { credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
  return data;
}
const isStaff = () => currentUser && (currentUser.role === 'komite' || currentUser.role === 'admin');
const isAdmin = () => currentUser && currentUser.role === 'admin';
const roleLabel = (r) => ({ user: 'Pengusul', komite: 'Komite', admin: 'Admin' }[r] || r);
function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
const fmtRp = (n) => 'Rp' + Number(n || 0).toLocaleString('id-ID');
function fmtDate(iso) {
  if (!iso) return '-';
  const d = new Date(iso);
  return isNaN(d) ? '-' : d.toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' });
}
function maskNik(nik) {
  const v = String(nik || '');
  return v.length <= 4 ? (v ? '****' : '-') : '****' + v.slice(-4);
}
function dashPeriodFor(d) {
  let y = d.getFullYear(), m = d.getMonth() + 1;
  if (d.getDate() > 25 || (d.getDate() === 25 && d.getHours() >= 17)) { m++; if (m > 12) { m = 1; y++; } }
  return y + '-' + String(m).padStart(2, '0');
}
function dashPeriodLabel(p) {
  const [y, m] = String(p || '').split('-');
  const i = Number(m) - 1;
  return i >= 0 && i < 12 ? MONTHS_ID[i] + ' ' + y : p;
}
function categoryName(id) {
  const mapped = LEGACY_THEME_MAP[String(id || '')] || String(id || '');
  const c = (scheme?.categories || []).find((x) => x.id === mapped);
  return c ? c.name : (mapped === 'lainnya' ? 'Lainnya' : (mapped || '-'));
}
const implLabel = (v) => (v === 'sudah' ? 'Sudah' : 'Belum');
function statusBadge(status) {
  const map = { 'Selesai': 'green', 'Disetujui': 'green', 'Pelaksanaan': 'teal', 'Evaluasi': 'teal', 'Penilaian Komite': 'amber', 'Review Atasan': 'amber', 'Verifikasi': 'amber', 'Revisi': 'amber', 'Ditunda': 'grey', 'Belum Diterima': 'red', 'Diajukan': 'grey' };
  return `<span class="badge ${map[status] || 'grey'}">${escapeHtml(status)}</span>`;
}
/* Reward client — rumus sama persis server: partisipasi flat Rp5.000 bila skor >= 2 dan tidak ditolak. */
function participationReward(score, status) {
  if (score <= 1 || status === 'Belum Diterima') return 0;
  return 5000;
}
function computeRewards(s) {
  const p = participationReward(Number(s.completeness_score) || 0, s.status);
  const best = Number(s.best_reward) || 0;
  return { participation: p, best, total: p + best };
}
function sortRows(rows, key, dir) {
  return [...rows].sort((a, b) => {
    const x = a[key] ?? '', y = b[key] ?? '';
    const cmp = typeof x === 'number' && typeof y === 'number' ? x - y : String(x).localeCompare(String(y), 'id');
    return cmp * (dir === 'desc' ? -1 : 1);
  });
}
function renderPager(el, page, total, onPage) {
  if (!el) return;
  el.innerHTML = '';
  if (total <= 1) { el.innerHTML = total === 1 ? '<span class="page-info">Halaman 1 dari 1</span>' : ''; return; }
  const mk = (label, p, disabled) => {
    const b = document.createElement('button');
    b.type = 'button'; b.className = 'secondary small'; b.textContent = label; b.disabled = disabled;
    b.addEventListener('click', () => onPage(p));
    return b;
  };
  el.append(mk('‹ Sebelumnya', page - 1, page <= 1));
  const info = document.createElement('span'); info.className = 'page-info'; info.textContent = `Halaman ${page} dari ${total}`;
  el.append(info, mk('Berikutnya ›', page + 1, page >= total));
}
function paginate(rows, page, size) {
  const pageSize = Math.max(1, Number(size) || PAGE_SIZE);
  const totalPages = Math.max(1, Math.ceil(rows.length / pageSize));
  const p = Math.min(Math.max(1, page), totalPages);
  return { slice: rows.slice((p - 1) * pageSize, p * pageSize), page: p, totalPages, pageSize };
}

/* ---------- Timeline 4 langkah ---------- */
function renderTimeline(s) {
  const approved = s.status === 'Disetujui' || s.status === 'Selesai';
  const rejected = s.status === 'Belum Diterima';
  const decided = approved || rejected;
  const step = (n, title, detail, state) =>
    `<li data-n="${n}" class="${state}"><b>${title}</b><span class="muted">${escapeHtml(detail)}</span></li>`;
  return [
    step(1, 'Submit', 'Diajukan ' + fmtDate(s.created_at) + ' • Periode ' + (s.period_label || '-'), 'done'),
    step(2, 'Keputusan Komite',
      decided ? (escapeHtml(s.committee_decision || (approved ? 'Approve' : 'Reject')) + (s.committee_reason ? ' — ' + s.committee_reason : '')) : 'Menunggu keputusan Komite',
      decided ? 'done' : 'current'),
    step(3, 'Implementasi',
      s.implementation_status === 'sudah' ? 'Sudah diimplementasikan' : (approved ? 'Disetujui, implementasi belum selesai' : 'Menunggu keputusan'),
      s.implementation_status === 'sudah' ? 'done' : (approved ? 'current' : '')),
    step(4, 'Reward',
      s.reward_status === 'sudah' ? 'Reward sudah diberikan' : (s.implementation_status === 'sudah' ? 'Menunggu pencairan reward' : 'Setelah implementasi selesai'),
      s.reward_status === 'sudah' ? 'done' : (s.implementation_status === 'sudah' ? 'current' : '')),
  ].join('');
}
function rewardRowsHtml(s) {
  const r = computeRewards(s);
  return `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Keputusan Komite</td><td>${escapeHtml(s.committee_decision || (s.status === 'Disetujui' || s.status === 'Selesai' ? 'Approve' : (s.status === 'Belum Diterima' ? 'Reject' : 'Belum diputuskan')))}</td><td></td></tr>
    <tr><td>Implementasi</td><td>${implLabel(s.implementation_status)}</td><td></td></tr>
    <tr><td>Reward</td><td>${implLabel(s.reward_status)}</td><td></td></tr>
    ${s.best_award ? `<tr><td>Terbaik</td><td>${escapeHtml(s.best_award.label)}</td><td>${fmtRp(s.best_award.amount)}</td></tr>` : ''}
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
}
function attachmentHtml(s) {
  const a = s.attachment || '';
  if (a.startsWith('data:image/')) return `<img src="${escapeHtml(a)}" alt="Bukti pendukung" style="max-width:240px;max-height:180px;border-radius:10px;border:1px solid var(--border)"><br><span class="muted">${escapeHtml(s.attachment_name || 'bukti')}</span>`;
  if (a && /^https?:\/\/[^\s"'<>]+$/i.test(a)) return `<a href="${escapeHtml(a)}" target="_blank" rel="noopener">${escapeHtml(a)}</a>`;
  return escapeHtml(a || '-');
}

/* ---------- Routing tab <-> path ---------- */
const TAB_PATHS = { submit: '/', list: '/monitor', scheme: '/skema', admin: '/admin', userhome: '/beranda', login: '/login', register: '/register' };
const PATH_TABS = { '/': 'submit', '/monitor': 'list', '/skema': 'scheme', '/admin': 'admin', '/beranda': 'userhome', '/login': 'login', '/register': 'register' };
function showTab(name, push) {
  const tabName = name === 'auth' ? 'login' : name;
  const sectionId = (tabName === 'login' || tabName === 'register') ? 'tab-auth' : 'tab-' + tabName;
  $$('.tab').forEach((el) => el.classList.toggle('active', el.id === sectionId));
  // Nav staf hanya di halaman staf — tidak di main page, login, register (AGENTS.md).
  const nav = $('#mainnav');
  const showNav = ['list', 'scheme', 'admin'].includes(tabName);
  if (nav) {
    nav.hidden = !showNav;
    $$('.mainnav button').forEach((b) => b.classList.toggle('active', b.dataset.tab === tabName));
  }
  document.body.classList.toggle('dash-mode', isStaff() && tabName === 'admin');
  if (push && TAB_PATHS[tabName] && location.pathname !== TAB_PATHS[tabName]) {
    history.pushState(null, '', TAB_PATHS[tabName]);
  }
  if (tabName === 'list') loadList();
  if (tabName === 'admin' && isStaff()) loadDashboard();
  if (tabName === 'userhome') renderUserGate();
  refreshAuthEntry();
  syncStickyOffsets();
}
window.addEventListener('popstate', () => showTab(PATH_TABS[location.pathname] || 'submit', false));
$$('.mainnav button').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.tab, true)));
$$('[data-goto]').forEach((b) => b.addEventListener('click', () => showTab(b.dataset.goto, true)));
function syncStickyOffsets() {
  const topbar = $('.topbar');
  const nav = $('#mainnav');
  const th = topbar ? topbar.offsetHeight : 58;
  document.documentElement.style.setProperty('--topbar-h', th + 'px');
  const nh = nav && !nav.hidden ? nav.offsetHeight : 0;
  document.documentElement.style.setProperty('--dash-top', (th + nh + 8) + 'px');
}
window.addEventListener('resize', syncStickyOffsets);
window.addEventListener('load', syncStickyOffsets);
if (document.fonts?.ready) document.fonts.ready.then(() => syncStickyOffsets()).catch(() => {});
window.addEventListener('scroll', () => {
  document.querySelector('.topbar')?.classList.toggle('scrolled', window.scrollY > 8);
}, { passive: true });

/* ---------- Header: notifikasi antrian staf ---------- */
function updateTopNotif() {
  const el = $('#top-notif');
  if (!el) return;
  const pending = isStaff() ? dashSuggestions.filter((s) => PENDING_STATUSES.includes(s.status)).length : 0;
  el.classList.toggle('hidden', !(isStaff() && pending > 0));
  el.textContent = pending ? `⏳ ${pending} menunggu keputusan` : '';
}
const _topNotif = $('#top-notif');
if (_topNotif) _topNotif.addEventListener('click', () => { showTab('admin', true); switchDashView('queue'); });
/* ---------- Lacak saran: kartu input di rail, hasil sebagai modal detail (tanpa skor & rincian reward) ---------- */
function openTrackModal() {
  $('#track-modal')?.classList.remove('hidden');
  $('#track-backdrop')?.classList.remove('hidden');
  $('#track-x')?.focus();
}
function closeTrackModal() {
  $('#track-modal')?.classList.add('hidden');
  $('#track-backdrop')?.classList.add('hidden');
  $('#track-result')?.classList.add('hidden');
}
async function trackByCode() {
  const code = ($('#track-code')?.value || '').trim();
  const errEl = $('#track-error'), resEl = $('#track-result');
  if (errEl) errEl.textContent = '';
  resEl?.classList.add('hidden');
  if (!code) { if (errEl) errEl.textContent = 'Masukkan kode registrasi dulu.'; return; }
  openTrackModal();
  try {
    const rows = await api('/api/suggestions?q=' + encodeURIComponent(code));
    const s = rows.find((x) => String(x.code || '').toUpperCase() === code.toUpperCase());
    if (!s) throw new Error('Kode tidak ditemukan, periksa kembali.');
    currentDetail = s;
    $('#track-title').textContent = s.title;
    $('#track-meta').textContent = `${s.code} • ${s.name} • ${s.department} • Periode ${s.period_label} • Diajukan ${fmtDate(s.created_at)}`;
    $('#track-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>`;
    $('#track-timeline').innerHTML = renderTimeline(s);
    const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
    $('#track-revise')?.classList.toggle('hidden', !canRevise);
    $('#track-pdf')?.classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
    const kvEl = $('#track-kv');
    if (kvEl) kvEl.innerHTML = [
      ['Nama Pengusul', s.name], ['Tema Improvement', categoryName(s.category)],
      ['Kondisi Saat Ini', s.current_condition], ['Ide Perbaikan', s.proposal],
      ['Keuntungan / Benefit', s.benefit],
      ['Foto / Bukti', attachmentHtml(s), true],
      ['Komentar Komite', s.committee_reason || '-'],
      ['Implementasi', implLabel(s.implementation_status)],
    ].map(([k, v, raw]) => `<div><b>${escapeHtml(k)}</b><br>${raw ? v : escapeHtml(v)}</div>`).join('');
    resEl?.classList.remove('hidden');
  } catch (e) { if (errEl) errEl.textContent = e.message; }
}
$('#track-btn')?.addEventListener('click', trackByCode);
$('#track-code')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); trackByCode(); } });
$('#track-close')?.addEventListener('click', closeTrackModal);
$('#track-x')?.addEventListener('click', closeTrackModal);
$('#track-backdrop')?.addEventListener('click', closeTrackModal);
$('#track-revise')?.addEventListener('click', () => { if (currentDetail) prefillFormForRevision(currentDetail); });
$('#track-pdf')?.addEventListener('click', () => {
  if (!currentDetail) return;
  let url = `/api/suggestions/${currentDetail.id}/pdf`;
  if (!currentUser && lastCreatedId === currentDetail.id && lastPdfToken) url += '?token=' + encodeURIComponent(lastPdfToken);
  window.location.href = url;
});
document.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  const tc = $('#track-modal');
  if (tc && !tc.classList.contains('hidden')) closeTrackModal();
  const dc = $('#detail-card');
  if (dc && !dc.classList.contains('hidden')) closeDetail();
  const rc = $('#review-card');
  if (rc && rc.classList.contains('review-modal')) closeReviewModal();
});

/* ---------- Skema ---------- */
async function loadScheme() {
  try { scheme = await api('/api/scheme'); }
  catch (_) { scheme = null; }
  fillSelects();
  renderScheme();
}
function fillSelects() {
  const departments = scheme?.departments || DEPARTMENTS_FALLBACK;
  const categories = scheme?.categories || [];
  const deptOpts = departments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  const catOpts = categories.map((c) => `<option value="${escapeHtml(c.id)}">${escapeHtml(c.name)}</option>`).join('');
  const set = (sel, html, keep) => { if (sel) { const v = sel.value; sel.innerHTML = html; if (keep && v) sel.value = v; } };
  set($('#department-select'), '<option value="">— Pilih departemen —</option>' + deptOpts, true);
  set($('#category-select'), '<option value="">— Pilih tema —</option>' + catOpts, true);
  set($('#register-department'), '<option value="">— Pilih departemen —</option>' + deptOpts, true);
  set($('#user-department'), '<option value="">— Pilih departemen —</option>' + deptOpts, true);
  const statuses = scheme?.statuses || ['Diajukan', 'Disetujui', 'Selesai', 'Belum Diterima'];
  const statusOpts = statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  set($('#filter-status'), '<option value="">Semua status</option>' + statusOpts, true);
  set($('#filter-category'), '<option value="">Semua tema</option>' + catOpts, true);
  set($('#filter-department'), '<option value="">Semua departemen</option>' + departments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join(''), true);
  set($('#dash-status'), '<option value="">Semua status</option>' + statusOpts, true);
  set($('#dash-category'), '<option value="">Semua tema</option>' + catOpts, true);
  set($('#dash-department'), '<option value="">Semua departemen</option>' + departments.map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join(''), true);
}
function toggleDepartmentOther() {
  const dsel = $('#department-select'), wrap = $('#department-other-wrap'), other = $('#department-other');
  if (!dsel || !wrap) return;
  const isOther = dsel.value === 'Lainnya';
  wrap.classList.toggle('hidden', !isOther);
  if (other) { other.required = isOther; if (!isOther) other.value = ''; }
}
$('#department-select')?.addEventListener('change', toggleDepartmentOther);
$('#register-department')?.addEventListener('change', () => {
  const wrap = $('#register-department-other-wrap'), other = $('#register-department-other');
  const isOther = $('#register-department').value === 'Lainnya';
  wrap?.classList.toggle('hidden', !isOther);
  if (other) { other.required = isOther; if (!isOther) other.value = ''; }
});
function renderScheme() {
  if (!scheme) return;
  const wf = $('#scheme-workflow');
  if (wf) wf.innerHTML = (scheme.workflow || []).map((w) =>
    `<div class="flow-step"><b>${w.n}. ${escapeHtml(w.name)}</b>${escapeHtml(w.actor || '')}<br><span class="muted">${escapeHtml(w.sla || '')}</span></div>`).join('');
  const cats = $('#scheme-categories');
  if (cats) cats.innerHTML = (scheme.categories || []).map((c) =>
    `<div class="theme-item"><b>${escapeHtml(c.name)}</b><span class="muted">${escapeHtml(c.example || '')}</span></div>`).join('');
  const part = $('#scheme-participation');
  if (part) part.innerHTML = (scheme.participation_table || []).map((r) =>
    `<tr><td>${escapeHtml(r.score)}</td><td>${fmtRp(r.reward)}</td><td>${escapeHtml(r.note)}</td></tr>`).join('') +
    (scheme.completeness_items || []).map((it, i) => `<tr><td colspan="3">${i + 1}. ${escapeHtml(it)} — 1 poin</td></tr>`).join('');
  const note = $('#scheme-participation-note');
  if (note) note.textContent = scheme.participation_note || '';
  const rw = scheme.rewards || {};
  const rows = [];
  (rw.monthly || []).forEach((r) => rows.push(`<tr><td>Terbaik Bulanan — Juara ${r.rank}</td><td>${fmtRp(r.amount)}</td><td>Saran Approve + Implementasi Sudah, dipilih Admin per periode.</td></tr>`));
  (rw.yearly || []).forEach((r) => rows.push(`<tr><td>Terbaik Tahunan — Juara ${r.rank}</td><td>${fmtRp(r.amount)}</td><td>Saran Approve + Implementasi Sudah, dipilih Admin per periode.</td></tr>`));
  rows.push('<tr><td><b>Total</b></td><td>Partisipasi + Terbaik (bila menang)</td><td>Saran ditolak (Reject) tidak mendapat reward (Rp0).</td></tr>');
  const rew = $('#scheme-rewards');
  if (rew) rew.innerHTML = rows.join('');
  const c = scheme.cutoff || {};
  const cut = $('#scheme-cutoff');
  if (cut) cut.innerHTML = `
    <tr><td><b>Cutoff pengajuan</b></td><td>${escapeHtml(c.pengajuan || 'Tanggal 25 pukul 17.00')}</td></tr>
    <tr><td><b>Rapat komite</b></td><td>${escapeHtml(c.rapat_komite || '')}</td></tr>
    <tr><td><b>Pengumuman</b></td><td>${escapeHtml(c.pengumuman || '')}</td></tr>
    <tr><td><b>Pelaksanaan</b></td><td>${escapeHtml(c.pelaksanaan || '')}</td></tr>
    <tr><td><b>Pembayaran reward</b></td><td>${escapeHtml(c.pembayaran_reward || '')}</td></tr>`;
}

/* ---------- Formulir pengajuan ---------- */
function wordCount(t) { return String(t || '').trim().split(/\s+/).filter(Boolean).length; }
function isFillerText(text) {
  const t = String(text || '').trim();
  if (!t) return false;
  const squashed = t.replace(/\s+/g, '');
  if (squashed.length >= 4 && squashed.length <= 30) {
    const uniq = new Set(squashed.toLowerCase()).size;
    if (uniq / squashed.length < 0.12) return true;
  }
  const words = t.toLowerCase().split(/\s+/).filter(Boolean);
  if (words.length >= 3) {
    const uniqWords = new Set(words).size;
    if (uniqWords / words.length < 0.5) return true;
    if (words.every((w) => /^(.)\1+$/.test(w))) return true;
  }
  return false;
}
const textOk = (t, minW, minC) => wordCount(t) >= minW && String(t || '').trim().length >= minC && !isFillerText(t);
function isValidImageDataUri(v) {
  if (typeof v !== 'string') return false;
  const m = v.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/);
  return !!(m && m[2] && m[2].length >= 20 && m[2].length <= 250 * 1024);
}
function isValidUrl(v) {
  try { const u = new URL(String(v).trim()); return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.'); }
  catch (_) { return false; }
}
const attachmentOk = (v) => isValidImageDataUri(v) || isValidUrl(v);
async function compressImageFile(file) {
  const bytesOf = (dataUri) => Math.floor(dataUri.length * 3 / 4);
  const load = (src) => new Promise((res, rej) => { const img = new Image(); img.onload = () => res(img); img.onerror = rej; img.src = src; });
  const url = URL.createObjectURL(file);
  try {
    const img = await load(url);
    const maxPx = 1000;
    const scale = Math.min(1, maxPx / Math.max(img.naturalWidth || maxPx, img.naturalHeight || maxPx));
    const w = Math.max(1, Math.round(img.naturalWidth * scale));
    const h = Math.max(1, Math.round(img.naturalHeight * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w; canvas.height = h;
    canvas.getContext('2d').drawImage(img, 0, 0, w, h);
    let quality = 0.75;
    let data = canvas.toDataURL('image/jpeg', quality);
    while (bytesOf(data) > 200 * 1024 && quality > 0.35) { quality -= 0.1; data = canvas.toDataURL('image/jpeg', quality); }
    if (bytesOf(data) > 250 * 1024) throw new Error('Foto masih lebih dari 250 KB setelah dikompres. Pilih foto lain yang lebih kecil / resolusi lebih rendah.');
    return { data, name: file.name, type: 'image/jpeg', compressionInfo: `Dikompres otomatis: ${Math.round(file.size / 1024)} KB → ${Math.round(bytesOf(data) / 1024)} KB (${w}×${h}px).` };
  } finally { URL.revokeObjectURL(url); }
}
function renderAttachmentPreview() {
  const box = $('#attachment-preview');
  if (!box) return;
  if (attachmentFile.data) {
    box.classList.remove('hidden');
    $('#attachment-preview-img').src = attachmentFile.data;
    $('#attachment-preview-name').textContent = `${attachmentFile.name} (${Math.round(attachmentFile.data.length * 3 / 4 / 1024)} KB)`;
    const info = $('#attachment-info');
    if (info) info.textContent = attachmentFile.compressionInfo || '';
  } else {
    box.classList.add('hidden');
    $('#attachment-preview-img').removeAttribute('src');
    $('#attachment-preview-name').textContent = '';
    const info = $('#attachment-info');
    if (info) info.textContent = '';
  }
}
$('#attachment-file')?.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  $('#form-error').textContent = '';
  if (!file) return;
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    $('#form-error').textContent = 'File bukti harus gambar JPG, PNG, atau WebP.';
    e.target.value = '';
    return;
  }
  try {
    const c = await compressImageFile(file);
    attachmentFile.data = c.data; attachmentFile.name = c.name; attachmentFile.compressionInfo = c.compressionInfo;
    renderAttachmentPreview();
  } catch (err) {
    $('#form-error').textContent = err.message || 'Gagal mengompres file bukti.';
    e.target.value = '';
    attachmentFile.data = ''; attachmentFile.name = ''; attachmentFile.compressionInfo = '';
    renderAttachmentPreview();
  }
});
$('#attachment-remove')?.addEventListener('click', () => {
  attachmentFile.data = ''; attachmentFile.name = ''; attachmentFile.compressionInfo = '';
  const f = $('#attachment-file'); if (f) f.value = '';
  renderAttachmentPreview();
});
function formData() {
  const f = new FormData($('#suggest-form'));
  return {
    name: f.get('name') || '', department: f.get('department') || '', department_other: f.get('department_other') || '',
    category: f.get('category') || '', current_condition: f.get('current_condition') || '',
    proposal: f.get('proposal') || '', benefit: f.get('benefit') || '',
    attachment: attachmentFile.data || (f.get('attachment') || ''),
  };
}
function validateForm(d) {
  if (!String(d.name).trim()) return 'Nama wajib diisi.';
  if (!d.department) return 'Departemen wajib dipilih.';
  if (d.department === 'Lainnya' && !String(d.department_other || '').trim()) return 'Tulis nama departemen lainnya.';
  if (!d.category) return 'Tema improvement wajib dipilih.';
  if (!textOk(d.current_condition, 8, 40)) return 'Kondisi Saat Ini terlalu singkat — minimal 8 kata dan 40 karakter, tulis kondisi nyata di lapangan.';
  if (!textOk(d.proposal, 8, 40)) return 'Ide Perbaikan terlalu singkat — minimal 8 kata dan 40 karakter, jelaskan usulan konkret Anda.';
  if (!textOk(d.benefit, 5, 25)) return 'Keuntungan terlalu singkat — minimal 5 kata dan 25 karakter.';
  if (d.attachment && !attachmentOk(d.attachment)) return 'Foto tidak valid — unggah JPG/PNG/WebP (maks. 250 KB) atau kosongkan.';
  return '';
}
function resetForm() {
  const form = $('#suggest-form');
  form?.reset();
  attachmentFile.data = ''; attachmentFile.name = ''; attachmentFile.compressionInfo = '';
  renderAttachmentPreview();
  toggleDepartmentOther();
  $('#form-error').textContent = '';
}
function prefillFormForRevision(s) {
  showTab('submit', true);
  $('#form-card')?.classList.remove('hidden');
  $('#success-card')?.classList.add('hidden');
  const form = $('#suggest-form');
  if (!form || !s) return;
  form.elements.name.value = s.name || '';
  const deptSel = $('#department-select');
  const depts = scheme?.departments || DEPARTMENTS_FALLBACK;
  if (depts.includes(s.department)) { deptSel.value = s.department; toggleDepartmentOther(); }
  else { deptSel.value = 'Lainnya'; toggleDepartmentOther(); $('#department-other').value = s.department || ''; }
  form.elements.category.value = s.category || '';
  form.elements.current_condition.value = s.current_condition || '';
  form.elements.proposal.value = s.proposal || '';
  form.elements.benefit.value = s.benefit || '';
  editingId = s.id;
  $('#form-title').textContent = 'Lengkapi / Revisi Saran';
  $('#submit-btn').textContent = 'Kirim Revisi';
  $('#cancel-revise')?.classList.remove('hidden');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
$('#cancel-revise')?.addEventListener('click', () => {
  editingId = null;
  $('#submit-btn').textContent = 'Kirim Saran';
  $('#form-title').textContent = 'Formulir Saran Perbaikan';
  $('#cancel-revise')?.classList.add('hidden');
  resetForm();
});
$('#suggest-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#form-error');
  errEl.textContent = '';
  const d = formData();
  const verr = validateForm(d);
  if (verr) { errEl.textContent = verr; return; }
  const btn = $('#submit-btn');
  btn.disabled = true;
  try {
    const body = { ...d };
    let s;
    if (editingId) {
      const revisable = { ...body };
      s = await api('/api/suggestions/' + editingId, { method: 'PUT', body: JSON.stringify(revisable) });
      editingId = null;
      btn.textContent = 'Kirim Saran';
      $('#form-title').textContent = 'Formulir Saran Perbaikan';
      $('#cancel-revise')?.classList.add('hidden');
    } else {
      s = await api('/api/suggestions', { method: 'POST', body: JSON.stringify(body) });
    }
    lastCreatedId = s.id;
    lastPdfToken = s.pdf_token || null;
    const trackInput = $('#track-code');
    if (trackInput) trackInput.value = s.code;
    $('#form-card')?.classList.add('hidden');
    $('#success-card')?.classList.remove('hidden');
    $('#success-code').textContent = s.code;
    $('#success-detail').textContent = `${s.title} • Periode ${s.period_label}`;
    $('#success-pdf')?.classList.remove('hidden');
    $('#success-card')?.scrollIntoView({ behavior: 'smooth' });
    homeLogPage = 1;
    loadHomeLog();
  } catch (err) {
    errEl.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
});
$('#new-suggestion')?.addEventListener('click', () => {
  $('#success-card')?.classList.add('hidden');
  $('#form-card')?.classList.remove('hidden');
  resetForm();
});
$('#success-pdf')?.addEventListener('click', () => {
  if (!lastCreatedId) return;
  let url = `/api/suggestions/${lastCreatedId}/pdf`;
  if (!currentUser && lastPdfToken) url += '?token=' + encodeURIComponent(lastPdfToken);
  window.location.href = url;
});
$('#success-track')?.addEventListener('click', () => {
  const codeEl = $('#track-code');
  if (codeEl) codeEl.value = $('#success-code')?.textContent || '';
  trackByCode();
});

/* ---------- Auth ---------- */
async function loadMe() {
  try { currentUser = await api('/api/auth/me'); }
  catch (_) { currentUser = null; }
}
function updateAuthUI() {
  const st = $('#auth-status');
  if (st) st.textContent = currentUser ? `Masuk sebagai ${currentUser.name} (${roleLabel(currentUser.role)})` : 'Belum login — pengajuan tanpa login tetap bisa';
  refreshAuthEntry();
  $('#btn-logout')?.classList.toggle('hidden', !currentUser);
  const dashBtn = $('#btn-dashboard');
  if (dashBtn) {
    dashBtn.classList.toggle('hidden', !isStaff());
    dashBtn.textContent = isAdmin() ? 'Dashboard Admin' : 'Dashboard Komite';
  }
  $('#btn-mine')?.classList.toggle('hidden', !(currentUser && currentUser.role === 'user'));
  $('#filter-mine-wrap')?.classList.toggle('hidden', !currentUser);
  const listBadge = $('#list-role-badge');
  if (listBadge) {
    listBadge.textContent = currentUser ? `${roleLabel(currentUser.role)}: ${currentUser.name}` : 'Publik — daftar terbuka untuk semua';
    listBadge.className = 'role-badge ' + (isAdmin() ? 'gold' : isStaff() ? 'teal' : 'grey');
  }
  updateTopNotif();
  if (currentUser && currentUser.name) {
    const nameInput = document.querySelector('#suggest-form [name="name"]');
    if (nameInput && !nameInput.value.trim()) nameInput.value = currentUser.name;
    const deptSel = $('#department-select');
    if (deptSel && !deptSel.value && currentUser.department) {
      const depts = scheme?.departments || DEPARTMENTS_FALLBACK;
      if (depts.includes(currentUser.department)) { deptSel.value = currentUser.department; toggleDepartmentOther(); }
    }
  }
  applyRoleVisibility();
}
function applyRoleVisibility() {
  const staff = isStaff(), admin = isAdmin();
  const gate = $('#admin-gate');
  if (gate) gate.classList.toggle('hidden', staff);
  const gateDesc = $('#admin-gate-desc'), gateLogin = $('#admin-gate-login');
  if (gateDesc) gateDesc.textContent = !currentUser
    ? 'Panel ini hanya untuk Komite dan Admin. Silakan login dulu dengan akun Komite/Admin.'
    : `Anda login sebagai ${currentUser.name} (${roleLabel(currentUser.role)}). Halaman ini hanya untuk Komite dan Admin — hubungi Admin bila Anda perlu akses Komite.`;
  if (gateLogin) gateLogin.classList.toggle('hidden', !!currentUser && !staff);
  const panelWrap = $('#admin-panel');
  if (panelWrap && !staff) { panelWrap.classList.add('hidden'); if ($('#review-card')?.classList.contains('review-modal')) closeReviewModal(); }
  const dash = $('#admin-dashboard');
  if (dash) dash.classList.toggle('hidden', !staff);
  document.body.classList.toggle('dash-mode', staff && $('#tab-admin')?.classList.contains('active'));
  if (staff && currentUser) {
    const badge = $('#dash-role-badge');
    if (badge) { badge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE'; badge.classList.toggle('komite', !admin); }
    const nm = $('#dash-user-name'); if (nm) nm.textContent = currentUser.name || currentUser.username;
    const uid = $('#dash-user-id'); if (uid) uid.textContent = `${currentUser.username}${currentUser.department ? ' • ' + currentUser.department : ''}`;
    const title = $('#dash-title'); if (title) title.textContent = admin ? 'Dashboard Administrator' : 'Dashboard Komite';
    const roleDesc = $('#dash-role-desc');
    if (roleDesc) roleDesc.textContent = admin
      ? 'Akses penuh: kelola pengguna, import, laporan, pengaturan reward, terbaik.'
      : 'Penilaian: komentar, Approve / Reject, implementasi & reward.';
    const headBadge = $('#dash-header-badge');
    if (headBadge) { headBadge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE'; headBadge.className = 'role-badge ' + (admin ? 'gold' : 'teal'); }
    const panelBadge = $('#panel-role-badge');
    if (panelBadge) { panelBadge.textContent = admin ? 'ADMINISTRATOR' : 'KOMITE'; panelBadge.className = 'role-badge ' + (admin ? 'gold' : 'teal'); }
    const meta = $('#dash-meta');
    if (meta) {
      const now = new Date();
      meta.textContent = `${now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • Periode berjalan ${dashPeriodLabel(dashPeriodFor(now))} • Cutoff pengajuan tanggal 25 pukul 17.00`;
    }
  }
  $$('[data-admin-only]').forEach((el) => {
    const wrap = el.closest('.dash-view, .card');
    el.classList.toggle('hidden', !admin);
    el.querySelectorAll('input, select, textarea, button').forEach((i) => { i.disabled = !admin; });
  });
  const exp = $('#export-csv');
  if (exp) exp.disabled = !staff;
  if (staff && $('#tab-admin')?.classList.contains('active')) loadDashboard();
}
function setAuthMode(mode) {
  $('#auth-title').textContent = mode === 'register' ? 'Daftar Akun' : 'Masuk';
  const sub = $('#auth-subtitle');
  if (sub) sub.textContent = mode === 'register'
    ? 'Buat akun Pengusul dengan NIK — akun Komite hanya dibuat oleh Admin.'
    : 'Masuk dengan NIK (pengusul) atau username (komite/admin).';
  $('#login-form')?.classList.toggle('hidden', mode !== 'login');
  $('#register-form')?.classList.toggle('hidden', mode !== 'register');
  $('#auth-tab-login')?.classList.toggle('active', mode === 'login');
  $('#auth-tab-register')?.classList.toggle('active', mode === 'register');
}
function showAuth(mode) { setAuthMode(mode); showTab(mode === 'register' ? 'register' : 'login', true); }
function refreshAuthEntry() {
  const btn = $('#btn-auth-entry');
  if (!btn) return;
  const onAuthPage = $('#tab-auth')?.classList.contains('active');
  const goHome = !!currentUser || onAuthPage;
  btn.textContent = goHome ? 'Beranda' : 'Masuk / Daftar';
  btn.dataset.action = goHome ? 'home' : 'login';
}
$('#btn-auth-entry')?.addEventListener('click', () => {
  const btn = $('#btn-auth-entry');
  if (btn?.dataset.action === 'home') showTab(currentUser && currentUser.role === 'user' ? 'userhome' : 'submit', true);
  else showAuth('login');
});
$('#auth-tab-login')?.addEventListener('click', () => showAuth('login'));
$('#auth-tab-register')?.addEventListener('click', () => showAuth('register'));
$('#admin-gate-login')?.addEventListener('click', () => showAuth('login'));
$('#btn-dashboard')?.addEventListener('click', () => showTab('admin', true));
$('#btn-mine')?.addEventListener('click', () => showTab('userhome', true));
async function doLogout() {
  try { await api('/api/auth/logout', { method: 'POST' }); } catch (_) {}
  currentUser = null;
  dashSuggestions = [];
  updateAuthUI();
  showTab('submit', true);
}
$('#btn-logout')?.addEventListener('click', doLogout);
$('#dash-logout')?.addEventListener('click', doLogout);
$('#login-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#login-error').textContent = '';
  const f = new FormData(e.target);
  try {
    currentUser = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ username: f.get('username'), password: f.get('password') }) });
    updateAuthUI();
    if (isStaff()) showTab('admin', true);
    else if (currentUser && currentUser.role === 'user') showTab('userhome', true);
    else showTab('submit', true);
  } catch (err) { $('#login-error').textContent = err.message; }
});
$('#register-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#register-error').textContent = '';
  const f = new FormData(e.target);
  const body = {
    name: f.get('name'), nik: f.get('nik'), department: f.get('department'),
    department_other: f.get('department_other') || '', password: f.get('password'), password2: f.get('password2'),
  };
  try {
    await api('/api/auth/register', { method: 'POST', body: JSON.stringify(body) });
    await loadMe();
    updateAuthUI();
    loadList();
    showTab('submit', true);
  } catch (err) { $('#register-error').textContent = err.message; }
});
$('#change-password-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const errEl = $('#change-password-error'), okEl = $('#change-password-ok');
  errEl.textContent = '';
  okEl?.classList.add('hidden');
  const f = new FormData(e.target);
  try {
    await api('/api/auth/change-password', { method: 'POST', body: JSON.stringify({ current_password: f.get('old_password'), new_password: f.get('new_password') }) });
    e.target.reset();
    if (okEl) { okEl.textContent = 'Password berhasil diubah. Sesi lain telah keluar.'; okEl.classList.remove('hidden'); }
  } catch (err) { errEl.textContent = err.message; }
});

/* ---------- Log Pengajuan di halaman utama (terbaru -> terlama, baris dinamis) ---------- */
async function loadHomeLog() {
  const tbody = $('#home-log-tbody');
  if (!tbody) return;
  try {
    const rows = await fetchSuggestions({});
    homeLogRows = sortRows(rows, 'created_at', 'desc');
  } catch (_) {
    homeLogRows = [];
  }
  const totalEl = $('#home-log-total');
  if (totalEl) totalEl.textContent = `${homeLogRows.length} saran`;
  const kpiTotal = $('#hero-kpi-total'), kpiImpl = $('#hero-kpi-impl');
  if (kpiTotal) kpiTotal.textContent = homeLogRows.length;
  if (kpiImpl) kpiImpl.textContent = homeLogRows.filter((s) => s.implementation_status === 'sudah').length;
  const size = Number($('#home-log-size')?.value) || 10;
  const { slice, page, totalPages } = paginate(homeLogRows, homeLogPage, size);
  homeLogPage = page;
  tbody.innerHTML = slice.length ? slice.map((s) => `<tr data-open-detail="${s.id}" style="cursor:pointer" tabindex="0">
    <td><span class="code-chip">${escapeHtml(s.code)}</span></td>
    <td>${escapeHtml(s.title)}</td>
    <td>${escapeHtml(s.name)}</td>
    <td>${escapeHtml(s.department)}</td>
    <td>${escapeHtml(categoryName(s.category))}</td>
    <td>${statusBadge(s.status)}</td>
    <td>${fmtDate(s.created_at)}</td>
  </tr>`).join('')
    : '<tr><td colspan="7"><div class="empty-state"><b>Belum ada pengajuan.</b><br>Saran yang masuk akan muncul di sini, urut terbaru dulu.</div></td></tr>';
  $$('#home-log-tbody [data-open-detail]').forEach((el) => {
    const open = () => openDetail(Number(el.dataset.openDetail));
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  renderPager($('#home-log-pager'), page, totalPages, (p) => { homeLogPage = p; renderHomeLogPage(); });
}
function renderHomeLogPage() {
  const tbody = $('#home-log-tbody');
  if (!tbody) return;
  const size = Number($('#home-log-size')?.value) || 10;
  const { slice, page, totalPages } = paginate(homeLogRows, homeLogPage, size);
  homeLogPage = page;
  tbody.innerHTML = slice.length ? slice.map((s) => `<tr data-open-detail="${s.id}" style="cursor:pointer" tabindex="0">
    <td><span class="code-chip">${escapeHtml(s.code)}</span></td>
    <td>${escapeHtml(s.title)}</td>
    <td>${escapeHtml(s.name)}</td>
    <td>${escapeHtml(s.department)}</td>
    <td>${escapeHtml(categoryName(s.category))}</td>
    <td>${statusBadge(s.status)}</td>
    <td>${fmtDate(s.created_at)}</td>
  </tr>`).join('')
    : '<tr><td colspan="7"><div class="empty-state"><b>Belum ada pengajuan.</b></div></td></tr>';
  $$('#home-log-tbody [data-open-detail]').forEach((el) => {
    const open = () => openDetail(Number(el.dataset.openDetail));
    el.addEventListener('click', open);
    el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
  });
  renderPager($('#home-log-pager'), page, totalPages, (p) => { homeLogPage = p; renderHomeLogPage(); });
}
$('#home-log-size')?.addEventListener('change', () => { homeLogPage = 1; renderHomeLogPage(); });
$('#home-log-refresh')?.addEventListener('click', loadHomeLog);

/* ---------- Daftar saran (publik) ---------- */
async function fetchSuggestions(params) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(params || {})) if (v) q.set(k, v);
  return api('/api/suggestions' + (String(q) ? '?' + q : ''));
}
function applyListFilters(rows) {
  let out = [...rows];
  const dept = $('#filter-department')?.value || '';
  if (dept) out = out.filter((s) => s.department === dept);
  const status = $('#filter-status')?.value || '';
  if (status) out = out.filter((s) => s.status === status);
  if (listFilter.statuses) out = out.filter((s) => listFilter.statuses.includes(s.status));
  const sort = $('#filter-sort')?.value || 'new';
  if (sort === 'new') out = sortRows(out, 'created_at', 'desc');
  else if (sort === 'old') out = sortRows(out, 'created_at', 'asc');
  else if (sort === 'title') out = sortRows(out, 'title', 'asc');
  else if (sort === 'reward') out = sortRows(out, 'total_reward', 'desc');
  return out;
}
async function loadList() {
  const listEl = $('#suggestion-list');
  if (!listEl) return;
  listEl.innerHTML = '<div class="card muted">Memuat…</div>';
  try {
    const params = {
      q: $('#filter-q')?.value.trim() || '',
      status: listFilter.statuses ? '' : ($('#filter-status')?.value || ''),
      category: $('#filter-category')?.value || '',
      period: $('#filter-period')?.value.trim() || '',
      mine: $('#filter-mine')?.checked ? '1' : '',
    };
    let rows = await fetchSuggestions(params);
    rows = applyListFilters(rows);
    suggestions = rows;
    const cnt = $('#list-count');
    if (cnt) cnt.textContent = `${rows.length} saran`;
    const { slice, page, totalPages } = paginate(rows, listPage);
    listPage = page;
    listEl.innerHTML = slice.length ? slice.map((s) => `
      <div class="suggestion-card" data-open-detail="${s.id}" tabindex="0" role="button" aria-label="Buka detail ${escapeHtml(s.code)}">
        <div class="suggestion-top"><span class="code-chip">${escapeHtml(s.code)}</span>${statusBadge(s.status)}<span class="badge teal">${escapeHtml(categoryName(s.category))}</span></div>
        <h3>${escapeHtml(s.title)}</h3>
        <div class="muted">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • Periode ${escapeHtml(s.period_label)} • Implementasi: ${implLabel(s.implementation_status)} • Reward: ${implLabel(s.reward_status)}</div>
      </div>`).join('')
      : '<div class="card empty-state"><b>Tidak ada saran yang cocok.</b><br>Ubah pencarian atau filter di atas.</div>';
    $$('#suggestion-list [data-open-detail]').forEach((el) => {
      const open = () => openDetail(Number(el.dataset.openDetail));
      el.addEventListener('click', open);
      el.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    });
    renderPager($('#list-pager'), page, totalPages, (p) => { listPage = p; loadList(); });
  } catch (e) {
    listEl.innerHTML = `<div class="card error">${escapeHtml(e.message)}</div>`;
  }
}
['filter-q', 'filter-status', 'filter-category', 'filter-department', 'filter-period', 'filter-sort', 'filter-mine'].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', () => { listPage = 1; loadList(); });
  el.addEventListener('change', () => { listPage = 1; loadList(); });
});
$('#refresh-list')?.addEventListener('click', loadList);
$('#export-csv')?.addEventListener('click', () => { window.location.href = '/api/export.csv'; });
$('#dash-export')?.addEventListener('click', () => { window.location.href = '/api/export.csv'; });

/* ---------- Detail saran (modal) ---------- */
function openDetail(id) {
  const s = suggestions.find((x) => x.id === id) || homeLogRows.find((x) => x.id === id) || myRows.find((x) => x.id === id) || dashSuggestions.find((x) => x.id === id) || currentAdmin;
  if (!s) return;
  currentDetail = s;
  $('#detail-card')?.classList.remove('hidden');
  $('#detail-backdrop')?.classList.remove('hidden');
  $('#detail-close-top')?.focus();
  $('#detail-title').textContent = s.title;
  $('#detail-meta').textContent = `${s.code} • ${s.name} • ${s.department} • Periode ${s.period_label} • Diajukan ${fmtDate(s.created_at)}`;
  $('#detail-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>`;
  $('#detail-timeline').innerHTML = renderTimeline(s);
  $('#detail-kv').innerHTML = [
    ['Nama Pengusul', s.name], ['Tema Improvement', categoryName(s.category)],
    ['Kondisi Saat Ini', s.current_condition], ['Ide Perbaikan', s.proposal],
    ['Keuntungan / Benefit', s.benefit],
    ['Foto / Bukti', attachmentHtml(s), true],
    ['Komentar Komite', s.committee_reason || '-'],
    ['Implementasi', implLabel(s.implementation_status)],
    ['Reward', implLabel(s.reward_status)],
  ].map(([k, v, raw]) => `<div><b>${escapeHtml(k)}</b><br>${raw ? v : escapeHtml(v)}</div>`).join('');
  const reviseBtn = $('#detail-revise');
  const canRevise = ['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status) && (isAdmin() || s.is_owner);
  reviseBtn?.classList.toggle('hidden', !canRevise);
  const pdfBtn = $('#detail-pdf');
  pdfBtn?.classList.toggle('hidden', !(s.can_pdf || (lastCreatedId === s.id && lastPdfToken)));
  $('#detail-admin')?.classList.toggle('hidden', !isStaff());
  $('#detail-reward').innerHTML = rewardRowsHtml(s);
}
function closeDetail() {
  $('#detail-card')?.classList.add('hidden');
  $('#detail-backdrop')?.classList.add('hidden');
}
$('#detail-close')?.addEventListener('click', closeDetail);
$('#detail-close-top')?.addEventListener('click', closeDetail);
$('#detail-backdrop')?.addEventListener('click', closeDetail);
$('#detail-pdf')?.addEventListener('click', () => {
  if (!currentDetail) return;
  let url = `/api/suggestions/${currentDetail.id}/pdf`;
  if (!currentUser && lastCreatedId === currentDetail.id && lastPdfToken) url += '?token=' + encodeURIComponent(lastPdfToken);
  window.location.href = url;
});
$('#detail-revise')?.addEventListener('click', () => { if (currentDetail) { closeDetail(); prefillFormForRevision(currentDetail); } });
$('#detail-admin')?.addEventListener('click', () => { if (currentDetail) { closeDetail(); showTab('admin', true); loadAdmin(currentDetail); } });

/* ---------- Beranda Pengusul (pasca-login role user) ---------- */
let myRows = [], myPage = 1;
function renderUserGate() {
  const isUser = currentUser && currentUser.role === 'user';
  $('#user-gate')?.classList.toggle('hidden', isUser);
  $('#user-shell')?.classList.toggle('hidden', !isUser);
  document.body.classList.toggle('dash-mode', isUser && $('#tab-userhome')?.classList.contains('active'));
  if (!isUser) return;
  const nm = $('#my-user-name'); if (nm) nm.textContent = currentUser.name || currentUser.username;
  const uid = $('#my-user-id'); if (uid) uid.textContent = `${currentUser.username}${currentUser.department ? ' • ' + currentUser.department : ''}`;
  const meta = $('#my-meta');
  if (meta) {
    const now = new Date();
    meta.textContent = `${now.toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} • Periode berjalan ${dashPeriodLabel(dashPeriodFor(now))} • Cutoff pengajuan tanggal 25 pukul 17.00`;
  }
  const sel = $('#my-status');
  if (sel && sel.options.length <= 1) {
    const statuses = scheme?.statuses || ['Diajukan', 'Disetujui', 'Selesai', 'Belum Diterima'];
    sel.innerHTML = '<option value="">Semua status</option>' + statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  }
  loadMyHome();
}
async function loadMyHome() {
  if (!currentUser || currentUser.role !== 'user') return;
  try { myRows = await fetchSuggestions({ mine: '1' }); }
  catch (_) { myRows = []; }
  renderMyStats();
  renderMyTable();
}
function renderMyStats() {
  const rows = myRows;
  const stats = [
    { label: 'Total Saran Saya', value: rows.length, sub: 'semua periode' },
    { label: 'Menunggu Keputusan', value: rows.filter((s) => PENDING_STATUSES.includes(s.status)).length, sub: 'belum diputuskan Komite' },
    { label: 'Disetujui / Selesai', value: rows.filter((s) => s.status === 'Disetujui' || s.status === 'Selesai').length, sub: 'Approve + Selesai' },
    { label: 'Selesai Diimplementasi', value: rows.filter((s) => s.implementation_status === 'sudah').length, sub: 'Implementasi Sudah' },
    { label: 'Reward Sudah', value: rows.filter((s) => s.reward_status === 'sudah').length, sub: 'telah dicairkan' },
  ];
  const el = $('#my-stats');
  if (el) el.innerHTML = stats.map((st) => `
    <div class="dash-stat" style="cursor:default">
      <span class="dash-stat-value">${escapeHtml(String(st.value))}</span>
      <span class="dash-stat-label">${escapeHtml(st.label)}</span>
      <span class="dash-stat-sub">${escapeHtml(st.sub)}</span>
    </div>`).join('');
  const totalEl = $('#my-total');
  if (totalEl) totalEl.textContent = `${rows.length} saran`;
}
function renderMyTable() {
  const tbody = $('#my-tbody');
  if (!tbody) return;
  let rows = [...myRows];
  const q = ($('#my-q')?.value || '').trim().toLowerCase();
  if (q) rows = rows.filter((s) => `${s.code} ${s.title} ${categoryName(s.category)}`.toLowerCase().includes(q));
  const status = $('#my-status')?.value || '';
  if (status) rows = rows.filter((s) => s.status === status);
  rows = sortRows(rows, 'created_at', 'desc');
  const size = Number($('#my-size')?.value) || 10;
  const { slice, page, totalPages } = paginate(rows, myPage, size);
  myPage = page;
  tbody.innerHTML = slice.length ? slice.map((s) => `<tr>
    <td><span class="code-chip">${escapeHtml(s.code)}</span></td>
    <td>${escapeHtml(s.title)}</td>
    <td>${escapeHtml(categoryName(s.category))}</td>
    <td>${statusBadge(s.status)}</td>
    <td>${implLabel(s.implementation_status)}</td>
    <td>${implLabel(s.reward_status)}</td>
    <td>${fmtDate(s.created_at)}</td>
    <td><button type="button" class="secondary btn-mini" data-my-detail="${s.id}">Detail</button></td>
  </tr>`).join('')
    : '<tr><td colspan="8"><div class="empty-state"><b>Belum ada saran.</b><br>Ajukan saran pertama Anda lewat tombol di atas.</div></td></tr>';
  $$('#my-tbody [data-my-detail]').forEach((b) => b.addEventListener('click', () => openDetail(Number(b.dataset.myDetail))));
  renderPager($('#my-pager'), page, totalPages, (p) => { myPage = p; renderMyTable(); });
}
$('#my-q')?.addEventListener('input', () => { myPage = 1; renderMyTable(); });
$('#my-status')?.addEventListener('change', () => { myPage = 1; renderMyTable(); });
$('#my-size')?.addEventListener('change', () => { myPage = 1; renderMyTable(); });
$('#my-refresh')?.addEventListener('click', loadMyHome);
$('#my-new-suggestion')?.addEventListener('click', () => showTab('submit', true));
$('#my-main-page')?.addEventListener('click', () => showTab('submit', true));
$('#my-logout')?.addEventListener('click', doLogout);
$('#user-gate-login')?.addEventListener('click', () => showAuth('login'));
$('#my-nav-home')?.addEventListener('click', () => { closeUserDrawer(); window.scrollTo({ top: 0, behavior: 'smooth' }); });
$('#my-nav-mine')?.addEventListener('click', () => { closeUserDrawer(); $('#my-tbody')?.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
function closeUserDrawer() {
  $('#user-shell')?.classList.remove('drawer-open');
  $('#user-backdrop')?.classList.add('hidden');
}
$('#my-menu-toggle')?.addEventListener('click', () => {
  const shell = $('#user-shell');
  if (!shell) return;
  const open = shell.classList.toggle('drawer-open');
  $('#user-backdrop')?.classList.toggle('hidden', !open);
});
$('#user-backdrop')?.addEventListener('click', closeUserDrawer);
function applyUserCollapsed(collapsed) {
  const shell = $('#user-shell');
  if (!shell || window.innerWidth < 860) return;
  shell.classList.toggle('collapsed', collapsed);
  try { localStorage.setItem('userShellCollapsed', collapsed ? '1' : '0'); } catch (_) {}
  const btn = $('#user-collapse');
  if (btn) { btn.textContent = collapsed ? '›' : '‹'; btn.setAttribute('aria-expanded', String(!collapsed)); }
  syncStickyOffsets();
}
$('#user-collapse')?.addEventListener('click', () => {
  const shell = $('#user-shell');
  applyUserCollapsed(shell ? !shell.classList.contains('collapsed') : false);
});

/* ---------- Dashboard staf ---------- */
const DASH_QUEUES = [
  { key: 'keputusan', title: 'Menunggu Keputusan Komite', match: (s) => PENDING_STATUSES.includes(s.status), hint: 'Komite memutuskan Approve / Reject.' },
  { key: 'implementasi', title: 'Approved — Belum Diimplementasikan', match: (s) => (s.status === 'Disetujui' || s.status === 'Selesai') && s.implementation_status !== 'sudah', hint: 'Sudah Approve, implementasi masih Belum.' },
  { key: 'reward', title: 'Implementasi Sudah — Reward Belum', match: (s) => s.implementation_status === 'sudah' && s.reward_status !== 'sudah', hint: 'Implementasi selesai, reward belum diberikan.' },
];
function switchDashView(view) {
  closeDashDrawer();
  const map = { dashboard: 'dash-view-dashboard', queue: 'dash-view-dashboard', all: 'dash-view-all', awards: 'dash-view-awards', users: 'dash-view-users', report: 'dash-view-report', import: 'dash-view-import', 'reward-settings': 'dash-view-reward-settings' };
  const target = map[view] || 'dash-view-dashboard';
  $$('.dash-view').forEach((el) => el.classList.toggle('hidden', el.id !== target));
  $$('[data-dash-view]').forEach((b) => b.classList.toggle('active', b.dataset.dashView === view || (view === 'queue' && b.dataset.dashView === 'queue')));
  const titles = { dashboard: 'Dashboard', queue: 'Kelola & Review Komite', all: 'Semua Saran', awards: 'Terbaik Bulanan & Tahunan', users: 'Kelola Pengguna', report: 'Laporan', import: 'Import Data Lama', 'reward-settings': 'Pengaturan Reward' };
  const t = $('#dash-title');
  if (t) t.textContent = (titles[view] || 'Dashboard') + (isAdmin() ? ' — Administrator' : isStaff() ? ' — Komite' : '');
  if (view === 'all') renderDashTable();
  if (view === 'users') loadUsers();
  if (view === 'awards') loadAwards();
  if (view === 'reward-settings') loadRewardSettings();
}
$$('[data-dash-view]').forEach((b) => b.addEventListener('click', () => switchDashView(b.dataset.dashView)));
function closeDashDrawer() {
  $('#admin-dashboard')?.classList.remove('drawer-open');
  $('#dash-backdrop')?.classList.add('hidden');
}
$('#dash-menu-toggle')?.addEventListener('click', () => {
  const dash = $('#admin-dashboard');
  if (!dash) return;
  const open = dash.classList.toggle('drawer-open');
  $('#dash-backdrop')?.classList.toggle('hidden', !open);
});
$('#dash-backdrop')?.addEventListener('click', closeDashDrawer);
$('#dash-main-page')?.addEventListener('click', () => showTab('submit', true));
$('#dash-main-page-top')?.addEventListener('click', () => showTab('submit', true));
function applyDashCollapsed(collapsed) {
  const dash = $('#admin-dashboard');
  if (!dash) return;
  if (window.innerWidth < 860) return;
  dash.classList.toggle('collapsed', collapsed);
  try { localStorage.setItem('dashCollapsed', collapsed ? '1' : '0'); } catch (_) {}
  const btn = $('#dash-collapse');
  if (btn) { btn.textContent = collapsed ? '›' : '‹'; btn.setAttribute('aria-expanded', String(!collapsed)); }
  syncStickyOffsets();
}
function initDashCollapsed() {
  let saved = null;
  try { saved = localStorage.getItem('dashCollapsed'); } catch (_) {}
  applyDashCollapsed(saved === '1');
}
$('#dash-collapse')?.addEventListener('click', () => {
  const dash = $('#admin-dashboard');
  applyDashCollapsed(dash ? !dash.classList.contains('collapsed') : false);
});

async function loadDashboard() {
  if (!isStaff()) return;
  try { dashSuggestions = await fetchSuggestions({}); }
  catch (_) { dashSuggestions = []; }
  renderDashStats();
  renderDashSchedule();
  renderDashBreakdown();
  updateTopNotif();
  renderDashQueues();
  renderDashTable();
}
function renderDashStats() {
  const rows = dashSuggestions;
  const pending = rows.filter((s) => PENDING_STATUSES.includes(s.status)).length;
  const approved = rows.filter((s) => s.status === 'Disetujui' || s.status === 'Selesai').length;
  const rejected = rows.filter((s) => s.status === 'Belum Diterima').length;
  const implemented = rows.filter((s) => s.implementation_status === 'sudah').length;
  const rewarded = rows.filter((s) => s.reward_status === 'sudah').length;
  const totalReward = rows.reduce((a, s) => a + (Number(s.total_reward) || 0), 0);
  const stats = [
    { key: 'total', label: 'Total Saran Masuk', value: rows.length, sub: 'semua periode' },
    { key: 'keputusan', label: 'Menunggu Keputusan Komite', value: pending, sub: 'belum diputuskan' },
    { key: 'approve', label: 'Disetujui / Selesai', value: approved, sub: 'Approve + Selesai' },
    { key: 'reject', label: 'Belum Diterima', value: rejected, sub: 'ditolak Komite' },
    { key: 'implemented', label: 'Selesai Diimplementasi', value: implemented, sub: 'Implementasi Sudah' },
    { key: 'rewarded', label: 'Reward Sudah', value: rewarded, sub: 'telah dicairkan' },
    { key: 'reward', label: 'Total Reward Dicairkan', value: fmtRp(totalReward), sub: 'partisipasi + Terbaik' },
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
    keputusan: PENDING_STATUSES,
    approve: ['Disetujui', 'Selesai'],
    reject: ['Belum Diterima'],
    implemented: null, rewarded: null, reward: null,
  };
  dashFilter.statuses = map[key] || null;
  dashFilter.implementation_status = key === 'implemented' ? 'sudah' : null;
  dashFilter.reward_status = key === 'rewarded' ? 'sudah' : null;
  dashPage = 1;
  const sel = $('#dash-status');
  if (sel) sel.value = '';
  const note = $('#dash-filter-note');
  if (note) note.textContent = dashFilter.statuses ? `Filter aktif: status ${dashFilter.statuses.join(', ')} — ubah filter untuk mengatur ulang.` : '';
  switchDashView('all');
}
function renderDashSchedule() {
  const el = $('#dash-schedule');
  if (!el) return;
  const now = new Date();
  const [py, pm] = dashPeriodFor(now).split('-').map(Number);
  const nextMonth = pm === 12 ? `${MONTHS_ID[0]} ${py + 1}` : `${MONTHS_ID[pm]} ${py}`;
  const item = (icon, label, value) => `<div class="schedule-item"><span class="schedule-ico">${icon}</span><div><b>${label}</b><br><span>${value}</span></div></div>`;
  el.innerHTML =
    item('▣', 'Cutoff pengajuan', `Tanggal 25 pukul 17.00 — periode ${MONTHS_ID[pm - 1]} ${py}`) +
    item('⚖', 'Rapat komite', `Paling lambat tanggal 7 ${nextMonth}`) +
    item('📢', 'Pengumuman', `Tanggal 10 ${nextMonth}`);
}
function barRow(label, value, max) {
  const pct = max > 0 ? Math.round((value / max) * 100) : 0;
  return `<div class="bar-row"><span>${escapeHtml(label)}</span><span class="bar-track"><span class="bar-fill" style="width:${pct}%"></span></span><b>${value}</b></div>`;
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
  const pending = Math.max(rows.length - approved - rejected, 0);
  const maxStatus = Math.max(approved, implemented, rewarded, rejected, pending, 0);
  statusEl.innerHTML = '<b>Rasio Status Implementasi</b>' + [
    ['Disetujui / Selesai', approved],
    ['Implementasi Sudah', implemented],
    ['Reward Sudah', rewarded],
    ['Menunggu keputusan', pending],
    ['Belum Diterima', rejected],
  ].map(([label, value]) => barRow(label, value, maxStatus)).join('');
}
function renderDashQueues() {
  const el = $('#dash-queues');
  if (!el) return;
  el.innerHTML = DASH_QUEUES.map((q) => {
    const items = dashSuggestions.filter(q.match).slice(0, 5);
    const total = dashSuggestions.filter(q.match).length;
    return `<div class="card">
      <h3>${escapeHtml(q.title)} <span class="count-chip">${total}</span></h3>
      <p class="muted">${escapeHtml(q.hint)}</p>
      ${items.length ? items.map((s) => `
        <div class="dash-queue-item">
          <div><b>${escapeHtml(s.code)}</b> — ${escapeHtml(s.title)}<br><span class="muted">${escapeHtml(s.name)} • ${escapeHtml(s.department)} • Periode ${escapeHtml(s.period_label)}</span></div>
          <button type="button" class="secondary small" data-process="${s.id}">Proses</button>
        </div>`).join('') : '<p class="muted">Tidak ada saran dalam antrian ini.</p>'}
    </div>`;
  }).join('');
  $$('#dash-queues [data-process]').forEach((b) => b.addEventListener('click', async () => {
    try {
      const s = await api('/api/suggestions/' + b.dataset.process);
      loadAdmin(s);
    } catch (e) { alert(e.message); }
  }));
}

/* Tabel Semua Saran (dashboard) */
function applyDashFilters() {
  let out = [...dashSuggestions];
  const q = ($('#dash-q')?.value || '').trim().toLowerCase();
  if (q) out = out.filter((s) => `${s.code} ${s.title} ${s.name} ${s.department}`.toLowerCase().includes(q));
  const status = $('#dash-status')?.value || '';
  if (status) out = out.filter((s) => s.status === status);
  if (dashFilter.statuses) out = out.filter((s) => dashFilter.statuses.includes(s.status));
  const cat = $('#dash-category')?.value || '';
  if (cat) out = out.filter((s) => String(s.category) === cat);
  const dept = $('#dash-department')?.value || '';
  if (dept) out = out.filter((s) => s.department === dept);
  const period = ($('#dash-period')?.value || '').trim();
  if (period) out = out.filter((s) => String(s.period_label || '').includes(period) || String(s.period || '').includes(period));
  if (dashFilter.implementation_status) out = out.filter((s) => s.implementation_status === dashFilter.implementation_status);
  if (dashFilter.reward_status) out = out.filter((s) => s.reward_status === dashFilter.reward_status);
  out = sortRows(out, dashFilter.sort, dashFilter.sortDir < 0 ? 'desc' : 'asc');
  return out;
}
function renderDashTable() {
  const tbody = $('#dash-tbody');
  if (!tbody) return;
  const rows = applyDashFilters();
  const { slice, page, totalPages } = paginate(rows, dashPage, Number($('#dash-size')?.value) || PAGE_SIZE);
  dashPage = page;
  tbody.innerHTML = slice.length ? slice.map((s) => `<tr>
    <td><b>${escapeHtml(s.code)}</b></td>
    <td>${escapeHtml(s.title)}</td>
    <td>${escapeHtml(s.name)}</td>
    <td>${escapeHtml(s.department)}</td>
    <td>${escapeHtml(categoryName(s.category))}</td>
    <td>${statusBadge(s.status)}</td>
    <td>${implLabel(s.implementation_status)}</td>
    <td>${implLabel(s.reward_status)}</td>
    <td><div class="row-actions">
      <button type="button" class="secondary btn-mini" data-process="${s.id}">Proses</button>
      <button type="button" class="secondary btn-mini" data-detail="${s.id}">Detail</button>
    </div></td>
  </tr>`).join('')
    : '<tr><td colspan="9"><div class="empty-state"><b>Tidak ada saran yang cocok.</b><br>Ubah pencarian atau filter di atas.</div></td></tr>';
  $$('#dash-tbody [data-process]').forEach((b) => b.addEventListener('click', async () => {
    try { loadAdmin(await api('/api/suggestions/' + b.dataset.process)); }
    catch (e) { alert(e.message); }
  }));
  $$('#dash-tbody [data-detail]').forEach((b) => b.addEventListener('click', () => openDetail(Number(b.dataset.detail))));
  renderPager($('#dash-pager'), page, totalPages, (p) => { dashPage = p; renderDashTable(); });
}
['dash-q', 'dash-status', 'dash-category', 'dash-department', 'dash-period'].forEach((id) => {
  const el = document.getElementById(id);
  if (!el) return;
  el.addEventListener('input', () => { dashPage = 1; dashFilter.statuses = null; dashFilter.implementation_status = null; dashFilter.reward_status = null; renderDashTable(); });
  el.addEventListener('change', () => { dashPage = 1; dashFilter.statuses = null; dashFilter.implementation_status = null; dashFilter.reward_status = null; renderDashTable(); });
});
$('#dash-refresh')?.addEventListener('click', () => { if (isStaff()) loadDashboard(); });
$('#dash-size')?.addEventListener('change', () => { dashPage = 1; renderDashTable(); });
$$('#dash-table-head th[data-sort]').forEach((th) => th.addEventListener('click', () => {
  const key = th.dataset.sort;
  if (dashFilter.sort === key) dashFilter.sortDir *= -1;
  else { dashFilter.sort = key; dashFilter.sortDir = 1; }
  dashPage = 1;
  renderDashTable();
}));

/* ---------- Panel review Komite (modal) ---------- */
function openReviewModal() {
  $('#review-card')?.classList.add('review-modal');
  $('#review-backdrop')?.classList.remove('hidden');
  $('#admin-close')?.classList.remove('hidden');
  $('#admin-reason')?.focus();
}
function closeReviewModal() {
  $('#review-card')?.classList.remove('review-modal');
  $('#review-backdrop')?.classList.add('hidden');
  $('#admin-close')?.classList.add('hidden');
  $('#admin-panel')?.classList.add('hidden');
  $('#admin-empty')?.classList.remove('hidden');
  currentAdmin = null;
}
function updateAdminPreview() {
  if (!currentAdmin) return;
  const r = computeRewards(currentAdmin);
  const el = $('#admin-reward-preview');
  if (el) el.textContent = `Partisipasi ${fmtRp(r.participation)} — Total reward ${fmtRp(r.total)}`;
}
function syncDecisionButtons() {
  $('#admin-approve')?.classList.toggle('selected', adminDecision === 'Disetujui');
  $('#admin-reject')?.classList.toggle('selected', adminDecision === 'Belum Diterima');
}
function loadAdmin(s) {
  if (!isStaff()) {
    $('#admin-error').textContent = 'Login sebagai Komite atau Admin dulu untuk membuka panel ini.';
    showAuth('login');
    return;
  }
  currentAdmin = s;
  switchDashView('all');
  $('#admin-empty')?.classList.add('hidden');
  $('#admin-panel')?.classList.remove('hidden');
  openReviewModal();
  $('#admin-title').textContent = `${s.code} — ${s.title}`;
  $('#admin-meta').textContent = `${s.name} • NIK ${maskNik(s.nik)} • ${s.department} • ${categoryName(s.category)} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6`;
  const beforeEl = $('#admin-before'); if (beforeEl) beforeEl.textContent = s.current_condition || '-';
  const afterEl = $('#admin-after'); if (afterEl) afterEl.textContent = s.proposal || '-';
  const benEl = $('#admin-benefit'); if (benEl) benEl.textContent = s.benefit || '-';
  const photoEl = $('#admin-before-photo');
  if (photoEl) {
    const att = s.attachment || '';
    photoEl.innerHTML = att.startsWith('data:image/')
      ? `<img src="${escapeHtml(att)}" alt="Foto kondisi saat ini" class="compare-photo"><div class="muted">${escapeHtml(s.attachment_name || 'bukti')}</div>`
      : (att && isValidUrl(att) ? `<a href="${escapeHtml(att)}" target="_blank" rel="noopener">Lihat foto bukti</a>` : '<span class="muted">Tidak ada foto bukti.</span>');
  }
  adminDecision = s.status === 'Disetujui' || s.status === 'Selesai' ? 'Disetujui' : s.status === 'Belum Diterima' ? 'Belum Diterima' : '';
  syncDecisionButtons();
  const reason = $('#admin-reason'); if (reason) reason.value = s.committee_reason || '';
  const impl = $('#admin-implementation'); if (impl) impl.value = s.implementation_status || 'belum';
  const rew = $('#admin-reward-status'); if (rew) rew.value = s.reward_status || 'belum';
  updateAdminPreview();
}
$('#admin-approve')?.addEventListener('click', () => { adminDecision = 'Disetujui'; syncDecisionButtons(); });
$('#admin-reject')?.addEventListener('click', () => { adminDecision = 'Belum Diterima'; syncDecisionButtons(); });
$('#admin-implementation')?.addEventListener('change', updateAdminPreview);
$('#admin-reward-status')?.addEventListener('change', updateAdminPreview);
$('#admin-close')?.addEventListener('click', closeReviewModal);
$('#review-backdrop')?.addEventListener('click', closeReviewModal);
$('#admin-load')?.addEventListener('click', async () => {
  const v = ($('#admin-lookup')?.value || '').trim();
  if (!v) return;
  $('#admin-error').textContent = '';
  try {
    let s = null;
    if (/^\d+$/.test(v)) s = await api(`/api/suggestions/${v}`);
    else {
      const rows = await api('/api/suggestions?q=' + encodeURIComponent(v));
      s = rows.find((x) => String(x.code).toUpperCase() === v.toUpperCase()) || rows[0];
      if (!s) throw new Error('Saran tidak ditemukan');
    }
    loadAdmin(s);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-save')?.addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!isStaff()) { $('#admin-error').textContent = 'Login sebagai Komite atau Admin dulu.'; return; }
  $('#admin-error').textContent = '';
  if (!adminDecision) { $('#admin-error').textContent = 'Pilih Approve atau Reject dulu.'; return; }
  const patch = {
    status: adminDecision,
    committee_decision: adminDecision === 'Disetujui' ? 'Diterima' : 'Ditolak',
    committee_reason: $('#admin-reason')?.value || '',
    implementation_status: $('#admin-implementation')?.value || 'belum',
    reward_status: $('#admin-reward-status')?.value || 'belum',
  };
  try {
    const s = await api(`/api/suggestions/${currentAdmin.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    currentAdmin = s;
    loadAdmin(s);
    if (isStaff()) loadDashboard();
    alert(`Tersimpan. Keputusan: ${s.status} • Implementasi: ${implLabel(s.implementation_status)} • Reward: ${implLabel(s.reward_status)} • Total reward: ${fmtRp(s.total_reward)} (partisipasi)`);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-pdf')?.addEventListener('click', () => {
  if (currentAdmin) window.location.href = `/api/suggestions/${currentAdmin.id}/pdf`;
});
$('#admin-delete')?.addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!isAdmin()) { $('#admin-error').textContent = 'Hanya Admin yang boleh menghapus saran.'; return; }
  if (!confirm(`Hapus saran ${currentAdmin.code}?`)) return;
  await api(`/api/suggestions/${currentAdmin.id}`, { method: 'DELETE' });
  closeReviewModal();
  if (isStaff()) loadDashboard();
});

/* ---------- Kelola Pengguna (Admin) ---------- */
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
  listEl.innerHTML = rows.length ? rows.map((u) => `<tr data-id="${u.id}">
    <td><b>${escapeHtml(u.username)}</b></td>
    <td>${escapeHtml(u.name)}</td>
    <td>${escapeHtml(u.department || '-')}</td>
    <td><span class="badge ${u.role === 'admin' ? 'amber' : u.role === 'komite' ? 'teal' : 'grey'}">${roleLabel(u.role)}</span></td>
    <td><span class="badge ${u.active ? 'green' : 'grey'}">${u.active ? 'Aktif' : 'Nonaktif'}</span></td>
    <td><div class="row-actions">
      <button type="button" class="secondary btn-mini" data-act="toggle">${u.active ? 'Nonaktifkan' : 'Aktifkan'}</button>
      <button type="button" class="secondary btn-mini" data-act="reset">Reset Password</button>
    </div></td>
  </tr>`).join('') : '<tr><td colspan="6"><div class="empty-state"><b>Tidak ada pengguna yang cocok.</b></div></td></tr>';
  $$('#user-list tr[data-id]').forEach((tr) => {
    const id = Number(tr.dataset.id);
    const u = usersCache.find((x) => x.id === id);
    tr.querySelector('[data-act="toggle"]')?.addEventListener('click', async () => {
      try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ active: !u.active }) }); loadUsers(); }
      catch (e) { alert(e.message); }
    });
    tr.querySelector('[data-act="reset"]')?.addEventListener('click', async () => {
      const pw = prompt('Password baru untuk pengguna ini (min. 8 karakter):');
      if (!pw) return;
      try { await api(`/api/auth/users/${id}`, { method: 'PATCH', body: JSON.stringify({ password: pw }) }); alert('Password berhasil direset.'); }
      catch (e) { alert(e.message); }
    });
  });
}
$('#users-q')?.addEventListener('input', (e) => { usersFilter.q = e.target.value.trim(); renderUsersTable(); });
$('#users-role')?.addEventListener('change', (e) => { usersFilter.role = e.target.value; renderUsersTable(); });
$('#users-sort')?.addEventListener('change', (e) => { usersFilter.sort = e.target.value; renderUsersTable(); });
$$('#users-table-head th[data-sort]').forEach((th) => th.addEventListener('click', () => { usersFilter.sort = th.dataset.sort; renderUsersTable(); }));
$('#user-form')?.addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#user-error').textContent = '';
  const f = new FormData(e.target);
  try {
    await api('/api/auth/users', { method: 'POST', body: JSON.stringify({ username: f.get('username'), name: f.get('name'), role: f.get('role'), department: f.get('department') || '', password: f.get('password') }) });
    e.target.reset();
    loadUsers();
    alert('Pengguna berhasil dibuat.');
  } catch (err) { $('#user-error').textContent = err.message; }
});

/* ---------- Laporan (Admin) ---------- */
$('#report-load')?.addEventListener('click', async () => {
  const period = ($('#report-period')?.value || '').trim();
  try {
    const r = await api('/api/report' + (period ? '?period=' + encodeURIComponent(period) : ''));
    const kv = (obj) => Object.entries(obj || {}).map(([k, v]) => `${escapeHtml(k)}: <b>${v}</b>`).join('<br>') || '-';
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
      <p><b>Per Tema Improvement</b><br>${Object.entries(r.by_category || {}).map(([k, v]) => `${escapeHtml(categoryName(k))}: <b>${v}</b>`).join('<br>') || '-'}</p>`;
  } catch (e) { $('#report-output').innerHTML = `<p class="error">${escapeHtml(e.message)}</p>`; }
});

/* ---------- Import CSV (Admin) ---------- */
let importCsvText = '';
let importFileName = '';
$('#import-file')?.addEventListener('change', async (e) => {
  const file = e.target.files && e.target.files[0];
  const errEl = $('#import-error'), sumEl = $('#import-summary'), runBtn = $('#import-run');
  if (errEl) errEl.textContent = '';
  importCsvText = ''; importFileName = '';
  if (runBtn) runBtn.disabled = true;
  if (!file) { if (sumEl) sumEl.innerHTML = '<p class="muted">Belum ada file dipilih.</p>'; return; }
  try {
    importCsvText = await file.text();
    importFileName = file.name;
    const lines = importCsvText.split(/\r?\n/).filter((l) => l.trim() !== '');
    if (sumEl) sumEl.innerHTML = `<p><b>${escapeHtml(file.name)}</b> — ${lines.length - 1} baris data (tidak termasuk header). <b>Reset &amp; Import akan menghapus semua saran &amp; penghargaan saat ini.</b></p>`;
    if (runBtn) runBtn.disabled = lines.length < 2;
    if (lines.length < 2 && errEl) errEl.textContent = 'File CSV kosong atau hanya header.';
  } catch (err) {
    if (errEl) errEl.textContent = 'Gagal membaca file: ' + err.message;
  }
});
$('#import-run')?.addEventListener('click', async () => {
  const errEl = $('#import-error'), outEl = $('#import-result');
  if (errEl) errEl.textContent = '';
  if (!importCsvText) { if (errEl) errEl.textContent = 'Pilih file CSV dulu.'; return; }
  if (!confirm('Reset & Import menghapus SEMUA saran & penghargaan saat ini, lalu mengimpor CSV. Lanjutkan?')) return;
  try {
    const res = await fetch('/api/admin/import', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'text/csv; charset=utf-8' }, body: importCsvText });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || ('HTTP ' + res.status));
    if (outEl) outEl.innerHTML = `<p class="ok-text">Import selesai dari ${escapeHtml(importFileName)}: ${escapeHtml(JSON.stringify(data))}</p>`;
    if (isStaff()) loadDashboard();
  } catch (e) { if (errEl) errEl.textContent = e.message; }
});

/* ---------- Pengaturan Reward (Admin) ---------- */
const REWARD_DEFAULTS = { monthly: { 1: 100000, 2: 75000, 3: 50000 }, yearly: { 1: 300000, 2: 200000, 3: 100000 } };
function awardAmountFor(type, rank) {
  const rw = scheme?.rewards || {};
  const row = (rw[type] || []).find((r) => Number(r.rank) === Number(rank));
  return row ? Number(row.amount) : (REWARD_DEFAULTS[type]?.[rank] || 0);
}
function setRewardInputs(s) {
  const set = (id, v) => { const el = document.getElementById(id); if (el) el.value = v ?? ''; };
  set('rs-monthly-1', s.monthly?.[1]); set('rs-monthly-2', s.monthly?.[2]); set('rs-monthly-3', s.monthly?.[3]);
  set('rs-yearly-1', s.yearly?.[1]); set('rs-yearly-2', s.yearly?.[2]); set('rs-yearly-3', s.yearly?.[3]);
}
async function loadRewardSettings() {
  if (!isAdmin()) return;
  const errEl = $('#reward-settings-error');
  if (errEl) errEl.textContent = '';
  try {
    const s = await api('/api/admin/reward-settings');
    setRewardInputs(s);
  } catch (e) { if (errEl) errEl.textContent = e.message; }
}
async function saveRewardSettings(values) {
  const errEl = $('#reward-settings-error'), okEl = $('#reward-settings-ok');
  if (errEl) errEl.textContent = '';
  okEl?.classList.add('hidden');
  try {
    const s = await api('/api/admin/reward-settings', { method: 'PUT', body: JSON.stringify(values) });
    setRewardInputs(s);
    await loadScheme();
    if (okEl) { okEl.textContent = 'Pengaturan reward tersimpan dan langsung berlaku untuk pemilihan pemenang berikutnya.'; okEl.classList.remove('hidden'); }
  } catch (e) { if (errEl) errEl.textContent = e.message; }
}
$('#reward-settings-save')?.addEventListener('click', () => {
  saveRewardSettings({
    monthly: { 1: Number($('#rs-monthly-1')?.value), 2: Number($('#rs-monthly-2')?.value), 3: Number($('#rs-monthly-3')?.value) },
    yearly: { 1: Number($('#rs-yearly-1')?.value), 2: Number($('#rs-yearly-2')?.value), 3: Number($('#rs-yearly-3')?.value) },
  });
});
$('#reward-settings-reset')?.addEventListener('click', async () => {
  if (!confirm('Kembalikan nominal Terbaik ke default (Bulanan 100/75/50rb, Tahunan 300/200/100rb)?')) return;
  await saveRewardSettings(REWARD_DEFAULTS);
});

/* ---------- Terbaik / Awards (Admin) ---------- */
function syncAwardAmountNote() {
  const note = $('#award-amount-note');
  if (!note) return;
  const type = $('#award-type')?.value || 'monthly';
  const rank = $('#award-rank')?.value || '1';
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
    sel.innerHTML = rows.length
      ? '<option value="">— Pilih saran —</option>' + rows.map((s) => `<option value="${s.id}">${escapeHtml(s.code)} — ${escapeHtml(s.title)} (${escapeHtml(s.name)})</option>`).join('')
      : '<option value="">— Belum ada saran Approve + Implementasi Sudah —</option>';
  } catch (_) {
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
    const type = $('#award-filter-type')?.value || '';
    const period = ($('#award-filter-period')?.value || '').trim();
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
$('#award-save')?.addEventListener('click', async () => {
  const errEl = $('#award-error'), okEl = $('#award-ok');
  if (errEl) errEl.textContent = '';
  okEl?.classList.add('hidden');
  const type = $('#award-type').value;
  let period = $('#award-period').value.trim();
  if (!period) period = type === 'monthly' ? dashPeriodFor(new Date()) : String(new Date().getFullYear());
  const rank = Number($('#award-rank').value);
  const suggestionId = Number($('#award-suggestion').value);
  if (!suggestionId) { if (errEl) errEl.textContent = 'Pilih saran pemenang dulu.'; return; }
  try {
    const a = await api('/api/awards', { method: 'POST', body: JSON.stringify({ type, period, rank, suggestion_id: suggestionId }) });
    if (okEl) { okEl.textContent = `Pemenang tersimpan: ${a.label} — ${a.suggestion_code} (${fmtRp(a.amount)}).`; okEl.classList.remove('hidden'); }
    await loadAwards();
    await loadDashboard();
  } catch (e) { if (errEl) errEl.textContent = e.message || 'Gagal menyimpan pemenang'; }
});
$('#award-type')?.addEventListener('change', () => {
  const p = $('#award-period');
  if (p && !p.value) p.placeholder = $('#award-type').value === 'monthly' ? 'Bulanan: 2026-12' : 'Tahunan: 2026';
  syncAwardAmountNote();
});
$('#award-rank')?.addEventListener('change', syncAwardAmountNote);
$('#award-refresh')?.addEventListener('click', loadAwards);
$('#award-filter-type')?.addEventListener('change', loadAwards);
$('#award-filter-period')?.addEventListener('input', loadAwards);

/* ---------- Toggle tema: 2 pilihan saja (Gelap <-> Terang), tersimpan ---------- */
const THEME_MODES = ['dark', 'light'];
function resolvedTheme(mode) {
  if (mode === 'dark' || mode === 'light') return mode;
  return window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
}
function applyThemeMode(mode, persist) {
  const m = resolvedTheme(mode);
  document.documentElement.dataset.themeMode = m;
  document.documentElement.dataset.theme = m;
  if (persist) { try { localStorage.setItem('ippTheme', m); } catch (_) {} }
  const icon = $('#theme-toggle-icon'), btn = $('#theme-toggle');
  if (icon) icon.textContent = m === 'dark' ? '☾' : '☀';
  if (btn) btn.title = m === 'dark' ? 'Tema gelap — klik untuk terang.' : 'Tema terang — klik untuk gelap.';
}
function initTheme() {
  let saved = null;
  try { saved = localStorage.getItem('ippTheme'); } catch (_) {}
  applyThemeMode(resolvedTheme(saved), false);
  $('#theme-toggle')?.addEventListener('click', () => {
    const cur = document.documentElement.dataset.theme || 'light';
    applyThemeMode(cur === 'dark' ? 'light' : 'dark', true);
  });
}

/* ---------- Init ---------- */
(async function init() {
  initTheme();
  await loadScheme();
  await loadMe();
  updateAuthUI();
  initDashCollapsed();
  try { applyUserCollapsed(localStorage.getItem('userShellCollapsed') === '1'); } catch (_) {}
  const fromPath = PATH_TABS[location.pathname];
  if (isStaff() && location.pathname === '/') showTab('admin', true);
  else if (currentUser && currentUser.role === 'user' && location.pathname === '/') showTab('userhome', true);
  else showTab(fromPath || 'submit', false);
  loadHomeLog();
  syncStickyOffsets();
})();
