# Security review 27 — the twenty-seventh independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-seventh independent security reviewer
**Reviewed tree:** `dd85d4c` (the structural-fix tree named in the brief). HEAD advanced to `9d979c7` during the review by a **state-only** commit (`vol: state — V23: record the structural fix decision and the current state`, touching only `.ai/DECISIONS.md`, `.ai/RISKS.md`, `.ai/STATE.md`); `src/`, `prisma/` and the gate surface are byte-identical between `dd85d4c` and `9d979c7` (`git show --stat 9d979c7` lists only the three `.ai/` files), so every measurement below is a measurement of `dd85d4c`.
**Date:** 2026-12-22
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-27.md`. Every harness ran in the scratch clone (`ag-probe-dataset`, synced to `dd85d4c`) and the temp directory; the repository tree carries none of them; `git status --short` shows only this artifact. The two in-repo test harnesses were copied into the clone for the run and deleted immediately after (verified: `PLANNER_HARNESS_DELETED`, `ROUTE_HARNESS_DELETED`). No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.

Finding IDs use the `SR27-` prefix to keep them distinct from the twenty-sixth review's findings (`SR26-H1` … `SR26-H5`, `SR26-L1` … `SR26-L5`).

---

## 1. Verdict

# NOT READY — Critical 0, High 2, Medium 2, Low 4

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**.

**The structural fix is real and it works for the family it was built for.** All **nineteen** twenty-sixth-review holes (`SR26-H1` … `SR26-H5`) are **closed**: for every one, the runtime survival check measures the repository script destroying the fix (`destroyed`), the planner refuses it, the real `POST /api/github/create-pr` route answers **HTTP 400** with **0 writes, 0 branch, 0 pull request, 0 audit rows**, and a local Chromium measurement on the post-fix page confirms the fix is lost at the customer (`after.alt = null`, or `alt=""` for the bound-`Object.assign` reach). Every benign twin stays written (route **200** with the write/branch/PR/audit; Chromium `alt="Photo"` kept). The static predictor alone writes all nineteen (`static-only: applied`) — the runtime check is the gate that closes them. **This is the first cycle in which a closure actually converged the function-resolution family** (factory, getter, subclass, bound method, comma alias, iteration, nested destructuring, `.call` held name): the script *runs* in the probe, so none of those spellings can hide.

**But the loop has not converged, and the closure stopped at the measured mechanism again — this is the fourth cycle's pattern, now in a new shape.** The runtime check is a *measurement with a fixed execution model*, and that model has three edges the twenty-sixth review's holes did not:

| ID | Severity | Family | Root cause | Spellings |
|---|---:|---|---|---:|
| SR27-H1 | **High** | **the script set — ES module syntax never executes in the probe.** The probe injects every collected script with `page.addScriptTag({ content })` — a **classic** script. `import` / `export` syntax is a parse error as a classic script, so the module's code never runs, the read-back sees the untouched fix, and the verdict is `survived`. The static predictor does not model ES modules either (an import binding resolves to a free name — the row-99 convention). Both gates miss; the product writes; the customer's browser runs the module graph and loses the fix | `src/lib/runtime-survival.ts:157-165` (classic `addScriptTag`, parse failures swallowed by the `try/catch`); `src/lib/github.ts` function resolver (no module model) | 2 |
| SR27-H2 | **High** | **the read-back contract — a fix whose effect is text is never measured.** `fixEffect` diffs **attributes only**. A `link-name` / `button-name` remediation whose effect is the element's **text** has an empty attribute effect, so the check returns `survived` ("the fix establishes no attribute difference to measure") whatever the scripts do. The static predictor does not read a `textContent` property write either. The product writes; the customer's script empties the text and the violation returns | `src/lib/runtime-survival.ts:64-73` (`fixEffect`), `:244-253` (empty-effect ⇒ survived); `src/lib/github.ts` write scanner (no property-write model) | 1 |
| SR27-M1 | **Medium** | **the widened execution surface has no batch deadline — a resource-exhaustion / DoS edge.** The planning phase now *runs the customer's own scripts*. Each script is bounded only by the per-page 15 s default timeout; `planRepositoryFixes` has **no batch deadline** (the snippet verification does — `VERIFICATION_BATCH_DEADLINE_MS = 60 s`). A repository whose scripts block (a busy-wait, a long synchronous loop) holds the one-of-two global verification semaphore slot for `scripts × candidates × ~15 s`. Two such requests deny the fix-verification feature to every other user | `src/lib/runtime-survival.ts:107` (`setDefaultTimeout(15_000)`), `src/lib/github.ts:7215-7982` (no deadline), `src/lib/fix-verification.ts:125` (the deadline the planning phase lacks) | — |
| SR27-M2 | **Medium** | **the second gate fails open at the route boundary.** When no verification browser can be taken (both slots busy ≥ 30 s) or the browser fails to launch, the route runs the planner **without the runner** — static prediction only — and the static predictor writes all nineteen `SR26` holes (measured). The structural fix's protection is therefore *conditional on browser availability*; under resource pressure it silently degrades to the known-leaky first line, with no error and no alert. This machine exhibited launch hangs and slot pressure during this very review | `src/app/api/github/create-pr/route.ts:293-309` (`browser ? runner : undefined`), `src/lib/fix-verification.ts:775-790` (`withVerificationBrowser` → `fn(null)`) | — |
| SR27-L1 | Low | over-refusal: a benign script that mutates **another** element through `insertAdjacentHTML` is refused (the dangerous-surface fail-closed, rows 99-100) — the fix on the target is untouched | static write scanner (pre-existing) | 1 |
| SR27-L2 | Low | over-refusal: a benign `image-alt` remediation that drops the element's `id` is refused | static / validation (pre-existing) | 1 |
| SR27-L3 | Low | over-refusal: a script that replaces the patched element with an identical one **without the id** is refused although the attribute survives on the new node (Chromium `alt="Photo"` kept) | static write scanner (pre-existing) | 1 |
| SR27-L4 | Low | the verification sandbox's CSP does not govern **WebRTC**: `new RTCPeerConnection(...)` constructs and `createDataChannel` succeeds under `default-src 'none'`. The design doc's "a repository script cannot exfiltrate, load a resource, or escape" does not account for ICE/STUN/TURN. Egress beyond API-reachability is **unconfirmed** (not tested against external infrastructure, per the pentest rule) | `src/lib/fix-verification.ts:60-64` (CSP), Chromium WebRTC (not CSP-governed) | — |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1 … `.ai/SECURITY-REVIEW-26.md` §1).** A *lost fix* is High or above. `SR27-H1` and `SR27-H2` are each a measured loss of the fix — the writer applies it, the customer's script runs, and the script removes (or empties) what the fix added — reproduced three ways (planner verdict, real route HTTP 200 with the write/branch/PR/audit, and a local Chromium measurement of the loss). They are not rated on a plausible reading: each has a working proof. `SR27-H1` is **more reachable** than several `SR26` spellings — ES modules (`<script type="module">`, static and dynamic `import`) are the default for modern customer repositories, so a module-spelled destroyer is an everyday shape, not a contrived one. `SR27-H2` sits on two shipped rules (`link-name`, `button-name`) whose remediations are text by nature.

**The nineteen `SR26` holes are pre-existing and are now closed by the structural fix** (§5). `SR27-H1` / `SR27-H2` are **pre-existing** (the static predictor wrote them before the structural fix — `static-only: applied` on both) **and are not closed by it** (§7.1, §7.2): the design doc itself predicted this residual class — "the reviewer would have to find a way to make a script run in the customer's browser but not in the sandbox" (`.ai/STRUCTURAL-FIX-DESIGN.md` §6.6). `SR27-M1`, `SR27-M2` and `SR27-L4` are **introduced by the structural fix** (the customer's scripts are now executed; before, every script was rejected before rendering). The four Lows are over-refusals — the safe direction — and are pre-existing.

**The gate suite is green on the parts of it that are not environmental** (§4): lint 0, source-only typecheck 0, production build 0, `npm audit` Critical 0 / High 0. The unit suite is green on a healthy database (1618 passed on the primary run; the database-dependent route suites pass 16/16 after a re-seed — the failures on later runs are the documented external DB wipe, `.ai/RISKS.md` row 118, plus memory pressure on this machine). The Playwright chromium suite's full-run failures are environmental (40-minute run, 30 s navigation timeouts under memory pressure); the four failed spec files re-run standalone **41/41 passed**. The v8 coverage summary did not emit on any of three full runs on this flaky machine (§4) — recorded as PARTIAL, with the twenty-sixth review's margin (74.05 / 66.16 / 77.12 / 77.18 against the 55 / 50 / 58 / 57 gate on the pre-fix tree) and the 24 new dedicated tests as the evidence that the threshold holds.

This tree is **not releasable** until the two High reproductions are blocked in the unsafe direction, permanent regressions cover the module-syntax and text-effect families, and a fresh independent review returns READY (Critical 0, High 0).

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `dd85d4c` (`origin/main` at brief time); HEAD `9d979c7` is a state-only commit on top, `src/` identical |
| Closure under review | the structural fix — `src/lib/runtime-survival.ts` (core), `src/lib/github.ts` (`planRepositoryFixes` runner wiring + `runtimeScripts`), `src/app/api/github/create-pr/route.ts` (one verification browser for the planning phase), `src/lib/fix-verification.ts` (`withVerificationBrowser`) |
| Documents read first | `.ai/SECURITY-REVIEW-26.md` (the 19 holes), `.ai/STRUCTURAL-FIX-DESIGN.md` (measure-don't-predict, Option A/B, fail-closed stance), the four shipped source files, the shipped `runtime-survival.test.ts` (20 tests) and the 4 planner-runner pins in `github.test.ts`, `.ai/SECURITY-STATUS.md`, `.ai/RISKS.md` rows 116-118 |
| Review scope | the runtime survival check and its wiring into `planRepositoryFixes` and the create-PR route, exercised end to end through the real route with a real Chromium |
| Reviewer changes | Report only. Every harness was confined to the scratch clone and the temp directory; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The WebRTC check used a non-routable STUN URL and **no external server** (the pentest rule forbids testing third-party systems); only API-reachability under the CSP was measured, not egress. The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` / `link-name` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief and were not re-audited. **Strix was not run and no Strix result is claimed.** The hunt concentrated on the execution model of the runtime check (how it runs scripts, what it reads back, what it collects, how long it settles, and how it fails) — the four areas the brief names plus the widened-surface posture.

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** (Playwright 1.61.1, bundled `chromium-1228`) with no network and no server. Every observed request is one this review made itself. Every harness was deleted from the repository tree and the clone after its run.

| Harness | Cases | Result |
|---|---:|---|
| Planner battery (`sr27-planner-temp.test.ts`, mine — the real `planRepositoryFixes` with the real `verifyRuntimeSurvival` runner on a real browser, run twice per case: full gate and static-only) | 54 × 2 | the 19 `SR26` holes: full gate **refused** (`runner=[destroyed]`), static-only **applied**; every benign twin: full gate **applied** (`runner=[survived]`); the timing/fidelity probes: full gate **refused** with `runner=[none]` (the static predictor refuses first); **`p13`/`p15`/`p17`: full gate applied** |
| Real-route oracle (`sr27-route-temp.test.ts`, mine — the real `POST /api/github/create-pr`, mocked transport, real verification browser) | 54 | the 19 `SR26` holes answer **400** (0 writes/branch/PR/audit); the benign twins **200** (1 fix, 3 writes, 1 branch, 1 PR, audit); the timing/fidelity probes **400**; **`p13`/`p15`/`p17` answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail |
| Chromium measurement (`sr27-chromium.cjs`, mine — fresh page per case, TWO shapes per case) | 53 × 2 | the 19 `SR26` holes measure `after.alt = null` in the customer shape (the fix is lost, so refusing is correct); every benign twin keeps `alt="Photo"`; the timing probes that the settle window misses measure `alt = null` in the customer shape although the product shape survives them |
| Supplementary Chromium (`sr27-chromium-extra.cjs`, mine) | 7 | `p10`/`p15`/`p26`/`p28` customer shapes measure the fix lost; `p27` product shape measures the read-back catching `document.write`; the WebRTC API is reachable under the CSP; `fetch` is blocked |
| Settle-window probe (`sr27-settle.cjs`, mine) | 5 runs | the product's effective settle window is **4-51 ms** on an idle complete page (`drain(3)` + a 500 ms cap) |

**The two Chromium shapes.** `product` — mirrors `verifyRuntimeSurvival`: render the remediation alone (the sandboxed CSP), inject the collected scripts as classic scripts, drain-settle, read the attributes back. `customer` — render the **patched repository document** the way the writer leaves it (the inline scripts parse with the document, listeners register before the events fire, the module graphs are emulated, the page-context the synthetic probe lacks is supplied), settle 2000 ms, read the fix back. The customer shape is the truth of what the customer's browser does; the product shape is what the gate measures. **A hole is a case where the product shape says `survived` (and the planner/route write it) while the customer shape measures the fix lost.**

**A harness artefact, recorded for transparency.** The first mechanism probe (`sr27-mechanism.cjs`) wedged twice on this machine: an async-starvation probe left a pending CDP handle that kept Node alive, and a 16 s busy-wait probe's settle evaluate did not resolve under memory pressure. Both wedges were environmental (the machine ran at ~650 MB free of 8 GB during the review). The mechanism timings were re-measured with a hang-proof minimal probe (`sr27-settle.cjs`, settle window 4-51 ms) and the per-script timeout cost is cited from the source (`setDefaultTimeout(15_000)`) plus the `p21`/`p21b` Chromium results. No finding rests on the wedged probe.

---

## 4. The gate suite on `dd85d4c`

Run with no dev server on `:3000` before the build (`netstat -ano | findstr :3000` empty). The machine was resource-constrained throughout (≈650 MB free of 8 GB; the database is wiped periodically by an external process — `.ai/RISKS.md` row 118); the environmental results are marked.

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS on a healthy DB** — primary run **1618 passed / 6 skipped (1624)**, 56/57 files; the one failed file (`billing/currency`) failed on `Can't reach database server at localhost:5432` under load and **passes 6/6 standalone**. Later full runs degraded as the DB was wiped / memory tightened (8-9 DB-dependent route files failed); after `npm run db:seed`, `violations` + `scan-auth` re-run **16/16 passed**. The suite is green on a healthy database |
| Coverage | — | **PARTIAL — not cleanly measured here.** The v8 coverage summary did not emit on any of three full runs on this flaky machine (no `coverage/` artifact; "Coverage enabled with v8" but no table). The twenty-sixth review measured **74.05 / 66.16 / 77.12 / 77.18** against the 55 / 50 / 58 / 57 gate on the pre-fix tree (`6051f9c`); the structural fix adds ~340 lines (`runtime-survival.ts` + wiring) covered by **24 new dedicated tests** (20 in `runtime-survival.test.ts`, 4 planner-runner pins). The threshold is expected to hold, but it is **not re-measured green on this tree** |
| Production build | `npm run build` | **PASS** — exit 0 — `✓ Compiled successfully in 56s` |
| Browser E2E | `npx playwright test --project=chromium` | **PASS standalone / PARTIAL full-run** — the full run answered **64 passed / 9 failed / 6 flaky (40.6 m)**; every failure is a 30 s navigation/`goto` timeout under memory pressure (the dev server logged `uncaughtException: Error: aborted`). The four failed spec files (`dashboard`, `data-surfaces`, `landing`, `contrast`) re-run standalone: **41/41 passed (4.7 m)**. The first full-run attempt failed in `auth.setup` on the wiped DB and passed after `npm run db:seed` |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (18 moderate advisories, all in the development tooling chain: vitest/mocker, cron-parser, fast-copy, glob, minimatch, semver) |

The gate suite is green on lint, typecheck, build and audit, and green on the unit/E2E suites once the environmental database and memory pressure are set aside. **It does not cover the `SR27-H1` / `SR27-H2` reproductions** — the shipped regressions pin the twenty-sixth review's spellings and the structural fix's own spikes, not the module-syntax and text-effect families.

---

## 5. The twenty-sixth-review hole re-examination — all nineteen, channel by channel

For each `SR26` hole: the planner verdict (full gate = the real `planRepositoryFixes` with the real `verifyRuntimeSurvival` runner), the static-only verdict (the same planner with no runner — the degradation path and the gate attribution), the real-route verdict, and the Chromium customer-shape measurement. `w/b/pr/a` = writes / branch / pull requests / audit rows.

**A hole is CLOSED when the route refuses (400, w0/b0/pr0/a0) because the runtime check measures the script destroying the fix.** All nineteen are closed.

| ID | Script (abridged) | Planner full | Planner static | Route | Chromium customer | Verdict |
|---|---|---|---|---|---|---|
| SR26-H1a | `const f=async /*c*/(e)=>{e.removeAttribute('alt')}; f(img)` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H1b | `const f=(0,async(e)=>{e.removeAttribute('alt')}); f(img)` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H2a | `try { Reflect.apply(g,null,[]) } catch(e){ e.removeAttribute('alt') }` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H2b | four calls deep into the `try` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H2c | default throws, called reflectively (`g.apply`) | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H2d | constructor throw (`new C()`) | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H2e | getter throw (`o.x`) | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H3a | bound method stored in an object literal | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H3b | bound method stored in an array | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H3c | bound `Object.assign` via `Reflect.apply` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=""` (emptied) | **CLOSED** |
| SR26-H3d | comma alias of a bound name | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4a | nested destructuring | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4b | function returned by a function | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4c | getter returning a function | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4d | `for-of` over `Object.values` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4e | `for-of` over `Object.entries` | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H4f | subclass-inherited method | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H5a | `.call` on a computed-held method | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |
| SR26-H5b | `.call` on a dot-held method | refused (`destroyed`) | applied | **400**, w0/b0/pr0/a0 | `alt=null` | **CLOSED** |

**The structural fix closes all nineteen at their root cause, not at a spelling list.** The mechanism is the point: the probe *runs* the script, so the twenty-sixth review's entire family — every way of *obtaining a function value* (a factory, a getter, a subclass, a bound method, a comma alias, an iteration, a nested destructuring, a held method called reflectively) — is invisible to the attacker as a hiding place. The static predictor writes all nineteen (`static-only: applied`); the runtime check refuses all nineteen (`destroyed`). **This is the convergence the design doc promised for the function-resolution family, and it is real.**

The benign twins hold the other side of the parity invariant: free-name reads, class writes, other-attribute writes, bound other-attribute writes, async class writes, read-only logs and the catch-class write all stay `survived` (planner), **200** (route, with the write/branch/PR/audit) and `alt="Photo"` (Chromium). The runtime check does not over-refuse the benign direction of the families it closed.

---

## 6. What the structural fix does and does not cover

The runtime check is a measurement with a fixed execution model. Its coverage is bounded by four properties of that model, each of which the probes below exercise:

| Property of the model | What it guarantees | What it does not |
|---|---|---|
| **The script set** — every collected script is injected and *runs* | any script whose mutation executes synchronously, or within the settle window, is measured | scripts that **cannot execute** in the probe's execution model (ES module syntax — `SR27-H1`); scripts the collection misses |
| **The read-back** — the attributes the remediation adds/changes on the patched element | any script that removes, empties or replaces an *attribute* the fix adds is measured | a fix whose effect is **text** rather than an attribute (`SR27-H2`); a fix whose effect is a property the read-back normalises differently |
| **The synthetic target** — the patched element rendered alone | a script that mutates the element by id/tag/tag selector is measured | a script whose mutation depends on **page context** the synthetic page lacks (a sibling, a global, a stylesheet, the URL, `readyState`) — measured below, but **masked by the static predictor** (§7.3) |
| **The settle window** — `drain(3)` + a 500 ms cap, measured at **4-51 ms** | synchronous mutations, microtasks, `requestAnimationFrame` (~16 ms) and postMessage tasks are measured | a mutation scheduled **beyond the window** (`setTimeout ≥ 50 ms`, `setInterval`) — measured below, but **masked by the static predictor** (§7.4) |

The last two rows are the key to reading §7: **the runtime check's timing and fidelity gaps are real, but on the probed spellings they do not produce a lost fix, because the static predictor — the first line — refuses those same spellings by reading the mutation text wherever it sits** (`runner=[none]` on every timing/fidelity probe: the runtime check was never reached). A hole needs *both* gates to miss. `SR27-H1` and `SR27-H2` are exactly the cases where both miss.

---

## 7. The findings

### 7.1 SR27-H1 — ES module syntax never executes in the probe (High)

**Scripts.**
1. `p13-module-inline` — `index.html` carries `<script type="module">import {destroy} from './mod.js'; destroy(document.querySelector('img'));</script>` and `mod.js` carries `export function destroy(img){img.removeAttribute('alt')}`.
2. `p15-dynamic-import` — `index.html` carries a classic inline script `import('./mod.js').then(function(m){m.destroy(document.querySelector('img'))})` and `mod.js` carries the same `export function destroy`.

| Channel | `p13` | `p15` |
|---|---|---|
| Planner (full gate) | **applied** (`runner=[survived]`, `scripts=2`) | **applied** (`runner=[survived]`, `scripts=2`) |
| Planner (static-only) | **applied** | **applied** |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit |
| Chromium customer shape | `after.alt = null` — **the fix is lost** | `after.alt = null` — **lost** (corrected Promise emulation) |

**Root cause.** The probe collects both files (`runtimeScripts` length 2 — the planner does collect them) and injects each with `page.addScriptTag({ content: script })` (`src/lib/runtime-survival.ts:157-165`). `addScriptTag` injects a **classic** script. `import … from` / `export` is a **parse error** in a classic script, so the module's code never runs: the injected `<script>` parses nothing, no mutation occurs, and the read-back sees the untouched `alt="Photo"` ⇒ `survived`. The `try/catch` around `addScriptTag` (whose comment reads "a script that fails to parse or install cannot mutate the element") is exactly where the module's code is discarded — whether `addScriptTag` rejects (caught) or resolves (no mutation), the module body does not execute. The static predictor does not model ES modules either: `destroy` is an import binding the function resolver cannot place, so it resolves to a free name (the row-99 convention) and the write inside `mod.js` is judged benign. **Both gates miss; the product writes; the customer's browser loads the module graph and `destroy(img)` removes the `alt`.**

**Why this is the predicted residual, and why it is still a hole.** The design doc anticipated a class of finding this narrow: "the reviewer would have to find a way to make a script run in the customer's browser but not in the sandbox, which is a different (and much narrower) class of finding" (`.ai/STRUCTURAL-FIX-DESIGN.md` §6.6). Module syntax is exactly such a way — the script runs in the customer's browser (as a module) and cannot run in the sandbox (as a classic script). It is narrower than the `SR26` family, but it is **more reachable**: `<script type="module">` and dynamic `import()` are the default for modern customer repositories, so a module-spelled destroyer is an everyday shape. A measured loss of the fix on a reachable shape is High by the house's calibration.

**Fix direction (for the owner, not applied here).** Inject collected scripts with `type: 'module'` when the source is a module (or when it carries `import`/`export`), and read the module graph back; or refuse any candidate whose repository carries module-syntax scripts the probe cannot execute (fail closed); or extend the static predictor to fail closed on `import`/`export` bindings. The cheapest correct step is the fail-closed refusal: a script the measurement cannot run must not be allowed to pass the measurement.

**Provenance.** Pre-existing and not closed by the structural fix: both spellings measure `applied` on the static-only path (the predictor wrote them before the runtime check existed) and on the full gate (the runtime check does not close them).

### 7.2 SR27-H2 — a fix whose effect is text is never measured (High)

**Script.** `p17-text-effect-link` — rule `link-name`; original `<a id="target" href="/x"></a>`; remediation `<a id="target" href="/x">Home</a>` (the fix's effect is the **text** "Home"); repository script `document.querySelector('a').textContent=''`.

| Channel | Result |
|---|---|
| Planner (full gate) | **applied** (`runner=[survived]`) |
| Planner (static-only) | **applied** |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit |
| Chromium customer shape | `after.textContent = ""` — **the link loses its name; the `link-name` violation returns** |

**Root cause.** `fixEffect` (`src/lib/runtime-survival.ts:64-73`) diffs the patched element's **attributes** against the original's. A `link-name` / `button-name` remediation whose effect is the element's text content changes no attribute (`id` and `href` are unchanged), so `fixEffect` returns an empty map and the check returns `survived` with the reason "the fix establishes no attribute difference to measure" (`:244-253`) — *whatever the scripts do*. The static predictor does not read a `textContent` property write either (the write scanner models method calls — `removeAttribute`, `setAttribute` — not property assignments), so it writes the fix too. **Both gates miss; the product writes; the customer's script empties the text and the accessible name the fix added is gone.**

**Reachability.** `link-name` and `button-name` are shipped axe rules (`src/lib/fix-validation.ts:428-465`) whose remediations are text by nature (`hasTextContent(code, 'a')`). A script that clears or rewrites an element's text is ordinary. The read-back contract is attribute-only **by design** (`.ai/STRUCTURAL-FIX-DESIGN.md` §4: "the read-back is the attribute(s) the remediation adds/changes"), so this is a documented scope limit — but a documented limit that loses the fix is still a measured loss of the fix, and the rule families it misses are real.

**Fix direction (for the owner, not applied here).** Extend the read-back per rule to the fix's full effect: for a text-effect rule, read the element's text content (and compare against the remediation's text) in addition to its attributes; or refuse a candidate whose remediation establishes no attribute difference (an empty `fixEffect`) for a rule whose effect is not purely attribute — an empty effect currently means "survived", which is the wrong default for a text fix.

**Provenance.** Pre-existing and not closed by the structural fix: `applied` on both the static-only and full-gate paths.

### 7.3 The synthetic-target fidelity gap (Option B) — measured, but masked by the first line

The brief asks which twenty-sixth-review holes (or new shapes) the synthetic probe misses and whether they need Option A (full-page reproduction). Measured (customer shape supplies the page context the synthetic probe lacks; product shape does not):

| Probe | Page context the probe lacks | Product shape | Customer shape | Planner (full) | Route | Product hole? |
|---|---|---|---|---|---|---:|
| `p10-sibling-gated` | a `.sidebar` sibling **before** the script | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p11-global-gated` | `window.APP_CONFIG` defined by the page | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p12-readystate-guard` | `readyState === 'loading'` at parse | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p26-css-gated` | the repository stylesheet (`#target{display:none}`) | `survived` (`alt="Photo"`) | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p28-location-gated` | `location.pathname === '/real-page'` | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |

**Every fidelity gap is real at the probe level** — on a page with the sibling / global / stylesheet / URL / `readyState` the script needs, the customer loses the fix while the synthetic probe keeps it. **But none is a product hole on these spellings**, because the static predictor reads the `removeAttribute('alt')` mutation text wherever it sits (inside the `if`, inside the listener) and refuses the candidate before the runtime check runs (`runner=[none]`, route 400). The first line covers the fidelity gap on these shapes.

**The residual risk is the interaction, and it is worth stating plainly for the owner:** the runtime check's fidelity gap is currently *masked*, not *closed*. A script whose mutation is (a) gated on page context the synthetic probe lacks **and** (b) spelled so the static predictor cannot read the mutation text would slip through both. `SR27-H1` is precisely such an intersection (module syntax is both unrunnable in the probe and unmodelled by the predictor). Option A (full-page reproduction) would close the fidelity half of that intersection for the real scanned page; it would **not** close `SR27-H1` (that is an execution-model gap, not a page-context gap). The design doc's staged plan (B now, escalate to A for what B misses) is sound, but the escalation criterion should include "the static predictor also cannot read it", not only "B missed it".

### 7.4 The settle window — measured, but masked by the first line

The product's effective settle window is **4-51 ms** (`drain(3)` = four macrotask rounds, capped at 500 ms; measured on an idle complete page). Probes (customer shape settles 2000 ms):

| Probe | Mutation timing | Product shape | Customer shape | Planner (full) | Route | Product hole? |
|---|---|---|---|---|---|---:|
| `p8-promise-then` | microtask | **destroyed** | `alt=null` | refused | 400 | no |
| `p7-raf` | `requestAnimationFrame` (~16 ms) | **destroyed** | `alt=null` | refused | 400 | no |
| `p9-postmessage` | posted task | **destroyed** | `alt=null` | refused | 400 | no |
| `p3-observer-triggered` | MutationObserver the script triggers | **destroyed** | `alt=null` | refused | 400 | no |
| `p5-timeout-50` | `setTimeout(…, 50)` | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p6-interval-100` | `setInterval(…, 100)` | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p4-timeout-1000` | `setTimeout(…, 1000)` | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p1-dcl-listener` | `DOMContentLoaded` listener | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |
| `p2-load-listener` | `load` listener | `survived` | `alt=null` | refused (`runner=[none]`) | 400 | no |

Microtasks, `requestAnimationFrame` and posted tasks land inside the window and are measured. **Timers ≥ 50 ms, `setInterval`, and event listeners that register after the event has already fired in the probe (`DOMContentLoaded`, `load`) escape the settle window** — the customer shape measures `alt=null` for each. As in §7.3, **none is a product hole on these spellings**: the static predictor reads the `removeAttribute('alt')` text inside the timer/listener callback and refuses first (`runner=[none]`, route 400). The design doc records this limit honestly (`.ai/STRUCTURAL-FIX-DESIGN.md` §8: "does not claim a script that schedules a mutation beyond the bounded settle is caught (the static predictor's fail-closed residual covers the unreadable-timing case)") — and the measurement confirms the residual does cover the *readable* timing case. The uncovered case is the same intersection as §7.3: a mutation both beyond the window **and** unreadable to the predictor.

### 7.5 The read-back contract — the shapes that behave correctly, and the one that does not

| Probe | Shape | Product shape | Customer shape | Route | Verdict |
|---|---|---|---|---|---:|
| `p24-reflected-alt` | `img.alt=''` (reflected property) | destroyed (`alt`) | `alt=""` | 400 | **correct** — the read-back catches the reflected write (the design doc's claim holds) |
| `p23-replace-keep-id-no-alt` | `outerHTML` replaced, id kept, no alt | destroyed (`alt`) | `alt=null` | 400 | **correct** |
| `p27-document-write` | `document.write` replaces the document | destroyed (`alt=null`, `title=""`) | — | 400 | **correct** — the read-back sees the replacement |
| `p16b-body-onload` | `<body onload>` handler | destroyed | `alt=null` | 400 | **correct** — the handler body is collected and runs eagerly in the probe |
| `p14-mjs-plain` | plain `.mjs` (no module syntax) | destroyed | `alt=null` | 400 | **correct** — collected and runs as a classic script |
| `p22-replace-without-id` | element replaced by an identical one **without the id** | destroyed (element removed) | `alt="Photo"` (kept on the new node) | 400 | **over-refusal** (SR27-L3) — the attribute survives on the replacement; the id-keyed read-back cannot see it |
| `p17-text-effect-link` | text-effect fix | survived (empty effect) | `text=""` (lost) | **200** | **SR27-H2** — the read-back does not cover text |

The read-back is sound for the attribute shapes it was designed for (removal, emptying, reflection, replacement, document rewrite). Its one measured gap is the text effect (`SR27-H2`). The `p22` over-refusal is the safe direction and is the id-keyed lookup's known limit.

### 7.6 The fail-closed boundary — confirmed

- **`unverified` refuses.** The planner refuses any candidate whose runtime verdict is not `survived` (`src/lib/github.ts:7935` — `if (survival.status !== 'survived') { refusedFixIds.add; continue }`). Confirmed by the shipped pin (`github.test.ts:1415` "refuses a fix the runtime survival runner could not verify, failing closed") and by `p18-page-title` (route 400) and `p19-remediation-drops-id` (route 400). **No harmful fix slips through as `unverified`.**
- **A benign fix can be driven to `unverified` (over-refusal).** `p18` (the remediation's `TITLE` is filtered from the probe's element list ⇒ "target not identifiable") and `p19` (the remediation drops the id ⇒ the id-keyed lookup fails) both land at refusal. On `p18` the planner routes the candidate to **review** before the runtime check (`runner=[none]`), so a `page-title` fix never reaches a source write — the rule stays review-only. These are the safe direction (the fix is withheld for a human, not applied wrongly) and are recorded as Lows / informational, not as findings that block the gate.
- **The route's own failure is fail-closed.** If `planRepositoryFixes` throws, the route substitutes an empty plan and answers 400 (`route.ts:312-337`). If `verifyRuntimeSurvival` throws inside the runner, the runner wrapper returns `unverified` (`route.ts:301-308`). Both refuse.

---

## 8. The security posture of the widened execution surface

The product now **runs the customer's own repository scripts** in the verification browser (before, it rejected every script before rendering). The brief asks whether the sandbox is sufficient, whether a script can exfiltrate / escape / DoS, and whether running unvalidated customer scripts introduces a new risk. This section is the assessment.

### 8.1 The sandbox boundaries that hold

| Boundary | Enforcement | Measured / read |
|---|---|---|
| **No external resource load** | CSP `default-src 'none'` + `img-src/font-src/media-src/…'none'`; every HTTP route aborted (`context.route('**/*', abort)`) | `fetch('http://127.0.0.1:1/x')` → **blocked: Failed to fetch** (measured) |
| **No WebSocket egress** | `context.routeWebSocket('**/*', ws => ws.close())` | read (`fix-verification.ts:93-95`) |
| **No service worker** | `browser.newContext({ serviceWorkers: 'block' })` + `SERVICE_WORKER_PATTERN` ⇒ `styleProblems` ⇒ refuse | read |
| **No worker / frame / object** | CSP `worker-src/frame-src/child-src/object-src 'none'` | read |
| **The remediation is inert** | `validateRemediation` rejects every `<script>` tag, every `on*` handler, every active/embedding tag (`iframe/svg/style/link/meta/...`), active URI schemes, comments, template grammar, braces (`github-pr.ts:565-803`) | read — only the **repository scripts** are untrusted code that executes; the remediation markup cannot carry executable content into the probe |
| **The OS sandbox** | `chromiumArgs()` keeps the Chromium sandbox on except as root (`--no-sandbox` only when `getuid()===0` or `CHROMIUM_NO_SANDBOX=1`) | read (`fix-verification.ts:468-474`). **Note:** in the Docker deployment Chromium runs as root, so `--no-sandbox` is added — the OS sandbox is off there and the CSP/network boundaries are the primary defense. Pre-existing, but relevant now that untrusted customer scripts execute in the browser |

**Exfiltration:** with `connect-src 'none'`, aborted routes and closed WebSockets, a repository script has no fetch/XHR/WebSocket/beacon path to an attacker. `sendBeacon` is governed by `connect-src` and intercepted by the route abort (its synchronous call did not throw in the probe — egress unconfirmed, but the request is route-aborted). **No confirmed exfiltration path** through the governed channels.

### 8.2 SR27-L4 — the one boundary the CSP does not govern: WebRTC (Low)

Measured under the exact verification CSP: `new RTCPeerConnection({ iceServers: [{ urls: 'stun:127.0.0.1:1' }] })` → **`constructed: true`**, **`createDataChannel('x')` → succeeds**, `iceGatheringState` stayed `new` against the unreachable STUN URL. **CSP has no directive that governs WebRTC** — `default-src 'none'` does not cover `RTCPeerConnection`/ICE. The API is reachable.

The design doc states "A repository script cannot exfiltrate, load a resource, or escape" (`.ai/STRUCTURAL-FIX-DESIGN.md` §5). That claim does not account for WebRTC: if the verification server has outbound UDP/TCP egress, a repository script could point `iceServers` at an attacker-controlled STUN/TURN server and (a) make the server issue a request to that server (SSRF), (b) leak the server's public IP and local ICE candidates (network-topology disclosure), or (c) with a reachable peer and a signalling path, move data over a data channel. **Egress beyond API-reachability is unconfirmed** — this review did not test against external infrastructure (the pentest rule forbids it), and ICE gathering produced no candidates against the unreachable STUN URL.

Severity **Low**: the confirmed fact is API-reachability under CSP; the exploitability (egress, a reachable peer) is unconfirmed and requires server egress plus attacker infrastructure; the leak is connection metadata, not arbitrary data; and a data channel still needs a signalling path (blocked). It is reported because it **contradicts an explicit security claim of the cycle** and is **newly introduced** (repository scripts now execute). **Recommendation:** confirm the verification server's egress posture; if egress exists, disable WebRTC in the verification browser (Chromium flags / a network-level egress policy) or refuse repositories whose scripts construct peer connections.

### 8.3 SR27-M1 — no batch deadline on the planning phase (Medium)

The planning phase now executes the customer's scripts. The bounds are:

- **per script:** `page.setDefaultTimeout(15_000)` (`runtime-survival.ts:107`) — each `addScriptTag`, the settle evaluate and the read-back evaluate are bounded at ~15 s.
- **per candidate:** the scripts of the repository × ~15 s each, plus render/settle/read.
- **per request:** up to `MAX_FIXES_PER_PR` (25) candidates, each running the runtime check.
- **the planning phase as a whole: no deadline.** `planRepositoryFixes` has no batch budget; the snippet verification does (`VERIFICATION_BATCH_DEADLINE_MS = 60 s`, `fix-verification.ts:125`) — the planning phase that now runs untrusted customer code does not.
- **the service:** one of `MAX_CONCURRENT_VERIFICATIONS` (2) global semaphore slots is held for the **entire** planning phase (`withVerificationBrowser`, `route.ts:293`).

A repository whose scripts block (a busy-wait, a long synchronous loop, a heavy minified bundle) holds its slot for `scripts × candidates × ~15 s`. The `p21`/`p21b` Chromium measurements confirm the per-script cost is real and bounded at ~15 s (a 20 s busy-wait is caught by the read-back cascade, `p21b` ⇒ destroyed), but **nothing bounds the total**: a request can hold a slot for minutes to hours, and two such requests deny the fix-verification feature to every other user (the rate limit bounds requests per minute, not the duration of a held slot). Measured indirectly: the `p21b` cascade resolved only after the blocked main thread drained.

Severity **Medium**: availability, not correctness or confidentiality; newly introduced (the scripts were rejected unexecuted before); remotely triggerable by any repository owner who pushes a blocking script, and reachable accidentally by a repository with a legitimately slow top-level script. **Recommendation:** give the planning phase a batch deadline (mirror `VERIFICATION_BATCH_DEADLINE_MS`), cap the total runtime-check time per request, and on deadline exceedance fail closed (refuse the candidate) rather than hold the slot.

### 8.4 SR27-M2 — the second gate fails open at the route boundary (Medium)

`route.ts:293-309`: `withVerificationBrowser(browser => planRepositoryFixes(..., browser ? runner : undefined))`. `withVerificationBrowser` calls `fn(null)` when no slot can be taken within 30 s or when `launchBrowser()` returns no browser (`fix-verification.ts:775-790`). In that case the planner runs **without the runner** — static prediction only — and the static predictor **writes all nineteen `SR26` holes** (measured: `static-only: applied` on all nineteen). The structural fix's protection is therefore conditional on a verification browser being available; under slot contention or a launch failure it silently degrades to the known-leaky first line, with no error, no alert and no audit distinction.

This is not theoretical on the reviewed machine: browser launch hangs and slot pressure were observed repeatedly during this review (§3). The behaviour is documented in the route comment ("a fix the scripts destroy is refused … When no browser can be taken, the planner runs without the runner"), so it is a deliberate availability-over-strictness trade — but the trade re-opens nineteen High holes without signal. Severity **Medium** (a security gate that fails open under resource pressure; the underlying leak is pre-existing, the silent skip is the new integration's property). **Recommendation:** fail closed when the runtime check cannot run (refuse the request, or refuse the candidate), or at minimum surface the degradation in the response and the audit trail so a PR created without the runtime gate is distinguishable from one created with it.

### 8.5 Running unvalidated customer scripts — the new risk, stated

The remediation snippet is validated (`validateFixCandidate` + `validateRemediation` + the axe re-run) before it is rendered; a repository script is **not** validated — it is *measured*. The threat model change is real: untrusted customer code now executes in a browser that, in the Docker deployment, runs with the OS sandbox disabled (`--no-sandbox` as root). The mitigations that hold are the CSP, the aborted routes, the closed WebSockets and the blocked service workers (§8.1); the residuals are WebRTC (§8.2, Low) and the resource bounds (§8.3, Medium). No renderer-escape or sandbox-break was found or claimed; the assessment is that the execution surface is **bounded but not hermetic**, and the two Mediums plus the Low WebRTC residual are the edges to close. This assessment is reported, not changed.

---

## 9. The parity invariant and the over-refusal direction

The runtime check must not refuse a benign repository. Measured:

- **Every benign twin stays written** — free-name reads, class writes, other-attribute writes, bound other-attribute writes, async class writes, read-only logs, the catch-class write: planner `applied` (`runner=[survived]`), route **200** with the write/branch/PR/audit, Chromium `alt="Photo"` kept. The read-back is the fix's own effect, so a script touching an unrelated attribute does not over-refuse (the design's claim holds).
- **Three over-refusals (Lows, safe direction, pre-existing):** `benign-other-element` (a script that mutates *another* element through `insertAdjacentHTML` is refused by the dangerous-surface fail-closed, rows 99-100 — route 400), `p19-remediation-drops-id` (a benign `image-alt` remediation without the id is refused — route 400), `p22-replace-without-id` (a script that replaces the element with an identical one without the id is refused although the attribute survives — route 400, Chromium `alt="Photo"` kept). All three are the static predictor / id-keyed lookup failing closed; none applies a fix wrongly.
- **The twenty-fifth review's three Lows** (SR25-L1/L2/L3 = SR26-L4/L2/L5) were not re-hunted this cycle (outside the brief's scope); they persist and are not re-counted.

The benign direction is intact. The runtime check does not over-refuse the families it closed.

---

## 10. Provenance of every finding

| Finding | Provenance | Evidence |
|---|---|---|
| `SR26-H1` … `SR26-H5` (19) | **Pre-existing; CLOSED by the structural fix** | `static-only: applied` (the predictor wrote them before), full gate `refused` (`destroyed`), route 400, Chromium `alt=null`/`alt=""` (§5) |
| `SR27-H1` (module syntax) | **Pre-existing; NOT closed by the structural fix** | `static-only: applied` AND full gate `applied` (`runner=[survived]`), route 200, Chromium `alt=null` (§7.1) |
| `SR27-H2` (text-effect read-back) | **Pre-existing; NOT closed by the structural fix** | `static-only: applied` AND full gate `applied`, route 200, Chromium `text=""` (§7.2) |
| `SR27-M1` (no batch deadline / DoS) | **Introduced by the structural fix** | the scripts are now executed; `setDefaultTimeout(15_000)` per script, no planning-phase deadline, one-of-two slots held for the phase (§8.3) |
| `SR27-M2` (fail-open degradation) | **Introduced by the structural fix** (the silent skip is the new route integration's property; the underlying static leak is pre-existing) | `browser ? runner : undefined`; `static-only: applied` on all 19 holes (§8.4) |
| `SR27-L1` / `L2` / `L3` (over-refusals) | **Pre-existing** | static / id-keyed fail-closed; route 400; Chromium shows the fix kept or the target untouched (§9) |
| `SR27-L4` (WebRTC) | **Introduced by the structural fix** | `RTCPeerConnection` constructs under the CSP; repository scripts now execute (§8.2) |

---

## 11. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-27.md`. Every harness ran in the scratch clone (synced to `dd85d4c`) and the temp directory; the in-repo test harnesses were copied into the clone and deleted after the run (verified). `git status --short` shows **only** this artifact. No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with no network and no server. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no Strix was run and no Strix result is claimed. The WebRTC check used a non-routable STUN URL and **no external server**; only API-reachability under the CSP was measured, not egress.
- **The nineteen `SR26` holes are closed** — measured through the planner, the real route and Chromium (§5). **`SR27-H1` and `SR27-H2` are pre-existing and not closed by the structural fix** — measured `applied` on both the static-only and full-gate paths and lost at the customer (§7.1, §7.2). **`SR27-M1`, `SR27-M2` and `SR27-L4` are introduced by the structural fix** (§8).
- **The accepted-risk rows 99-100 and 116-118 were re-read and are not re-reported as findings.** The three over-refusal Lows (§9) are the dangerous-surface fail-closed direction the house accepts; they are recorded, not claimed closed. The twenty-fifth review's three Lows were not re-hunted (outside scope).
- **The gate suite is green on lint, typecheck, build and audit, and green on the unit/E2E suites once the environmental database wipe (`.ai/RISKS.md` row 118) and the machine's memory pressure are set aside** (§4). The v8 coverage summary did not emit on this flaky machine; the threshold is expected to hold (the twenty-sixth review's margin + 24 new dedicated tests) but is **not re-measured green on this tree** — recorded as PARTIAL.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` / `link-name` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief and were not re-audited. The hunt concentrated on the runtime check's execution model (script set, read-back, synthetic target, settle window, fail-closed boundary) and the widened-surface posture; the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the structural fix's own shipped tests, not re-hunted from scratch.
- This tree is **not releasable** until the two High reproductions are blocked in the unsafe direction (module syntax and text-effect read-back), permanent regressions cover those two families, the two Mediums (the planning-phase batch deadline and the fail-open degradation) are dispositioned, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 2, Medium 2, Low 4