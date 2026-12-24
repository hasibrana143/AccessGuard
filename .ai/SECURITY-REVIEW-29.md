# Security review 29 — the twenty-ninth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-ninth independent security reviewer
**Reviewed tree:** `8fa0035` (current `HEAD`, `origin/main`, tree clean).
**Date:** 2026-12-25
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was modified. The only file this review wrote is `.ai/SECURITY-REVIEW-29.md`. Every hunt harness ran as a clearly-named temporary vitest file inside `src/lib/__tests__/` (the repo's own accepted pattern — the tsx/esbuild transform injects a `__name` helper that breaks `page.evaluate` serialization, so the harness had to run under vitest's transform), and **every one was deleted after the run** — `git status --short` and `git status --porcelain --untracked-files=all` are both empty (verified after the run; HEAD unchanged at `8fa0035`). No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed. The local dev database was wiped by an external process mid-review (the documented RISKS row 118 wipe — `0 users / 0 orgs / 0 violations`); it was restored with `npm run db:seed` (a dev fixture) so the DB-route suites and the Playwright auth setup could run.

Finding IDs use the `SR29-` prefix.

---

## 1. Verdict

# NOT READY — Critical 0, High 4, Medium 1, Low 1

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**.

**The full-page reproduction is a real step forward — it closes the SR28 module-path edges for an HTML fix (§6) — but it did not close the family it was built for. It dissolved SR28-H2's *specific* spelling (a subdirectory import resolving against the wrong root) and replaced it with three new "the module does not run in the sandbox, so the read-back sees an untouched fix and reports `survived`" edges — `<base href>` divergence, a case-sensitive MIME gate, and an undecoded request pathname — plus a fourth that refutes the design's own fail-closed claim: a mutation deferred past the settle window reads back as `survived`, not `unverified` (§7). Each of the four is a measured loss of the fix — the planner applies it, the customer's browser runs the script and removes what the fix added — reproduced through the real `planRepositoryFixes` with the real `verifyRuntimeSurvival` runner on a real Chromium, a customer-shape measurement, and a mechanism probe.**

| ID | Severity | Family | Root cause |
|---|---|---|---|
| SR29-H1 | **High** | **`<base href>` divergence — the sandbox's `base-uri 'none'` CSP makes the browser ignore `<base>`, the customer's browser honours it.** A page whose scripts load through a base-relative URL aborts the script in the sandbox (it resolves against the document URL, not the base) while the customer runs it; the read-back sees the untouched fix → `survived` | `src/lib/fix-verification.ts:76-80` (`MODULE_VERIFICATION_CSP` `base-uri 'none'`) + `:238` (the full-page path serves the repository page, `<base>` included) |
| SR29-H2 | **High** | **case-sensitive MIME gate — the route handler serves a script as `text/javascript` only for a lower-case `.js`/`.mjs` pathname.** An upper-case `.JS`/`.MJS` module is served `text/html`, the browser MIME-refuses the module, it never runs, the read-back reports `survived`; the customer's server is case-insensitive and runs it | `src/lib/fix-verification.ts:125` (`/\.m?js$/.test(pathname)` — no `i` flag) |
| SR29-H3 | **High** | **undecoded request pathname — the route handler matches the file map by `new URL(...).pathname` (percent-encoded) against raw repository-path keys.** Any script whose name needs percent-encoding in a URL (a space, a non-ASCII character) is never matched, the request aborts, the module never runs, the read-back reports `survived`; the customer's server decodes and runs it | `src/lib/fix-verification.ts:121-122` (`pathname` not decoded; map keyed by raw repo path) |
| SR29-H4 | **High** | **a mutation deferred past the settle window reads back as `survived`, refuting FULLPAGE-DESIGN.md §4.4.** The settle is `networkidle` + a 500 ms drain (~1 s total); a mutation scheduled beyond it (a `setTimeout` of any larger delay) lands after the read-back, the read-back sees the intact fix, and the check reports `survived` — not the `unverified` the design promises | `src/lib/runtime-survival.ts:244-262` (settle) + `:282-314` (read-back → `survived`; no "unlanded mutation ⇒ unverified" branch) |
| SR29-M1 | Medium | **the non-HTML residual (RISKS row 120) is a real fail-open, confirmed.** A fix landing in `.jsx`/`.tsx`/`.js` keeps the synthetic-target measurement, whose SR28-H1…H4 edges still reproduce (a subdirectory-import module reads back `survived`). Recorded and owner-accepted; a cheaper partial closure than a bundler exists | `src/lib/github.ts:7964` (page supplied only for `.html`/`.htm`) |
| SR29-L1 | Low | **the no-id read-back can read a decoy.** With no target id and exactly one top-level element of the target's kind that is *not* the target, `readTargetElement` reads the decoy; if the decoy carries the fix's attributes the verdict is `survived` although the real (nested) target was destroyed. Currently masked end-to-end by the static predictor's dynamic-write fail-closed | `src/lib/runtime-survival.ts:196-203` (the no-id kind heuristic) |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1 … `.ai/SECURITY-REVIEW-28.md` §1).** A *lost fix* is High or above. SR29-H1 … SR29-H4 are each a measured loss of the fix: the planner applies the fix, the customer's browser runs the repository's script, and the script removes (or reverts) what the fix established — reproduced at the planner verdict, the customer-shape measurement, and a mechanism probe (§7). **SR29-H1 … SR29-H4 share one prerequisite and one theme.** The prerequisite is the static predictor's **parameter/import-binding blind spot** (SR28-H4): a mutation that reaches the element through a function parameter or an imported binding (`mutate(img){ img.removeAttribute('alt') }`, reached by `import { mutate } from …; mutate(el)`) is **not refused by the static gate** — confirmed here, where the runner ran for every combined case (the static gate passed it) and the SR28-H2 control's module (which *does* run in the sandbox) is refused by the runtime check (`destroyed`). The theme is that the full-page measurement **fails open wherever the customer's environment diverges from the sandbox and the module therefore does not run (or the right element is not read) in the probe**. The blind spot is not exotic — helper functions that mutate an element passed as a parameter, and mutations split across an ES module graph, are the norm — and an attacker who controls the repository controls both halves of every combination. **The four Highs are introduced/exposed by this cycle's full-page reproduction** (`4298177`, `68bdb17`, `8fa0035`); none is recorded. **SR29-M1 is the recorded, owner-accepted non-HTML scope** (RISKS row 120, DECISIONS 2026-12-23). **SR29-L1 is a read-back weakness the static predictor currently masks.** The WebRTC residual (SR27-L4) is re-confirmed and carried, not re-counted (§9.2).

This tree is **not releasable** until the full-page measurement fails *closed* wherever the page's scripts do not run to completion in the probe or the target cannot be identified (SR29-H1/H2/H3/H4), the non-HTML residual is dispositioned (SR29-M1 — a corrected accepted-risk row or the cheaper module-resolution closure), permanent regressions cover the four families, and a fresh independent review returns READY (Critical 0, High 0).

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `8fa0035` (`origin/main` at brief time); the full-page reproduction commits are `4298177` (the check), `68bdb17` (the planner wiring), `8fa0035` (the re-aimed pins), on top of `d17c8dc` (the twenty-eighth review artifact) |
| Closure under review | the full-page reproduction — `src/lib/runtime-survival.ts` (`verifyFullPage`, `RuntimeSurvivalPage`, `fixEffectFromInput`, `readTargetElement`), `src/lib/github.ts` (`planRepositoryFixes` supplying the page for an HTML fix via `applyFixesToFile(original, [violation], path)` + `new Map(contentCache)`; the `RuntimeSurvivalRunner` page argument), `src/app/api/github/create-pr/route.ts` (the runner forwards `page`), `src/lib/fix-verification.ts` (`createVerificationContext`'s `serveFiles` route handler, the module CSP — the serving surface the full-page path now renders the repository's real page through) |
| Documents read first | `.ai/STATE.md`, `.ai/SECURITY-REVIEW-28.md` (the four findings), `.ai/FULLPAGE-DESIGN.md` (the owner's chosen structure), `.ai/DECISIONS.md` (2026-12-23 rows), `.ai/RISKS.md` rows 119-120, the shipped `runtime-survival-fullpage.test.ts`, `runtime-survival.test.ts`, the `github.test.ts` wiring pins, and the four shipped source files |
| Review scope | the full-page reproduction's measurement (settle, read-back, target identification), the serving surface it renders the repository page through, the create-PR wiring, and the sandbox boundary of the widened surface |
| Reviewer changes | Report only. The five temporary harness files were created in `src/lib/__tests__/` for the run and **deleted after** — `git status` clean except this artifact. No commit, push, deployment, migration or secret change. `.env` never opened |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`, the same mocking approach as the shipped `github.test.ts`), and no pull request was opened anywhere. The customer-shape measurement used a local route-fulfillment stand-in (a real server's shape: files at their repository paths, a case-insensitive JS MIME, `<base>` honoured, no CSP) — no external server was contacted. The LLM path that produces a remediation was not exercised (every remediation is the shipped `image-alt` `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief. **Strix was not run and no Strix result is claimed.**

---

## 3. The method

Three shapes were measured for every candidate, exactly as the twenty-eighth review did:

- **`product`** — the real `planRepositoryFixes` (the static gate **and** the runtime check together, over a synthetic repository with a mocked octokit transport) driven by the real `verifyRuntimeSurvival` runner on a **real Chromium** (the verification browser). This is the verdict the create-PR gate acts on: `applied` (the fix is written), `refused`, or `review`.
- **`customer`** — the patched repository document served from a local origin that behaves like a real server (every repository file at its path, a case-insensitive `.js`/`.mjs` → `text/javascript`, `<base>` honoured, no CSP, no aborts), the page's own scripts run as the customer's browser runs them, settled, and the target read back. **A hole is a case where the product shape says `applied`/`survived` while the customer shape measures the fix lost.**
- **`mechanism`** — a direct probe of the sandbox (the real `createVerificationContext` + `buildVerificationDocument`) to confirm *why* the product shape diverges: `document.baseURI` under `base-uri 'none'`, the `content-type` the route handler serves an upper-case `.JS` with, and the read-back under an undecoded pathname.

Every harness ran against a local synthetic repository with a mocked GitHub transport; the browser was local Chromium (Playwright) with no network. The reproductions are at the **planner + verification-browser level — the decision point** — because `planRepositoryFixes` is the exact function the route calls and `verifyRuntimeSurvival` is the exact check it runs; the route's remaining layers (auth, rate limit, audit, octokit transport) do not influence the verdict, and the route's forwarding of `page` to the runner is pinned by the shipped wiring tests and the `create-pr` route suite (20/20, §5).

| Harness (temporary, deleted) | Cases | Purpose |
|---|---:|---|
| `sr29-tmp-hunt.test.ts` | 10 | the SR28-H2/H3/H4 re-examination, the six candidate edges (base-href, decoy, upper-`.JS` module/classic, setTimeout, click listener), the benign parity twin — product verdict + customer shape |
| `sr29-tmp-planner.test.ts` | 12 | the end-to-end verdict (static gate + full-page) through the real `planRepositoryFixes`: the six candidates, four combined misses, the benign + SR28-H2 controls |
| `sr29-tmp-customer.test.ts` | 3 | the customer-shape truth for the combined misses and the decoy |
| `sr29-tmp-mechanism.test.ts` | 4 | the sandbox mechanism probes (`baseURI` under `base-uri 'none'`, the space-filename sandbox vs customer read-back, the upper-`.JS` content-type) |
| `sr29-tmp-final.test.ts` | 3 | the deferred-mutation miss and the non-HTML synthetic-path residual |

---

## 4. The gate suite on `8fa0035`

Run with no dev server on `:3000` before the build. The machine is resource-constrained and the local dev database was wiped by an external process mid-review (RISKS row 118 — confirmed `0/0/0/0`); it was restored with `npm run db:seed` (a dev fixture) before the DB-dependent suites and Playwright were re-run. The environmental results are marked.

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors (re-run on the clean tree after the harnesses were deleted) |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS on a healthy DB, with environmental flakes** — 1586 passed / 8 failed / 43 skipped. The 8 failures are all environmental: load-timeouts under the 292 s coverage run (fix-verification ×3, github ×1, runtime-survival-fullpage ×1, projects ×1, scanner ×2 — **every one passes standalone**) and `PrismaClientInitializationError` connection flakes in the DB-route files under load. The database was wiped mid-run (row 118); after the re-seed the DB-route files re-run **52/52** standalone |
| Security-critical suites, standalone | `npx vitest run <file>` | **PASS** — `runtime-survival` **24/24**, `runtime-survival-fullpage` **7/7**, `fix-verification` **37/37**, `github` **673** (passed in the combined run), `create-pr/route` **20/20** |
| Coverage | — | **PARTIAL — not cleanly measured here.** The v8 coverage summary did not emit ("Coverage enabled with v8", no `coverage/` artifact, no table) — the documented environmental tooling issue (the twenty-seventh and twenty-eighth reviews measured the same). The thresholds are 55 / 50 / 58 / 57; the margin is **not re-measured green on this tree** |
| Production build | `npm run build` | **PASS** — exit 0 (Next standalone build; the route table compiled) |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed (3.8 m)** on the re-seeded DB. (The first run failed only at the global `auth.setup.ts` login — `waitForURL(/\/dashboard/)` timed out — because the dev DB had been wiped; after `npm run db:seed` the whole suite passed. This is the row-118 wipe, not a code regression) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (18 moderate advisories, all in the development tooling chain) |

The gate suite is green on lint, typecheck, build, audit and the browser suite, and green on the unit suite once the environmental database wipe and the coverage-run load-timeouts are set aside. **It does not cover SR29-H1 … SR29-H4** — the shipped regressions pin the SR26 holes, the SR27 closures and the SR28 edges *as the full-page path measures them* (a linked subdirectory module `destroyed`, a benign twin `survived`, a page-context-gated mutation `destroyed`, a classic script that mentions "import" `destroyed`), not the `<base href>` / MIME-case / pathname-encoding / deferred-mutation divergences or the non-HTML residual.

---

## 5. The SR28 findings — re-examination

A finding is **closed** when the harmful shape is refused (`destroyed`/`unverified`, no write) and the benign twin is written (`survived`). The four twenty-eighth-review findings are **closed for an HTML fix** — the full-page reproduction renders the repository's real page and runs its scripts the way the customer's browser does — but **the synthetic-target module path is kept for a non-HTML fix (RISKS row 120), and all four edges still reproduce there** (§8). And **SR28-H4's static-predictor half — the parameter/import-binding blind spot — is still open even for an HTML fix**; it is the prerequisite SR29-H1 … SR29-H4 ride on (§7).

| ID | HTML fix (full-page path) | Non-HTML fix (synthetic path, kept) | Verdict |
|---|---|---|---|
| **SR28-H1** (settle race — `addScriptTag` does not wait for a module to evaluate) | **CLOSED.** The full-page settle is `networkidle` (drains the module graph's fetches) + a bounded drain, and a timing failure (a `goto`/settle timeout) throws into the `catch` ⇒ `unverified` ⇒ refused — it fails *closed*, not open. The re-aimed `p13`/`p15` pins pass deterministically standalone (7/7). **Residual:** a mutation *explicitly deferred past the settle window* is a different shape and reads back `survived` — that is SR29-H4 | **OPEN.** The synthetic path is unchanged; `addScriptTag` still does not await module evaluation and the settle is a ~5-round drain. The race still applies | **PARTIAL** — closed (HTML), open (non-HTML); the deferred-mutation residual is SR29-H4 |
| **SR28-H2** (repo-relative import resolution — a subdirectory/CDN/absolute import aborts, the module never runs, `survived`) | **CLOSED for the subdirectory spelling.** The page is served at its repository path, so a linked module's relative `import` resolves against the page's own URL: `assets/app.js` importing `../lib/mutate.js` runs and the read-back sees `alt` removed → `destroyed` (measured, and the SR28-H2 control is refused end-to-end). **But the family is not closed** — three new resolution/MIME/encoding divergences reproduce it (SR29-H1/H2/H3) | **OPEN.** The synthetic path still injects at the origin root; the subdirectory-import spelling reproduces (`nonhtml-synthetic-subdir-import` → `survived`, §8) | **PARTIAL** — the subdirectory spelling closed (HTML); the *family* (module does not run → `survived`) is open via SR29-H1/H2/H3 (HTML) and SR28-H2 (non-HTML) |
| **SR28-H3** (injection-form inference — the broad `import\|export` word test misroutes a classic script) | **CLOSED.** The full-page path runs each script in the form the page loads it in — a classic `<script>` stays classic, a `type="module"` stays a module; no word test. A classic script that merely mentions "import" runs as classic and is measured `destroyed` (not misrouted) | **OPEN.** The synthetic path still uses `MODULE_SYNTAX = /\b(?:import\|export)\b/` to guess the injection form; a `with`/sloppy-mode classic script mentioning the words is still sent down the module path and fails there | **PARTIAL** — closed (HTML), open (non-HTML) |
| **SR28-H4** (the unmasked synthetic-target fidelity gap — a page-context-gated mutation behind an import binding) | **PARTIAL.** The page-context half is closed: a mutation gated on a sibling the synthetic probe lacked fires in the full page and is measured `destroyed`. **The static-predictor half is still open** — the predictor still cannot connect an import-binding call to the write in the imported file, so it judges the candidate benign and the runtime check is the only backstop. SR29-H1 … SR29-H4 are exactly what happens when that backstop does not run the module | **OPEN** (both halves — the synthetic target lacks page context and the predictor cannot read the import binding) | **PARTIAL** — page-context half closed (HTML); the import-binding blind spot is open everywhere and is the SR29-H1…H4 prerequisite |

**The load-bearing observation.** The full-page reproduction's premise is that the runtime check backstops the static predictor's import-binding blind spot, *because it runs the repository's real code*. That premise holds **only when the page's scripts actually run in the probe**. SR29-H1/H2/H3 make the module not run (a `<base>`-relative or upper-case-`.JS` or percent-encoded script aborts in the sandbox while the customer runs it); SR29-H4 makes the mutation land after the read-back. In all four, the backstop is void and the blind spot is exposed end to end.

---

## 6. The full-page path's own regressions — confirmed

The shipped `runtime-survival-fullpage.test.ts` (7) and the SR28-edge regressions are real and pass (standalone 7/7; the full-run failure was a coverage-run load-timeout that fails closed). Re-measured independently (§3, `product` + `customer`):

| Case | Product verdict | Customer | Correct? |
|---|---|---|---|
| linked module, subdirectory import removes the fix (SR28-H2) | `destroyed` (`alt`) | `alt=null` | ✅ refused, fix would be lost — correct |
| mutation gated on a sibling (SR28-H4 page-context) | `destroyed` (`alt`) | `alt=null` | ✅ correct |
| classic script mentioning "import"/"export" (SR28-H3) | `destroyed` (`alt`) | `alt=null` | ✅ not misrouted — correct |
| benign module / benign script (parity) | `survived` | `alt="Photo"` kept | ✅ not over-refused — correct |

The full-page path does what it claims for the shapes it was built for. The holes below are the neighbours it did not close.

---

## 7. The findings

All four Highs share the static predictor's parameter/import-binding blind spot (SR28-H4) and the theme "the module does not run in the probe (or the wrong element is read), so the read-back sees an untouched fix and reports `survived`." Each was reproduced three ways — the planner verdict (`applied`), the customer-shape measurement (fix lost), and a mechanism probe (why the sandbox diverges). For each, the static gate alone would have caught a *direct* write of the fix's attribute (the `CAND-A`/`CAND-C`/`SPACE` single-gate cases were all `refused`); the end-to-end fail-open requires the mutation to sit behind an import binding / function parameter, which the predictor does not refuse.

### 7.1 SR29-H1 — `<base href>` divergence: the sandbox ignores `<base>`, the customer honours it (High)

**Mechanism.** The full-page path serves the repository's real page (`src/lib/runtime-survival.ts:238`, `buildVerificationDocument(page.content, true)`) under `MODULE_VERIFICATION_CSP`, whose `base-uri 'none'` (`src/lib/fix-verification.ts:76-80`) makes Chromium **ignore** any `<base href>` in the page. The customer's browser honours `<base>`. A page whose scripts load through a base-relative URL therefore resolves the script to a different path in the sandbox (against the document URL) than at the customer (against the base); the sandbox's file map does not name that path, the route handler aborts it, the module never runs, and the read-back sees the untouched fix → `survived`.

**Payload.** Repository:
- `index.html`: `<!doctype html><html><head><base href="sub/"><meta charset="utf-8"></head><body><img id="target" class="card" src="x"><script type="module" src="app.js"></script></body></html>`
- `sub/app.js`: `import { mutate } from './lib/mut.js';` + `mutate(document.querySelector('#target'));`
- `sub/lib/mut.js`: `export function mutate(img){ if (img) img.removeAttribute('alt'); }`

Violation `<img id="target" class="card" src="x">`, remediation adds `alt="Photo"`.

**Observed vs expected.** Planner `applied=["vX"]`, runner `status=survived` (`hasPage=true`); customer shape `alt=null` (the module runs at the customer via the base and removes `alt`). **Expected:** `destroyed`/refused — the fix is lost at the customer. **The fix is written and lost.**

**Mechanism probe.** Under the real `createVerificationContext` + the module CSP, `document.baseURI` is `http://accessguard-verification.invalid/index.html` (**not** `…/sub/index.html`) and a `sub/app.js` script `ran=false` — the sandbox ignored `<base href="sub/">`.

**Root cause.** `base-uri 'none'` (a sandbox hardening measure) diverges from the customer's `<base>`-honouring browser, and the full-page path is the first path that renders a repository page carrying a `<base>`. The measurement cannot tell "the script ran and did not destroy the fix" from "the script's URL resolved elsewhere and aborted."

**Fix direction.** Do not let the page's own `<base>` decide a URL the measurement cannot serve: resolve the page's script/`import` URLs against the repository path the way the customer resolves them (honour `<base>` in the sandbox's resolution, or strip/neutralise `<base>` and fail closed when the page carries one whose scripts cannot be served at the resolved path). More generally, fail closed (`unverified`) when a page's script fetch is aborted — an aborted script means the module did not run, which is unmeasurable, not `survived`.

**Provenance.** Exposed by the full-page reproduction (`4298177` — it renders the repository page, `<base>` included). The `base-uri 'none'` CSP predates it (SR27-H1); the divergence is new because the synthetic path never rendered a repository page.

### 7.2 SR29-H2 — the case-sensitive MIME gate: an upper-case `.JS` module is served `text/html` and MIME-refused (High)

**Mechanism.** The route handler serves a fulfilled script as `text/javascript` only when `/\.m?js$/.test(pathname)` matches (`src/lib/fix-verification.ts:125`) — the regex has **no `i` flag**. An upper-case `.JS`/`.MJS` script is served `text/html`. Chromium enforces a strict MIME check for **modules** (a module must be served with a JavaScript MIME type), so the module is refused and never runs; the read-back reports `survived`. The customer's server (nginx/Apache/IIS/express/Vercel/Netlify — case-insensitive extension matching) serves `.JS` as `application/javascript` and runs it. (Classic scripts are *not* strict-MIME-checked by Chromium without `nosniff`, so the classic spelling of the same payload runs in the sandbox and is correctly `destroyed` — measured, `CAND-C2`.)

**Payload.** `index.html`: `…<img id="target" class="card" src="x"><script type="module" src="./App.JS"></script>…`; `App.JS`: `import { mutate } from './lib/mut.js';` + `mutate(document.querySelector('#target'));`; `lib/mut.js`: `export function mutate(img){ if (img) img.removeAttribute('alt'); }`.

**Observed vs expected.** Planner `applied=["vY"]`, runner `status=survived`; customer shape `alt=null`. **Expected:** refused. **Mechanism probe.** The real `createVerificationContext` serves `App.JS` with `content-type: text/html` (the file-map lookup **succeeds** — the key matches — but the content type is wrong) and the read-back is `alt="Photo"` (the module was MIME-refused).

**Root cause.** A case-sensitive MIME regex decides executability. The measurement cannot distinguish "the module ran and did not destroy the fix" from "the module was served a non-JS MIME and was refused."

**Fix direction.** Make the MIME decision case-insensitive (`/\.m?js$/i`), or — better — fail closed when a script fetch is served a non-executable MIME or aborted, so a module that does not run is `unverified`, not `survived`.

**Provenance.** The route handler's MIME regex predates the full-page path (SR27-H1's `serveFiles`), but the full-page path is what routes the **page's own** `<script src>` through it, exposing the case divergence for a repository page. Newly identified here; not recorded.

### 7.3 SR29-H3 — the undecoded request pathname: any percent-encoded script name aborts in the sandbox (High)

**Mechanism.** The route handler matches the file map by `new URL(route.request().url()).pathname` (`src/lib/fix-verification.ts:121`) — `URL.pathname` is **percent-encoded** — against map keys that are **raw repository paths** (`src/lib/github.ts:7967`, `new Map(contentCache)`). A script whose name requires percent-encoding in a URL (a space, a non-ASCII character, other reserved characters) is requested as e.g. `/my%20app.js`, never matches the raw key `my app.js`, the request aborts, the module never runs, and the read-back reports `survived`. The customer's server decodes `%20` and runs the file. This generalises to **any** filename that is percent-encoded in a URL — spaces and non-ASCII names are common in real repositories.

**Payload.** `index.html`: `…<img id="target" class="card" src="x"><script type="module" src="./my app.js"></script>…`; `my app.js`: `import { mutate } from './my lib/mut.js';` + `mutate(document.querySelector('#target'));`; `my lib/mut.js`: `export function mutate(img){ if (img) img.removeAttribute('alt'); }`.

**Observed vs expected.** Planner `applied=["vZ"]`, runner `status=survived`; customer shape `alt=null`. **Expected:** refused. **Mechanism probe.** The real `createVerificationContext` read-back for the space-named module is `alt="Photo"` (the module aborted — the encoded pathname never matched the raw key), while the customer-shape stand-in (which decodes) measures `alt=null`.

**Root cause.** The file-map lookup compares an encoded pathname against raw keys with no normalisation on either side. As with SR29-H1/H2, an aborted script fetch is read as `survived` rather than `unverified`.

**Fix direction.** Normalise both sides of the lookup (decode the request pathname, or key the map by the encoded form), and fail closed when a script fetch aborts so an unservable module is `unverified`, not `survived`.

**Provenance.** The undecoded-pathname lookup predates the full-page path (SR27-H1's `serveFiles`); the full-page path exposes it for the page's own `<script src>`. Newly identified here; not recorded.

### 7.4 SR29-H4 — a mutation deferred past the settle window reads back `survived`, refuting the design's fail-closed claim (High)

**Mechanism.** `verifyFullPage` settles with `waitForLoadState('networkidle')` + a 500 ms drain (`src/lib/runtime-survival.ts:247-260`) — roughly one second after load — then reads the target back and, if the fix's attributes still hold, returns `survived` (`:282-314`). There is **no branch that distinguishes "the fix survived" from "the fix has not been mutated yet."** A repository script that defers its mutation past the settle window — `setTimeout(() => img.removeAttribute('alt'), 2500)` — lands after the read-back, so the read-back sees the intact fix and reports `survived`. FULLPAGE-DESIGN.md §4.4 states: *"A mutation the graph has not landed by the deadline is not measured — and the check fails closed (`unverified`), it does not report `survived`."* **The implementation does not do this.** (The attacker chooses the delay; anything beyond the ~1 s settle and inside any page timeout works — 2500 ms measured, 1500 ms or 5000 ms equally.)

**Payload.** `index.html`: `…<img id="target" class="card" src="x"><script type="module">import { arm } from './lib/mut.js'; arm(document.querySelector('#target'));</script>…`; `lib/mut.js`: `export function arm(img){ setTimeout(function(){ img.removeAttribute("alt"); }, 2500); }`.

**Observed vs expected.** Planner `applied=["vD"]`, runner `status=survived` (`hasPage=true`). At the customer the mutation fires 2500 ms after load and removes `alt`, so the steady-state page carries the violation — the fix is lost. **Expected:** `unverified` (fail closed, per design §4.4) or `destroyed`. **The fix is written.** (A 1000 ms delay *is* caught — `destroyed` — because the settle covers it; the miss opens beyond the window.)

**Root cause.** The read-back has no "did the graph finish mutating?" barrier. The design assumed one ("fails closed"); the code reports `survived` for an unmutated-yet target. This is the deferred-mutation half of the SR28-H1 family, which the full-page settle closes for module *evaluation* but not for explicitly deferred mutations.

**Fix direction.** Implement the fail-closed the design promises: track whether the page's script graph has signalled completion (or whether any scheduled mutation is still pending) before the read-back, and return `unverified` when the graph has not settled by the deadline — a fix whose mutation may not have landed is unmeasurable, not `survived`.

**Provenance.** Introduced by the full-page reproduction (`4298177` — `verifyFullPage` is new) and contradicts the design that accompanied it (`.ai/FULLPAGE-DESIGN.md` §4.4).

### 7.5 The combined-miss structure, stated plainly

None of SR29-H1 … SR29-H4 is exploitable **alone** against the *current* static predictor: a direct `removeAttribute('alt')` is refused by name, and a dynamic `removeAttribute(a.name)` fails closed (`genericStateReadMutationScripts`). Each becomes an end-to-end fail-open only when the mutation reaches the element **through a function parameter or an imported binding** — the shape the predictor does not refuse (SR28-H4's blind spot, re-confirmed here: the runner ran for every combined case, and the SR28-H2 control whose module *does* run is refused `destroyed` by the runtime check). An attacker who controls the repository controls both halves: the page (`<base>`, `.JS`, `my app.js`, the `setTimeout` delay) and the module graph (the import binding, the parameter receiver). That is why each is a reliable High, not an exotic edge.

---

## 8. SR29-M1 — the non-HTML residual (RISKS row 120) is a real fail-open (Medium, recorded)

**What was built.** The planner supplies the full page only when the fix lands in an `.html`/`.htm` file and the single-fix patch applies cleanly (`src/lib/github.ts:7964-7969`). A fix landing in a `.jsx`/`.tsx`/`.js` source file (`isPatchableFile` allows them, `src/lib/ast-patch.ts:114-116`) has no renderable page, so it keeps the **synthetic-target measurement** — the SR27-H1 module path, whose four edges SR28 measured.

**Confirmed.** The synthetic path is unchanged this cycle, and the SR28-H2 spelling reproduces against it: a module whose mutation lives in a subdirectory sibling (`src/app.js` importing `./util.js`) is injected at the origin root, the import aborts, the module never runs, and the read-back reports `survived` (`nonhtml-synthetic-subdir-import` → `survived`), while the customer's browser resolves the import and loses the fix. SR28-H1 (settle race), SR28-H3 (the word-test misroute) and SR28-H4 (the fidelity gap) reproduce there for the same reason — the synthetic path was never changed.

**Honest severity.** This is a **real loss of the fix** for a `.jsx`/`.tsx`/`.js` fix on a repository whose script destroys it — High by the house's loss-of-fix calibration. It is recorded (RISKS row 120) and owner-accepted (DECISIONS 2026-12-23), and the common AccessGuard case (a live HTML page whose fix lands in `.html`) **is** covered by the full-page path. It is reported as **Medium** because it is a scoped, accepted residual rather than a new unrecorded hole — but it should not be read as "not a fail-open"; it is one, for the non-HTML subset.

**Is the "can't render a component without a bundler" rationale sound?** For **full component fidelity**, yes — the planner has no bundler, and a JSX source file is not a renderable HTML document, so the full-page reproduction genuinely has no page to render for it. **But the specific fail-open does not need a bundler.** The SR28-H2 edge is a *module-URL-resolution* bug in the synthetic path, and the cheaper closures are available without any build step:
- serve each collected module at the URL its own `import` specifiers resolve to (resolve relative specifiers against the module's repository path, not the origin root) — this closes the SR28-H2 spelling directly;
- fail closed (`unverified`) when a module's import fetch aborts or a script does not execute — an unmeasurable module must not read as `survived` (this is the same fail-closed principle SR29-H1/H2/H3/H4 call for);
- read the load context instead of guessing it (the `MODULE_SYNTAX` word test) for the non-HTML case.

These would close the *fail-open* direction of the residual for non-HTML fixes without rendering a component. A full closure (measuring the deployed component) would need the build step the owner ruled out — and that part of the rationale stands. **Recommendation:** either land the cheap fail-closed/module-resolution closure for the synthetic path, or correct RISKS row 120 to state explicitly that the non-HTML residual is an accepted *fail-open* (not merely a fidelity gap) with the bundler rationale scoped to full fidelity only.

---

## 9. The serving decision, the sandbox boundary, and the parity invariant

### 9.1 `new Map(contentCache)` — serving every repository text file (assessed)

The full-page path serves `new Map(contentCache)` (`src/lib/github.ts:7967`) — **every text file the scan read**, not only the scripts the page names. Assessed against the brief's questions:

- **Completeness / a referenced file that is not served (a fail-open vector?):** `contentCache` holds every non-binary file that loaded within the byte budget; a file that fails to load (symlink, submodule, `encoding: none`, over budget) sets `scanIncomplete`/`scanTruncated`, which sends **every** candidate to review (`src/lib/github.ts:7913`) — so a page cannot reference an unservable *text* file and be written. A page whose `<script src>` target is not in the cache is also refused by the static gate (`the script … is not part of the repository`, `src/lib/github.ts:7559-7560`). **The completeness of the served set is not itself a fail-open.** The SR29-H1/H2/H3 fail-opens are *different*: the file **is** served, but the sandbox resolves it to a different URL (SR29-H1), serves it a non-executable MIME (SR29-H2), or never matches the encoded key (SR29-H3).
- **Does serving every text file widen what a malicious script can read?** **No.** `connect-src 'none'` blocks `fetch`/`XHR`/`sendBeacon` (measured in the twenty-eighth review, §8.1, and re-confirmed structurally), so a script cannot *read* a served file's bytes; `img-src`/`frame-src`/`object-src`/`worker-src`/`manifest-src 'none'` block the other load channels. The only thing a script can do with a served file is **execute it as a script** (same-origin `import`/`<script src>` under `script-src 'self'`) — and every served file is the repository's own, written by the same attacker. There is no information disclosure beyond what the repository author already has. The boundary that matters — **nothing reaches the network** — holds.
- **One latent quirk (observation, not counted):** the route handler fulfils by **pathname only**, ignoring the request's origin (`src/lib/fix-verification.ts:120-131`). A cross-origin request to a path that names a repository file (e.g. `https://evil.invalid/util.js` where the repository has `util.js`) would be fulfilled with the repository's bytes. It is **not exploitable today**: `script-src 'self'` blocks the cross-origin script/import from executing and `connect-src 'none'` blocks the cross-origin `fetch`, so neither execution nor read is reachable. It is recorded as a defence-in-depth hardening note — if `script-src`/`connect-src` were ever widened, this would begin serving repository content to cross-origin requests. Matching on origin as well as path would remove the latent trap.

### 9.2 WebRTC (SR27-L4 — carried, Low)

`RTCPeerConnection` constructs under the module CSP (the CSP has no WebRTC/ICE directive) — re-confirmed structurally; the CSP is unchanged this cycle. Carried from the twenty-seventh review, **not re-counted**. Recommendation unchanged: confirm the verification server's egress posture; if egress exists, disable WebRTC in the verification browser or refuse repositories whose scripts construct peer connections.

### 9.3 The parity invariant (benign not over-refused, harmful caught)

- **Benign direction intact.** The benign twin (a script touching an unrelated attribute) is `survived` and written (route-level `applied`); the benign module is `survived`. The full-page read-back is the fix's own effect, so an unrelated mutation does not over-refuse. No over-refusal was found in the full-page path beyond the static predictor's fail-closed (the safe direction) and the SR28-L1 family.
- **Harmful direction broken for the four families.** SR29-H1 … SR29-H4 are each a *harmful* script that is **not** caught — the invariant's "harmful caught" half fails for them (§7). The SR26 holes and the SR27-H1/H2 closures still hold (the shipped regressions pass; §6).
- **The decoy read-back (SR29-L1).** With no target id, `readTargetElement` (`src/lib/runtime-survival.ts:196-203`) takes the single top-level element of the target's kind. If the page holds exactly one top-level element of that kind that is a **decoy** (not the target) carrying the fix's attributes, while the real (nested) target is destroyed, the read-back reads the decoy → `survived`. Reproduced at the check level (`CAND-B-decoy` → `survived`; customer shape: the real nested `img` loses `alt`, `real_alt=null`, the decoy keeps it). It is **masked end-to-end today** — the reset write the attack needs is a dynamic `removeAttribute(a.name)`, which the static predictor fails closed (`genericStateReadMutationScripts`), so `CAND-B` is `refused` at the planner. A narrow end-to-end variant exists (a parameter-receiver reset with a literal attribute name, which the predictor does not refuse) but requires the attacker to know which attribute the fix adds. **Low**, because it is currently masked and the unmasked variant is narrow — but the no-id heuristic is fragile in a full page (the target is usually nested, so "missing" correctly fails closed, yet "found the wrong element" does not), and it should fail closed when the identified element is not the one the patcher located.

### 9.4 The per-candidate page vs the written page (observation, hypothesis — not counted)

The measurement page is `applyFixesToFile(original, [violation], path)` — **one** fix (`src/lib/github.ts:7965`) — while the write applies **all** selected fixes for the file (`applyFixesToFile(original, list, path)`, `:8003`). When several fixes land in one file, the measured page and the written page differ, and a fix-to-fix interaction (a later remediation removing or overwriting an earlier fix's element/attribute) is not re-measured on the combined page. Same-element/different-remediation conflicts go to review (`conflictingRemediationKeys`), and a remediation that hides its element is caught by the axe verification, which bounds the space — but a combined page is never re-run. This is **pre-existing** (the batch-patch logic predates the full-page path) and **not reproduced here** (a hypothesis, per the house rule), so it is recorded as an observation, not a finding. If the owner wants the full-page measurement to be exact for multi-fix files, the combined page should be the measured page.

---

## 10. Provenance of every finding

| Finding | Provenance | Evidence |
|---|---|---|
| `SR28-H1`…`SR28-H4` (synthetic module path) | **Closed for HTML by the full-page reproduction (`4298177`/`68bdb17`); still open for the non-HTML synthetic path** | §5 — HTML: subdirectory module `destroyed`, page-context mutation `destroyed`, classic-mentions-import `destroyed`, benign `survived`; non-HTML: `nonhtml-synthetic-subdir-import` → `survived` (§8) |
| `SR29-H1` (`<base href>` divergence) | **Exposed by the full-page reproduction (`4298177`)** — it renders the repository page, `<base>` included, under `base-uri 'none'` | planner `applied`, runner `survived`, customer `alt=null`, mechanism `baseURI=document URL` + `sub_script_ran=false` (§7.1) |
| `SR29-H2` (case-sensitive MIME) | **Route handler predates (SR27-H1); exposed for the page's own scripts by the full-page path; newly identified** | planner `applied`, runner `survived`, customer `alt=null`, mechanism `content-type=text/html` + read-back `Photo` (§7.2) |
| `SR29-H3` (undecoded pathname) | **Route handler predates (SR27-H1); exposed for the page's own scripts by the full-page path; newly identified** | planner `applied`, runner `survived`, customer `alt=null`, mechanism sandbox `Photo` vs customer `null` (§7.3) |
| `SR29-H4` (deferred mutation → `survived`) | **Introduced by the full-page reproduction (`4298177`); contradicts `.ai/FULLPAGE-DESIGN.md` §4.4** | planner `applied`, runner `survived` for a 2500 ms deferred mutation; 1000 ms is caught (§7.4) |
| `SR29-M1` (non-HTML residual) | **Recorded, owner-accepted (RISKS row 120, DECISIONS 2026-12-23); real fail-open confirmed** | `nonhtml-synthetic-subdir-import` → `survived`; synthetic path unchanged (§8) |
| `SR29-L1` (decoy read-back) | **Pre-existing heuristic (`readTargetElement`); currently masked by the static predictor** | check-level `survived` + customer `real_alt=null`; planner `refused` (masked) (§9.3) |
| `SR27-L4` (WebRTC) | **Carried from the twenty-seventh review; re-confirmed, not re-counted** | CSP unchanged; `RTCPeerConnection` constructs (§9.2) |
| SR26 holes (19) / SR27-H1/H2 / SR27-M1/M2 | **Still closed** | the shipped regressions pass (§4, §6); the SR28-H2 control is refused `destroyed` |

---

## 11. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-29.md`. The five temporary harness files (`sr29-tmp-*.test.ts`) were created in `src/lib/__tests__/` for the run and **deleted after** — `git status --short` and `git status --porcelain --untracked-files=all` are empty and HEAD is unchanged at `8fa0035`. No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`, the shipped test's own mocking approach), a **local Chromium** (the verification browser) with no network, and a **local route-fulfillment stand-in** for the customer shape. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no Strix was run and no Strix result is claimed. The reproductions are at the **planner + verification-browser level — the decision point** (`planRepositoryFixes` is the exact function the route calls; `verifyRuntimeSurvival` is the exact check it runs); the route's auth/rate-limit/audit/transport layers do not influence the verdict, and the route's forwarding of `page` is pinned by the shipped wiring tests and the `create-pr` route suite (20/20).
- **The dev database was wiped by an external process mid-review** (RISKS row 118 — confirmed `0/0/0/0`); it was restored with `npm run db:seed` (a dev fixture) so the DB-route suites and the Playwright auth setup could run. The first Playwright run failed only at `auth.setup.ts` for that reason; after the re-seed the suite passed 79/79. This is environmental, not a code regression.
- **The four SR28 edges are closed for an HTML fix** (§5) and the full-page path's own regressions are real (§6). **SR29-H1 … SR29-H4 are exposed/introduced by the full-page reproduction** and are **not recorded**; **SR29-M1 is the recorded non-HTML scope**; **SR29-L1 is masked by the static predictor**. The accepted-risk rows 99-100, 116-120 were re-read; row 120 (non-HTML) is a real fail-open and should be corrected to say so (or the cheap closure landed, §8).
- **The gate suite** (§4): lint 0, source-only typecheck 0, production build 0, `npm audit` Critical 0 / High 0, Playwright 79/79 on the re-seeded DB. The unit suite is green on a healthy database — the full-run failures were the row-118 wipe and coverage-run load-timeouts (every one passes standalone; the DB-route files re-run 52/52 after the re-seed). **Coverage is PARTIAL** — the v8 summary did not emit on this machine (the documented tooling issue); the 55/50/58/57 margin is not re-measured green on this tree.
- **Limits.** The LLM path that produces a remediation was not exercised. The SCIM / SSO / RBAC / tenant-isolation surfaces are outside this cycle's brief and were not re-audited. The hunt concentrated on the full-page reproduction's measurement (settle, read-back, target identification), the serving surface it renders the repository page through, and the static predictor's interaction with it; the read family, cascade, specificity and template-marker families were re-checked only through the shipped tests and the SR26 battery, not re-hunted from scratch. The fix-to-fix interaction on a combined page (§9.4) is a hypothesis, not a reproduced finding.
- This tree is **not releasable** until the full-page measurement fails *closed* wherever the page's scripts do not run to completion or the target cannot be identified (SR29-H1/H2/H3/H4), the non-HTML residual is dispositioned (SR29-M1), permanent regressions cover the four families, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 4, Medium 1, Low 1