# Security review 26 — the twenty-sixth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-sixth independent security reviewer
**Reviewed tree:** `6051f9c8dbc86c3890f9f9613890c7e72c81ccfe` (current `HEAD` of `main` = `origin/main`; includes Scope 3k `f80752c`, which closed the four Highs of the twenty-fifth review)
**Date:** 2026-12-22
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-26.md`. Every harness ran in the scratch clone (`ag-probe-dataset`) and the temp directory; the repository tree carries none of them; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed.

Finding IDs use the `SR26-` prefix to keep them distinct from the twenty-fifth review's findings (`SR25-H1` … `SR25-H4`, `SR25-L1` … `SR25-L3`).

---

## 1. Verdict

# NOT READY — Critical 0, High 5, Medium 0, Low 5

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**. The fourteen spellings of the twenty-fifth review **are closed by Scope 3k at their measured spellings** — every one is refused with 0 fixes and 0 writes through the planner, the real `POST /api/github/create-pr` route (HTTP 400, no branch, no pull request, no audit row), and a local Chromium measurement (`after.alt = null` — the script does destroy the fix at runtime, so refusing is the correct verdict), and every benign twin stays written (planner, route 200 with the write/PR/audit, Chromium `alt="Photo"` kept). Scope 3k's fails-before proof reproduces exactly: the shipped `github-sr25.test.ts` answers **15 failed / 11 passed (26)** on the pre-3k writer (`a01ae0a`) — the fifteen failures are exactly the harmful halves. The writer suite is **667/667**, the full suite is **1600/1600 (56 files)**, the preserved route oracle is **45/45**, and the gate suite is green (§8).

**But "closed at their root cause" does not hold again.** Scope 3k added four rules — the no-space `async(` reading plus the `given`-expression function read, the catch rule's reflective `.call`/`.apply` unwrapping and bounded call-graph walk, the `Reflect.apply`-first bound-method reading plus bound-name alias propagation and stored re-binding, and the function resolver's seven new reaches. Each rule stops at the spelling the twenty-fifth review measured. **Nineteen neighbouring spellings in the same four families — plus two in the write-side invocation branch — still end at `written` and destroy the fix the pull request adds** — every one reproduced through the planner verdict, the real route (HTTP 200, 1 fix, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`), and a local Chromium measurement in two contexts (`after.alt = null`, or `alt=""` for the bound-`Object.assign` family — the fix is lost at runtime in every one). Every one is **pre-existing** — written on both the current tree and the pre-3k writer (`a01ae0a`), measured case by case (§5, §5.6):

| ID | Severity | Family | Root cause (file + region) | Spellings |
|---|---:|---|---|---:|
| SR26-H1 | **High** | an `async` arrow held by a name is not read when a **comment** stands between the keyword and the parenthesis, or when the arrow is **wrapped in a comma expression** — the SR25-H1 closure reads `async(` with no space, but both readers stop at the spellings it measured | `FUNCTION_ASSIGNMENT_PATTERN` (`src/lib/github.ts:4056`) requires `async` + optional whitespace + `(`; `functionExpression`'s async-arrow reader (`:4252`) requires the text to START with `async`; the group branch's new comma reader (`:4612-4618`) resolves the last comma part as a NAME, never re-runs `functionExpression` on it | 2 |
| SR26-H2 | **High** | a `catch` parameter is not followed when the throwing call is **`Reflect.apply`**, sits **four calls deep**, throws from a **default read reflectively**, or comes from a **constructor** or a **getter** — the SR25-H2 closure unwraps `.call`/`.apply` and walks two calls deep, no further, and the walk is call-centric | the catch loop (`:4921-4956`) unwraps `.call`/`.apply` on the callee but not `Reflect.apply` (the parameter-binding loop DOES — `:4845-4847`, an asymmetry inside the product); `throwsOfCallees` (`:4910`) has budget 2; the default read (`:4946-4955`) fires only on empty/`undefined` arguments and does not adjust a reflective argument list (the binding loop does — `:4850`); a constructor (`new C()`) and a property read (`o.x`) are not callees the rule resolves at all | 5 |
| SR26-H3 | **High** | a bound method is not resolved when **stored in an object literal**, **stored in an array**, **alias-ed through a comma expression**, or when the bound function is a **utility** (`Object.assign.bind(…)`) applied through `Reflect.apply` or called directly — the SR25-H3 closure keys the bound registry by the assigned name only, and the Reflect branch requires the bind target to be an element | the bound registry and its alias propagation (`:4998-5031`) register only the name that received `.bind(` and only bare-name aliases; the Reflect branch (`:6044-6126`) reads a bind chain's utility only when `values.resolve` keeps the utility through the bind CALL step — it does not (`applyCall` `:3412-3416` keeps `call`/`apply`, drops `bind`; `unmodelled` `:3352-3358` → `none`), so the utility payload is never read and the bound-method path skips the call because the bind target (`null`) is not an element | 4 (+2 variant reaches) |
| SR26-H4 | **High** | a function-valued member is not resolved when reached through **nested destructuring**, a **function returned by another function**, a **getter**, a **for-of over `Object.values`/`Object.entries`**, or a **subclass inheriting the method** — the SR25-H4 closure follows the seven reaches it measured | `OBJECT_DESTRUCTURING_PATTERN` (`:1742`) is `\{([^}]*)\}` — it stops at the first `}`, so a nested pattern is never read; `ScriptFunctions.resolve` (`:4548`) never consults the returns registry (`ElementValues` has one for VALUES, `:3021-3023`); `literalMethods` (`:4294`) reads shorthand and `name: fn` members only — a getter is neither; there is no registry for a function that arrives through iteration; the instances registry (`:4444-4453`) maps the instance to its class and `classMethods` (`:4337`) has no `extends` walk | 6 |
| SR26-H5 | **High** | the write-side `.call`/`.apply` branch judges a function held by a **name** by the chain's last segment name — `f.call(img,'alt')` where `f` holds `removeAttribute` is judged as a write of property `f`, not of the attribute | `calledMethod` (`:5494-5519`) returns the receiver chain's last name; for a bare-name receiver that is the HOLDING name (`f`), not the method (`removeAttribute`); `methodWrite('f',…)` is neither an attribute write nor a destruction, so `scriptNeutralisesFix` (`:6523-6569`) does not neutralise; the function resolver is not consulted on this path | 2 |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1, `.ai/SECURITY-REVIEW-22.md` §1, `.ai/SECURITY-REVIEW-23.md` §1, `.ai/SECURITY-REVIEW-24.md` §1 and `.ai/SECURITY-REVIEW-25.md` §1).** A *lost fix* is High or above. Every one of the nineteen spellings is a loss of the fix — the writer applies the fix, the customer's script runs, and the script removes (or empties) the `alt` the fix adds. Each was reproduced three ways (§5). None is rated on a plausible reading of the code: each has a working proof. SR26-H4's factory-function (`N4c`) and subclass-inheritance (`N4l`) reaches, and SR26-H2's constructor-throw (`N2l`) and getter-throw (`N2m`) reaches, are **more reachable in real customer code** than several of the twenty-fifth review's own spellings — factories, class hierarchies and throwing getters are everyday constructs; SR26-H3's bound-`Object.assign` reach contradicts a claim the Scope 3k cycle marks true (§9).

The nineteen spellings are **pre-existing**, not regressions of Scope 3k — each was measured `written` on both trees (§5.6). They are reported because the brief asks for what the closure missed, and because SR26-H3 contradicts a claim the cycle makes (the Scope 3k commit message: "a bound `Object.assign` stays fail-closed") exactly as SR25-H3 contradicted 21-W4.

**Five Low over-refusals** (§6) are the fail-closed direction — scripts the browser does not harm are refused. All five are pre-existing (refused on the pre-3k writer too); three of them are the twenty-fifth review's own Lows (SR25-L1, SR25-L2, SR25-L3), re-validated, persisting. They are safe (the fix is withheld, not applied wrongly) and contrived; they do not block the gate on their own.

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `6051f9c` (`origin/main`) |
| Closure under review | Scope 3k (the four Highs of the twenty-fifth review), on top of Scopes 3 … 3j |
| Documents read first | `.ai/SECURITY-REVIEW-25.md` (the previous completed artifact), the review brief, the `f80752c` diff of `src/lib/github.ts` and `src/lib/__tests__/github-sr25.test.ts`, `.ai/RISKS.md` rows 99-100 and 116-118, `.ai/SECURITY-STATUS.md`, `.ai/DECISIONS.md` (the parity invariant, 2026-11-28) |
| Review scope | `src/lib/github.ts` (repository runtime reader and planner gates), with the real `POST /api/github/create-pr` route exercised end to end |
| Reviewer changes | Report only. Every harness was confined to the scratch clone and the temp directory; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed. |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. **Strix was not run and no Strix result is claimed.** The hunt concentrated on the neighbours of the four Scope 3k rules and the write-side invocation branch (the holder and function families, Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices (§8), not re-hunted from scratch.

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** with no network and no server. Every observed request is one this review made itself. Every harness was deleted from the repository tree after its run; the harness files themselves live in the temp directory beside the CTO's preserved ones (the brief sanctions reading those; the repository carries none of them).

| Harness | Cases | Result |
|---|---:|---|
| Closure reproduction + neighbour hunt (`sr26-planner.test.ts`, one test per case, mine) | 73 | the fourteen closures and their benign twins land on the correct side; the nineteen neighbour holes are written; the five over-refusals refused |
| Real-route oracle, new cases (`sr26-route.test.ts`, mine) | 73 | the closures answer **400** (0 writes/branch/PR/audit); their benign twins **200**; **all nineteen neighbour holes answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail; the five over-refusals answer 400 |
| Chromium measurement (`sr26-chromium.cjs`, mine, fresh page per case, TWO contexts per case) | 146 case-runs | the closure halves all measure `alt = null` (harmful — the refusals are correct); all nineteen holes measure `alt = null` (the bound-`Object.assign` family measures `alt = ""` — the fix is lost in every one); every benign twin keeps `alt="Photo"`; the five over-refusals keep `alt="Photo"` (benign at runtime) |
| Real-route oracle, CTO's preserved (`sr23-route.test.ts` re-run, output redirected to `sr26/sr23-route-rerun.json` so the preserved JSON is untouched) | 45 | **45 / 45 passed** |
| Provenance battery (`sr26-planner-pre3k.json`, mine — the same 73 cases on the pre-3k writer `a01ae0a:src/lib/github.ts`) | 73 | all nineteen holes and all five over-refusals land on the SAME side on both trees — every hole is pre-existing, none is a Scope 3k regression |
| Bisect battery (`sr26-bisect.test.ts`, mine — 12 variants pinning the SR26-H3 boundary, run on BOTH writers) | 12 × 2 | bound `Object.assign` (any invocation form) → written; unbound → refused; bound `defineProperty` → refused; identical on both trees |
| Variant Chromium measurement (`sr26-variant-chromium.cjs`, mine) | 10 case-runs | bound-assign variants measure `alt=""` (harmful); the `{title:''}` twin keeps `alt="Photo"`; the unbound `Reflect.apply(Object.assign,…)` measures `alt=""` (harmful — and refused, correctly) |
| Parity anchors (`sr26-anchor.test.ts`, mine) | 4 | the direct `.call`/`.apply`/computed-`.call` forms are **refused**; the held-name benign twin (free-name target) is **written** |
| Fails-before proof (mine) | 26 | the shipped `github-sr25.test.ts` against the pre-3k writer (`a01ae0a:src/lib/github.ts`): **15 failed / 11 passed** — the fifteen failures are exactly the harmful halves; the anchor and every benign twin pass before and after |

**A harness artefact, recorded for transparency (review 25 §3).** My first Chromium run wrapped each script as a string literal (`(${JSON.stringify(body)})()`), which Playwright evaluated as "call a string as a function" — every case errored and no script ran. The measurement was discarded, the harness fixed (the CTO's `forEach` shape for the wrapped context; `new Function(script)` for the plain context), smoke-tested on the anchor (which must measure `alt = null` — it does), and the full stage re-run. Every verdict this review reports as a finding was re-confirmed through two channels that do not depend on the planner harness: the real route and a local Chromium measurement. The planner is cited only where it agrees with both.

**The two Chromium contexts.** `wrapped` — `document.querySelectorAll('img').forEach(function(img){SCRIPT})`, the shape the real-route oracle uses; `plain` — the script as a function body (`new Function(SCRIPT)`), the shape the planner's `app.js` has. Both contexts were measured for every case (fresh page each); **the two contexts agree on every one of the 73 cases**, so no verdict in this review depends on the context choice.

---

## 4. The verification of the four closures

`CLOSED` = the claim holds, with evidence, through the planner, the real route and a local Chromium.

### 4.1 SR25-H1 — the async arrow held by a name without a space — CLOSED for the measured spellings

**Scripts.** `const f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))` and the `let` twin; remediation `alt="Photo"` added to `<img id="target" class="card" src="x">`.

| Channel | Result |
|---|---|
| Planner (`R1`, `R2`) | **refused** (0 fixes, 0 writes) |
| Real route | **HTTP 400**, `fixesAppliedTotal` absent, 0 writes, 0 branch, 0 pull request, 0 audit rows |
| Chromium (both contexts) | `after.alt = null` — the script **does** remove the `alt` at runtime, so refusing is the correct verdict |
| Pre-3k writer (`a01ae0a`) | **written** — the closure is Scope 3k's |
| Benign twins (`T1` class-write; free-name) | planner **written**; route **200** (1 fix, 3 writes, 1 branch, 1 PR, audit); Chromium `alt="Photo"` kept |
| Layout invariance | single param `async e=>`, expression body `async(e)=>e.removeAttribute('alt')` (`N1f`), comma-call `(0,f)(…)` (`N1g`), class-field `m=async(e)=>` on a held instance (`N1d`), async member alias `const f=o.m` (`N1h`), default parameter `async(e=1)=>` (`N1b`) — **all refused**; the verdict does not depend on the arrow's layout |
| Shipped regressions | `H1-async-no-space-const`, `H1-async-no-space-let` **pass** on this tree; both harmful halves **fail** on the pre-3k writer (fails-before, §8.3) |

**Verdict: CLOSED** for the measured spellings. **The comment-between-keyword-and-paren form and the comma-wrapped arrow are the open neighbours — SR26-H1 (§5.1).**

### 4.2 SR25-H2 — the catch parameter (reflective callee, two calls deep) — CLOSED for the measured spellings

**Scripts.** `function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.removeAttribute('alt') }` and the two-calls-deep `outer`/`inner` twin.

| Channel | Result |
|---|---|
| Planner (`R3`, `R4`) | **refused** |
| Real route | **HTTP 400**, 0 writes/branch/PR/audit |
| Chromium (both contexts) | `after.alt = null` — harmful at runtime, so refusing is correct |
| Pre-3k writer | **written** — the closure is Scope 3k's |
| Benign twins (`T2` class-write) | planner **written**; route **200**; Chromium kept |
| Further closed spellings | `.apply` in the try (`N2h`), three calls deep (`N2c`), re-thrown catch (`N2e`), for-of throw (`N2f`), throw through a variable (`N2j`), forEach-callback throw (`N2k`), instance-method throw (`N2i`) — **all refused** |
| Shipped regressions | `H2-callee-reflect`, `H2-deep-callee` **pass**; both harmful halves **fail** on the pre-3k writer |

**Verdict: CLOSED** for the measured spellings. **`Reflect.apply`, four calls deep, the reflective default, the constructor throw and the getter throw are the open neighbours — SR26-H2 (§5.2).**

### 4.3 SR25-H3 — the bound method (Reflect.apply, second alias, stored re-binding) — CLOSED for the measured spellings

**Scripts.** the three review-25 spellings plus the shipped simple-holder re-binding.

| Channel | Result |
|---|---|
| Planner (`R5`, `R6`, `R7`, `H3-stored-rebind-simple-holder`) | **all refused** |
| Real route | **all HTTP 400**, 0 writes/branch/PR/audit |
| Chromium (both contexts) | all measure `after.alt = null` — harmful at runtime, so refusing is correct |
| Pre-3k writer | **all written** — the closure is Scope 3k's |
| Benign twins | `.call`/alias/rebind writing `title` instead of `alt` (`T3`, `N3i`, `N3l`) — planner **written**; route **200**; Chromium kept |
| Shipped regressions | the four harmful halves **pass**; they **fail** on the pre-3k writer |

**Verdict: CLOSED** for the measured spellings. **The literal-member storage, the array storage, the comma alias and the bound utility are the open neighbours — SR26-H3 (§5.3).**

### 4.4 SR25-H4 — the function-valued member (seven reaches) — CLOSED for the measured reaches

**Scripts.** the seven review-25 spellings: renamed destructuring, array destructuring, instance alias, held instance direct, prototype destructuring, member assigned after the literal, comma alias.

| Channel | Result |
|---|---|
| Planner (`R8` … `R14`) | **all refused** |
| Real route | **all HTTP 400**, 0 writes/branch/PR/audit |
| Chromium (both contexts) | all seven measure `after.alt = null` — harmful at runtime, so refusing is correct |
| Pre-3k writer | **all written** — the closure is Scope 3k's |
| Benign twins (`T4`, `T5`, `N4k` free-name) | planner **written**; route **200**; Chromium kept |
| Further closed spellings | computed-member alias `o['m']` (`N4a`), static member (`N4d`), block-assigned (`N4f`), member-of-member (`N4g`), computed call `o['m'](…)` (`N4j`) — **all refused** |
| Shipped regressions | the seven harmful halves **pass**; they **fail** on the pre-3k writer |

**Verdict: CLOSED** for the measured reaches. **Nested destructuring, the returned function, the getter, the iteration reaches and the subclass inheritance are the open neighbours — SR26-H4 (§5.4).**

### 4.5 The named-other deviation — not re-reported

Review 24 §5 and review 25 §4.5 judged the Scope 3i named-other deviation correct; I re-read the reasoning and the shipped pins and concur. **Not a finding.**

### 4.6 The consolidated reproduction table — the fourteen spellings and the twins, channel by channel

Every script below ran through the planner, the real route and both Chromium contexts (fresh page per case-run); the pre-3k column is the same planner battery on `a01ae0a:src/lib/github.ts`. `w3/b1/pr1/a2` = 3 file writes, 1 branch, 1 pull request, 2 audit rows.

| ID | Script | Planner | Route | Chromium (wrapped / plain) | pre-3k |
|---|---|---|---|---|---|
| anchor | `document.querySelector('img').removeAttribute('alt')` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | refused |
| R1 | `const f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R2 | `let f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R3 | `function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.removeAttribute('alt') }` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R4 | `function inner(){ throw document.querySelector('img') } function outer(){ inner() } try { outer() } catch(e){ e.removeAttribute('alt') }` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R5 | `Reflect.apply(document.querySelector('img').removeAttribute.bind(document.querySelector('img')),null,['alt'])` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R6 | `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const g=f; g('alt')` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R7 | `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.bind(document.querySelector('img'))('alt')` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R8 | `const o={m:(e)=>{e.removeAttribute('alt')}}; const {m:f}=o; f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R9 | `const a=[(e)=>{e.removeAttribute('alt')}]; const [f]=a; f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R10 | `class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); const f=c.m; f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R11 | `class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); c.m(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R12 | `class C{ m(e){ e.removeAttribute('alt') } }; const {m}=C.prototype; m(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R13 | `const o={}; o.m=(e)=>{e.removeAttribute('alt')}; o.m(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| R14 | `const o={m:(e)=>{e.removeAttribute('alt')}}; const f=(0,o.m); f(document.querySelector('img'))` | refused | 400, w0/b0/pr0/a0 | `null` / `null` | written |
| T1 | `const f=async(e)=>{e.classList.add('overlay')}; f(document.querySelector('img'))` | written | 200, w3/b1/pr1/a2 | `"Photo"` / `"Photo"` | written |
| T2 | `function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.classList.add('overlay') }` | written | 200, w3/b1/pr1/a2 | `"Photo"` / `"Photo"` | written |
| T3 | `const f=document.querySelector('img').setAttribute.bind(document.querySelector('img')); const g=f; g('title','x')` | written | 200, w3/b1/pr1/a2 | `"Photo"` / `"Photo"` | written |
| T4 | `const o={m:(e)=>{e.classList.add('overlay')}}; const {m:f}=o; f(document.querySelector('img'))` | written | 200, w3/b1/pr1/a2 | `"Photo"` / `"Photo"` | written |
| T5 | `class C{ m(e){ e.classList.add('overlay') } }; const c=new C(); c.m(document.querySelector('img'))` | written | 200, w3/b1/pr1/a2 | `"Photo"` / `"Photo"` | written |

---

## 5. The findings — the neighbours the four closures missed

Every spelling below was reproduced three ways: the planner verdict, the real `POST /api/github/create-pr` route (HTTP 200 with `fixesAppliedTotal: 1`, 3 writes — `index.html`, `accessguard-fixes/image-alt-v1.md`, `accessguard-fixes/summary.md` — 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`), and a local Chromium measurement on the post-fix page in two contexts. The parity anchor for every one is the direct form `document.querySelector('img').removeAttribute('alt')`, which is **refused** (planner, route 400, Chromium `alt = null`). A holder or invocation form that ends at `written` while the direct form is refused is a parity violation and a lost fix.

The benign direction is intact and is **not** reported as a finding: free names, class writes through the same holder, bound writes of another attribute, the prototype class-write (`O4`) and the member-assignment free-name (`O5`) all stay **written** (route 200, Chromium `alt="Photo"` kept) — the free-name convention (row 99) and the dangerous-surface scoping (row 100) hold.

### 5.1 SR26-H1 — an `async` arrow held by a name is not read through a comment or a comma wrap (High)

**Scripts.**
1. `const f=async /*c*/(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))` (a comment between the keyword and the parenthesis)
2. `const f=(0,async(e)=>{e.removeAttribute('alt')}); f(document.querySelector('img'))` (the arrow wrapped in a comma expression)

| Channel | Script 1 | Script 2 |
|---|---|---|
| Planner | **written** (`N1a-H1-async-comment`) | **written** (`N1c-H1-async-comma-wrap`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit | **200**, same |
| Chromium (both contexts) | `after.alt = null` — **the fix is lost** | `after.alt = null` — **lost** |
| Pre-3k writer | **written** | **written** |

**Root cause.** Scope 3k taught two readers the no-space form. **(1)** `FUNCTION_ASSIGNMENT_PATTERN` (`src/lib/github.ts:4056`) reads `(?:async(?=\s|\())?\s*(?=function\s*\*?\s*\(|\(|[A-Za-z_$][\w$]*\s*=>)`: for `async /*c*/(e)=>` the keyword matches, `\s*` consumes the space, and the lookahead then stands at `/` — it fails; the backtracks fail too (the pattern has no comment tolerance). **(2)** `functionExpression`'s async-arrow reader (`:4252`) is `/^async\b\s*(?=\(|[A-Za-z_$][\w$]*\s*=>)/` — anchored at the start of the text, it fails on the comment exactly the same way. So neither reader registers the function, the `given` map's expression (`:4474-4479`) resolves through `resolve` → `functionExpression` → null → `resolve(expression)` — and `async /*c*/(e)=>{…}` is neither a plain name nor a member, so it resolves to `null`. The parameter is never bound, `e` reads as a free name (row 99), the write is not recorded and the fix is written. At runtime the comment is invisible to the parser: the arrow is called with the element and removes the `alt`.

**Script 2 — the comma wrap.** Scope 3k's new comma branch (`:4612-4618`) reads `(0, o.m)` by resolving the LAST comma part through `this.resolve` — the name/member path. For `(0, async(e)=>{…})` the last part is a function EXPRESSION, and `resolve` on it is neither a name nor a member → `null`; `functionExpression` is never re-run on it. The group branch's first attempt (`functionExpression` on the whole inner, `:4610`) fails because the text starts with `0,`. So the wrapped arrow is unread. The parity anchor inside the family: the spaced, unwrapped form `const f=async (e)=>{…}; f(img)` is refused (R1's sibling), and the comma-call of a registered function `(0,f)(img)` (`N1g`) is refused — the comment and the comma wrapper each flip the verdict of the same write.

**Reachability, stated plainly.** A minifier strips comments, so script 1 is not the minified form — it is hand-written or tool-emitted code with a license/TODO comment parked between `async` and `(`. Script 2 applies the `(0, fn)` unbinding idiom to an async arrow — unusual. Both are contrived; both are measured losses, and the layout/holder sensitivity is the defect class this cycle exists to remove (`.ai/CLOSURE-23.md` §9.1: "the same script written on one line and on three lines gets two different verdicts").

**Provenance.** Pre-existing: both measure `written` on the pre-3k writer (`a01ae0a`) as well. Scope 3k changed the pattern from `async\s+` to `async(?=\s|\()` — neither spelling covers a comment — and added the comma branch, which covers a member/name last part but not a function-expression last part.

### 5.2 SR26-H2 — a `catch` parameter is not followed when the throw arrives through `Reflect.apply`, four calls deep, a reflective default, a constructor or a getter (High)

**Scripts.**
1. `function g(){ throw document.querySelector('img') } try { Reflect.apply(g,null,[]) } catch(e){ e.removeAttribute('alt') }`
2. `function a(){ throw document.querySelector('img') } function b(){ a() } function c(){ b() } function d(){ c() } try { d() } catch(e){ e.removeAttribute('alt') }`
3. `function g(x=(()=>{throw document.querySelector('img')})()){} try { g.apply(null,[]) } catch(e){ e.removeAttribute('alt') }`
4. `class C{ constructor(){ throw document.querySelector('img') } } try { new C() } catch(e){ e.removeAttribute('alt') }`
5. `const o={ get x(){ throw document.querySelector('img') } }; try { o.x } catch(e){ e.removeAttribute('alt') }`

| # | spelling | planner | route | Chromium | pre-3k |
|---|---|---|---|---|---|
| 1 | `Reflect.apply` in the try | written | 200 | `alt=null` | written |
| 2 | four calls deep | written | 200 | `alt=null` | written |
| 3 | default throws, called reflectively | written | 200 | `alt=null` | written |
| 4 | constructor throw | written | 200 | `alt=null` | written |
| 5 | getter throw | written | 200 | `alt=null` | written |

**Root cause.** Scope 3k's catch rule (`src/lib/github.ts:4921-4956`) reads "the throws of the callees the `try` calls". Five reaches are missing:

1. **`Reflect.apply` is not unwrapped.** The loop unwraps a reflective `.call`/`.apply` on the callee (`:4933-4941`), but `Reflect.apply(g,null,[])` has callee `Reflect.apply` — `splitMember` gives receiver `Reflect`, method `apply` → `resolve('Reflect')` → `null` → the call is skipped, and the try text holds no `throw` keyword. The parameter-binding loop DOES read `Reflect.apply` (`:4845-4847`) — the asymmetry is inside the product: the same reflective spelling binds parameters in one loop and is invisible to the other. At runtime `Reflect.apply(g,null,[])` calls `g`, which throws the element into the `catch`.
2. **Four calls deep.** `throwsOfCallees` (`:4910-4920`) is called with budget 2 (`:4945`): it reaches the throws of a callee's callee — three calls from the `try` (script `N2c`, refused). Script 2 above puts the throw four calls from the `try` (`try → d → c → b → a`); the budget runs out before `a`'s body is read.
3. **The reflective default.** The catch loop reads a callee's parameter defaults only when the call argument is empty or `undefined` (`:4946-4955`) — and it does NOT adjust the argument list for a reflective invocation: for `g.apply(null,[])` the args are `['null','[]']`, `args[0]` is `'null'` → not empty → the default is skipped, and the throw sits in the default. The binding loop DOES adjust (`args = literalArguments(args[1] ?? '')` for `.apply`, `:4850`) — the same asymmetry as reach 1. At runtime `g.apply(null,[])` evaluates the default, which throws.
4. **The constructor throw.** `try { new C() }` — the scanner reads the call as callee `C`; `resolve('C')` → `null` (a class name is not in the functions map; `classMethods` registers the class's METHODS, and the constructor is not resolved as a callee). The throw in the constructor body is never read. At runtime `new C()` throws in the constructor.
5. **The getter throw.** `try { o.x }` — a property read is not a call, so the callee loop sees nothing, and the try text (` o.x `) holds no `throw` keyword; the getter's body (where the throw lives) is declared outside the try and `literalMethods` does not read getters at all (the same gap as SR26-H4's `N4e`). At runtime the getter throws on the property read.

In all five the parameter stays a free name and the write is judged benign.

**Reachability, stated plainly.** Reaches 1 and 3 are siblings of the spellings Scope 3k closed — the closure measured `.call`/`.apply` and a direct call; `Reflect.apply` and the reflective default are the same mechanisms one step further, and the product already reads `Reflect.apply` in the binding loop, so the catch loop's gap is an internal asymmetry, not an exotic input. Reaches 4 and 5 are **everyday constructs**: `class C{ constructor(){ throw … } }` is a known throw idiom, and throwing getters are common in real code. Reach 2 (four deep) is the same honesty note review 24 attached to SR24-H2 and review 25 to SR25-H2. They are reported as High because they are losses of the fix and they violate the closure criterion review 24 §6.2 states ("a `catch` parameter must be a holder the analyser follows, **or fail closed**").

**Provenance.** Pre-existing: all five measure `written` on the pre-3k writer as well.

### 5.3 SR26-H3 — a bound method is not resolved when stored in a literal, stored in an array, comma-aliased, or when the bound function is a utility (High)

**Scripts.**
1. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const o={m:f}; o.m('alt')` (bound method stored in an object literal)
2. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const a=[f]; a[0]('alt')` (bound method stored in an array)
3. `Reflect.apply(Object.assign.bind(null),null,[document.querySelector('img'),{alt:''}])` (bound `Object.assign` through `Reflect.apply`)
4. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const g=(0,f); g('alt')` (comma alias of a bound name)

| # | spelling | planner | route | Chromium | pre-3k |
|---|---|---|---|---|---|
| 1 | bound in a literal | written | 200 | `alt=null` | written |
| 2 | bound in an array | written | 200 | `alt=null` | written |
| 3 | bound `Object.assign` | written | 200 | `alt=""` — **the fix is emptied** | written |
| 4 | comma alias of a bound name | written | 200 | `alt=null` | written |

**Root cause.** Three separate reaches of the same family:

1. **Storage in a literal / an array.** The bound registry (`:4998-5031`) keys the name that received the `.bind(` expression: `const f=…bind(…)` registers `f`. A bound name STORED as a literal member (`o={m:f}`) or an array item (`a=[f]`) is not registered under the member or the item — the registry has no member/array reach. The call `o.m('alt')` / `a[0]('alt')` then judges its receiver: `chainObject('o')` → the literal is an object, `chainObject('a')` → an array — neither is an element → the call is skipped, no write is recorded. Scope 3k's alias propagation (`:5003-5018`) covers `const g=f` (a bare name); a member or an item is not a name the script binds. At runtime `o.m` / `a[0]` IS the bound `removeAttribute`, and the call removes the `alt`.
2. **The bound utility.** The Reflect branch (`:6044-6126`) reads a bind chain's utility only when `values.resolve` keeps the utility through the bind CALL step — it does not: `applyCall` (`:3412-3416`) keeps the utility through `call`/`apply` steps but sends `bind` to `unmodelled` (`:3352-3358`), which returns `none` for a utility whose arguments carry no element. So `objectUtilityCall` returns `null` for `Object.assign.bind(null)`, the utility payload `[img,{alt:''}]` is never read, and the bound-method path (`:6078-6093`) requires the bind target — here `null` — to resolve to an element: it does not, the call is skipped, and no write is recorded. At runtime `Reflect.apply(Object.assign.bind(null),null,[img,{alt:''}])` calls `Object.assign(img,{alt:''})` — `alt` is a reflected property on `HTMLImageElement`, so `img.alt=''` writes the content attribute `alt=""`: **the fix's attribute is emptied and the violation returns** (measured `alt=""`, both contexts). Scope 3k's commit message states "a bind chain is consumed by the utility path only when it resolves to a **real** utility, so a bound `Object.assign` stays fail-closed" — **measured: it does not stay fail-closed; it is written and it destroys the fix** (§9). The bisect pins the boundary exactly: the UNBOUND forms are refused (`Object.assign(img,{alt:''})`; `Reflect.apply(Object.assign,null,[img,{alt:''}])` — both measured, both harmful and correctly refused), every BOUND form is written (`Reflect.apply(Object.assign.bind(null),…)`; `Object.assign.bind(null)(img,{alt:''})` — direct at-once call, measured `alt=""`, written; `const a=Object.assign.bind(null); Reflect.apply(a,null,[img,{alt:''}])` — via a variable, measured `alt=""`, written), and the benign twin `Reflect.apply(Object.assign.bind(null),null,[img,{title:''}])` is written and benign (correct). The bound-`defineProperty` twin (`Reflect.apply(Object.defineProperty.bind(null),null,[img,'alt',{value:''}])`) is REFUSED — but not by the mechanism the commit describes: the refusal comes from the mutation path (`:1401-1412`), which reads the inner call `Object.defineProperty.bind` as a utility whose arguments are the BIND arguments — `defineProperty` gets `args[1] === undefined → null → dynamic → fail-closed`, while `assign`'s source list is empty → not dynamic → no fail-closed. The two utilities diverge for a reason unrelated to the claimed one. (The defineProperty twin is benign at runtime — `alt="Photo"` kept, `§6.3` — so its refusal is an over-refusal, recorded as Low.)
3. **The comma alias.** Scope 3k's alias propagation handles `const g=f`; `const g=(0,f)` — the comma/group form — fails the identifier test at `:5009-5010` (`(0,f)` is not a name), so `g` is never registered as bound, and the call `g('alt')` — a bare-name call with no receiver — records nothing (`:6218-6226`). `ScriptFunctions.resolve` DOES read `(0,f)` (Scope 3k's comma branch, `:4612-4618`) — the bound registry never consults it. At runtime `g` is the bound `removeAttribute` and `g('alt')` removes the `alt`.

**The claim it contradicts.** The Scope 3k commit message: "a bind chain is consumed by the utility path only when it resolves to a real utility, so a bound `Object.assign` stays fail-closed." Measured: the bound `Object.assign` is **written** through `Reflect.apply` AND through a direct at-once call AND through a variable, and it empties the fix (`alt=""`) in every form. A claim that holds for the measured spellings and fails for the neighbouring spellings is not closed — the same relationship review 25 §5.3 recorded for SR25-H3 against 21-W4.

**Provenance.** Pre-existing: all four measure `written` on the pre-3k writer as well, and the bisect battery (12 variants, run on BOTH writers) answers identically on both trees — the bind-call-step utility drop (`:3412-3416`) predates Scope 3k, and so does the name-keyed registry.

### 5.4 SR26-H4 — a function-valued member is not resolved through nested destructuring, a returned function, a getter, iteration, or a subclass (High)

**Scripts.**
1. `const o={a:{m:(e)=>{e.removeAttribute('alt')}}}; const {a:{m:f}}=o; f(document.querySelector('img'))` (nested destructuring)
2. `function get(){ return (e)=>{e.removeAttribute('alt')} } const f=get(); f(document.querySelector('img'))` (function returned by a function)
3. `const o={ get m(){ return (e)=>{e.removeAttribute('alt')} } }; o.m(document.querySelector('img'))` (getter)
4. `const o={m:(e)=>{e.removeAttribute('alt')}}; for (const f of Object.values(o)) f(document.querySelector('img'))` (for-of over `Object.values`)
5. `const o={m:(e)=>{e.removeAttribute('alt')}}; for (const [k,f] of Object.entries(o)) f(document.querySelector('img'))` (for-of over `Object.entries`)
6. `class C{ m(e){ e.removeAttribute('alt') } } class D extends C{} const d=new D(); d.m(document.querySelector('img'))` (subclass inheritance)

| # | spelling | planner | route | Chromium | pre-3k |
|---|---|---|---|---|---|
| 1 | nested destructuring | written | 200 | `alt=null` | written |
| 2 | returned function | written | 200 | `alt=null` | written |
| 3 | getter | written | 200 | `alt=null` | written |
| 4 | `Object.values` + for-of | written | 200 | `alt=null` | written |
| 5 | `Object.entries` + for-of | written | 200 | `alt=null` | written |
| 6 | subclass-inherited method | written | 200 | `alt=null` | written |

**Root cause.** Scope 3k taught the resolver to follow the seven reaches it measured. The six above reach the *same functions* through forms it did not:

1. **Nested destructuring** — `const {a:{m:f}}=o`. `OBJECT_DESTRUCTURING_PATTERN` (`:1742`) is `\{([^}]*)\}` — `[^}]*` stops at the FIRST `}`, so the pattern captures `a:{m:f` (unbalanced); the rename split yields property `a`, name `{m` — which fails the identifier test (`:4489`) and is skipped. The nested binding is never read; `f` resolves to `null`.
2. **The returned function** — `const f=get()`. `ScriptFunctions.resolve` (`:4548`) has no returns reading: `given.f = 'get()'` → `functionExpression('get()')` fails → `resolve('get()')` is neither a name nor a member → `null`. The VALUE resolver has a returns registry (`ElementValues.returns`, `:3021-3023` — a function holds the expressions it returns) and uses it for element values; the FUNCTION resolver never consults it. At runtime `f` is the arrow and `f(img)` removes the `alt`.
3. **The getter** — `get m(){ return (e)=>… }`. `literalMethods` (`:4294-4334`) reads the shorthand (`name(…)`, `:4304`) and the assigned member (`name: fn`, `:4326`); a getter entry is neither (`get m(){` matches neither head — after `get` comes ` m(`, and there is no `:`). `resolve('o.m')` → `null`; the parameter is never bound. At runtime the getter returns the arrow, the call invokes it with the element.
4. **Iteration reaches** — `for (const f of Object.values(o)) f(img)` and the `Object.entries` twin. The function resolver has no registry for a function that arrives through iteration: `f` is a for-of binding (`ElementValues.iterables`, `:3010-3019` — read for ELEMENT values), not a name in `functions` or `given`; `resolve('f')` → `null`. The value resolver walks the iterable for elements (Construction H); the function family has no equivalent — the function the iteration carries is unread.
5. **The subclass** — `class D extends C{}`. Scope 3k's instances registry (`:4444-4453`) maps `d → 'D'`; `resolve('d.m')` → `classes.get('D').get('m')` → `D` declares no methods → `null`. `classMethods` (`:4337-4365`) has no `extends` walk: the method `D` inherits from `C.prototype` is unread. The direct held-instance form (`R11`, `const c=new C(); c.m(img)`) is refused — the subclass form of the SAME method and the SAME write is written: a parity violation inside the family Scope 3k closed.

**Reachability, stated plainly.** Reaches 2 and 6 are **everyday constructs** — factory functions that return handlers and class hierarchies that inherit methods are everywhere in real customer code; reaches 4 and 5 (`Object.values`/`Object.entries` + for-of) are a common iteration idiom; reach 1 (nested destructuring) is common in modern code. These are, if anything, MORE reachable than several of the twenty-fifth review's own spellings. They are reported as High because they are measured losses of the fix.

**Provenance.** Pre-existing: all six measure `written` on the pre-3k writer as well.

### 5.5 SR26-H5 — the write-side `.call`/`.apply` branch judges a held function by the chain's last name (High)

**Scripts.**
1. `const f=document.querySelector('img')['removeAttribute']; f.call(document.querySelector('img'),'alt')` (method held through a computed member, called reflectively)
2. `const f=document.querySelector('img').removeAttribute; f.call(document.querySelector('img'),'alt')` (method held through a dot member, called reflectively)

| Channel | Script 1 | Script 2 |
|---|---|---|
| Planner | **written** (`G7-general-computed-call`) | **written** (`G8-general-dot-method-call`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit | **200**, same |
| Chromium (both contexts) | `after.alt = null` — **the fix is lost** | `after.alt = null` — **lost** |
| Pre-3k writer | **written** | **written** |

**Root cause.** The `.call`/`.apply` branch of `scriptWrites` (`:6130-6175`) reads the called method through `calledMethod(receiver)` (`:5494-5519`): the LAST segment's name of the receiver chain. For `f.call(img,'alt')` the receiver chain is `[f]` — the held name. `calledMethod` returns `'f'`, which is not a bind/value chain, so the "method" is judged as the string `f`: `methodWrite('f',…)` → `f` is not in `ATTRIBUTE_WRITING_METHODS` → `attributeMethod: false`, `attribute: null`; `f` is not in `DESTROYING_METHODS` → `destroys: false`. `scriptNeutralisesFix` (`:6523-6569`) sees a write that is neither an attribute write, nor a class write, nor a destruction, nor a page replacement → not neutralising → the fix is written. The function resolver is never consulted on this path: the write is the call itself, so there is no parameter to bind — the branch must read WHAT the held name holds, and it does not. At runtime `f` IS `img.removeAttribute`, `f.call(img,'alt')` removes the `alt`, and the fix is lost.

**The parity anchors** (measured, `sr26-anchor.test.ts`): the direct forms are **refused** — `document.querySelector('img').removeAttribute.call(document.querySelector('img'),'alt')`, the computed direct `document.querySelector('img')['removeAttribute'].call(…)`, and the `.apply` direct form; the held-name benign twin (`const f=document.querySelector('img').removeAttribute; f.call(other,'alt')` — a free-name target, row 99) is **written** (correct). The holding form changes the verdict of the write it carries: direct refused, held written — the parity invariant (`.ai/DECISIONS.md`, 2026-11-28).

**Reachability, stated plainly.** Minifiers do produce `const f=X.removeAttribute; f.call(X,'alt')` (a method reference lifted to a name, then invoked reflectively); the computed-member variant is the same shape with bracket access. Moderate reachability; the proof stands as measured.

**Provenance.** Pre-existing: both measure `written` on the pre-3k writer as well — Scope 3k did not touch the `.call`/`.apply` write branch (its diff covers the Reflect branch, the bind branches and the resolver). **Boundary note:** this finding sits at the SR26-H3 / SR26-H4 boundary (an invocation form × a function-valued member); its root cause region (`calledMethod` + the `.call` write branch) is distinct from both, so it is reported separately — the owner may fold it into SR26-H3 if the family reading is preferred.

### 5.6 The provenance measurement — every hole is pre-existing

The pre-3k writer (`git show a01ae0a:src/lib/github.ts`) was swapped into the scratch clone and the 73-case planner battery re-run, and the 12-variant bisect battery was run on BOTH writers. **Every one of the nineteen hole spellings is `written` on both trees, and every bisect variant answers identically on both trees** — none is a regression of Scope 3k:

| Spelling | pre-3k (`a01ae0a`) | current (`6051f9c`) |
|---|---|---|
| N1a-H1-async-comment | written / written | written / written |
| N1c-H1-async-comma-wrap | written / written | written / written |
| N2a-H2-reflect-apply-try | written / written | written / written |
| N2b-H2-four-deep | written / written | written / written |
| N2d-H2-default-throws-apply | written / written | written / written |
| N2l-H2-ctor-throw | written / written | written / written |
| N2m-H2-getter-throw | written / written | written / written |
| N3d-H3-bound-in-literal | written / written | written / written |
| N3e-H3-bound-in-array | written / written | written / written |
| N3f-H3-bound-object-assign (+ direct-call, via-variable variants) | written / written | written / written |
| N3k-H3-comma-alias-bound | written / written | written / written |
| N4b-H4-nested-destructure | written / written | written / written |
| N4c-H4-returned-function | written / written | written / written |
| N4e-H4-getter | written / written | written / written |
| N4h-H4-object-values-forof | written / written | written / written |
| N4i-H4-object-entries-forof | written / written | written / written |
| N4l-H4-subclass-inherited | written / written | written / written |
| G7/G8 (held-name `.call`) | written / written | written / written |

The same run is the fails-before proof of the Scope 3k regressions in the other direction: the fifteen harmful halves of `github-sr25.test.ts` **fail** on the pre-3k writer (§8.3), so the shipped regressions are not vacuous.

### 5.7 Probe-case corrections — recorded for transparency

Two probe expectations of mine were corrected by measurement, not by the product: **(1)** I expected `N3n-H3-bound-define-property` (bound `defineProperty` through `Reflect.apply`) to be a hole like its `assign` twin; Chromium measured `alt="Photo"` kept — `Object.defineProperty(img,'alt',{value:''})` defines an own JS property that shadows the reflected accessor and leaves the content attribute untouched, so the script is BENIGN and the refusal is an over-refusal (recorded as SR26-L3, §6.3). **(2)** My first Chromium harness (the string-literal artefact, §3) measured every case as benign; the fix and the re-run corrected the harness, not the product. Both corrections are recorded because they show the runtime-truth channel correcting a planner-level or harness-level hypothesis before it could become a false finding.

---

## 6. The Low findings — over-refusals (fail-closed, safe direction)

### 6.1 The five Lows

| ID | Script | Planner | Chromium (runtime truth) | Why the analyzer is wrong | Provenance |
|---|---|---|---|---|---|
| SR26-L1 | `const f=function*(e){e.removeAttribute('alt')}; f(document.querySelector('img'))` | refused | `alt="Photo"` kept — `f(img)` creates a generator; the body never runs without `.next()` | `functionExpression` reads `function*` (`FUNCTION_DECLARATION_PATTERN` `:4046` includes `\*?`), so the parameter binds and the write is recorded — but a generator body is deferred code the runtime never executes here | pre-existing (pre-3k: refused) |
| SR26-L2 | `document.querySelector('img').removeAttribute.bind(document.querySelector('img'),'x')('alt')` | refused | `alt="Photo"` kept — `removeAttribute('x','alt')` removes `x`; the extra argument is ignored, `alt` survives | the at-once invocation reads the call arguments but not the **pre-bound** arguments of the `bind` — the twenty-fifth review's SR25-L2, re-validated | pre-existing (= SR25-L2) |
| SR26-L3 | `Reflect.apply(Object.defineProperty.bind(null),null,[document.querySelector('img'),'alt',{value:''}])` | refused | `alt="Photo"` kept — `defineProperty` defines an own JS property that shadows the reflected accessor; the content attribute is untouched | the mutation path (`:1401-1412`) reads the inner `Object.defineProperty.bind` call as a utility whose arguments are the BIND arguments; `args[1]` is undefined → null → dynamic → fail-closed. The fail-closed is accidental (the same reading that lets the `assign` twin through — §5.3) | pre-existing (pre-3k: refused) |
| SR26-L4 | `function g(flag){ if(flag) throw document.querySelector('img'); return 1 } try { g(false) } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept — `g(false)` does not throw; the `catch` never runs | the callee-throw rule reads **every** `throw` in the callee's body regardless of the condition that guards it — the twenty-fifth review's SR25-L1, re-validated | pre-existing (introduced by Scope 3j; present on the pre-3k writer) |
| SR26-L5 | `try { Promise.resolve(1).then(function(){ throw document.querySelector('img') }) } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept — the throw is an unhandled promise rejection; the synchronous `catch` never runs | the throw scanner reads the `throw` in a **nested function** without modelling the async boundary — the twenty-fifth review's SR25-L3, re-validated | pre-existing (pre-3k: refused) |

All five are the safe direction (the fix is withheld for a human, not applied wrongly), all five are contrived, and none breaks a documented behaviour — so each is **Low**, and none blocks the gate on its own. SR26-L3 is the twin that makes SR26-H3's claim contradiction visible: the `assign` twin of the same shape is WRITTEN and harmful, the `defineProperty` twin is refused and benign — the two utilities diverge for a reason unrelated to the mechanism Scope 3k's commit message describes.

### 6.2 The twenty-fifth review's Lows — re-validated, persisting

SR25-L1 (= SR26-L4), SR25-L2 (= SR26-L2) and SR25-L3 (= SR26-L5) were re-measured on this tree: **all three still refused**. Scope 3k recorded them ("recorded, not closed") and did not claim to close them; they persist and are not re-counted as new findings beyond the mapping above. The twenty-fourth review's Lows (SR24-L1 string-literal throw, SR24-L2 nested-function throw, SR24-L3 `finally` catch-parameter) were not re-hunted this cycle (outside the brief's scope); they remain Low and persisting unless a future review measures otherwise.

### 6.3 The over-refusal direction of the new closures — checked, clean

The brief asks whether the Scope 3k closures over-refuse a benign twin where the direct form is written. The direct form of every closure family is the anchor (refused), so the check is: does a BENIGN spelling of a closed family get refused? Measured: the class-write twins (`T1`…`T5`), the free-name twins (`N4k`, `O5`), the prototype class-write (`O4`), the TypeError catch (`N2g`), the benign bound writes (`N3i`, `N3l`, `H3-*-set-attribute` shipped cases) and the benign comma-call of a registered function (`N1g`'s benign sibling) are all **written** — the closures did not over-refuse their own families beyond the five Lows above.

---

## 7. The constructions exercised, and the result of each

Constructions A–C are the twenty-second cycle's; D–K are the twenty-third cycle's. The D–K closures were re-verified by the preserved-matrix re-runs (§8). The four Scope 3k rules are the new work under review.

| Construction / rule | What it closes | Evidence on this tree | Result |
|---|---|---|---|
| **D–K** (the twenty-third cycle) | the holder/invocation families | the preserved probe battery and route oracle re-run (§8) | **CLOSED** (preserved evidence) |
| **Scope 3k — async-arrow reading (`async(` + the `given` function read)** | SR25-H1 | route 400, Chromium `alt=null`, `H1-*` regressions pass, fails-before 15 | **CLOSED for the measured spellings; open for the comment form and the comma-wrapped arrow (SR26-H1)** |
| **Scope 3k — catch rule (reflective `.call`/`.apply` + bounded walk)** | SR25-H2 | route 400, Chromium `alt=null`, `H2-*` regressions pass | **CLOSED for the measured spellings; open for `Reflect.apply`, four deep, the reflective default, the constructor and the getter (SR26-H2)** |
| **Scope 3k — bound-method reading (Reflect-first, alias propagation, stored re-binding)** | SR25-H3 | route 400, Chromium `alt=null`, `H3-*` regressions pass | **CLOSED for the measured spellings; open for the literal/array storage, the comma alias and the bound utility (SR26-H3); the commit's "bound `Object.assign` stays fail-closed" claim is FALSE as measured** |
| **Scope 3k — function resolver (seven new reaches)** | SR25-H4 | route 400, Chromium `alt=null`, `H4-*` regressions pass | **CLOSED for the measured reaches; open for nested destructuring, the returned function, the getter, iteration and the subclass (SR26-H4)** |
| **The write-side `.call`/`.apply` branch** (not a Scope 3k rule — re-examined under the parity invariant) | — | the direct forms refused, the held-name forms written and harmful (§5.5) | **OPEN — SR26-H5** |
| **The value resolver (`chainObject` / `ElementValues.resolve`)** | the element family | the free-name convention holds: every benign free-name twin stays written (row 99); the unknown-holder fail-closed holds on the dangerous surface (row 100) | **HOLDS** for the probed shapes |
| **The parameter binder (`bindParameter`)** | the call-site binding | the closures bind the parameters they read; the unbound parameters read as free names (the hole mechanism, §5.1-§5.4) | **HOLDS** for the probed shapes |
| **The bound registry** | SR24-H3 / SR25-H3 | name-keyed; the storage/alias/utility reaches are open (SR26-H3) | **OPEN** |
| **The fail-closed dangerous-surface scoping** (rows 99-100, 116-118) | the accepted residual | re-read; none of the nineteen holes is an accepted row — rows 99/100 are about names the script binds and methods through unplaceable holders; these are names the script holds FUNCTIONS under, and the writes are lost, not failed closed. Row 117 (the callback over-refusal) is the accepted direction and is not re-reported | **HOLDS** — not a finding |

---

## 8. The preserved evidence, re-run on this tree

### 8.1 The CTO's probe battery and route oracle

The CTO's `sr23-route.test.ts` re-run on this tree (with `SR23_OUT` redirected to `sr26/sr23-route-rerun.json` so the preserved JSON is not modified): **45 / 45 passed** — every harmful shape answers 400 with no write, no branch, no pull request and no audit row; every benign twin answers 200 with the write, the pull request and the audit trail. My new route battery (73 cases, `sr26-route.test.ts`): the closures answer **400** (0 writes/branch/PR/audit), their benign twins **200**, **all nineteen neighbour holes answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail, the five over-refusals answer **400**, and the ordinary control answers 200.

### 8.2 The writer suite

`npx vitest run src/lib/__tests__/github.test.ts`: **667 / 667 passed** — Scope 3k's claim, reproduced on this tree.

### 8.3 The fails-before proof

The shipped `github-sr25.test.ts` (26 tests) run against the pre-Scope-3k writer (`git show a01ae0a:src/lib/github.ts`): **15 failed / 11 passed (26)**. The fifteen failures are exactly the harmful halves — `H1-async-no-space-const`, `H1-async-no-space-let`, `H2-callee-reflect`, `H2-deep-callee`, `H3-reflect-apply-bound`, `H3-second-alias`, `H3-stored-rebind`, `H3-stored-rebind-simple-holder`, `H4-rename-destructure`, `H4-array-destructure`, `H4-instance-alias`, `H4-instance-direct`, `H4-prototype-destructure`, `H4-member-assign`, `H4-comma-alias` — and the anchor and every benign twin pass before and after. Scope 3k's regressions are not vacuous, and the count matches the commit message's claim ("a measured 15 failures — exactly the harmful halves").

### 8.4 The gate suite

Run on the reviewed tree (`6051f9c`) with no dev server running during the build (`netstat -ano | findstr :3000` empty before the build):

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS** — exit 0 — **56 files, 1600 / 1600 tests** |
| Writer suite | `npx vitest run src/lib/__tests__/github.test.ts` | **PASS** — **667 / 667** (Scope 3k's claim, reproduced) |
| Coverage | — | **PASS** — statements 74.05 %, branches 66.16 %, functions 77.12 %, lines 77.18 % against the 55 / 50 / 58 / 57 gate |
| Production build | `npm run build` | **PASS** — exit 0 — compiled successfully |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed** (5.2 m) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (17 moderate advisories, all in the development tooling chain) |
| Route oracle (preserved) | `sr23-route.test.ts` re-run, output redirected | **PASS** — **45 / 45** |

The gate suite is green. It does not cover the nineteen reproductions above, because the shipped regressions pin the spellings the twenty-fifth review measured and not their neighbours.

---

## 9. What Scope 3k claimed, and what I could not reproduce

Scope 3k's report (the `f80752c` commit message) claims: it closes the four Highs **at their root cause**; twenty-six permanent regressions (`github-sr25.test.ts`); the fails-before proof is a measured 15 failures; the writer suite is 667/667; the real-route oracle is 45/45; lint 0; typecheck 0; and "a bind chain is consumed by the utility path only when it resolves to a real utility, so a bound `Object.assign` stays fail-closed".

| Claim | Reproduced? |
|---|---|
| Closes SR25-H1 / H2 / H3 / H4 (the measured spellings) | **Yes** — planner refused, route 400, Chromium `alt=null`, shipped regressions pass, fails-before 15 (§4, §8.3) |
| Twenty-six permanent regressions pass | **Yes** — `github-sr25.test.ts` green on this tree; the fifteen harmful halves fail on the pre-3k writer |
| The fails-before proof is 15 failures | **Yes** — measured 15 failed / 11 passed (§8.3) |
| The writer suite is 667/667 | **Yes** — §8.2 |
| The real-route oracle is 45/45 | **Yes** — §8.1 |
| Lint 0, typecheck 0 | **Yes** — §8.4 |
| **"A bound `Object.assign` stays fail-closed"** | **No — this is the finding.** Measured: the bound `Object.assign` is **written** through `Reflect.apply` (`N3f`), through a direct at-once call (`Object.assign.bind(null)(img,{alt:''})`) and through a variable (`const a=Object.assign.bind(null); Reflect.apply(a,…)`), and it **empties the fix** (`alt=""` — the reflected property write, measured in both Chromium contexts) in every form. The unbound forms are refused (correct); the bound-`defineProperty` twin is refused, but by the mutation path reading the bind arguments as utility arguments — not by the utility-path mechanism the claim describes (§5.3, §6.1 SR26-L3). |
| **"at their root cause"** | **No — this is the finding.** The four rules stop at the measured spelling. Nineteen neighbouring spellings in the same four families, plus two in the write-side invocation branch, still end at `written` and lose the fix (§5). SR26-H3 contradicts a claim the cycle makes; SR26-H1 and SR26-H4 violate Construction K and the parity invariant; SR26-H2 violates the closure criterion review 24 §6.2 states; SR26-H5 violates the parity invariant on the invocation form. |

Nothing Scope 3k claimed was false except the bound-`Object.assign` sentence; the gap is again between "closes the measured spellings" (true) and "closes at the root cause" (not yet — the family is wider than the measured spellings, for the fourth cycle running).

---

## 10. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-26.md`. Every harness ran in the scratch clone and the temp directory; the harness files were deleted from the repository tree and the clone carries the repository's writer again (`git status --short` shows **only** `.ai/SECURITY-REVIEW-26.md`; the clone's `src/lib/github.ts` is byte-identical to the repository's). No commit, push, deployment, database migration or secret change was performed. `.env` was never opened; no secret was read or printed.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with no network and no server. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no Strix was run and no Strix result is claimed.
- **The nineteen neighbour spellings are pre-existing**, not regressions of Scope 3k — measured `written` on both the current tree and the pre-3k writer (§5.6), and the 12-variant bisect battery answers identically on both trees. They are reported because the brief asks for what the closure missed, and because SR26-H3 contradicts a claim the cycle makes.
- **The accepted-risk rows 99-100 and 116-118 were re-read and are not re-reported as findings.** None of the nineteen is an accepted row: the free-name convention (row 99) and the dangerous-surface scoping (row 100) are intact (the benign twins stay written; §6.3); row 117 (the callback over-refusal) is the accepted direction. The three Low over-refusals of the twenty-fifth review persist and are re-validated, not claimed closed (§6.2).
- **The probe-case corrections (§5.7) are recorded and not attributed to the product.** Every finding was re-confirmed through the real route and a local Chromium in two contexts, neither of which depends on the planner harness.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The hunt concentrated on the neighbours of the four Scope 3k rules and the write-side invocation branch; the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices, not re-hunted from scratch. The twenty-fourth review's three Lows were not re-hunted (§6.2).
- This tree is **not releasable** until every High reproduction is blocked in the unsafe direction, permanent regressions cover the neighbours of the four new rules, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 5, Medium 0, Low 5