# Site memory

<!-- site-memory/1 -->

What this site's agents (the engineer, its repairs, the designer and the maker) decided and learned, so a mistake fixed once stays fixed.
Every build, repair and design run reads it first. It is your file: edit, add or delete any line, and add sections of your own.
One line per entry: `- date · what — why: reason (from where)`.
An owner decision that relays your words reads `- date · intent — owner's words: "…" — examples, not rules: … — why: …`: your words kept verbatim, the intent in one sentence, and what you named only as an example.

## Owner decisions
_(none yet)_

## Never do
_(none yet)_

## Product decisions
- 2026-12-19 · Login/paywall timing (owner-approved design): the free path (upload, match, free result, unlimited runs) never asks for sign-in; Google sign-in happens at exactly one step, the checkout (/api/pay/checkout redirects a sig — why: Owner request orq_r1al72x31l asked for the settled login/paywall design; verified against pricing.md §7, backend/commerce.mjs checkout flow and the live Waffo product (PROD_05Umb8tBfOOL0Z26Yh0pjr, live mode, one-time $9.99). (from run_9cf54be1-2f1)
- 2026-12-17 · Strategy strat-2026-12-17-3fb7df17: /how-does-celebrity-look-alike-work expanded with sections in order — How the celebrity reference library is built → Why every tool names different celebrities → The tool reads facial- — why: Growth-strategy decision (2026-12-17): keep existing sections; no demo-face content (owner removed it) and no paywall or price offer; the tool line (in-browser matcher: upload selfie, local feature test, ranked output with similarity %) is the shipped tool's m (from run_8f3649a8-5cd)
- 2026-12-17 · Strategy strat-2026-12-17-f1273f7c: /who-do-i-look-like expanded for "who do i look like" with sections in order — Free to run: what you never pay or sign for → The ranked celebrity matches, from the first name down → Wh — why: Growth-strategy decision (2026-12-17): keep everything else on the page; no paywall, price or upgrade offer added; the tool line (in-browser match: upload a selfie, ranked list with similarity %, nothing uploaded) matches the shipped CelebrityMatchTool. (from run_8f3649a8-5cd)
- 2026-12-16 · Upload rail shows no privacy sentence (owner request overrides the earlier keep-one-sentence decision orq_rk142o91da): statusIdle/statusIdleLine removed; the only privacy text near the tool is the hero dropHint "Your pho — why: Owner asked (this repair) to delete "Your photo stays on your device. Nothing is uploaded, stored or sent." from the upload card in CelebrityMatchTool.tsx; verified 0 matches in dist/, hero dropHint kept. (from run_1746caf0-e3c)
- 2026-12-15 · Demo-face feature is removed entirely (owner-confirmed): no demo selector, no lib/celebrity/demo-faces.ts (deleted), no Ava/Noah/Mia/Leo demo copy anywhere; the upload rail carries exactly one privacy sentence "Your phot — why: Owner requests orq_r1pfcfxjui + orq_rk142o91da (2026-12): remove demo faces, keep one short privacy line, not empty and not long. Verified zero demo matches in built dist HTML; build check passed. (from run_85730a62-479)

## Open issues
- 2026-12-18 · Home first-screen render of lookalikeface.com could not be produced: render_draft refuses with owner_browser_unavailable:cloud_browser_held (owner's Cloudflare browser cost not enabled). The kept draft at / is complete w — why: Two consecutive design turns were refused the same way; the design contract itself passed check_design clean, so only the visual proof is outstanding. (from run_743e0543-55c-design)
- 2026-12-18 · Celebrity-match tool must return a visible error state for flat/no-face images (flat-image-error acceptance); design spec now carries that case, build must implement it. — why: QA blocked 2 rounds, seen 4×: expected state error, observed none. (from run_743e0543-55c-design)
- 2026-12-16 · QA keeps finding: route-1:jtbd-e2e-failed:match:celebrity-match:sample:flat-image-error:acceptance_failed:celebrity-match:flat-image-error: expected state error, observed none — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 4×] (from run_9cae7994-78a-infra-qa)
- 2026-12-13 · demo-match acceptance on / verified passing this run on the BUILT artifact (dist/ + real browser): demo path and real-photo path both reach state=result with non-empty [data-tool-output] containing "Similarity"; faceless — why: open issue jtbd-e2e-failed:match:celebrity-match:sample:demo-match blocked 2 QA rounds earlier; run_51/repair verification on served dist showed state=result len=1351/1355 with Similarity=true on both input paths. (from run_f64f634b-945)
- 2026-12-13 · QA keeps finding: route-1:jtbd-e2e-failed:match:celebrity-match:sample:demo-match:acceptance_failed:celebrity-match:demo-match: "[data-tool-output]" reads "" (expected to contain "Similarity") — why: it blocked 2 QA rounds; fix its cause, and check an earlier fix did not bring it back [seen 2×] (from run_bec02faa-a98-infra-qa)

## Lessons
- 2026-12-19 · "Missing export/cta_click" event findings on this site: before touching code, check shipsite_events for task_start on tool pages (not /contact/, whose form kit also reports task_start/complete) — a QA session that never  — why: Post-launch finding ver_c2e99871-468 claimed export/cta_click were dropped; D1 history showed QA's round never started a tool run (no tool-page task_start since 2026-12-18 05:31) and its checkout entries came from direct/forged-callback navigation, so no defec (from run_3c088e0e-636)
- 2026-12-13 · tfjs's wasm backend derives its .wasm URL from the JS chunk's location, so any build bundling tfjs must call setWasmPaths() and emit the three tfjs-backend-wasm*.wasm binaries into dist/models/tfjs/ (scripts/fetch-models — why: Production returned 404 for /_next/static/chunks/tfjs-backend-wasm-simd.wasm (face-api 1.7.15 bundles tfjs 4.22.0), killing the demo face match: change event fired but no similarity result ever appeared. (from run_eb5c672d-95f)
- 2026-12-13 · 本站工具在窄屏（≤900px）必须收拢为上下叠放：390 宽渲染实测左右分栏会把上传区文案裁掉 2px 以上（blocking）；修复已写入 first_screen_brief 与 variant_defaults.tool，构建时不得回退为两栏。 — why: 首页唯一 render 的 measured_broken：div.ss-drop 内文案超右缘；渲染额度已用尽，文档即工程契约。 (from run_51d18194-7a3-design)
