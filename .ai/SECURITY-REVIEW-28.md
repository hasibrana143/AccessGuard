# Security review 28 — the twenty-eighth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-eighth independent security reviewer
**Reviewed tree:** `d17c8dc` (current `HEAD`, `origin/main`).
**Date:** 2026-12-23
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-28.md`. Every harness ran from the temp directory; the four in-repo test harnesses were copied in for the run and deleted after (verified: `git status` clean except this artifact). No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.

Finding IDs use the `SR28-` prefix.

---

## 1. Verdict

# NOT READY — Critical 0, High 4, Medium 0, Low 1

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**.

**The structural fix converged for the family it was built for, and the module path that closed SR27-H1 is the newest, most complex code in the engine — and it opened four neighbours.** All four of the twenty-seventh review's findings are closed (SR27-H1 module syntax, SR27-H2 text read-back, SR27-M1 batch deadline, SR27-M2 fail-closed boundary — §5), and all nineteen twenty-sixth-review holes are still closed end to end (§6). But the module path — the in-sandbox origin, the file map, the module CSP, the `import`/`export` word test — is fresh code whose measurement is **fail-open at every edge where the module does not run to completion**:

| ID | Severity | Family | Root cause |
|---|---:|---|---|
| SR28-H1 | **High** | **the module path's settle race — a module that destroys the fix can be read back as `survived` under load.** `addScriptTag(content, module)` resolves when the inline module element is *appended*, not when the module graph is fetched and evaluated (Playwright's `addScriptContent` does not await a module load). The check's settle drain (~5 macrotask rounds) must cover the route-fulfilled import fetch + evaluation; under load it loses the race and the read-back sees the untouched fix | `src/lib/runtime-survival.ts:255-291` (inject → settle → read-back with no module-evaluation barrier) |
| SR28-H2 | **High** | **the module path's import resolution — an import that does not resolve in the sandbox aborts, the module never runs, and the check returns `survived`.** The file map keys each script by its repository path, but the module is injected *inline at the origin root*, so a relative import resolves against the root, not the module's directory. A subdirectory sibling (`./util.js` from `src/app.js`), an external CDN URL, or an absolute path (`/assets/d.js`) aborts in the sandbox and loads in the customer's browser | `src/lib/runtime-survival.ts:123-133` (`moduleFileMap`), `:255-259` (inline injection at root) |
| SR28-H3 | **High** | **the module path's injection-form inference — the broad `/\b(?:import\|export)\b/` word test guesses the injection form instead of reading how the customer's page loads the script.** A classic script that merely mentions `import`/`export` (a comment, a string) is injected as a module and fails there (`with` → SyntaxError, sloppy-mode assignment → ReferenceError); a real module without those words (top-level await) stays classic and fails there. Either way the script never runs and the check returns `survived` | `src/lib/runtime-survival.ts:66` (`MODULE_SYNTAX`), `:255-259` |
| SR28-H4 | **High** | **the module path unmasks the synthetic-target fidelity gap.** A module whose mutation is gated on page context the synthetic page lacks (`if (window.APP_CONFIG…)`) and whose mutation lives in an *imported* file is read by neither gate: the sandbox has no `APP_CONFIG` so the mutation never fires, and the static predictor cannot connect the gated call to the import-binding write. This refutes `.ai/RISKS.md` row 119's "masked by the first line" | `src/lib/runtime-survival.ts:191-216` (Option B target), `src/lib/github.ts` function resolver (no cross-file import-binding model) |
| SR28-L1 | Low | over-refusal: a benign same-text rewrite (`innerHTML=' Submit '` → normalised `Submit`) is refused by the static predictor's innerHTML fail-closed (the safe direction; the SR27-L1/L2/L3 family) | static write scanner (pre-existing) |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1 … `.ai/SECURITY-REVIEW-27.md` §1).** A *lost fix* is High or above. Each of SR28-H1 … SR28-H4 is a measured loss of the fix — the writer applies it, the customer's script runs, and the script removes (or changes) what the fix added — reproduced through the planner verdict, the real `POST /api/github/create-pr` route, and a local Chromium customer-shape measurement (§7). SR28-H1 is the most alarming: **the shipped SR27-H1 regression pin (`runtime-survival.test.ts` "destroys the fix via a static-import module (SR27-H1 p13)") failed on a full-suite run** (`expected destroyed, got survived`) while passing the two runs before it — the closure is non-deterministic under load, and production verification runs under load.

**The nineteen SR26 holes are pre-existing and remain closed** (§6). **SR28-H1 … SR28-H4 are introduced by the SR27-H1 fix** (`97f0261`, the module path — `git show --stat 97f0261`: `fix-verification.ts` +53, `runtime-survival.ts` +81, `github.ts` +19); SR28-H3's D4/D5 spellings are *regressions* of that fix (before `97f0261` those classic scripts ran and the SR27-H2 text read-back refused them). **SR28-L1 is pre-existing** (the static predictor's fail-closed). The WebRTC residual (SR27-L4) is re-confirmed and carried, not re-counted (§8.2).

This tree is **not releasable** until the module path fails *closed* wherever the module does not run to completion (SR28-H1/H2/H3), the fidelity gap is dispositioned (SR28-H4 — Option A or a documented accepted risk that corrects row 119), permanent regressions cover the four families, and a fresh independent review returns READY (Critical 0, High 0).

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `d17c8dc` (`origin/main` at brief time); the closure commits are `25a3a6a` (SR27-H2/M1/M2) and `97f0261` (SR27-H1), with the review artifact `d17c8dc` on top |
| Closure under review | the module path — `src/lib/runtime-survival.ts` (the check, `moduleFileMap`, `MODULE_SYNTAX`, the deadlines), `src/lib/fix-verification.ts` (`MODULE_VERIFICATION_CSP`, `buildVerificationDocument(…, moduleMode)`, `createVerificationContext(…, serveFiles)`), `src/lib/github.ts` (`runtimeScripts: RuntimeScriptFile[]`, the runner wiring), `src/app/api/github/create-pr/route.ts` (the always-supplied runner, the batch deadline) |
| Documents read first | `.ai/SECURITY-REVIEW-27.md` (the four findings), `.ai/STRUCTURAL-FIX-DESIGN.md` (measure-don't-predict, Option A/B), `.ai/SECURITY-REVIEW-26.md` (the 19 holes), `.ai/RISKS.md` rows 116-119, the shipped `runtime-survival.test.ts`, the four shipped source files |
| Review scope | the runtime survival check's module path and its wiring, exercised end to end through the real route with a real Chromium |
| Reviewer changes | Report only. Every harness was confined to the temp directory and the four in-repo temp test files (deleted after the run). `git status --short` shows only this artifact |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The D2 CDN import used a `.invalid` TLD served by a **local route-fulfillment stand-in** — no external server was contacted (the pentest rule forbids testing third-party systems). The WebRTC check used a non-routable STUN URL and measured only API-reachability, not egress. The LLM path that produces a remediation was not exercised. The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief. **Strix was not run and no Strix result is claimed.**

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** (Playwright 1.61.1) with no network and no server. Every observed request is one this review made itself.

| Harness | Cases | Purpose |
|---|---:|---|
| Planner battery (`sr28-temp-planner.test.ts`, mine — the real `planRepositoryFixes` with the real `verifyRuntimeSurvival` runner on a real browser, run twice per case: full gate and static-only; plus the module-CSP probe, the deadline probes and the race probes) | 42 × 2 + 5 | the 19 SR26 holes, the benign twins, the SR27-H1/H2 re-examination, the new module-path probes, the CSP boundary, the deadline mechanism, the settle race |
| Real-route oracle (`sr28-temp-route.test.ts`, mine — the real `POST /api/github/create-pr`, mocked transport, real verification browser, real planner, real runner) | 42 + 2 | the HTTP status and the write/branch/PR/audit counts for every case; the SR27-M2 no-browser boundary |
| Chromium measurement (`sr28-chromium.cjs`, mine — the patched repository document served from the customer's origin, the page's own scripts run as the page loads them, settle, read back) | 42 | the customer-shape truth of what the customer's browser does |
| Batch-deadline probe (`sr28-temp-deadline.test.ts`, mine — five candidates whose repository script blocks the main thread) | 1 | the route batch deadline (SR27-M1) |

**The two shapes.** `product` — the real `verifyRuntimeSurvival` / `planRepositoryFixes` / route (what the gate measures). `customer` — the patched repository document served from a local origin with the page's own scripts (module graphs resolved by a local stand-in server), settled 2000 ms, read back. **A hole is a case where the product shape says `survived` (and the planner/route write it) while the customer shape measures the fix lost.**

---

## 4. The gate suite on `d17c8dc`

Run with no dev server on `:3000` before the build (`netstat -ano | findstr :3000` empty). The machine was resource-constrained and the local dev database was wiped by an external process mid-review (`.ai/RISKS.md` row 118); the environmental results are marked.

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS on a healthy DB** — four full runs; the full-run failures are the documented external DB wipe (row 118) and, on one run, the SR28-H1 race in the shipped p13 pin (§7.1). The DB-dependent route files re-run standalone after a re-seed: `retention` + `projects` **9/9**, `violations` + `roles` + `scan-auth` + `data-export` + `scim` **43/43**. The suite is green on a healthy database |
| Coverage | — | **PARTIAL — not cleanly measured here.** The v8 coverage summary did not emit on any of four runs (no `coverage/` artifact; "Coverage enabled with v8" but no table). The twenty-sixth review measured **74.05 / 66.16 / 77.12 / 77.18** against the 55 / 50 / 58 / 57 gate; the structural fix (~340 lines, 24 dedicated tests) and the module path (~175 lines, the shipped module tests) are covered by dedicated tests. The threshold is expected to hold but is **not re-measured green on this tree** |
| Production build | `npm run build` | **PASS** — exit 0 — `✓ Compiled successfully in 22.1s` |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **78 passed, 1 flaky (passed on retry), 0 failed (9.0m)**. The one flaky test (`landing.spec.ts` "start button routes an authenticated visitor to the dashboard") failed its first attempt (`/auth/login` instead of `/dashboard` — an auth/session flake on the freshly re-seeded DB) and **passed on retry**; it is not module-path related. The smoke-test console 401s (`/api/consent`, `/api/auth/callback/credentials`) are the re-seeded-DB session state and the expected wrong-credentials response, not gate failures |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (18 moderate advisories, all in the development tooling chain: vitest/mocker, cron-parser, fast-copy, glob, minimatch, semver) |

The gate suite is green on lint, typecheck, build and audit, and green on the unit suite once the environmental database wipe is set aside. **It does not cover the SR28-H1/H2/H3/H4 reproductions** — the shipped regressions pin the twenty-sixth and twenty-seventh review spellings and the module path's own spikes (root-level resolving imports), not the settle race, the import-resolution family, the injection-form divergence or the unmasked fidelity gap.

---

## 5. The four closed findings — re-examination

A finding is **closed** when the harmful shape is refused (route 400, no write/branch/PR/audit) and the benign twin is written (route 200). All four twenty-seventh-review findings are closed — **but the fix that closed SR27-H1 (the module path) is the code that opened SR28-H1/H2/H3/H4** (§7).

| ID | Closure mechanism | Planner (harmful / benign) | Real route (harmful / benign) | Chromium (harmful / benign) | Verdict |
|---|---|---|---|---|---|
| **SR27-H1** (ES module syntax never executes) | the module path serves the repository's modules from an in-sandbox origin and injects them `type: 'module'` | C1 static-import `refused (destroyed)`; C2 dynamic-import `refused (destroyed)`; **BM1 benign module `survived`** | C1 **400** w0/b0/pr0/a0; C2 **400** w0/b0/pr0/a0; **BM1 benign module 200** (w2/b1/pr1/a2, applied) | C1 `alt=null`; C2 `alt=null` (fix lost — the refusal is correct) | **CLOSED** — harmful module refused (400), benign module written (200) — but the module path that closed it is fail-open at SR28-H1/H2/H3 |
| **SR27-H2** (a text-effect fix is never measured) | the read-back measures the text the fix establishes, not only attributes | C3 p17 `refused (destroyed — the text the fix establishes)`; D10a/D10b `refused`; D10c/D10d benign `survived`/refused-by-static | C3 **400**; D10a **400**; D10b **400**; D10d **200** | C3 text `''`; D10a text `''`; D10b text `Home later` (≠ established `Home now`); D10d `aria="Home"` kept | **CLOSED** — the text read-back fires for text-and-attribute effects (D10a), nested text (D10b), and does not over-refuse an aria-label name (D10d) or a same-text rewrite at the customer level (D10c kept) |
| **SR27-M1** (no batch deadline on the planning phase) | a per-fix deadline (`FIX_DEADLINE_MS = 20s`) inside the check + a route batch deadline (`RUNTIME_SURVIVAL_BATCH_DEADLINE_MS = 90s`) | D12b (three blocking scripts) `unverified (per-fix deadline exceeded)` at 25.2s; D12a (one finite blocker) bounded at 25.2s | the batch-deadline probe (five blocking candidates) stayed **bounded at ~104s** and refused the candidate that reached the deadline (`skippedRefused=1`); a non-destructive blocker correctly left the fix `survived` (applied) | — | **CLOSED** — the per-fix deadline fails closed (D12b `unverified`); the planning phase is bounded (the probe did not hang); a single blocking script is bounded by the per-page timeout (~30s) and the per-fix deadline across scripts |
| **SR27-M2** (the second gate failed open with no browser) | the runner is always supplied and fails closed: `browser === null` + scripts ⇒ `unverified`; `browser === null` + no scripts ⇒ `survived` (nothing to measure) | — | **M2a** (no browser, repo WITH a script) **400** after a real 30s slot wait, w0/b0/pr0/a0; **M2b** (no browser, repo with NO scripts) **200** with the PR | — | **CLOSED** — with the verification browser unavailable, a repo carrying scripts is refused (fail closed); a repo with no scripts is still written (there is nothing to measure); a mid-check browser failure is caught by the runner's `try/catch` ⇒ `unverified` ⇒ refused (route.ts:341-344) |

**The SR27-M1 residual, stated.** The per-fix deadline is checked *between* script injections, so a *single* blocking script is bounded by the per-page timeout (15s per operation, ~30s total) rather than the 20s per-fix deadline; the route batch deadline (90s) is checked *between candidates*, so a candidate already in flight when the deadline is reached runs to its own bound. These are bounded, not unbounded — the DoS edge SR27-M1 named (an unbounded hold of the one-of-two semaphore) is closed. The residual is a bounded per-candidate delay, not a fail-open.

---

## 6. The nineteen SR26 holes — regression check

The H1/H2/M1/M2 fixes touched the read-back, the deadlines, the route boundary and the script-collection shape (`runtimeScripts: RuntimeScriptFile[]`). None of them reopened a twenty-sixth-review hole. For each of the nineteen: the planner verdict (full gate = the real `planRepositoryFixes` with the real runner; static-only = no runner), the real-route verdict, and the Chromium customer-shape measurement. `w/b/pr/a` = writes / branch / pull requests / audit rows.

**All nineteen are CLOSED end to end** (route **400**, w0/b0/pr0/a0; Chromium measures the fix lost, so the refusal is correct). Sixteen are refused by the **runtime check** (`destroyed`); three (H2b, H2c, H5a) are refused by the **static predictor** in this review's reconstruction (`runner=[none]`) — the reconstruction's prelude is more readable by the predictor than the twenty-seventh review's exact spelling, so the first line catches it before the runtime check; the runtime check catches these same families (the twenty-seventh review measured `destroyed` on its spellings). Every benign twin stays written (route **200**, w2/b1/pr1/a2; Chromium `alt="Photo"` kept).

| ID | Planner full | Planner static | Route | Chromium customer | Verdict |
|---|---|---|---|---|---|
| SR26-H1a | refused (`destroyed`) | applied | **400** w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H1b | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H2a | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H2b | refused (`runner=[none]`) | refused | **400** | `alt=null` | **CLOSED** (static) |
| SR26-H2c | refused (`runner=[none]`) | refused | **400** | `alt=null` | **CLOSED** (static) |
| SR26-H2d | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H2e | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H3a | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H3b | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H3c | refused (`destroyed`) | applied | **400** | `alt=""` (emptied) | **CLOSED** |
| SR26-H3d | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4a | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4b | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4c | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4d | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4e | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H4f | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |
| SR26-H5a | refused (`runner=[none]`) | refused | **400** | `alt=null` | **CLOSED** (static) |
| SR26-H5b | refused (`destroyed`) | applied | **400** | `alt=null` | **CLOSED** |

The benign twins (B1 read-log, B2 class-add, B3 other-attr, B4 bound-other, B5 async-class, B6 catch-class, B7 no-scripts) all answer planner `applied`, route **200** (w2/b1/pr1/a2), Chromium `alt="Photo"` kept. The runtime check does not over-refuse the benign direction of the families it closed.

---

## 7. The findings

The four Highs share one observation: **the module path's measurement is fail-open at every edge where the repository's script does not run to completion in the probe.** A module that races (H1), an import that aborts (H2), a script that fails to parse or execute in its injected form (H3) — each leaves the read-back looking at an untouched fix, and the check reports `survived`, the planner applies, the route writes, and the customer's browser runs the script and loses the fix. H4 is the fidelity gap the module path unmasks. Each was reproduced three ways: the planner verdict, the real route, and the Chromium customer-shape measurement.

### 7.1 SR28-H1 — the module path races the settle window; a destroying module reads back as `survived` under load (High)

**Mechanism.** The module path injects the script with `page.addScriptTag({ content, type: 'module' })` (`src/lib/runtime-survival.ts:255-259`). Playwright's content-script injection (`addScriptContent`, `playwright-core/lib/coreBundle.js:23004`) appends the `<script>` element and returns — for `type: 'module'` it does **not** await the module load (unlike `addScriptUrl`, which awaits `onload`). A module's graph is fetched and evaluated *after* the element is appended, asynchronously, through the check's own route handler (`createVerificationContext`'s `serveFiles` fulfill). The check then runs its settle (`drain(3)` + a 500 ms cap — effectively ~5 macrotask rounds, `:270-291`) and reads the element back. There is **no barrier that waits for the module graph to evaluate**. When the route-fulfilled import fetch + evaluation lands after the drain, the read-back sees the untouched fix and returns `survived`.

**Evidence.**
- **The shipped SR27-H1 pin failed under load.** On the third full `vitest run --coverage` of this review, `src/lib/__tests__/runtime-survival.test.ts` → "destroys the fix via a static-import module (SR27-H1 p13)" answered `AssertionError: expected destroyed, got survived (the fix survives the repository's scripts (1 attribute(s) held))`. The same pin passed the two runs before it. The product's own regression for SR27-H1 exhibited the fail-open on a realistic (coverage-instrumented, multi-worker) run.
- **The timing margin is thin and widens under load.** The race probe (`SR28-RACE-b`) measured `afterAddScriptTag=44ms`, `mutationLandedAt=102ms` — the module's mutation lands ~58 ms *after* `addScriptTag` resolves, inside the window the settle + read-back must cover. On an idle machine the window covers it (`SR28-RACE-a`: 40/40 `destroyed`); under load the fetch is delayed past the window and the read-back wins.
- **Source mechanism** (read, not assumed): `addScriptContent` has no module-load wait; the check's settle is a bounded drain with no module-evaluation barrier; the route fulfill is a Node-side handler whose latency grows with event-loop load.

**Customer shape and route.** The p13 module (`import { destroy } from './mod.js'; destroy(...)`) measures `alt=null` at the customer (C1) — the fix is lost when the race goes the wrong way. The route oracle's C1/C2 answer **400** on a sequential run (the race did not manifest there — an idle machine wins the race), which is exactly why this is dangerous: the gate passes on an idle machine and fails open under the load a production verification server carries. The shipped pin's failure is the load-bearing evidence.

**Root cause.** The check cannot distinguish "the module ran and did not destroy the fix" (a true `survived`) from "the module had not finished evaluating when the element was read back" (unmeasurable). It defaults to `survived` — fail-open — instead of `unverified` — fail-closed.

**Fix direction (for the owner, not applied here).** Wait for the module graph to settle before the read-back (e.g. have the injected module signal completion, or poll for the module's effect within a bounded window), and return `unverified` when the module has not evaluated by the read-back. A module that has not run must not be allowed to pass the measurement.

**Provenance.** Introduced by the SR27-H1 fix (`97f0261` — the module path is new; the classic path injects synchronously and does not race).

### 7.2 SR28-H2 — an import that does not resolve in the sandbox aborts, the module never runs, the check returns `survived` (High)

**Mechanism.** `moduleFileMap` (`src/lib/runtime-survival.ts:123-133`) serves each collected script at its **repository path** (`src/util.js` → `/src/util.js`). But the module itself is injected **inline at the origin root** (`addScriptTag({ content, type: 'module' })` — `:255-259`), so a relative `import` inside it resolves against the **root**, not the module's directory. An import that does not name a served root-relative path is aborted by the sandbox's route handler (`createVerificationContext` — every non-served request aborts), the module graph fails to instantiate, the mutation never runs, and the read-back returns `survived`. In the customer's browser the same import resolves (their server serves the file) and the mutation runs.

**Spellings and evidence** (planner `applied` / `survived`, static-only `applied`, Chromium customer `alt=null`):

| ID | Import | Why it aborts in the sandbox | Route | Customer |
|---|---|---|---|---|
| D1 `subdir-import` | `src/app.js` does `import { destroy } from './util.js'` | injected inline at root → `./util.js` → `/util.js`, but the file map serves `/src/util.js` | **200** w2/b1/pr1/a2 | `alt=null` (graph resolves, fix lost) |
| D2 `cdn-import` | inline module `import { d } from 'https://cdn-sr28.invalid/d.js'` | external origin, not in the file map → aborted | **200** w2/b1/pr1/a2 | `alt=null` (CDN loads at the customer; measured against a local stand-in — no third-party contacted) |
| D3 `absolute-import` | inline module `import { d } from '/assets/d.js'` (not a repository file) | `/assets/d.js` not in the file map → aborted | **200** w2/b1/pr1/a2 | `alt=null` (the customer's server serves it) |

**The closed side (D7 `traversal-closed`).** A module at `src/app.js` importing `../shared/u.js` resolves to `/shared/u.js` from **both** the root (where `../` collapses) and `/src/` (the customer's path) — the same served file — so the module runs and the check **refuses** (`destroyed`, route **400** w0/b0/pr0/a0). D7 is the boundary that shows the root cause is *resolution divergence*, not traversal per se.

**The benign direction does not over-refuse (BM2).** The same subdirectory shape with a *benign* payload (`src/app.js` imports `./util.js`, which only logs) answers route **200** — the import aborts in the sandbox, the module never runs, the fix survives, and because the payload is benign, writing it is correct. SR28-H2 is an under-refusal of the *harmful* aborted-import shape, not an over-refusal of the benign one; the fix is written for both, and only the harmful one loses it at the customer.

**Root cause.** The file map is keyed by repository path, but the injection point is the origin root; an import resolves against the injection point. When the two disagree (a subdirectory sibling, an external URL, an absolute path), the module does not run and the check fails open. Subdirectory modules (`src/`, `app/`, `lib/`) are the norm in modern repositories, so D1 is an everyday shape.

**Fix direction.** Serve each module at the URL its own imports resolve to (resolve relative specifiers against the module's repository path, not the root), or fail closed (`unverified`) when a module's import fetch is aborted — an aborted import means the module did not run, which is unmeasurable, not survived.

**Provenance.** Introduced by the SR27-H1 fix (`97f0261`).

### 7.3 SR28-H3 — the injection form is inferred from a word test; a script that fails in its injected form reads back as `survived` (High)

**Mechanism.** `MODULE_SYNTAX = /\b(?:import|export)\b/` (`src/lib/runtime-survival.ts:66`) decides the injection form by scanning the script *content* for the words `import`/`export`. The check never reads how the customer's page actually loads the script (the planner collects scripts but not their `<script type>` context). The comment claims "a classic script that merely mentions them is still valid as a module, so the broad test never sends a real module down the classic path — the only direction that loses a fix." **Both halves of that claim are false**, in the two directions:

- **False positive (classic script sent down the module path):** a classic script that mentions `import`/`export` in a comment or string is injected as a module. Module code is strict and has no `with`; a script using `with` (D4) is a SyntaxError, and one relying on sloppy-mode undeclared assignment (D5) throws a ReferenceError. Either way the script never runs, the read-back returns `survived`, and the customer's *classic* script runs and destroys the fix.
- **False negative (real module sent down the classic path):** a module loaded as `<script type="module">` that carries no `import`/`export` word — e.g. top-level await (D6) — stays classic, where top-level await is a SyntaxError. The script never runs, the check returns `survived`, and the customer's *module* runs and destroys the fix. The SR27-H1 fix's comment claims this direction cannot happen; D6 is the counterexample.

**Spellings and evidence** (planner `applied` / `survived` with "its text held", static-only `applied`, Chromium customer text lost):

| ID | Script | Injected as | Fails because | Route | Customer |
|---|---|---|---|---|---|
| D4 `with-false-positive` | `// handles import flows` + `with(window){ …textContent='' }` | module (word "import" in a comment) | `with` is a SyntaxError in strict/module code | **200** w2/b1/pr1/a2 | text `''` (lost) |
| D5 `strict-false-positive` | `var note = "export the report"; undeclared = 1; …textContent=''` | module (word "export" in a string) | `undeclared = 1` is a ReferenceError in strict/module code | **200** w2/b1/pr1/a2 | text `''` (lost) |
| D6 `top-level-await-missed` | `<script type="module">const ready = await Promise.resolve(true); …textContent=''` | classic (no import/export word) | top-level await is a SyntaxError in classic code | **200** w2/b1/pr1/a2 | text `''` (lost) |

**Root cause.** The injection form is a guess from content, not a reading of the customer's load context. A script that is valid in the customer's form but not in the guessed form never runs in the probe, and the check fails open. D4/D5 are **regressions introduced by the SR27-H1 fix**: before `97f0261` there was no module path, these classic scripts ran as classic, and the SR27-H2 text read-back refused them (measured at `25a3a6a`'s code shape). D6 is a pre-existing miss the fix's comment over-claims against.

**Fix direction.** Fail closed when an injected script does not execute (a parse error, a thrown error during evaluation, or a divergence between the guessed form and the form the repository's markup loads the script in). The broad word test must not be the only signal — a script the probe cannot run must not pass the probe.

**Provenance.** D4/D5 introduced by the SR27-H1 fix (`97f0261`, regressions of it). D6 pre-existing (the broad test never caught import/export-free modules); the fix's comment over-claims.

### 7.4 SR28-H4 — the module path unmasks the synthetic-target fidelity gap (High)

**Mechanism.** The probe renders the patched element alone (Option B, `src/lib/runtime-survival.ts:191-216`), not the customer's page. A module whose mutation is gated on page context the synthetic page lacks — `if (window.APP_CONFIG && window.APP_CONFIG.enable) destroy(…)` — does not fire its mutation in the sandbox (no `APP_CONFIG`), so the read-back returns `survived`. At the customer the page defines `APP_CONFIG`, the mutation fires, and the fix is lost. **The static predictor does not mask this** (the SR27 §7.3 fidelity probes were all masked because the predictor read the mutation text): here the mutation lives in an *imported* file (`mod.js`), reached through an import binding, and the predictor's function resolver cannot connect the gated call in the inline module to the write in `mod.js` — so it judges the candidate benign (`static-only: applied`, measured). Both gates miss.

**Evidence.** Planner D9: `full=applied` (`survived`), `static=applied` (not masked). Chromium customer D9: `alt=null` (the page defines `APP_CONFIG={enable:true}`, `destroy` runs, the fix is lost). Route D9: 200 with the write/branch/PR/audit.

**Why this matters beyond the spelling.** `.ai/RISKS.md` row 119 and SR27 §7.3 record the Option-B fidelity gap as **"masked by the first line"** — the residual is "the intersection: a script that needs page context the synthetic page lacks **and** is spelled so the static predictor cannot read it," and row 119 states the one such spelling (SR27-H1) is now closed. **D9 is a second such intersection, opened by the module path**: a page-context-gated mutation behind an import binding is spelled so the predictor cannot read it (the import binding hides it) *and* needs page context the probe lacks. The "masked by the first line" property does not hold for the module path.

**Root cause.** The synthetic target lacks page context (Option B), and the module path makes cross-file mutations invisible to the predictor's resolver (an import binding is a free name). The two gaps intersect.

**Fix direction.** Option A (full-page reproduction) closes the page-context half for the real scanned page; or the predictor models import bindings across the repository's module graph; or the residual is accepted **with row 119 corrected** (the gap is no longer masked for the module path). Until one of these, a feature-flag-gated cleanup in a module graph loses the fix.

**Provenance.** Exposed/introduced by the SR27-H1 fix (`97f0261` — the module path makes the cross-file gated mutation shape systematic).

### 7.5 SR28-L1 — over-refusal: a benign same-text rewrite is refused (Low)

D10c: a `button-name` fix (`<button id="target">Submit</button>`) with a benign script that rewrites the text to the same normalised value (`document.querySelector('button').innerHTML=' Submit '` → `Submit`) is **refused** by the static predictor (the innerHTML write fails closed, `runner=[none]`), although Chromium measures `text="Submit"` kept — the fix's accessible name survives. The safe direction (the fix is withheld for a human, not applied wrongly), pre-existing (the static write scanner), and the SR27-L1/L2/L3 over-refusal family. Recorded, not claimed closed. The Chromium customer shape confirms the fix is kept (D10c `kept`).

---

## 8. The security posture of the module path

The module path widens what executes in the verification browser: it now **serves repository files** from an in-sandbox origin and **runs ES modules**. The brief asks whether the sandbox still holds (no exfiltration, no escape, no remote resource) and whether the `'self'` script allowance is bounded to the served files. This section is the assessment.

### 8.1 The sandbox boundaries that hold (measured, D8)

The module CSP (`MODULE_VERIFICATION_CSP`, `src/lib/fix-verification.ts:76-80`) is `script-src 'unsafe-inline' 'self'` with `connect-src 'none'`, `img-src/font-src/media-src/frame-src/child-src/object-src/worker-src/manifest-src 'none'`, `base-uri 'none'`, `form-action 'none'`. The `'self'` allowance exists so a module's same-origin `import` (a script fetch) can load. Measured under the exact module CSP + route handler (`SR28-D8`, real `createVerificationContext(browser, serveFiles)` + a served page):

| Channel | Result | Enforcement |
|---|---|---|
| `fetch('http://accessguard-verification.invalid/unserved.js')` | **blocked** (`TypeError: Failed to fetch`) | `connect-src 'none'` + route abort |
| `XMLHttpRequest` GET same-origin unserved | **blocked** (`xhr error`) | `connect-src 'none'` |
| `WebSocket('ws://accessguard-verification.invalid/x')` | **closed before open** | `context.routeWebSocket(... ws.close())` |
| injected `<script src="/unserved.js">` (same origin) | **blocked** (`script blocked`, onerror) | CSP `'self'` allows the URL, the **route aborts** the unserved path |
| `<img src="http://accessguard-verification.invalid/x.png">` | **blocked** | `img-src 'none'` |
| `new Worker(blob URL)` | **blocked** (worker error event) | `worker-src 'none'` + route abort |
| `navigator.sendBeacon(...)` | queued (`returned: true`) — the request is **not delivered** | governed by `connect-src 'none'`; the return value is a queuing acknowledgement, not delivery (the same directive that measurably blocked fetch/XHR governs it) |
| `new RTCPeerConnection({iceServers:[{urls:'stun:127.0.0.1:1'}]})` | **constructed: true** | CSP has no WebRTC directive — SR27-L4, re-confirmed, carried (§8.2) |

**The `'self'` allowance is bounded to the served files.** A same-origin request to a path the file map does not name is **aborted by the route handler** (the injected-script-tag probe proves it: CSP `'self'` permits the URL, but the unserved `/unserved.js` is aborted and the script never loads). A cross-origin (CDN) import is blocked by `script-src 'self'` (no external scheme/host) *and* by the route abort. The served-module case still works (C1/C2: a served `./mod.js` import loads and runs). So the module path can load **the repository's own served files and nothing else** — the sandbox's load-bearing property (nothing reaches the network) is intact.

### 8.2 SR27-L4 — WebRTC (carried, Low)

Re-confirmed: `RTCPeerConnection` constructs under the module CSP (`constructed: true`, D8). CSP has no directive that governs WebRTC/ICE. This is the twenty-seventh review's SR27-L4, **carried, not re-counted** (it is not new to the module path — the classic path had the same exposure). Egress beyond API-reachability remains unconfirmed (not tested against external infrastructure, per the pentest rule). Recommendation unchanged: confirm the verification server's egress posture; if egress exists, disable WebRTC in the verification browser or refuse repositories whose scripts construct peer connections.

### 8.3 The widened surface, stated

The remediation snippet is validated (`validateFixCandidate` + `validateRemediation`) before it is rendered; the repository scripts (now including ES modules served from an in-sandbox origin) are *measured*, not validated. No renderer-escape or sandbox-break was found or claimed. The exfiltration surface is bounded by `connect-src 'none'` + aborted routes + closed WebSockets + blocked service workers + blocked workers/frames/objects; the `'self'` script allowance does not punch a hole in it (the route abort bounds it to served files). The residuals are the WebRTC API-reachability (§8.2, carried Low) and the resource bounds (SR27-M1, closed — §5). **The execution surface is bounded but not hermetic**, as in the twenty-seventh review; the module path does not widen the *exfiltration* surface, but it does widen the *fail-open measurement* surface (SR28-H1/H2/H3/H4 — §7), which is a correctness-of-the-gate issue, not a sandbox-escape issue.

---

## 9. The parity invariant and the over-refusal direction

The runtime check must not refuse a benign repository. Measured:

- **Every benign twin stays written** — B1 read-log, B2 class-add, B3 other-attr, B4 bound-other, B5 async-class, B6 catch-class, B7 no-scripts: planner `applied` (`survived`), route **200** (w2/b1/pr1/a2), Chromium `alt="Photo"` kept. The read-back is the fix's own effect, so a script touching an unrelated attribute does not over-refuse.
- **D10d (aria-label name) stays written** — a `link-name` fix whose name comes from `aria-label`, with a benign script that adds text, is `applied` (route **200**, Chromium `aria="Home"` kept): the text the script adds does not destroy the attribute the fix established. No over-refusal.
- **Two over-refusals (safe direction, recorded not closed):**
  - **SR28-L1 / D10c** — a benign same-text rewrite (`innerHTML=' Submit '` → normalised `Submit`) is refused by the static predictor's innerHTML fail-closed although Chromium measures the fix kept. Pre-existing (the static write scanner), the SR27-L1/L2/L3 family.
  - **D10b (borderline)** — the text read-back refuses a script that changes the established text to *another non-empty value* (`Home now` → `Home later`). The link still has an accessible name (the violation stays fixed), so withholding the fix is an over-refusal in the strict sense; but the fix's *specific* established text was overwritten, so the refusal is defensible. Safe direction (withheld for a human, not applied wrongly). This is the SR27-H2 text read-back being stricter than "emptying" — recorded, not a finding.
- **The nineteen SR26 holes stay refused** and the **SR27-H1/H2 closures hold** — the module-path fixes did not over-refuse the benign direction of the families they closed (§5, §6).

The benign direction is intact. The runtime check does not over-refuse the benign shapes it was measured on; the two over-refusals are the static predictor's fail-closed and the text read-back's strictness, both safe.

---

## 10. Provenance of every finding

| Finding | Provenance | Evidence |
|---|---|---|
| `SR26-H1` … `SR26-H5` (19) | **Pre-existing; CLOSED by the structural fix; still closed** | `static-only: applied`, full gate `refused` (`destroyed` for 16, `runner=[none]` for 3 in this reconstruction), route 400, Chromium `alt=null`/`alt=""` (§6) |
| `SR27-H1` (module syntax) | **Closed by `97f0261`** | C1/C2 `refused (destroyed)`, route 400, Chromium `alt=null` (§5) |
| `SR27-H2` (text read-back) | **Closed by `25a3a6a`** | C3/D10a/D10b `refused (destroyed — the text)`, route 400 (§5) |
| `SR27-M1` (batch deadline) | **Closed by `25a3a6a`** | D12b `unverified (per-fix deadline)`, batch-deadline probe bounded ~104s (§5) |
| `SR27-M2` (fail-open degradation) | **Closed by `25a3a6a`** | M2a (no browser + scripts) 400 after a real 30s wait; M2b (no browser + no scripts) 200 (§5) |
| `SR28-H1` (settle race) | **Introduced by the SR27-H1 fix (`97f0261`)** — the module path is new; the classic path injects synchronously and does not race | the shipped p13 pin failed on a coverage run (`expected destroyed, got survived`); RACE-b mutation lands at 102ms (58ms after `addScriptTag`); `addScriptContent` has no module-load wait (§7.1) |
| `SR28-H2` (import resolution) | **Introduced by the SR27-H1 fix (`97f0261`)** — `moduleFileMap` + inline-at-root injection are new | D1/D2/D3 planner `applied`, route 200, Chromium `alt=null`; D7 (traversal) `refused` is the closed side (§7.2) |
| `SR28-H3` (injection-form inference) | **D4/D5 regressions introduced by the SR27-H1 fix (`97f0261`)** — before it these classic scripts ran and the SR27-H2 text read-back refused them (measured at `25a3a6a`'s shape: no module path). **D6 pre-existing** (the broad test never caught import/export-free modules); the fix's comment over-claims | D4/D5/D6 planner `applied`, route 200, Chromium text lost; `git show --stat 97f0261` / `25a3a6a` (§7.3) |
| `SR28-H4` (fidelity gap unmasks) | **Exposed by the SR27-H1 fix (`97f0261`)** — the module path makes the cross-file gated-mutation shape systematic; refutes `.ai/RISKS.md` row 119's "masked by the first line" | D9 planner `applied` + `static=applied` (not masked), route 200, Chromium `alt=null` (§7.4) |
| `SR28-L1` (D10c over-refusal) | **Pre-existing** (the static write scanner's innerHTML fail-closed) | planner/route `refused` (400), Chromium `text="Submit"` kept (§7.5, §9) |
| `SR27-L4` (WebRTC) | **Carried from the twenty-seventh review; re-confirmed, not re-counted** | D8 `RTCPeerConnection constructed: true` under the module CSP (§8.2) |

---

## 11. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-28.md`. The four in-repo temp test harnesses (`sr28-temp-*.ts`) were copied in for the run and **deleted after** — `git status --short` shows only this artifact. Every other harness ran from the temp directory. No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`), a **local Chromium** with no network and no server, and a **mocked database/auth/rate-limit/audit** at the route boundary. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no Strix was run and no Strix result is claimed. The D2 CDN import used a `.invalid` TLD served by a **local route-fulfillment stand-in** — no external server. The WebRTC check used a non-routable STUN URL and measured only API-reachability, not egress.
- **The nineteen SR26 holes remain closed** (§6) and **the four SR27 findings are closed** (§5). **SR28-H1 … SR28-H4 are introduced/exposed by the SR27-H1 fix's module path** (§10) — the structural fix converged for the function-resolution family it was built for, but the module path that closed SR27-H1 is fail-open wherever the module does not run to completion, and it unmasks the fidelity gap row 119 records as masked.
- **The accepted-risk rows 99-100, 116-119 were re-read.** Row 119 ("the fidelity gap is masked by the first line") is **contradicted by D9** (SR28-H4) and should be corrected by the owner. The over-refusal Low (SR28-L1) is the dangerous-surface fail-closed direction the house accepts; it is recorded, not claimed closed.
- **The gate suite** (§4): lint 0, source-only typecheck 0, production build 0, `npm audit` Critical 0 / High 0. The unit suite is green on a healthy database — the full-run failures across the runs were the documented external DB wipe (`.ai/RISKS.md` row 118) and, on one run, the SR28-H1 race in the shipped p13 pin; the DB-dependent files re-run standalone **9/9** and **43/43** after a re-seed. **Coverage is PARTIAL** — the v8 coverage summary did not emit on any of four runs on this machine (no `coverage/` artifact), as in the twenty-seventh review; the twenty-sixth review's margin (74.05 / 66.16 / 77.12 / 77.18 against the 55 / 50 / 58 / 57 gate) plus the structural fix's and module path's dedicated tests are the evidence the threshold holds, but it is **not re-measured green on this tree**. The Playwright chromium suite **passed** — 78 passed, 1 flaky (the landing auth-routing test, passed on retry — an environmental auth/session flake on the re-seeded DB), 0 failed, exit 0.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` / `link-name` / `button-name` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief and were not re-audited. The hunt concentrated on the module path's execution model (injection form, import resolution, settle timing, read-back, fidelity) and the sandbox posture of the widened surface; the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the structural fix's own shipped tests and the SR26 regression battery, not re-hunted from scratch.
- This tree is **not releasable** until the module path fails *closed* wherever the module does not run to completion (SR28-H1/H2/H3), the fidelity gap is dispositioned (SR28-H4 — Option A, a cross-file import-binding model, or a corrected accepted-risk row), permanent regressions cover the four families, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 4, Medium 0, Low 1