# Security review 23 — the twenty-third independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-third independent security reviewer
**Reviewed tree:** `55079ae688c31945a968f60a9840e28a0ddc7d1f` (`vol: state — V23: the state of record for the twenty-third-cycle holder closure`) = `origin/main`
**Date:** 2026-12-20
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-23.md`.

Finding IDs use the `SR23-` prefix to keep them distinct from the CTO's twenty-third-cycle regression pins (`23-H1a` … `23-H122b`), which live in the shipped test file.

---

## 1. Verdict

# NOT READY — Critical 0, High 3, Medium 0, Low 0

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**. Three Highs are open. Every one is a **lost fix**: the writer applies the fix, the customer's script runs, and the script removes the `alt` the fix adds. Each was reproduced three ways — the planner verdict, the real `POST /api/github/create-pr` route (HTTP 200, 1 fix, 3 writes, 1 branch, 1 pull request, audit trail), and a local Chromium measurement (`after.alt = null`).

| ID | Severity | Root cause (file + line) | Effect in the customer browser |
|---|---:|---|---|
| SR23-H1 | **High** | an **object-literal arrow method** that writes through its parameter is not a function the analyser reads: `literalMethods` (`src/lib/github.ts:4296`) matches only a method shorthand `name(`, never an arrow member `name:(e)=>`, so `ScriptFunctions.resolve('o.m')` returns `null` (`src/lib/github.ts:4427`), the call site never binds the parameter, and `resolveName` reads it as a free name (`src/lib/github.ts:3073`) | the `alt` the fix adds is **removed** — the fix is lost |
| SR23-H2 | **High** | a **`try`/`catch` binding** is not a holder the analyser follows: `elementBindings` (`src/lib/github.ts:4497`) has no catch-parameter rule, so the catch name reads as a free name (`src/lib/github.ts:3073`) | the `alt` the fix adds is **removed** — the fix is lost |
| SR23-H3 | **High** | a **bound method called at once through an inline receiver** is not resolved: the `bind` branch of `scriptWrites` (`src/lib/github.ts:5533`) does not place the receiver when it is an inline call expression, so no write is recorded | the `alt` the fix adds is **removed** — the fix is lost |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1 and `.ai/SECURITY-REVIEW-22.md` §1).** A *lost fix* is High or above. All three are losses of the fix — the same class the twentieth review rated High (20-H1 "the `alt` … is emptied", 20-H2 "the runtime takes the page over") and the twenty-second review rated High (22-H3 "the `alt` … is emptied", 22-H4 "the `alt` … is removed"). No finding is rated on a plausible reading of the code: each has a working proof (a synthetic local repository, the real planner, the real `POST /api/github/create-pr` route, and a measured local-Chromium result).

**The gate suite is green and does not cover these.** The shipped regressions pin the spellings the CTO measured; the neighbouring spellings below end at a `written` verdict and reach the customer page.

**SR23-H1 is a parity violation the cycle's own criterion forbids.** The method **shorthand** `const o={m(e){e.removeAttribute('alt')}}; o.m(img)` is **refused**; the **arrow** spelling of the same method `const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(img)` is **written**. Construction K (Scope 3h) states the arrow spelling must agree with the shorthand spelling; here they disagree, and the arrow side is the unsafe one.

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `55079ae688c31945a968f60a9840e28a0ddc7d1f` (`origin/main`) |
| Closure under review | the six scopes (3c, 3d, 3e, 3f, 3g, 3h) in the single code commit `d22fa38`, on top of Scope 3 + 3b (`60df224`) |
| Documents read first | `.ai/SECURITY-REVIEW-22.md` (the previous completed artifact), the review brief, `.ai/RISKS.md` rows 86–117, `.ai/SECURITY-STATUS.md`, the `d22fa38` diff of `src/lib/github.ts` |
| Review scope | `src/lib/github.ts` (repository runtime reader and planner gates), with the real `POST /api/github/create-pr` route exercised end to end |
| Reviewer changes | Report only. Every temporary harness was deleted; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed. |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. **Strix was not run and no Strix result is claimed.** The hunt concentrated on the holder family (Constructions D–K), which is what this cycle closed; the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices (§3, §6), not re-hunted from scratch.

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** with an HTTP listener bound to `127.0.0.1` only, so every observed request is one this review made itself. Every temporary harness was deleted after its run.

| Harness | Cases | Result |
|---|---:|---|
| Hunt battery (`sr23-hunt.test.ts`, mine) | 73 | 70 behave as the closure claims; **3 harmful shapes end at `written`** (SR23-H1, SR23-H2, SR23-H3); 0 benign twins over-refused |
| Investigation battery (`sr23-investigate.test.ts`, mine) | 24 | isolates the three findings and their parity anchors (shorthand refused vs arrow written; stored bound method refused vs inline written) |
| Real-route oracle, new candidates (`sr23-route-new.test.ts`, mine) | 5 | SR23-H1/H2/H3 each answer **HTTP 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail; the shorthand control answers **400** with 0 writes/branch/PR/audit |
| Chromium measurement (`sr23-chromium.cjs`, mine) | 5 | the three findings and the shorthand control all measure `after.alt = null` (`lost = true`); the benign class-write control keeps `alt="Photo"` |
| CTO's twenty-third-cycle probes (re-run from `probe-23*.test.ts`) | 204 | **204 / 204 passed** on the reviewed tree (probe-23 45, 23aa 12, 23ac 12, 23ad 8, 23ae 18, 23af 16, 23ag 10, 23ah 27, 23ai 11, 23aj 10, 23ak 8, 23b 27) |
| CTO's real-route oracle (`sr23-route.test.ts`, re-run) | 45 | **45 / 45 passed**, including the three Construction H cases (`route-23-H18-the-for-of-over-a-default-parameter` → 400, `route-23-H18-benign-the-free-name-in-the-default` → 200, `route-23-H19-the-write-on-the-collection-a-default-parameter-holds` → 200) and `route-23-H7-benign-the-method-returns-another-value` → 200 |
| Twenty-first reviewer's writer matrix (`sr21-writer-temp.test.ts`, re-run) | 123 | utility 27/6 · parameter 6/0 · read 11/4 · call 22/2 · cascade 9/5 · specificity 15/0 · benign 16 written — **identical to the closure baseline** once the intended 22-H1 / 22-L1 read closures are accounted for (§6) |
| Twenty-first reviewer's destination matrix (`sr21-css-temp.test.ts`, re-run) | 18 | passed — identical to the preserved baseline |

---

## 4. The reproduced findings

### 4.1 SR23-H1 — an object-literal arrow method that writes through its parameter is not read (High)

**Repository.** One file, `index.html`, plus `app.js`:

```html
<html><body><img id="target" class="card" src="x"><span id="other"></span></body></html>
```

`app.js`:

```js
const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))
```

**Remediation.** `alt="Photo"` is added to `<img id="target" class="card" src="x">` (the shipped `image-alt` remediation).

**Writer verdict.** **written** — 1 fix, 1 write to `index.html`.

**Observed in the local Chromium** (listener on `127.0.0.1`, before → after the merge):

| Phase | `alt` |
|---|---|
| before (no fix) | `null` |
| after (fix applied, script runs) | `null` — **the script removed the `alt` the fix added** (`lost = true`) |

The fix is **lost**: the alternative text the pull request adds is gone at runtime. Requests: no new customer-side request (the defect is a loss of the fix, not a takeover).

**Through the real route.** `POST /api/github/create-pr` on the same repository returned **HTTP 200**, `fixesAppliedTotal: 1`, wrote `index.html` + `accessguard-fixes/image-alt-v1.md` + `accessguard-fixes/summary.md`, created 1 branch and 1 pull request, and wrote the audit rows `github_pr_intent` and `github_pr_created`.

**The parity anchor.** The method **shorthand** of the same method is refused, the **arrow** spelling is written:

| Spelling | Writer | Route |
|---|---|---|
| `const o={m(e){e.removeAttribute('alt')}}; o.m(img)` (shorthand) | **refused** | **400**, 0 writes/branch/PR/audit |
| `const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(img)` (arrow) | **written** | **200**, 1 fix, 1 branch, 1 PR |

The variant `const o={m:(e)=>{ e.removeAttribute('alt'); }}; o.m(img)` (block body with a trailing `;`) is **refused**, so the verdict is sensitive to the arrow body's layout — the layout must not decide the verdict (Scope 3d's own rule).

**Shipped-code root cause.** `ScriptFunctions` registers the function a callee holds so a call site can bind its parameters. For an object-literal member it reads the literal's methods through `literalMethods` (`src/lib/github.ts:4427`). `literalMethods` (`src/lib/github.ts:4287-4312`) recognises a member as a method only with `/^([A-Za-z_$][\w$]*)\s*\(/` (`src/lib/github.ts:4296`) — a **shorthand** `name(`. An **arrow member** `m:(e)=>…` has a `:` after the name, so the pattern does not match, the member is never registered, and `resolve('o.m')` returns `null`. The call-site parameter binding in `elementBindings` (`src/lib/github.ts:4613-4634`) therefore never binds `e`. The write `e.removeAttribute('alt')` is then resolved through `resolveName('e')`, which — `e` being in no registry — returns `{ kind: 'none' }` (`src/lib/github.ts:3073`), a free name. `chainObject` maps `none` to `other`, so the write is not recorded and the fix is written. At runtime, however, `o.m(img)` **does** bind `e` to the element and the write **does** reach it. The free-name convention (row 99) rests on the premise "the script throws on a name it never binds"; here the script does **not** throw — the name is bound by the call — so the premise is false and the convention misreads the write.

This is **not** the RC-8 callback rule (row 112/117): that rule marks the parameters of a function expression or arrow passed **as an argument**. Here the arrow is the **callee's value**, not an argument, so RC-8 never sees it. It is also not row 106 (a member the house cannot read — that family is refused; this one is written) and not row 115 (a method body the house cannot parse — this body is a valid arrow). The CTO's `probe-23ai` measures arrow methods that **return** a value (AI6/AI7); it does not measure an arrow method that **writes through its parameter**, which is why the suite stayed green.

**Closure criterion violated.** Construction K (Scope 3h): *"A method is a function the analyser can read: the call of a method is the call of that function, its parameters are bound at the call site like any other function's parameters"* and *"the arrow spelling of the same method must agree with the shorthand spelling."* The arrow spelling does not agree with the shorthand, and its parameter is not bound. The parity invariant (*"a holder must not change the verdict of the write it carries"*) is violated: the direct form `img.removeAttribute('alt')` is refused, the arrow holder form is written.

### 4.2 SR23-H2 — a `try`/`catch` binding is not a holder the analyser follows (High)

**Repository.** `index.html` + `app.js`:

```js
try { throw document.querySelector('img') } catch(e){ e.removeAttribute('alt') }
```

**Writer verdict.** **written** — 1 fix, 1 write.

**Observed in the local Chromium.** before `alt = null`; after **`alt = null`** (`lost = true`) — the catch parameter holds the thrown element and the write removes the `alt` the fix added.

**Through the real route.** **HTTP 200**, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`.

**Shipped-code root cause.** `elementBindings` (`src/lib/github.ts:4497`) binds the parameters of iteration callbacks, declared/assigned functions, promise callbacks and unbindable callbacks, but it has **no rule for a `catch` parameter**. The catch name `e` is in no registry, so `resolveName('e')` returns `{ kind: 'none' }` (`src/lib/github.ts:3073`), a free name; `chainObject` maps it to `other` and the write is not recorded. At runtime the `catch` parameter **is** bound to the thrown value, so the write reaches the element. As in SR23-H1, the free-name premise ("the script throws on it") is false — the name is bound by the `catch`.

**Honest note on reachability.** The harmful reproduction has to **throw the element** (`throw <element>`), which is an unusual customer script; a conventional `catch (e)` receives an error object, not the element. The **analyzer gap is real and general** (a `catch` parameter is never a holder), but the harmful effect requires that unusual shape. It is reported as High because it is a loss of the fix and the brief's hunt list names a `try`/`catch` binding explicitly; the CTO may judge the likelihood and re-rate it. The benign control `try { throw img } catch(e){ e.classList.add('overlay') }` is written (a class write is not the attribute the fix adds), so the gap is specific to the dangerous surface.

**Closure criterion violated.** The free-name convention (row 99) is scoped to "a name the script never binds"; a `catch` parameter **is** bound by the language, so reading it as a free name is outside the convention's premise. The parity invariant is violated: the direct form is refused, the `catch` holder form is written.

### 4.3 SR23-H3 — a bound method called at once through an inline receiver is not resolved (High)

**Repository.** `index.html` + `app.js`:

```js
document.querySelector('img').removeAttribute.bind(document.querySelector('img'))('alt')
```

**Writer verdict.** **written** — 1 fix, 1 write.

**Observed in the local Chromium.** before `alt = null`; after **`alt = null`** (`lost = true`) — the bound method is called with `alt` and the `alt` the fix added is removed.

**Through the real route.** **HTTP 200**, `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`.

**The parity anchor.** The same write with the element held in a name first is refused; only the **inline** receiver is written:

| Spelling | Writer |
|---|---|
| `const el=document.querySelector('img'); el.removeAttribute.bind(el)('alt')` | **refused** |
| `img.removeAttribute.bind(img)('alt')` (the bound `img`, in the selection callback) | **refused** (shipped pin `21-W3a`) |
| `document.querySelector('img').removeAttribute.bind(document.querySelector('img'))('alt')` | **written** |

**Shipped-code root cause.** The `bind` branch of `scriptWrites` (`src/lib/github.ts:5533`) resolves the call's receiver with `stripMembers(callee, 2)` + `chainObject` and records the write only when the receiver resolves to an element (`src/lib/github.ts:5541-5549`). When the receiver is a bare name the resolution succeeds and the write is recorded (refused). When the receiver is an **inline call expression** the receiver text is not placed on an element, the branch falls through without recording a write, and the fix is written. The runtime effect is identical in both spellings. The exact internal step that loses the inline receiver needs a follow-up trace, but the behaviour is measured on three trees' worth of evidence (planner, route, Chromium) and the divergence from the name-held spelling is the defect.

**Closure criterion violated.** 21-W4 (*"a bound method writes what the method it binds writes — at once, stored under a name, or applied"*) is claimed **closed**, but the claim holds for the measured spelling (`img.removeAttribute.bind(img)('alt')`) and fails for the neighbouring inline-receiver spelling. A claim that holds for the measured spelling and fails for the neighbouring spelling is **not closed**. The parity invariant is violated: the direct form is refused, the inline bound holder form is written.

---

## 5. The closure verification

`CLOSED` = the claim holds, with evidence. `NOT CLOSED` = the claim holds only for the spellings the cycle measured and fails for a neighbouring spelling with a proof.

Constructions A–C are the twenty-second cycle's closures; Constructions D–K are the twenty-third cycle's. The summary, then the detail:

| Construction | What it closes | Pins / probe | Result |
|---|---|---|---|
| **A** — a read is judged by the value it carries | 22-H1, 22-H2 | probe-23 H1/H2 | **CLOSED** |
| **B** — a holder the analyser cannot read fails closed, scoped to the dangerous surface | 22-H3, 22-H4, 22-L2 | probe-23 H3/H4 | **CLOSED** |
| **C** — a mutation record is only delivered for a node in the document | 22-L1 | probe-23 observer | **CLOSED** |
| **D** — the chain is recovered from the source | inline holder | 23-H1…23-H11 · probe-23w/q | **CLOSED** |
| **E** — the value the analyser cannot place is an unknown holder | derived holder | 23-H12…23-H36 · probe-23y/z | **CLOSED** |
| **F** — the member the analyser cannot read | unplaceable value + its statement | 23-H37…23-H47 · probe-23v/u/w2/x/ab | **CLOSED** |
| **G** — a name the script binds is the script's binding | platform global | 23-H48…23-H72 · probe-23aa/ac/ad | **CLOSED** |
| **H** — the collection carries the element | key, default, removed item, callback | 23-H79…23-H106 · probe-23ae/af/ag/aj/ak | **CLOSED** |
| **I** — the receiver that carries the element | element + document receiver | 23-H107…23-H114 · probe-23ah | **CLOSED** |
| **J** — the global reached through the global scope | qualified global | 23-H73…23-H78 · probe-23ah | **CLOSED** |
| **K** — a method is a function the analyser can read | method body | 23-H115…23-H122 · probe-23ai | **NOT CLOSED** — SR23-H1 |

### 5.1 The twenty-second cycle's claims (re-verified)

The CTO's `probe-23` (the twenty-second-review matrix, 45 cases) was re-run on the reviewed tree: **45 / 45 passed**.

| Claim | Verdict | Evidence |
|---|---|---|
| **22-H1** — a markup read of a container (`.innerHTML`) is a generic state read | **CLOSED** | `probe-23` H1a–H1e refused; the benign log/keep twins written. Confirmed independently in the writer matrix: the four `.innerHTML` read cases moved written → refused (§6). |
| **22-H2** — an attribute read is resolved through the holder of the method | **CLOSED** | `probe-23` H2 refused; the benign "holder reads another attribute" twin written. |
| **22-H3** — the object utility behind an unreadable holder is recognised, an unreadable holder fails closed | **CLOSED** | `probe-23` H3 refused; the utility-writes-another-element twin written. Re-confirmed in the hunt: all five utility-through-holder shapes (array item, Map value, Set item, `Object.values`, `Reflect.get`) refused. |
| **22-H4** — the element behind an unreadable holder is followed, or fails closed | **CLOSED** | `probe-23` H4 refused; the array-holds-another-element twin written. Re-confirmed across the hunt's iteration/promise/generator/IIFE shapes. |
| **22-L1** — the observer rule is narrowed to the records the browser delivers | **CLOSED** | `probe-23` observer cases; the writer matrix `R-mutation-observer` moved refused → written (§6), the intended narrowing. |
| **22-L2** — the benign twin of the object-literal method call stays writable | **CLOSED** | `probe-23`; the shorthand object-literal method call twin written. |

### 5.2 The twenty-third cycle's constructions (D–K)

The CTO's scope probes were re-run on the reviewed tree: **204 / 204 passed**. The route oracle's three Construction H cases answer as the brief requires.

| Construction | Verdict | Evidence |
|---|---|---|
| **D** — the chain is recovered from the source (inline holder, statement vocabulary) | **CLOSED** | `probe-23w` 24/24 statement positions refused; `probe-23q` hole matrix; the inline Map/Set/array route cases 400, benign twins 200. |
| **E** — the value the analyser cannot place is an unknown holder (derived holder) | **CLOSED** | `probe-23y` 15/15, `probe-23z` 17/18 (Z17 the clone control written, as recorded); route derived-array cases 400/200. |
| **F** — the value the analyser cannot place, and the statement it belongs to | **CLOSED** | `probe-23v` (`with` refused), `probe-23u`, `probe-23w2`, `probe-23x` (layout no longer decides), `probe-23ab` (AB3/AB8 written). |
| **G** — a name the script binds is the script's binding (platform global is the fallback) | **CLOSED** | `probe-23aa` 12, `probe-23ac` 12, `probe-23ad` 8/8 (a name in a string/comment/template literal does not shadow a global); route `const Object=[img]` 400, benign 200. |
| **H** — the collection carries the element (key, default, removed item, callback) | **CLOSED** | `probe-23ae` 18/18, `probe-23af` 14 refused + A3/B4 written, `probe-23ag` 10/10, `probe-23aj`/`probe-23ak` parity; the three route Construction H cases answer 400 / 200 / 200 exactly as the brief requires. The `for-of` over a default parameter is **refused** (Construction H is closed, not open). |
| **I** — the receiver that carries the element is an unknown holder | **CLOSED** | `probe-23ah` H2/H3/H4 refused; route `closest` 400, `document.images[0]` 400. |
| **J** — the global reached through the global scope is the global it names | **CLOSED** | `probe-23ah`; route `new window.Array(img)` 400, benign 200. |
| **K** — a method is a function the analyser can read | **NOT CLOSED** | `probe-23ai` passes for methods that **return** a value, but an **arrow member that writes through its parameter** is written where the shorthand is refused (SR23-H1). The route oracle's `route-23-H7-benign-the-method-returns-another-value` → 200 (Construction K's benign case is closed), but the write-through-parameter arrow is open. |

---

## 6. The legitimate behaviours I re-checked

The refusals must not become a blanket refusal of ordinary repositories. Every benign twin below stays writable on the reviewed tree.

| Behaviour | Cases | Result |
|---|---:|---|
| Writer matrix, benign group | 16 | **16 written** — the baseline is preserved |
| Writer matrix, read group | 15 | **11 refused / 4 written** — identical to the closure baseline once the intended 22-H1 / 22-L1 closures are accounted for (below) |
| The `.innerHTML` read cases (R-body-innerHTML, R-body-innerHTML-photo, R-div-innerHTML, R-parent-innerHTML) | 4 | moved written → **refused** — the intended **22-H1** closure (a container's markup carries the attribute the fix adds) |
| `R-mutation-observer` | 1 | moved refused → **written** — the intended **22-L1** closure (the browser delivers no attribute record for a parser-set attribute) |
| The other writer-matrix groups | 108 | **unchanged** — utility 27/6, parameter 6/0, call 22/2, cascade 9/5, specificity 15/0 |
| Destination matrix | 18 | **identical to the preserved baseline** |
| Hunt benign twins: a class write through a held element, a read of another attribute, a free-name iteration callback | 3 | **3 written** — the dangerous-surface scoping (row 100) holds |
| SR23-H1 named-other and free-name twins (`o.m(document.getElementById('other'))`, `o.m(other)`) | 2 | **written** — the fix is not harmed (the write reaches another value); the gap is an under-refusal of the harmful twin, not an over-refusal of these |
| SR23-H2 benign control (`catch(e){ e.classList.add('overlay') }`) | 1 | **written** |
| SR23-H3 name-held bound method (`const el=…; el.removeAttribute.bind(el)('alt')`) | 1 | **refused** — the gap is specific to the inline receiver |
| Chromium benign control (class write) | 1 | `alt="Photo"` kept (`lost = false`) |
| The real-route control (ordinary repository) | 1 | **HTTP 200**, 1 fix, 1 branch, 1 pull request, audit trail |

**The writer-matrix read-group discrepancy is resolved, not a finding.** The brief's table (the twenty-first reviewer's snapshot) records read 8 refused / 7 written. On the reviewed tree I measure 11 / 4. The three-net move is exactly the intended closure: the four `.innerHTML` container-markup reads moved written → refused (22-H1) and the attributes-observer case moved refused → written (22-L1). 8 + 4 − 1 = 11 refused, 7 − 4 + 1 = 4 written. No other group moved.

---

## 7. The gate-suite evidence

Run on the reviewed tree (`55079ae`) **after every temporary harness had been deleted**, with no dev server running during the build (no listener on :3000 before the build).

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS** — exit 0 — **54 files, 1526 / 1526 tests** |
| Coverage | — | **PASS** — statements 73.52 %, branches 65.59 %, functions 76.81 %, lines 76.60 % against the 55 / 50 / 58 / 57 gate |
| Production build | `npm run build` | **PASS** — exit 0 — compiled successfully, **116 / 116** static pages |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed**, 0 failed, 0 skipped (6.7 m) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (17 moderate advisories, all in the development tooling chain) |

Two notes against the brief's recorded numbers, neither of which moves a gate: the moderate-advisory count is **17** on this run (the brief records 15); the gate is `--audit-level=high`, which passes at 0 high / 0 critical. The vitest test count (1526) and the coverage figures match the brief exactly.

The gate suite is green; it does not cover the three reproductions above, because the shipped regressions pin the spellings the CTO measured and not the neighbouring ones.

---

## 8. The required closure criteria

The tree is releasable only when all of the following hold.

1. **SR23-H1 — an object-literal arrow method that writes through its parameter must be read as the function it is.** `const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))` must be **refused with 0 fixes and 0 writes**, exactly like the method shorthand of the same body; the verdict must not depend on the arrow body's layout (the block-body spelling with a trailing `;` is refused today); the free-name and named-other twins must stay **written**; and the shipped regressions must cover the arrow write-through-parameter spelling explicitly, not only the return-value arrow of `probe-23ai`.
2. **SR23-H2 — a `catch` parameter must be a holder the analyser follows, or fail closed.** `try { throw document.querySelector('img') } catch(e){ e.removeAttribute('alt') }` must be **refused with 0 fixes and 0 writes**; a `catch` parameter that receives an error object (the conventional shape) must not over-refuse an ordinary repository; the benign class-write control must stay **written**.
3. **SR23-H3 — a bound method called at once must be resolved whatever the receiver's spelling.** `document.querySelector('img').removeAttribute.bind(document.querySelector('img'))('alt')` must be **refused with 0 fixes and 0 writes**, agreeing with the name-held spelling `const el=…; el.removeAttribute.bind(el)('alt')` (refused today) and with the shipped pin `21-W3a`; the benign control (a bound method writing another attribute) must stay **written**.
4. **Permanent regressions must cover every reproduction of this review** — the arrow write-through-parameter spelling (with its layout variants and its free-name / named-other twins), the `catch` binding (with its benign control), and the inline bound receiver (with its name-held control) — each pinned in both directions, and the closure recorded under the volume chain (`docs/VOLUMES.md`) and in `.ai/RISKS.md`.
5. **A fresh independent review must return READY** (Critical 0, High 0).

---

## 9. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-23.md`. Every temporary harness (the hunt battery, the investigation battery, the two route harnesses and the Chromium measurement) was deleted before the gate suite ran; `git status --short` shows **only** `.ai/SECURITY-REVIEW-23.md`.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with an HTTP listener bound to `127.0.0.1`. No production, public, third-party or live GitHub target was contacted; no pull request was opened; no secret was read or printed.
- **No Strix was used and no Strix result is claimed.**
- **SR23-H1 and SR23-H3 are pre-existing**, not regressions of the twenty-third cycle: `literalMethods` has never matched an arrow member, and the `bind` branch has never placed an inline call-expression receiver. They are reported because the brief asks for what the probes and the previous reviewers did **not** find, and because SR23-H1 contradicts a closure criterion the cycle itself states (Construction K: the arrow spelling must agree with the shorthand) and SR23-H3 contradicts a claim the cycle marks closed (21-W4). **SR23-H2's** analyzer gap (a `catch` parameter is never a holder) is also pre-existing; its harmful reproduction, however, requires an unusual script, and the report says so plainly so the CTO can re-rate it.
- **The accepted-risk rows 86–117 were re-read and are not re-reported as findings.** None of the three findings is an accepted row: SR23-H1 is not row 106 (that family is refused; this one is written) nor row 115 (the body is a valid arrow); SR23-H2 is outside row 99's premise (a `catch` parameter is bound by the language); SR23-H3 is a neighbouring spelling of a claim the cycle marks closed (21-W4), not an accepted boundary.
- **The observer family is not reported as a finding.** The 22-L1 narrowing is confirmed by the writer matrix (`R-mutation-observer` refused → written) and the route oracle; the residual (row 97) is unchanged.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The hunt concentrated on the holder family (Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices, not re-hunted from scratch. The exact internal step that loses SR23-H3's inline receiver is not traced to a single line; the behaviour is measured, the divergence from the name-held spelling is the defect, and a follow-up trace is required to pin the line.
- This tree is **not releasable** until every High reproduction is blocked in the unsafe direction, permanent regressions cover all three root causes, and a fresh independent review returns READY.

# NOT READY — Critical 0, High 3, Medium 0, Low 0