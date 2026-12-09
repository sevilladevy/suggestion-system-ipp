// Frontend Suggestion System IPP — memakai API di server.js
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

let scheme = null;
let suggestions = [];
let currentDetail = null;
let currentAdmin = null;
let editingId = null;
let attachmentFile = { data: '', name: '', type: '' };

const DEPARTMENTS_FALLBACK = ['Produksi — Injection', 'Produksi — Assembly/Finishing', 'Quality/QC', 'Engineering/Maintenance', 'HRD & GA', 'HSE', 'Logistik/Warehouse', 'PPIC', 'Finance', 'Lainnya'];
const SHIFTS_FALLBACK = ['Shift 1', 'Shift 2', 'Shift 3', 'Non-shift/Kantor'];
function maskNik(nik) {
  const v = String(nik || '');
  if (!v) return '-';
  if (v.length <= 4) return '****';
  return '****' + v.slice(-4);
}

async function api(path, opts) {
  const res = await fetch(path, { headers: { 'Content-Type': 'application/json' }, ...opts });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || 'Terjadi kesalahan');
  return data;
}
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
  // Rasio karakter unik: teks bahasa alami (Indonesia) memakai ~20 huruf
  // berbeda sehingga rasionya ~0,2 — ambang 0,12 hanya menangkap teks yang
  // nyaris satu-dua karakter berulang seperti "aaaa..." atau "ababab...".
  if (squashed.length >= 4) {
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
  return bytes >= 20 && bytes <= 2 * 1024 * 1024;
}
function isValidUrl(v) {
  try {
    const u = new URL(String(v).trim());
    return (u.protocol === 'http:' || u.protocol === 'https:') && u.hostname.includes('.');
  } catch (_) { return false; }
}
function attachmentOk(v) { return isValidImageDataUri(v) || isValidUrl(v); }
function completenessScore(d) {
  let s = 0;
  if (textOk(d.title, 3, 10)) s++;
  if (textOk(d.current_condition, 5, 20)) s++;
  if (textOk(d.proposal, 5, 20)) s++;
  if (textOk(d.benefit, 3, 10)) s++;
  if (attachmentOk(d.attachment)) s++;
  if (textOk(d.implementation, 3, 10)) s++;
  return s;
}
function completenessChecks(d) {
  return [
    textOk(d.title, 3, 10),
    textOk(d.current_condition, 5, 20),
    textOk(d.proposal, 5, 20),
    textOk(d.benefit, 3, 10),
    attachmentOk(d.attachment),
    textOk(d.implementation, 3, 10),
  ];
}
function parseTeamMembers(raw) {
  return String(raw || '').split(',').map((x) => x.trim()).filter(Boolean);
}
function teamError(isTeam, teamMembersRaw) {
  if (!isTeam) return '';
  const members = parseTeamMembers(teamMembersRaw);
  if (members.length < 1) return 'Saran tim wajib mencantumkan 1-2 anggota tambahan (pisahkan dengan koma).';
  if (members.length > 2) return 'Saran tim maks. 2 anggota tambahan (total maks. 3 orang termasuk pengusul).';
  return '';
}
function participationReward(score) {
  if (score <= 1) return 0;
  if (score === 2) return 5000;
  if (score <= 4) return 10000;
  return 15000;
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
  const p = participationReward(Number(s.completeness_score) || 0);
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
function categoryName(id) {
  const c = (scheme?.categories || []).find((x) => x.id === id);
  return c ? c.name : id;
}

// --- Tabs — nav hanya tampil di halaman staf (/monitor, /admin) ---
const TAB_PATHS = { submit: '/', list: '/monitor', scheme: '/skema', admin: '/admin' };
function showTab(name, push) {
  if (!['submit', 'list', 'scheme', 'admin'].includes(name)) name = 'submit';
  const nav = $('.mainnav');
  // Di halaman pengusul (/) nav disembunyikan — pengusul hanya melihat alur ajukan saran.
  if (nav) nav.style.display = name === 'submit' ? 'none' : 'flex';
  $$('.mainnav button').forEach((x) => x.classList.toggle('active', x.dataset.tab === name));
  $$('.tab').forEach((t) => t.classList.remove('active'));
  $('#tab-' + name).classList.add('active');
  if (name === 'list') loadList();
  if (name === 'scheme') renderScheme();
  if (push && history.replaceState) history.replaceState(null, '', TAB_PATHS[name]);
  window.scrollTo({ top: 0 });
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
  sel.innerHTML = '<option value="">— Pilih kategori —</option>' + scheme.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const fcat = $('#filter-category');
  fcat.innerHTML = '<option value="">Semua kategori</option>' + scheme.categories
    .map((c) => `<option value="${c.id}">${escapeHtml(c.name)}</option>`).join('');
  const departments = scheme.departments || DEPARTMENTS_FALLBACK;
  const shifts = scheme.shifts || SHIFTS_FALLBACK;
  const dsel = $('#department-select');
  if (dsel) dsel.innerHTML = '<option value="">— Pilih departemen —</option>' + departments
    .map((d) => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
  const ssel = $('#shift-select');
  if (ssel) ssel.innerHTML = '<option value="">— Pilih shift —</option>' + shifts
    .map((x) => `<option value="${escapeHtml(x)}">${escapeHtml(x)}</option>`).join('');
  const fstat = $('#filter-status');
  fstat.innerHTML = '<option value="">Semua status</option>' + scheme.statuses
    .map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  const astat = $('#admin-status');
  astat.innerHTML = scheme.statuses.map((s) => `<option value="${escapeHtml(s)}">${escapeHtml(s)}</option>`).join('');
  const ascores = $('#admin-scores');
  ascores.innerHTML = scheme.score_criteria.map((c) => `
    <label>${escapeHtml(c.name)} (maks. ${c.max})
      <input type="number" min="0" max="${c.max}" value="0" data-score="${c.id}">
    </label>`).join('');
  $$('#admin-scores input').forEach((i) => i.addEventListener('input', updateAdminPreview));
  renderCompleteness();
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
    <tr><td>Terbaik Tahunan</td><td>Juara 1: ${fmtRp(rw.terbaik_tahunan[0].reward)} • Juara 2: ${fmtRp(rw.terbaik_tahunan[1].reward)} • Juara 3: ${fmtRp(rw.terbaik_tahunan[2].reward)} + piagam</td><td>3 pengusul terbaik per tahun, piagam dari manajemen.</td></tr>
    <tr><td>Saran tim</td><td>Dibagi rata</td><td>${escapeHtml(rw.team_note)}</td></tr>`;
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
    title: f.get('title') || '', current_condition: f.get('current_condition') || '',
    proposal: f.get('proposal') || '', benefit: f.get('benefit') || '',
    attachment: attachmentFile.data || (f.get('attachment') || ''),
    implementation: f.get('implementation') || '',
  };
}
function renderAttachmentPreview() {
  const box = $('#attachment-preview');
  if (!box) return;
  if (attachmentFile.data) {
    box.classList.remove('hidden');
    $('#attachment-preview-img').src = attachmentFile.data;
    $('#attachment-preview-name').textContent = `${attachmentFile.name} (${Math.round(attachmentFile.data.length * 3 / 4 / 1024)} KB)`;
  } else {
    box.classList.add('hidden');
    $('#attachment-preview-img').removeAttribute('src');
    $('#attachment-preview-name').textContent = '';
  }
}
function renderCompleteness() {
  if (!scheme) return;
  const d = formData();
  const score = completenessScore(d);
  const items = scheme.completeness_items;
  const checks = completenessChecks(d);
  $('#completeness-list').innerHTML = items.map((it, i) =>
    `<li class="${checks[i] ? 'done' : ''}">${escapeHtml(it)}</li>`).join('');
  $('#completeness-score').textContent = `${score} / 6`;
  const est = participationReward(score);
  $('#participation-est').textContent = fmtRp(est) + (est > 0 ? ' voucher / poin' : '');
  $('#participation-note').textContent = score <= 1
    ? 'Skor 0-1: formulir akan dikembalikan untuk dilengkapi (maks. 7 hari kerja).'
    : 'Maks. 2 saran berbayar per orang per bulan.';
}
$('#suggest-form').addEventListener('input', renderCompleteness);
$('#department-select').addEventListener('change', () => {
  const other = $('#department-other-wrap');
  if (!other) return;
  const isOther = $('#department-select').value === 'Lainnya';
  other.classList.toggle('hidden', !isOther);
  $('#department-other').required = isOther;
  if (!isOther) $('#department-other').value = '';
});
$('#attachment-file').addEventListener('change', (e) => {
  const file = e.target.files && e.target.files[0];
  $('#form-error').textContent = '';
  if (!file) return;
  const okTypes = ['image/jpeg', 'image/png', 'image/webp'];
  if (!okTypes.includes(file.type)) {
    $('#form-error').textContent = 'File bukti harus gambar JPG, PNG, atau WebP.';
    e.target.value = '';
    return;
  }
  if (file.size > 2 * 1024 * 1024) {
    $('#form-error').textContent = 'File bukti maks. 2 MB.';
    e.target.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    attachmentFile = { data: String(reader.result || ''), name: file.name, type: file.type };
    renderAttachmentPreview();
    renderCompleteness();
  };
  reader.onerror = () => { $('#form-error').textContent = 'Gagal membaca file bukti.'; };
  reader.readAsDataURL(file);
});
$('#attachment-remove').addEventListener('click', () => {
  attachmentFile = { data: '', name: '', type: '' };
  $('#attachment-file').value = '';
  renderAttachmentPreview();
  renderCompleteness();
});
$('#cancel-revise').addEventListener('click', () => {
  editingId = null;
  resetForm();
});
function resetForm() {
  $('#suggest-form').reset();
  attachmentFile = { data: '', name: '', type: '' };
  renderAttachmentPreview();
  $('#department-other-wrap').classList.add('hidden');
  $('#department-other').required = false;
  $('#submit-btn').textContent = 'Kirim Saran';
  $('#form-title').textContent = 'Formulir Saran Perbaikan';
  $('#cancel-revise').classList.add('hidden');
  renderCompleteness();
}
function prefillFormForRevision(s) {
  const f = $('#suggest-form');
  f.name.value = s.name || '';
  f.nik.value = s.nik || '';
  const depts = scheme.departments || DEPARTMENTS_FALLBACK;
  if (depts.includes(s.department)) {
    f.department.value = s.department;
    $('#department-other-wrap').classList.add('hidden');
    $('#department-other').required = false;
    $('#department-other').value = '';
  } else {
    f.department.value = 'Lainnya';
    $('#department-other-wrap').classList.remove('hidden');
    $('#department-other').required = true;
    $('#department-other').value = s.department || '';
  }
  f.shift.value = (scheme.shifts || SHIFTS_FALLBACK).includes(s.shift) ? s.shift : '';
  f.title.value = s.title || '';
  f.category.value = s.category || '';
  f.current_condition.value = s.current_condition || '';
  f.proposal.value = s.proposal || '';
  f.benefit.value = s.benefit || '';
  f.implementation.value = s.implementation || '';
  if (s.attachment && String(s.attachment).startsWith('data:image/')) {
    attachmentFile = { data: s.attachment, name: s.attachment_name || 'bukti.png', type: s.attachment_type || 'image/png' };
    f.attachment.value = '';
  } else {
    attachmentFile = { data: '', name: '', type: '' };
    f.attachment.value = s.attachment || '';
  }
  $('#attachment-file').value = '';
  renderAttachmentPreview();
  f.is_team.checked = !!s.is_team;
  f.team_members.value = s.team_members || '';
  f.estimated_savings.value = s.estimated_savings != null ? s.estimated_savings : '';
  f.estimated_time_saved.value = s.estimated_time_saved != null ? s.estimated_time_saved : '';
  editingId = s.id;
  $('#submit-btn').textContent = 'Simpan Revisi';
  $('#form-title').textContent = `Revisi Saran — ${s.code}`;
  $('#cancel-revise').classList.remove('hidden');
  $('#success-card').classList.add('hidden');
  $('#form-card').classList.remove('hidden');
  renderCompleteness();
  showTab('submit', true);
  $('#form-card').scrollIntoView({ behavior: 'smooth' });
}
$('#suggest-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#form-error').textContent = '';
  const f = new FormData(e.target);
  const isTeam = f.get('is_team') === 'on';
  const teamMembers = f.get('team_members') || '';
  const tErr = teamError(isTeam, teamMembers);
  if (tErr) { $('#form-error').textContent = tErr; return; }
  const nik = String(f.get('nik') || '').trim();
  if (nik && !/^[A-Za-z0-9]{4,20}$/.test(nik)) { $('#form-error').textContent = 'NIK hanya boleh huruf/angka, 4-20 karakter.'; return; }
  const body = {
    name: f.get('name'), nik, department: f.get('department'),
    department_other: f.get('department_other') || '',
    shift: f.get('shift') || '', title: f.get('title'), category: f.get('category'),
    current_condition: f.get('current_condition'), proposal: f.get('proposal'),
    benefit: f.get('benefit'), implementation: f.get('implementation') || '',
    attachment: attachmentFile.data || (f.get('attachment') || ''),
    attachment_name: attachmentFile.name || '', attachment_type: attachmentFile.type || '',
    estimated_savings: f.get('estimated_savings') === '' || f.get('estimated_savings') === null ? null : Number(f.get('estimated_savings')),
    estimated_time_saved: f.get('estimated_time_saved') === '' || f.get('estimated_time_saved') === null ? null : Number(f.get('estimated_time_saved')),
    is_team: isTeam, team_members: isTeam ? teamMembers : '',
  };
  try {
    let s;
    if (editingId) {
      const revisable = (({ title, category, current_condition, proposal, benefit, implementation, attachment, attachment_name, attachment_type, estimated_savings, estimated_time_saved, is_team, team_members }) =>
        ({ title, category, current_condition, proposal, benefit, implementation, attachment, attachment_name, attachment_type, estimated_savings, estimated_time_saved, is_team, team_members }))(body);
      s = await api(`/api/suggestions/${editingId}`, { method: 'PUT', body: JSON.stringify(revisable) });
      editingId = null;
      $('#submit-btn').textContent = 'Kirim Saran';
      $('#form-title').textContent = 'Formulir Saran Perbaikan';
      $('#cancel-revise').classList.add('hidden');
    } else {
      s = await api('/api/suggestions', { method: 'POST', body: JSON.stringify(body) });
    }
    $('#form-card').classList.add('hidden');
    $('#success-card').classList.remove('hidden');
    $('#success-code').textContent = s.code;
    $('#success-detail').textContent = `${s.title} • Periode ${s.period_label} • Status ${s.status} • Skor kelengkapan ${s.completeness_score}/6 • Estimasi Partisipasi ${fmtRp(s.participation_reward)}`;
    $('#success-card').scrollIntoView({ behavior: 'smooth' });
  } catch (err) { $('#form-error').textContent = err.message; }
});
$('#new-suggestion').addEventListener('click', () => {
  $('#success-card').classList.add('hidden');
  $('#form-card').classList.remove('hidden');
  resetForm();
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
      <div class="meta">${escapeHtml(s.name)} • ${escapeHtml(s.department)}${s.shift ? ' • ' + escapeHtml(s.shift) : ''} • Periode ${escapeHtml(s.period_label)} • ${fmtDate(s.created_at)}</div>
      <div class="meta">Skor komite: <b>${s.committee_total}/100</b> • Reward: <b>${fmtRp(s.total_reward)}</b></div>
    </div>`).join('');
  $$('#suggestion-list .suggestion').forEach((card) => card.addEventListener('click', () => openDetail(Number(card.dataset.id))));
}
$('#refresh-list').addEventListener('click', loadList);
$('#filter-q').addEventListener('input', loadList);
$('#filter-status').addEventListener('change', loadList);
$('#filter-category').addEventListener('change', loadList);
$('#export-csv').addEventListener('click', () => { window.location.href = '/api/export.csv'; });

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
  $('#detail-meta').textContent = `${s.code} • ${s.name} • ${s.department}${s.shift ? ' • ' + s.shift : ''} • Periode ${s.period_label} • Diajukan ${fmtDate(s.created_at)}`;
  $('#detail-badges').innerHTML = statusBadge(s.status) + ` <span class="badge teal">${escapeHtml(categoryName(s.category))}</span>` +
    (s.is_team ? ' <span class="badge">Saran Tim</span>' : '') +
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
    ['NIK', maskNik(s.nik)], ['Kondisi Saat Ini', s.current_condition], ['Usulan Perbaikan', s.proposal],
    ['Manfaat yang Diharapkan', s.benefit], ['Cara Pelaksanaan', s.implementation || '-'],
    ['Foto / Bukti', attachmentHtml, true], ['Anggota Tim', s.team_members || '-'],
    ['Estimasi Penghematan (pengusul)', s.estimated_savings != null ? fmtRp(s.estimated_savings) + ' /tahun' : '-'],
    ['Estimasi Waktu Dihemat (pengusul)', s.estimated_time_saved != null ? `${s.estimated_time_saved} menit/bulan` : '-'],
    ['Komentar Atasan', s.supervisor_comment || '-'], ['Dukungan Atasan', s.supervisor_support === true ? 'Mendukung' : (s.supervisor_support === false ? 'Tidak mendukung' : '-')],
    ['Keputusan Komite', s.committee_decision || '-'], ['Alasan Keputusan', s.committee_reason || '-'],
    ['PIC Pelaksana', s.pic || '-'], ['Jadwal', s.schedule || '-'],
    ['Perkiraan Biaya', s.cost_estimate != null ? fmtRp(s.cost_estimate) : '-'],
    ['Penghematan Terverifikasi', s.verified_savings != null ? fmtRp(s.verified_savings) + ' /tahun' : '-'],
    ['Verifikasi Efektivitas', ({ belum: 'Belum diverifikasi', efektif: 'Efektif', efektif_sebagian: 'Efektif sebagian', tidak_efektif: 'Tidak efektif' })[s.effectiveness] || s.effectiveness],
    ['Catatan Efektivitas', s.effectiveness_note || '-'],
  ].map(([k, v, raw]) => `<div><b>${escapeHtml(k)}</b><br>${raw ? v : escapeHtml(v)}</div>`).join('');
  const reviseBtn = $('#detail-revise');
  if (reviseBtn) reviseBtn.classList.toggle('hidden', !['Diajukan', 'Verifikasi', 'Revisi'].includes(s.status));
  $('#detail-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Skor Komite</td><td>${s.committee_total} / 100 (${bandLabel(s.committee_total)})</td><td>Diterima: ${fmtRp(r.accepted)}</td></tr>
    <tr><td>Terbukti Berdampak</td><td>${s.effectiveness === 'efektif' ? 'Efektif' : (s.effectiveness === 'efektif_sebagian' ? 'Efektif sebagian (50%)' : 'Belum terbukti')}</td><td>${fmtRp(r.proven)}</td></tr>
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
  $('#detail-card').scrollIntoView({ behavior: 'smooth' });
}
$('#detail-close').addEventListener('click', () => $('#detail-card').classList.add('hidden'));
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
  currentAdmin = s;
  $('#admin-empty').classList.add('hidden');
  $('#admin-panel').classList.remove('hidden');
  $('#admin-title').textContent = `${s.code} — ${s.title}`;
  $('#admin-meta').textContent = `${s.name} • NIK ${s.nik || '-'} • ${s.department} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6` +
    ((s.estimated_savings != null || s.estimated_time_saved != null) ? ` • Estimasi pengusul: ${s.estimated_savings != null ? fmtRp(s.estimated_savings) + '/tahun' : '-'}${s.estimated_time_saved != null ? `, ${s.estimated_time_saved} menit/bulan` : ''} (belum terverifikasi)` : '');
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
  $('#admin-error').textContent = '';
  const patch = {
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
  };
  try {
    const s = await api(`/api/suggestions/${currentAdmin.id}`, { method: 'PATCH', body: JSON.stringify(patch) });
    currentAdmin = s;
    loadAdmin(s);
    alert(`Tersimpan. Total reward: ${fmtRp(s.total_reward)} (Partisipasi ${fmtRp(s.participation_reward)} + Diterima ${fmtRp(s.accepted_reward)} + Terbukti ${fmtRp(s.proven_reward)})`);
  } catch (e) { $('#admin-error').textContent = e.message; }
});
$('#admin-delete').addEventListener('click', async () => {
  if (!currentAdmin) return;
  if (!confirm(`Hapus saran ${currentAdmin.code}?`)) return;
  await api(`/api/suggestions/${currentAdmin.id}`, { method: 'DELETE' });
  currentAdmin = null;
  $('#admin-panel').classList.add('hidden');
  $('#admin-empty').classList.remove('hidden');
});

loadScheme();
