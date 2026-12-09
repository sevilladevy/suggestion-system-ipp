// Frontend Suggestion System IPP — memakai API di server.js
const $ = (s) => document.querySelector(s);
const $$ = (s) => document.querySelectorAll(s);

let scheme = null;
let suggestions = [];
let currentDetail = null;
let currentAdmin = null;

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

// --- Rumus reward (SAMA dengan server.js) ---
function completenessScore(d) {
  let s = 0;
  if ((d.title || '').trim().length >= 10) s++;
  if ((d.current_condition || '').trim().length >= 20) s++;
  if ((d.proposal || '').trim().length >= 20) s++;
  if ((d.benefit || '').trim().length >= 10) s++;
  if ((d.attachment || '').trim().length > 0) s++;
  if ((d.implementation || '').trim().length >= 10) s++;
  return s;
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
    attachment: f.get('attachment') || '', implementation: f.get('implementation') || '',
  };
}
function renderCompleteness() {
  if (!scheme) return;
  const d = formData();
  const score = completenessScore(d);
  const items = scheme.completeness_items;
  const checks = [
    (d.title || '').trim().length >= 10,
    (d.current_condition || '').trim().length >= 20,
    (d.proposal || '').trim().length >= 20,
    (d.benefit || '').trim().length >= 10,
    (d.attachment || '').trim().length > 0,
    (d.implementation || '').trim().length >= 10,
  ];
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
$('#suggest-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  $('#form-error').textContent = '';
  const f = new FormData(e.target);
  const body = {
    name: f.get('name'), nik: f.get('nik') || '', department: f.get('department'),
    shift: f.get('shift') || '', title: f.get('title'), category: f.get('category'),
    current_condition: f.get('current_condition'), proposal: f.get('proposal'),
    benefit: f.get('benefit'), implementation: f.get('implementation') || '',
    attachment: f.get('attachment') || '', is_team: f.get('is_team') === 'on',
    team_members: f.get('team_members') || '',
  };
  try {
    const s = await api('/api/suggestions', { method: 'POST', body: JSON.stringify(body) });
    $('#form-card').classList.add('hidden');
    $('#success-card').classList.remove('hidden');
    $('#success-code').textContent = s.code;
    $('#success-detail').textContent = `${s.title} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6 • Estimasi Partisipasi ${fmtRp(s.participation_reward)}`;
    $('#success-card').scrollIntoView({ behavior: 'smooth' });
  } catch (err) { $('#form-error').textContent = err.message; }
});
$('#new-suggestion').addEventListener('click', () => {
  $('#success-card').classList.add('hidden');
  $('#form-card').classList.remove('hidden');
  $('#suggest-form').reset();
  renderCompleteness();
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
  $('#detail-kv').innerHTML = [
    ['NIK', s.nik || '-'], ['Kondisi Saat Ini', s.current_condition], ['Usulan Perbaikan', s.proposal],
    ['Manfaat yang Diharapkan', s.benefit], ['Cara Pelaksanaan', s.implementation || '-'],
    ['Foto / Bukti', s.attachment || '-'], ['Anggota Tim', s.team_members || '-'],
    ['Komentar Atasan', s.supervisor_comment || '-'], ['Dukungan Atasan', s.supervisor_support === true ? 'Mendukung' : (s.supervisor_support === false ? 'Tidak mendukung' : '-')],
    ['Keputusan Komite', s.committee_decision || '-'], ['Alasan Keputusan', s.committee_reason || '-'],
    ['PIC Pelaksana', s.pic || '-'], ['Jadwal', s.schedule || '-'],
    ['Perkiraan Biaya', s.cost_estimate != null ? fmtRp(s.cost_estimate) : '-'],
    ['Penghematan Terverifikasi', s.verified_savings != null ? fmtRp(s.verified_savings) + ' /tahun' : '-'],
    ['Verifikasi Efektivitas', ({ belum: 'Belum diverifikasi', efektif: 'Efektif', efektif_sebagian: 'Efektif sebagian', tidak_efektif: 'Tidak efektif' })[s.effectiveness] || s.effectiveness],
    ['Catatan Efektivitas', s.effectiveness_note || '-'],
  ].map(([k, v]) => `<div><b>${escapeHtml(k)}</b><br>${escapeHtml(v)}</div>`).join('');
  $('#detail-reward').innerHTML = `
    <tr><td>Skor Kelengkapan</td><td>${s.completeness_score} / 6</td><td>Partisipasi: ${fmtRp(r.participation)}</td></tr>
    <tr><td>Skor Komite</td><td>${s.committee_total} / 100 (${bandLabel(s.committee_total)})</td><td>Diterima: ${fmtRp(r.accepted)}</td></tr>
    <tr><td>Terbukti Berdampak</td><td>${s.effectiveness === 'efektif' ? 'Efektif' : (s.effectiveness === 'efektif_sebagian' ? 'Efektif sebagian (50%)' : 'Belum terbukti')}</td><td>${fmtRp(r.proven)}</td></tr>
    <tr><td><b>Total Reward</b></td><td></td><td><b>${fmtRp(r.total)}</b></td></tr>`;
  $('#detail-card').scrollIntoView({ behavior: 'smooth' });
}
$('#detail-close').addEventListener('click', () => $('#detail-card').classList.add('hidden'));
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
  $('#admin-meta').textContent = `${s.name} • ${s.department} • Periode ${s.period_label} • Skor kelengkapan ${s.completeness_score}/6`;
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
