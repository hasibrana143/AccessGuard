# Security review 30 — the thirtieth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the thirtieth independent security reviewer
**Reviewed tree:** `ae97477` (current `HEAD`, `origin/main`, tree clean). The closure under review is `7a8506c` (the SR29 fail-closed closure) + `81df81a` (the interval hardening).
**Date:** 2026-12-25
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was modified. The only file this review wrote is `.ai/SECURITY-REVIEW-30.md`. Every hunt harness ran as a clearly-named temporary vitest file inside `src/lib/__tests__/` (the repo's own accepted pattern) and **every one was deleted after the run** — `git status --porcelain --untracked-files=all` is empty and `HEAD` is unchanged at `ae97477` (verified after the run). No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.

Finding IDs use the `SR30-` prefix.

---

## 1. Verdict

# READY — Critical 0, High 0, Medium 1, Low 2

The release gate in `.ai/SECURITY-STATUS.md` opens at **Critical 0 and High 0**. This review found **no Critical and no High**.

**The SR29 closure is real and it holds.** The four SR29 Highs and SR29-M1 are closed at the root cause by the fail-closed principle: the literal `<base href>` / upper-case `.JS` / percent-encoded / deferred-`setTimeout` reproductions are all refused or measured `destroyed`, the benign twins pass, and the shipped regressions pin them. The closure's two mechanisms — the same-origin **abort filter** and the **pending-callback proxy** (`setTimeout`/rAF/idleCallback one-shots + unfired `setInterval`) — are sound for the spellings they were built for, and the CDN/remote-script fidelity limit is **not** a weaponisable fail-open (the static predictor refuses every cross-origin script form I tested).

**But the closure is not complete, and the gap is the one the closure principle itself names.** The principle (`.ai/DECISIONS.md`, 2026-12-25) is: *"the measurement never reports `survived` on an unrun or unlanded script graph."* The **synthetic (non-HTML) path violates it**: it was given fail-closed-on-abort (SR29-M1) but **not** the pending-callback proxy, so a deferred `setTimeout`/`setInterval` mutation reads back `survived` and the planner **writes the fix** — reproduced end-to-end (`SR30-M1` below: `applied:["v1"]`, `writes:["App.jsx"]`). This is a **Medium, not a High**, for one concrete reason: the *lost fix* step is not demonstrable for a non-HTML fix, because the planner has no bundler or deployed app to render it (the recorded non-HTML fidelity limit, RISKS row 120) — the probe pre-renders the target, so it measures a scenario where the mutation fires but never waits for it, and whether the customer's app actually runs that mutation depends on render timing the planner cannot see. **SR30-M1 escalates to High if the owner treats the synthetic path's `survived` as a binding promise** (as the closure principle implies) **or if a customer-loss reproduction is found.** The CTO must either land the proxy on the synthetic path (the cheap fix — the same `addInitScript` wrapper the full-page path uses) or explicitly re-scope the closure principle and correct RISKS row 120, whose *"fail-open CLOSED"* claim is over-broad (only the abort direction is closed).

The two Lows are real mechanism gaps that are **masked end-to-end by the static predictor** across every spelling I tested: event-driven deferrals (`animationend`/`transitionend`/Web-Animations `onfinish`) escape the full-page pending-callback proxy (`SR30-M2`), and a `<base>` spelled `<base/x …>` escapes the runtime check's `/<base[\s>]/i` detection (`SR30-L1`). Both are fail-closed-covered today by the static gate's own base regex (`/<base[\s/>]/i`) and its fail-closed handling of event listeners, but the runtime mechanisms are narrower than the static ones, and the masking is incidental rather than documented as the backstop.

| ID | Severity | One line |
|---|---|---|
| SR30-M1 | **Medium** | the synthetic (non-HTML) path has no pending-callback proxy — a deferred `setTimeout`/`setInterval` reads `survived` and the planner writes the fix (end-to-end reproduced); violates the closure principle; loss bounded by the recorded non-HTML fidelity limit |
| SR30-M2 | Low | the full-page pending-callback proxy counts only timers — an `animationend`/`transitionend`/Web-Animations deferral past the ~1 s read-back reads `survived`; masked by the static predictor (7 spellings) |
| SR30-L1 | Low | `<base/x href>` (a `/` after the tag name) evades the runtime `/<base[\s>]/i` base detection; masked by the static `/<base[\s/>]/i` regex + the abort filter |

**This tree is releasable at the Critical/High gate**, with SR30-M1 dispositioned (fixed or explicitly accepted/re-scoped) before the closure is treated as complete.

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `ae97477` (`origin/main`, tree clean); the closure commits are `7a8506c` (the fail-closed closure) and `81df81a` (the interval hardening) |
| Closure under review | `src/lib/fix-verification.ts` (`VerificationAudit`, the percent-decoded pathname, the case-insensitive `/\.m?js$/i` MIME gate, `recordAbortedScript`), `src/lib/runtime-survival.ts` (`verifyFullPage`'s `<base>` fail-closed, the `addInitScript` pending-callback proxy, `measurementDivergence`, the synthetic path's fail-closed-on-abort), `src/lib/github.ts` (the planner's page supply + the static predictor's base/script analysis), the `create-pr` route's runner wiring |
| Documents read first | `.ai/STATE.md`, `.ai/SECURITY-REVIEW-29.md`, `.ai/RISKS.md` rows 119-122, `.ai/DECISIONS.md` (2026-12-25), `.ai/FULLPAGE-DESIGN.md` §4.4 (referenced), the shipped `runtime-survival-fullpage.test.ts` (16) + `runtime-survival.test.ts` (25), and the four shipped source files |
| Review scope | the closure's fail-closed mechanisms (abort filter, pending-callback proxy, `<base>` detection, MIME/decode), the full-page and synthetic measurement paths, the static predictor's interaction with them, and the recorded residuals |
| Reviewer changes | Report only. The nine temporary harness files (`sr30-tmp-*.test.ts`) were created in `src/lib/__tests__/` for the run and **deleted after** — `git status` clean except this artifact. No commit, push, deployment, migration or secret change. `.env` never opened |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`, the shipped test's own mocking approach), and no pull request was opened anywhere. The customer-shape measurement used a local route-fulfillment stand-in (a real server's shape: files at their repository paths, `<base>` honoured, case-insensitive JS MIME, percent-decoded pathname, 404 for anything else) — no external server was contacted. The LLM path that produces a remediation was not exercised (every remediation is the shipped `image-alt` `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief. **Strix was not run and no Strix result is claimed.**

---

## 3. The method

The twenty-ninth review's three-shape method, extended:

- **`product`** — the real `planRepositoryFixes` (static gate + runtime check together, over a synthetic repository with a mocked octokit transport) driven by the real `verifyRuntimeSurvival` runner on a **real Chromium**, wired exactly as the `create-pr` route wires it (`(input, scripts, page) => verifyRuntimeSurvival(browser, input, scripts, undefined, page)`). This is the verdict the gate acts on: `applied` / `refused` / `review`.
- **`customer`** — the patched repository document served from a local origin that behaves like a real server (`<base>` honoured, no CSP), settled, and the target read back after a 3.2 s wait (so a 2500 ms deferral lands). A hole is `product = applied` while `customer` measures the fix lost.
- **`mechanism`** — direct probes of the real `createVerificationContext` + `buildVerificationDocument` to confirm *why* the sandbox diverges: `<base/x>` parsing under and without `base-uri 'none'`, dynamic `<base>` insertion, `animationend` timing, non-JS-extension module MIME, `blob:` scripts.

Plus a **check-level** shape (`verifyRuntimeSurvival` called directly with a hand-built `RuntimeSurvivalPage`) to isolate the runtime measurement from the static predictor, and a **static-only** shape (`planRepositoryFixes` with no runner) to isolate the predictor's verdict.

| Harness (temporary, deleted) | Cases | Purpose |
|---|---:|---|
| `sr30-tmp-mechanism.test.ts` | 8 | `<base/x>` parsing + `base-uri 'none'` behaviour, dynamic `<base>`, `animationend` timing, non-JS module MIME, `blob:` scripts |
| `sr30-tmp-product.test.ts` | 6 | the SR30-A/B/C candidates + SR29 controls + a benign twin: product verdict + customer shape |
| `sr30-tmp-synthetic.test.ts` | 5 | the synthetic path's deferred `setTimeout`/interval/abort/animationend |
| `sr30-tmp-debug.test.ts` … `debug8.test.ts` | 20 | the static-gate base isolation, the non-HTML end-to-end, the abort-filter backstop, the CDN forms, the dynamic-import forms, the event-driven-deferral spellings |

---

## 4. The gate suite on `ae97477`

Run with no dev server on `:3000` before the build. The local dev database was healthy for this run (no row-118 wipe; the DB-route suites and the Playwright auth setup all passed without a re-seed). The coverage v8 summary **emitted** on this run (the documented intermittent tooling issue did not occur).

| Check | Command | Result |
|---|---|---|
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Unit / integration | `npx vitest run --coverage` | **PASS** — **58 files, 1647/1647 tests, 0 failed** (27.8 s). No environmental flakes this run |
| Coverage | — | **PASS (emitted)** — statements **73.52 %** (threshold 55) · branches **65.8 %** (50) · functions **75.01 %** (58) · lines **76.56 %** (57). All four above threshold |
| Production build | `npm run build` | **PASS** — exit 0 (Next standalone build; compiled in 6.0 s, 116 static pages) |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed (3.9 m)** |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **Critical 0 / High 0** (18 moderate advisories, all in the development tooling chain: vitest/`@vitest/mocker`, cron-parser via bullmq, fast-copy, glob/minimatch/semver via sentry + typescript-eslint) |

The gate suite is green on every check, including the coverage margin that the twenty-ninth and twenty-eighth reviews could not re-measure. **It does not cover SR30-M1/M2/L1** — the shipped regressions pin the SR29 spellings *as the closure measures them*, not the synthetic-path deferred mutation, the event-driven deferral, or the `<base/x>` spelling.

---

## 5. Re-examination of SR29-H1 … SR29-H4 + SR29-M1

A finding is **closed** when the harmful shape is refused (`destroyed`/`unverified`, no write) and the benign twin is written (`survived`).

| ID | Verdict | Evidence |
|---|---|---|
| **SR29-H1** (`<base href>` divergence) | **CLOSED** | The runtime check fails closed on `/<base[\s>]/i` (`runtime-survival.ts:243`) — control C1 (plain `<base href="sub/">`) is `refused`, and the shipped regression `fails closed when the page declares a <base>` pins it. Independently, the **abort filter** is a second backstop: a `<base>`-relative script that resolves to an unservable path is aborted and recorded, failing the measurement closed (mechanism D2: `<base/x>` diverging to `/app.js` with no such file → `unverified`). The static predictor's own base regex `/<base[\s/>]/i` (`github.ts:317`) is *broader* than the runtime's and catches every base spelling. The one residual spelling (`<base/x>` diverging to a *served* file) is SR30-L1 (Low, masked) |
| **SR29-H2** (case-sensitive MIME gate) | **CLOSED** | The MIME gate is now `/\.m?js$/i` (`fix-verification.ts:164`). The shipped regressions `serves an upper-case .JS module … destroyed (SR29-H2)` + the benign `.JS` twin pass. Mechanism Q5b confirms a `.js` module runs; the upper-case `.JS` spelling is served `text/javascript` and measured `destroyed` |
| **SR29-H3** (undecoded request pathname) | **CLOSED** | The route handler percent-decodes the pathname before the map lookup (`fix-verification.ts:152-158`). The shipped regressions `decodes a percent-encoded script name … destroyed (SR29-H3)` + twin pass. Neighbour checks found no new fail-open: a double-encoded name (`%2520`) decodes once to `%20`, does not match, aborts, and is recorded (fail-closed); a `+` in a path survives `decodeURIComponent` and matches its key; a query string is excluded from `URL.pathname` so the lookup is unaffected |
| **SR29-H4** (deferred mutation → `survived`) | **PARTIAL** | The full-page path's pending-callback proxy catches the timer spellings: control C2 (deferred `setTimeout` 2500 ms) is `refused`, and the shipped `fails closed when a mutation is deferred past the settle window` + the interval-family regressions pass. **But the proxy counts only `setTimeout`/rAF/idleCallback/`setInterval`** — an event-driven deferral (`animationend`, Q4: fires at ~2502 ms) reads `survived` at check level (D1) → SR30-M2; and the **synthetic path has no proxy at all** (S1/S3) → SR30-M1. The SR29-H4 *family* is therefore not fully closed: the timer spellings are, the event-driven and synthetic-path spellings are not |
| **SR29-M1** (non-HTML residual fail-open) | **CLOSED (abort direction); the deferred direction is open (SR30-M1)** | The synthetic path fails closed when a module's import aborts: S2 (subdirectory import `./util.js` resolving against the origin root) → `unverified`, pinned by `fails closed when a non-HTML module import aborts (SR29-M1)`. RISKS row 120's correction is accurate **for the abort direction**. But row 120's broader claim that the *"fail-open direction is CLOSED"* is over-broad: a non-HTML fix whose collected script *defers* a mutation (resolvable import, `setTimeout` past the settle) still reads `survived` and is written (S1/S3, E2) — SR30-M1 |

**The load-bearing observation.** The closure's principle is sound and its full-page implementation is sound for the spellings it targets. The gap is **coverage, not correctness**: the pending-callback proxy was added to `verifyFullPage` but **not** to the synthetic-target path in `verifyRuntimeSurvival`, and the proxy counts timers but not event-driven deferrals. The abort filter, by contrast, *was* added to both paths — which is why the abort direction (SR29-M1) closed cleanly while the deferred direction did not.

---

## 6. The findings

### 6.1 SR30-M1 — the synthetic (non-HTML) path has no pending-callback proxy (Medium)

**Mechanism.** `verifyRuntimeSurvival` installs the pending-callback proxy (`addInitScript` wrapping `setTimeout`/rAF/idleCallback/`setInterval`) **only inside `verifyFullPage`** (`runtime-survival.ts:268-333`). The synthetic-target path — used for a fix that lands in a non-HTML file (`.js`/`.jsx`/`.tsx`, `github.ts:7964` supplies the page only for `.html`/`.htm`) — never installs it. Its `measurementDivergence` call (`runtime-survival.ts:702`) therefore reads `window.__agPendingOneShots ?? 0` and `window.__agUnfiredIntervals ?? 0`, both **undefined → 0**, so the pending half of the divergence check is inert. Only the abort half runs. A collected runtime script that *defers* its mutation past the synthetic settle (~500 ms) — with a resolvable import, so it is not the abort case — schedules the mutation, the read-back sees the untouched fix, the proxy counts nothing, and the check reports `survived`.

**Reproduction (check level).** `verifyRuntimeSurvival(browser, input, scripts)` with no page:
- scripts: `src/app.js` = `import { arm } from './mut.js';\narm(document.querySelector('#target'));`; `mut.js` = `export function arm(img){ setTimeout(function(){ img.removeAttribute("alt"); }, 2500); }`
- **observed:** `status=survived` (`the fix survives the repository's scripts (1 attribute(s) held)`). The benign twin (`setAttribute("loading","lazy")` at 250 ms) is also `survived` — correct. An unfired `setInterval(…, 5000)` is likewise `survived`.
- **expected:** `unverified` (the deferred mutation is unlanded work), per the closure principle.

**Reproduction (end-to-end, product shape).** `planRepositoryFixes` with the real runner:
- `App.jsx` = `export const Card = () => <img id="target" src="x" />;` (the fix target); `defer.js` = `import { arm } from './mut.js';\narm(document.querySelector('#target'));`; `mut.js` = `export function arm(img){ if (img) setTimeout(function(){ img.removeAttribute("alt"); }, 2500); }`
- violation `<img id="target" src="x">` → `<img id="target" src="x" alt="Photo">`.
- **observed:** runner `hasPage=false, verdict=survived`; plan `applied=["v1"]`, `writes=["App.jsx"]`. **The planner writes the fix.** The static gate passes the mutation (it is behind an import binding reached through a function parameter — the SR28-H4 blind spot the predictor does not refuse), and the synthetic check reports `survived` because it never waits for the 2500 ms callback.
- **expected:** `unverified`/refused — the fix's own measurement did not land.

**Why Medium, not High.** The *lost fix* step is not demonstrable. The probe pre-renders the target, so it measures a scenario in which `arm` receives the element and the mutation fires — but never waits for it. Whether the customer's deployed app actually runs that mutation depends on when the element enters the DOM relative to `defer.js` evaluation (a React component renders after module evaluation, so `document.querySelector('#target')` at eval time is typically `null` and the mutation never fires). The planner has no bundler and no deployed app to measure this — the **recorded non-HTML fidelity limit** (RISKS row 120). I could not construct a payload that is simultaneously (a) locatable/patchable in a non-HTML file and (b) guaranteed to have its target in the DOM at the mutation script's run time: a template-literal element went to `review` (the destination-context analysis), and a JSX element is React-rendered. So the measurement is unsound and the planner acts on it, but the harm is bounded by the recorded limit.

**Relation to the recorded residuals.** RISKS row 120 says the non-HTML *"fail-open direction is CLOSED … the check now fails closed (`unverified`) when a module's import fetch aborts."* That is true **only for the abort direction**. The deferred-mutation direction is a real, **unrecorded** fail-open on the same path, and it breaches the closure principle the DECISIONS row states in terms (*"never reports `survived` on an unrun or unlanded script graph"*).

**Fix direction.** Install the same `addInitScript` pending-callback proxy on the synthetic module path (the wrapper is already written — `verifyFullPage`'s), so `measurementDivergence`'s pending half is live there too; a deferred one-shot or unfired interval then fails the measurement closed. Alternatively (weaker), correct RISKS row 120 to state that the non-HTML residual is an accepted *fail-open for deferred mutations*, not merely a product-direction gap, and re-scope the closure principle. **Escalation:** if the owner treats the synthetic `survived` as a binding promise (as the closure principle reads), this is a High.

### 6.2 SR30-M2 — event-driven deferrals escape the full-page pending-callback proxy (Low)

**Mechanism.** The proxy (`runtime-survival.ts:268-333`) counts `setTimeout`, `requestAnimationFrame`, `requestIdleCallback` and `setInterval`. A mutation deferred through any **other** scheduling path is not counted. A CSS `animationend`/`transitionend` (or a Web-Animations `onfinish`) fires on the document timeline, **not** through a wrapped timer: mechanism Q4 confirms a 2500 ms `animationend` fires at ~2502 ms, and the full-page read-back happens at ~1 s (networkidle + a 500 ms drain). The read-back sees the untouched fix, the proxy counts nothing, and `verifyFullPage` reports `survived`.

**Reproduction (check level).** `verifyFullPage` over a page with `#target{animation:ag 2500ms linear}` and an inline module `import { arm } from "./lib/mut.js"; arm(…)` where `lib/mut.js` = `export function arm(img){ img.addEventListener('animationend', function(){ img.removeAttribute('alt'); }); }`:
- **observed:** `status=survived` (D1). The mutation lands at ~2500 ms, after the read-back.
- **expected:** `unverified` (unlanded work).

**Why Low, not High/Medium.** Every **product-level** spelling I tested is masked by the static predictor — seven of them: `animationend` inline module (SR30-B → `review`), `transitionend` via import binding (I2 → `review`), `animationend` via linked module (I3 → `review`), `animationend` classic inline direct write (I4 → `refused`), Web-Animations `onfinish` via import binding (J1 → `review`, the runner never ran), `setTimeout` + a `<style>` block (J1b → `review`), Web-Animations direct write (J2 → `refused`). The predictor fails closed on `addEventListener` callbacks, `.animate()`/`onfinish`, direct writes to the target, and certain `<style>` blocks — while it **passes** `setTimeout` (which the full-page proxy then catches). On the full-page path the two layers therefore complement each other: the predictor catches the event-driven spellings the proxy misses, and the proxy catches the timer spelling the predictor passes. No spelling reached `applied`. The gap is real in the runtime mechanism but robustly masked, so it is Low — **provided** the masking is principled and stays that way. It is not documented as the backstop, and I did not test every possible deferral form (e.g. `MessageChannel`, which delivers inside the settle and is caught by the read-back anyway; a `scroll`/`click` listener, which needs user interaction).

**Fix direction.** Make the proxy account for pending animations/transitions — at the read-back, `document.getAnimations()` with a future `currentTime`/`effect end` is unlanded work, so fail closed on it — **or** document and pin that the static predictor's fail-closed on event listeners is the backstop for event-driven deferrals, so a future loosening of the predictor cannot reopen this.

### 6.3 SR30-L1 — `<base/x href>` evades the runtime `<base>` detection (Low)

**Mechanism.** `verifyFullPage` fails closed on `/<base[\s>]/i` (`runtime-survival.ts:243`) — a `<base` followed by whitespace or `>`. But the HTML tokenizer also treats `<base` followed by **`/`** as a base element (`<base/x href="sub/">` parses as a `BASE` element with a junk attribute — mechanism Q1: `baseTag="BASE"`, and with no CSP the base is honoured, `baseURI=…/dir/sub/`). The runtime regex misses the `/` spelling. Under the sandbox's `base-uri 'none'` the base is ignored (Q2: `baseURI` stays the document URL), while the customer honours it — the SR29-H1 divergence.

**Why Low.** Two backstops mask it. (1) The **abort filter**: when the ignored base makes the page's script resolve to an unservable path, the request aborts and is recorded, failing the measurement closed (D2: `<base/x>` + `<script src="app.js">` with no root `app.js` → `unverified`). (2) The **static predictor's** base regex is `/<base[\s/>]/i` (`github.ts:317`) — it *includes* `/` — so it catches every base spelling and resolves the page's scripts against the declared base before the runtime check runs. The only case that reaches the runtime gap is a `<base/x>` page that declares a base whose ignored-resolution lands on a **served** file different from the customer's resolution (a benign root `app.js` + a malicious `sub/app.js`) — and that shape was **refused by the static predictor** (SR30-A: `refused`, at every base variant including no-base, so the refusal is not base-specific but the predictor's conservatism about the script structure). I could not get it to `applied`.

A dynamically-inserted `<base>` (`document.createElement('base')`, SR30-C) is a separate spelling that the runtime detection also cannot see (it is not in `page.content`), but the static predictor detects runtime base creation (`scriptCreatesBase`, `github.ts:7584`) and refuses it — and my customer-shape stand-in did not even lose the fix for that spelling (`customerAlt="Photo"`), so it is not a reproducible harm.

**Fix direction.** Align the runtime base regex with the static one (`/<base[\s/>]/i`), or rely on the abort filter as the documented primary backstop and note the runtime regex is a coarse first filter.

---

## 7. The neighbour hunt — results

### 7.1 The pending-callback proxy (can a deferred mutation escape it?)
- **Escapes:** event-driven deferrals — `animationend`, `transitionend`, Web-Animations `onfinish` (SR30-M2, D1/Q4). `queueMicrotask`/promise chains land inside the settle (microtasks run before the next task) — not an escape. A self-perpetuating `requestAnimationFrame` loop keeps exactly one pending frame at the read-back, so it fails closed (over-refuses, safe). `MessageChannel`/`postMessage` deliver inside the settle (caught by the read-back) and cannot be delayed past it without blocking the main thread (which times the settle `evaluate` → `catch` → `unverified`). A `setTimeout` scheduled *after* the read-back query but before the verdict is a narrow race, not a deterministic reproduction (not counted). String-callback `setTimeout`/`setInterval` are left pending/unfired by the wrapper → fail closed (correct).
- **Held:** `setTimeout`, `setInterval` (unfired), rAF, idleCallback — all counted (controls C2 + the shipped regressions).

### 7.2 The same-origin abort filter (can a script escape recording?)
- The filter records every aborted request whose `resourceType === 'script'` and fails closed when one is same-origin (`measurementDivergence`, `runtime-survival.ts:445-456`). Module `import`/dynamic-`import`/`<script src>`/injected scripts are all `resourceType: 'script'`. A redirect cannot occur (the handler fulfils or aborts; there is no chain). `blob:` scripts are CSP-blocked under `script-src 'self'` and never reach the network layer (Q6: `blobRan=null`, not recorded) — but blob content is created by the page's own JS, so there is no divergence to exploit. A **cross-origin** abort is deliberately not counted (the documented CDN fidelity limit) — see §8.1. I found no same-origin abort that escapes recording and no cross-origin abort that is falsely counted.

### 7.3 The `<base>` detection
- `/<base[\s>]/i` on `page.content` misses `<base/x` (SR30-L1) and cannot see a script-inserted `<base>` (not in `page.content`). Both are masked (static `[\s/>]` regex + `scriptCreatesBase` + the abort filter). The **over-refusal** (any `<base>` → `unverified`, even a benign `<base href="/">`) is recorded (DECISIONS 2026-12-25) and is the safe direction; see §8.3.

### 7.4 The MIME / decode fixes
- `/\.m?js$/i` + `decodeURIComponent` hold. Neighbours checked: upper-case `.JS`/`.MJS` → served JS, runs (SR29-H2 regression); a module at a **non-JS extension** (`.txt`) is served `text/html`, MIME-refused and **not recorded as aborted** (Q5) — but a customer host would also refuse a `.txt` module, so it is not a divergence unless the customer serves that path as JS (not reproduced as a harm); double-encoded names abort + record (fail-closed); `+` and query strings are handled (§5, SR29-H3).

---

## 8. Weighing the recorded residuals and the fidelity limits

### 8.1 The CDN / remote-script fidelity limit — **not a High in disguise**
The network-less sandbox does not run a cross-origin/CDN script, and the abort filter deliberately does not count a cross-origin abort. The question the brief poses: can a repository attacker weaponise this (a page whose fix is destroyed only by a remote script)? **No — the static predictor refuses every cross-origin script form I tested:**
- static cross-origin `<script src="https://cdn…/mutate.js">` → **refused** (F1; and refused even when the repository also contains `mutate.js`, F3 — the predictor's `resolveRepositoryPath` cannot place a cross-origin URL in the repository, `github.ts:7559-7560`);
- dynamic `import("https://cdn…/mut.js")` in an inline module → **review** (G1); static cross-origin `import … from "https://…"` → **review** (G3);
- even the same-origin dynamic-import control (`import("./mut.js").then(m => m.mutate(…))`) → **review** (G2) — the predictor cannot analyse the `.then` callback.

So a page that loads a remote script never reaches `applied`. The limit is real (the runtime check tolerates cross-origin aborts so a legitimate analytics/CDN tag does not over-refuse every page) but it is **masked by the static gate**, not a fail-open. (Corollary, an observation not a finding: this also means any page that legitimately uses a CDN library has its fix refused/reviewed — a product limitation in the safe direction.)

### 8.2 RISKS rows 120-122
- **Row 120 (non-HTML):** the abort-direction closure is real (S2), but the row's *"fail-open direction is CLOSED"* is **over-broad** — the deferred-mutation direction is open (SR30-M1). **Correct the row** (or land the synthetic-path proxy).
- **Row 121 (pending-timer/interval over-refusal + tick-splitting):** honest and correctly calibrated. A benign one-shot/interval still pending at the read-back → `unverified` is the accepted cost of SR29-H4 (the safe direction — the fix is withheld, not applied wrongly). Tick-splitting (an interval that fires benignly inside the window and mutates only on a later tick) is genuinely unbounded-observation and correctly out of scope. No benign shape here breaks the product beyond the recorded over-refusal.
- **Row 122 (SR29-L1 decoy + §9.1 origin + §9.4 combined page):** unchanged by the closure — see §9.

### 8.3 The parity invariant (benign not over-refused, harmful caught)
- **Harmful caught:** for the literal SR29 spellings and the common shapes, yes (§5). For the SR30-M1 synthetic deferred mutation, **no** — it is written (§6.1). For SR30-M2/L1, the harmful shape is caught *by the static predictor*, not by the runtime mechanism the closure added.
- **Benign not over-refused:** the runtime read-back is the fix's own effect, so an unrelated mutation does not over-refuse (the benign twins pass). Two recorded over-refusals are in the safe direction: any `<base>` → `unverified` (DECISIONS), and a benign pending one-shot/interval → `unverified` (row 121). One further observation: the static predictor **refuses a script that writes to the target directly** even when the write is unrelated (F2: `setAttribute('loading','lazy')` via `document.querySelector('#target')` → `refused`, while the same write behind an import binding is passed) — a conservative fail-closed that can over-refuse a legitimate fix, but it is the predictor's design and the safe direction; not counted.

---

## 9. SR29-L1 (decoy) and the §9.4 combined-page hypothesis — status

- **SR29-L1 (the no-id decoy read-back):** **still masked, unchanged.** The closure did not touch `readTargetElement` (`runtime-survival.ts:196-203`). The decoy attack needs a reset write the static predictor fails closed (`genericStateReadMutationScripts`), so it is still refused at the planner. Not re-counted; carried as recorded.
- **§9.4 (the combined-page hypothesis):** **still a hypothesis, unchanged.** The closure did not touch the batch-apply logic: the measured page is still the single-fix patch (`applyFixesToFile(original, [violation], path)`, `github.ts:7965`) while the write applies all selected fixes (`:8003`). A fix-to-fix interaction on a combined page is still not re-measured. Not reproduced (per the house rule it stays a hypothesis, not a finding); the same-element/different-remediation conflict and the axe hidden-element check still bound the space.
- **§9.1 (the origin-ignoring fulfilment quirk):** unchanged (defence-in-depth note); it is not exploitable while `script-src 'self'` + `connect-src 'none'` hold, and it is what makes the cross-origin fulfilment in F3 harmless.

---

## 10. Provenance of every finding

| Finding | Provenance | Evidence |
|---|---|---|
| `SR29-H1`…`SR29-H4`, `SR29-M1` | **Re-examined against the closure (`7a8506c`+`81df81a`)** | §5 — H1/H2/H3 CLOSED, H4 PARTIAL, M1 CLOSED (abort) |
| `SR30-M1` (synthetic proxy gap) | **Open since the synthetic path was kept** (`68bdb17`); the SR29 closure added the proxy to `verifyFullPage` only; newly identified here, **not recorded** | S1/S3 `survived` (check level) + E2 `applied`/`writes App.jsx` (end-to-end) + the inert `__agPendingOneShots ?? 0` on the synthetic path |
| `SR30-M2` (event-driven deferral) | **Introduced by the SR29-H4 closure** (the proxy counts timers only); newly identified here, not recorded | D1 `survived` (check level) + Q4 (`animationend` at ~2502 ms) + 7 product spellings masked (SR30-B/I2/I3/I4/J1/J1b/J2) |
| `SR30-L1` (`<base/x>`) | **The runtime base regex predates the closure**; the `/` spelling newly identified here, not recorded | Q1/Q2 (parses as BASE, honoured by the customer, ignored by the sandbox) + D2 (abort filter catches the unservable case) + SR30-A (static refuses) |
| CDN/remote-script limit | **Documented fidelity limit**; assessed, **not a fail-open** | F1/F3 refused, G1/G2/G3 review (§8.1) |
| RISKS row 120 | **Over-broad** — correct it | §6.1, §8.2 |
| `SR29-L1` / §9.4 / §9.1 | **Carried, unchanged by the closure** | §9 |

---

## 11. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-30.md`. The nine temporary harness files (`sr30-tmp-*.test.ts`) were created in `src/lib/__tests__/` for the run and **deleted after** — `git status --porcelain --untracked-files=all` is empty and `HEAD` is unchanged at `ae97477`. No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`, the shipped test's own mocking approach), a **local Chromium** (the verification browser) with no network, and a **local route-fulfillment stand-in** for the customer shape. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no Strix was run and no Strix result is claimed. The reproductions are at the **planner + verification-browser level — the decision point** (`planRepositoryFixes` is the exact function the route calls; `verifyRuntimeSurvival` is the exact check it runs); the route's auth/rate-limit/audit/transport layers do not influence the verdict, and the route's forwarding of `page` is pinned by the shipped wiring tests and the `create-pr` route suite.
- **The gate suite** (§4): typecheck 0, lint 0, vitest 58 files / 1647/1647, coverage 73.52/65.8/75.01/76.56 (emitted, all above 55/50/58/57), build 0 (116 pages), Playwright 79/79, `npm audit` Critical 0 / High 0 (18 moderate). The local dev database was healthy for this run (no row-118 wipe).
- **Limits.** The LLM path that produces a remediation was not exercised. The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief and were not re-audited. The hunt concentrated on the SR29 closure's fail-closed mechanisms and their neighbours; the read family, cascade, specificity and template-marker families were re-checked only through the shipped tests and the SR26-SR29 batteries, not re-hunted from scratch. **SR30-M1's customer-loss step is not demonstrable** for a non-HTML fix (the recorded fidelity limit) — it is reported as a measurement fail-open with an end-to-end planner action, not as a demonstrated lost fix, and its severity (Medium) reflects that bound; it escalates to High if the synthetic `survived` is treated as a binding promise or a customer-loss reproduction is found. **SR30-M2's masking** was verified across seven spellings but not every possible deferral form. The §9.4 combined-page interaction remains a hypothesis, not a reproduced finding.
- **Recommended dispositions before the closure is treated as complete:** (1) land the pending-callback proxy on the synthetic path **or** correct RISKS row 120 + re-scope the closure principle (SR30-M1); (2) account for pending animations/transitions in the proxy **or** document + pin the static predictor's fail-closed on event listeners as the backstop (SR30-M2); (3) align the runtime `<base>` regex with the static one or document the abort filter as the primary backstop (SR30-L1).

# READY — Critical 0, High 0, Medium 1, Low 2