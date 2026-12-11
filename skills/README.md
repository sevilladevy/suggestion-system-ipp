# Skills — Suggestion System IPP

Kumpulan skill profesional untuk proyek ini, diimpor dari repository
GitHub (2026-12-11) dan disesuaikan. Setiap perubahan UI/UX **wajib**
mengikuti skill ini secara proaktif — audit menyeluruh dalam satu
kali jalan, bukan menunggu masukan satu per satu.

| Skill | Sumber | Dipakai untuk |
|---|---|---|
| [`frontend-design/`](frontend-design/SKILL.md) | `anthropics/skills` (resmi, GitHub) | Arah desain visual yang khas & disengaja: tipografi, komposisi, menghindari tampilan "template generik" saat membangun/membentuk ulang UI |
| [`ui-ux-audit/`](ui-ux-audit/SKILL.md) | `brumley-agents/claude-ui-ux-audit-skill` (GitHub) | Audit UI/UX: walkthrough Playwright 3 viewport, pindai aksesibilitas axe-core WCAG 2.1 AA, Lighthouse — menghasilkan punch-list P0/P1 |
| [`webapp-testing/`](webapp-testing/SKILL.md) | `anthropics/skills` (resmi, GitHub) | Menguji aplikasi web lokal dengan Playwright: verifikasi fungsi, screenshot, log browser |
| [`backend-api/`](backend-api/SKILL.md) | Adaptasi lokal dari `docs/SKILL-BACKEND.md` | Kontrak backend Node.js + Postgres project ini (tidak ada kandidat eksternal yang cocok — yang ada khusus Supabase/Go/.NET) |

## Aturan pakai (wajib)

1. **Sebelum mengubah UI**: baca `frontend-design` untuk arah visual,
   lalu terapkan tokens & pola yang sudah ada di `public/styles.css`
   (jangan menumpuk override baru).
2. **Sesudah mengubah UI**: jalankan audit ala `ui-ux-audit`
   (Playwright: semua rute × desktop/mobile × terang/gelap,
   overflow, target sentuh ≥40px, kontras WCAG, screenshot
   diperiksa manual) dan perbaiki semua temuan **pada pass yang
   sama** sebelum rilis.
3. **Backend**: patuhi `backend-api` — role ditegakkan server,
   workflow 4 langkah, tidak ada secrets/data import di repo.
4. Setiap perubahan tampilan menaikkan versi aset
   (`?v=YYYYMMDD-<tag>`) dan dicatat di `CHANGELOG.md`.
