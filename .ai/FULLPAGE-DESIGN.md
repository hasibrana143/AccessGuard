# Full-page reproduction — design (the structural fix, phase 2)

Status: **DESIGN / FEASIBILITY PROVEN** (2026-12-23). The owner chose this after the
twenty-eighth review found the synthetic-target module path fail-open at four edges
(SR28-H1 … SR28-H4). This replaces the module path with a measurement that renders the
repository's real page and runs its real scripts, the way the customer's browser does.

## 1. Why the synthetic probe cannot be patched into correctness

`verifyRuntimeSurvival` rendered the patched element **alone** and injected the
repository's scripts into it. The twenty-eighth review measured four fail-open edges
of that shape, and they share one root: the synthetic page is not the page.

- **SR28-H1 (settle race).** `addScriptTag` does not wait for a module to evaluate, and
  the settle's `drain` finishes in milliseconds once `readyState` is `complete`. A module
  that lands after the read-back is judged `survived`. The shipped `p13` pin itself failed
  in a coverage run.
- **SR28-H2 (import resolution).** The file map serves a script at its repository path but
  the module is injected at the document root, so a relative `import` from a subdirectory
  resolves to the wrong URL, the request is aborted, the module never runs, `survived`.
- **SR28-H3 (injection form).** The broad `/\b(?:import|export)\b/` test sends a classic
  script that merely mentions those words down the module path; a `with` / sloppy-mode
  script then fails to parse as a module and never runs. A regression of the H1 fix.
- **SR28-H4 (fidelity).** A mutation gated on page context (a sibling, a layout state)
  never fires against the synthetic element, and the static predictor cannot read an
  import binding either — both gates miss. This refutes RISKS row 119's "masked by the
  first line".

A synthetic target can be made to fire *some* of these, but the family is open-ended:
every page-context shape is a new miss. The only closure is to stop faking the page.

## 2. The approach: render the repository's real page

For a fix applied to repository file `P`:

1. Render `P`'s content **with the fix applied** (the patched page), served from an
   in-sandbox origin.
2. The page's own `<script>` tags — inline, classic, `type="module"`, and linked
   `src` — load and run **as the browser runs them**: correct form, correct relative
   URLs, correct page context. Linked scripts and module graphs are served from the
   repository's files (the sandbox still aborts every request that is not a repository
   file the check serves, and `connect-src 'none'` still blocks fetch/WebSocket/beacon).
3. Wait for the script graph to settle (network idle + a bounded drain), so a deferred
   module mutation lands before the read-back.
4. Read back the fix's effect (the attributes and text the remediation establishes on
   the patched element) — `survived` / `destroyed` / `unverified`, failing closed.

This dissolves the four edges at once: a module is a module the page loads (H3), its
imports resolve against the page's own URLs (H2), the settle waits for the graph (H1),
and the mutation sees the real page (H4).

## 3. Feasibility — proven by a spike (2026-12-23)

A page served from the in-sandbox origin with `<script type="module" src="./assets/app.js">`,
where `app.js` imports `../lib/destroy.js` (a **subdirectory** import) which removes the
`alt`: the module executed and the read-back saw `alt=null`. A second shape — a mutation
gated on a **sibling element** the synthetic probe would not have — fired in the full page
and destroyed the fix. Both under `networkidle + drain`. The mechanism is sound.

## 4. The design decisions this forces

### 4.1 The runtime check needs the page, not the fragment

`verifyRuntimeSurvival` currently receives the remediation fragment and the script list.
It must now receive the **page**: the repository file the fix lands in, and its content.
The runner contract grows a page argument (`{ path, content }`), and the planner — which
already holds `contentCache` and resolves the containing file (`path`) in the violation
loop — supplies it.

### 4.2 The fix must be in the markup before the scripts run (the ordering tension)

The customer's sequence is: the page ships with the fix in its markup, the scripts run on
load, a script may remove the attribute. To reproduce that, the read page must carry the
fix **before** the scripts execute. The patched content is normally produced by
`applyFixesToFile` **after** the violation loop, but the runtime check runs **inside** it.

Two ways to close the gap:

- **(a) The planner patches per candidate for the check.** Inside the loop, for the
  candidate's file, produce the patched content (the same `locateElement` / patch path
  `applyFixesToFile` uses, for the single fix) and hand it to the runner. Robust (the AST
  patcher locates the element the way the write will), but it patches twice per candidate
  and pulls the patch path into the loop.
- **(b) The check applies the fix to the served page.** The runner serves `P`'s original
  content and substitutes the element before the scripts run. Lighter, but a raw
  substitution of the scanned `elementHtml` into the repository source is fragile (the
  live markup and the repository source need not match byte-for-byte) — a miss would have
  to fail closed, which over-refuses.

**Recommendation: (a).** The write itself uses the AST patcher; the measurement should
see exactly what the write produces, located the same way. Double-patching a candidate is
bounded (the source budget is ten) and the patcher is already the trusted path.

### 4.3 Serving the repository's scripts

The linked `src` targets and module graph are served from `contentCache` at their
repository paths, with the page's own URL as the base so a relative import resolves to
the file the repository names. Everything not served is aborted — the sandbox keeps the
property that matters: nothing reaches the network. The module CSP (`script-src
'unsafe-inline' 'self'`) is retained; `'self'` is bounded to the served files because an
unserved same-origin path is still aborted.

### 4.4 The settle (H1)

`networkidle` (the module graph's fetches drain) plus a bounded drain, under the existing
per-fix deadline. A mutation the graph has not landed by the deadline is not measured —
and the check fails closed (`unverified`), it does not report `survived`.

### 4.5 Fidelity — what this still does not prove

The repository source is not always the deployed page (a built site renders templates).
The check measures the repository's page and scripts; where the deployment transforms
them, the measurement is of the source. This is stated, not hidden — and it is strictly
more faithful than the synthetic fragment it replaces. The live scanned page remains the
source of the violation and the fix's target element.

## 5. What it replaces

The module path (file map at repository paths + root-injected modules + the broad
syntax test) is **removed**, not patched: full-page reproduction subsumes it and closes
its four edges. `createVerificationContext`'s file-serving option and the module CSP stay
(the page needs both); the injection-form guess and the root-injection go.

## 6. Phased plan

1. **Grow the runner contract** to carry the page (`{ path, content }`), patched per
   candidate by the planner (decision 4.2a). The static path is unchanged for a
   repository the check cannot page-ify (fail closed).
2. **Rewrite `verifyRuntimeSurvival`** to render the patched page, serve the repository's
   scripts, settle on the graph, and read back — replacing the synthetic fragment and the
   module path.
3. **Regressions**: the nineteen SR26 holes and the four SR28 edges re-measured through
   the real route and Chromium, plus the benign twins; the `p13`/`p15` module pins re-aimed
   at the page (a linked module with a subdirectory import, a context-gated mutation).
4. **Security re-review** of the served-script surface (the sandbox boundary is unchanged:
   serve the repository's files, abort everything else).

## 7. What this does not claim

- It does not measure a deployment that transforms the repository source (4.5).
- It does not remove the static predictor — it stays the fast first line; the page
  measurement is the second gate.
- It does not run until the regressions and the security re-review are green.