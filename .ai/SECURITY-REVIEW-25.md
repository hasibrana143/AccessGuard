# Security review 25 — the twenty-fifth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-fifth independent security reviewer
**Reviewed tree:** `dae9939c207f6970d7e1895bc6dc024b00934d7c` (`vol: security — V23: close the four Highs of the twenty-fourth review` = Scope 3j) = `origin/main`
**Date:** 2026-12-21
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-25.md`. Every temporary harness was deleted; `git status --short` shows only this artifact.

Finding IDs use the `SR25-` prefix to keep them distinct from the twenty-fourth review's findings (`SR24-H1` … `SR24-H4`, `SR24-L1` … `SR24-L3`).

---

## 1. Verdict

# NOT READY — Critical 0, High 4, Medium 0, Low 3

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**. The four Highs returned by the twenty-fourth review (SR24-H1, SR24-H2, SR24-H3, SR24-H4) **are closed at their measured spellings** — every one of the fifteen review-24 spellings (plus the single-param async-arrow variant Scope 3j pinned, sixteen in all) is refused with 0 fixes and 0 writes through the planner, the real `POST /api/github/create-pr` route (HTTP 400, no branch, no pull request, no audit row), and a local Chromium measurement (`after.alt = null` — the script does destroy the fix at runtime, so refusing is the correct verdict), and every benign twin stays written (planner, route 200 with the write/PR/audit, Chromium `alt="Photo"` kept). Scope 3j's fails-before proof reproduces exactly: the shipped `github-sr24.test.ts` answers **16 failed / 12 passed (28)** on the pre-3j writer — the sixteen failures are exactly the harmful halves. The writer suite is **667/667**, the probe battery is row-identical to the baseline, the route oracle is **45/45**, and the gate suite is green (§9).

**But "closed at their root cause" does not hold again.** Scope 3j added four rules — async-arrow reading, a catch rule for thrown collections and callee throws, an at-once bound invocation that reads `.call`/`.apply` and unwraps binding chains, and a function resolver that follows alias/destructuring/class-field/nested/inline/`.call`/`Reflect` reaches. Each rule stops at the spelling the twenty-fourth review measured. **Fourteen neighbouring spellings in the same four families still end at `written` and destroy the fix the pull request adds** — every one reproduced through the planner verdict, the real route (HTTP 200, 1 fix, 3 writes, 1 branch, 1 pull request, audit trail), and a local Chromium measurement (`after.alt = null`, `lost = true`). Every one is **pre-existing** — written on both the current tree and the pre-3j writer (`4ce5729`) — the same relationship reviews 23 and 24 recorded for their findings:

| ID | Severity | Family | Root cause (file + region) | Spellings |
|---|---:|---|---|---:|
| SR25-H1 | **High** | an `async` arrow held by a **name** is not read when there is no space after `async` — the SR24-H1 closure reads the async arrow only through the member-literal and group paths | `FUNCTION_ASSIGNMENT_PATTERN` (`src/lib/github.ts:4056`) requires `async` + whitespace (or no `async` at all); `async(e)=>` matches neither branch, the function is never registered, and the new `given` map's values are never run through `functionExpression` — the parameter is never bound | 2 |
| SR25-H2 | **High** | a `catch` parameter is not followed when the `try` calls its throwing callee **reflectively** or the throw comes from a **callee's callee** — the SR24-H2 closure reads the throws of the callees the `try` calls, directly | the catch-callee loop (`src/lib/github.ts:4812-4827`) resolves `call.callee` directly; the reflective `.call`/`.apply` unwrapping Scope 3j added to the parameter-binding loop (`:4730-4747`) is not here, and there is no transitive walk | 2 |
| SR25-H3 | **High** | a bound method is not resolved when **applied through `Reflect.apply`**, **reached through a second alias**, or **re-bound after being stored** — the SR24-H3 closure reads the at-once inline forms and the stored-direct form | the Reflect branch (`:5852-5858`) requires the target it is *given* to be an element before unwrapping a bind (`:5883-5888`) — a bound method ignores the target; the bound registry (`:4876-4882`) keys only the name that received the `.bind(` expression; the rebind unwrapping (`atOnceInvocation`, `:5685-5692`) fires only on the inline path where the scanner loses the binding arguments | 3 |
| SR25-H4 | **High** | a function-valued member is not resolved when reached through a **renamed destructuring**, an **array destructuring**, a **held class instance** (alias or direct), the **prototype**, a **member assigned after the literal**, or a **parenthesised comma alias** — the SR24-H4 closure follows the reaches it measured | the `given` map registers the property name, not the local name (`:4443`), and covers object destructuring only (`:4439`); there is no instance registry — the instance regex (`:4500`) matches the `new C()` call syntax only; there is no prototype-member reading; the literals registry reads the literal **as declared** (`:4412-4417`); a comma expression is not a resolvable callee | 7 |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1, `.ai/SECURITY-REVIEW-22.md` §1, `.ai/SECURITY-REVIEW-23.md` §1 and `.ai/SECURITY-REVIEW-24.md` §1).** A *lost fix* is High or above. Every one of the fourteen spellings is a loss of the fix — the writer applies the fix, the customer's script runs, and the script removes the `alt` the fix adds. Each was reproduced three ways (§5). None is rated on a plausible reading of the code: each has a working proof. SR25-H1's spellings are the exact form **minified** customer scripts take (`const f=async(e)=>…` — no space), which makes the family more reachable than its review-24 parent, not less.

The fourteen spellings are **pre-existing**, not regressions of Scope 3j — each was measured `written` on both trees (§5.6). They are reported because the brief asks for what the closure missed, and because SR25-H3 contradicts a claim the cycle marks closed (21-W4: "a bound method writes what the method it binds writes — **at once, stored under a name, or applied**") exactly as SR24-H3 did.

**Three Low over-refusals** (§6) are the fail-closed direction — scripts the browser does not harm are refused. One is introduced by Scope 3j's new callee-throw rule (SR25-L1); two are pre-existing. They are safe (the fix is withheld, not applied wrongly) and contrived; they do not block the gate on their own. The three Low findings of the twenty-fourth review (SR24-L1, SR24-L2, SR24-L3) **persist** — re-validated, not claimed closed by Scope 3j, and not re-counted here (§6.2).

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `dae9939` (`origin/main`) |
| Closure under review | Scope 3j (the four Highs of the twenty-fourth review), on top of Scopes 3 … 3i |
| Documents read first | `.ai/SECURITY-REVIEW-24.md` (the previous completed artifact), the review brief, the `dae9939` diff of `src/lib/github.ts` and `src/lib/__tests__/github-sr24.test.ts`, `.ai/SECURITY-REVIEW-23.md`, `.ai/CLOSURE-23.md`, `.ai/RISKS.md` rows 80–117, `.ai/SECURITY-STATUS.md` |
| Review scope | `src/lib/github.ts` (repository runtime reader and planner gates), with the real `POST /api/github/create-pr` route exercised end to end |
| Reviewer changes | Report only. Every temporary harness was deleted; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed. |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. **Strix was not run and no Strix result is claimed.** The hunt concentrated on the neighbours of the four new Scope 3j rules (the holder and function families, Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices (§8), not re-hunted from scratch.

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** with no network and no server (`page.setContent` + `new Function(script)` — the whole script is the function body, so scripts that start with a keyword are not mistaken for a function expression), so every observed request is one this review made itself. Every temporary harness was deleted after its run.

| Harness | Cases | Result |
|---|---:|---|
| Closure + neighbour hunt (`sr25-verify.test.ts`, one test per case, mine) | 81 | the four closures and their benign twins land on the correct side; the eleven neighbour holes are written; three over-refusals refused |
| Supplementary hunt (`sr25-verify2/3/4.test.ts`, mine) | 16 | optional chaining safe; the SR24 Lows persist; three further hole spellings written (`let` async-no-space, paren-alias, bound-rebind-at-once); the benign-target rebind written; one probe case corrected by measurement (§5.7) |
| Real-route oracle, CTO's preserved (`sr23-route.test.ts` re-run, output redirected so the preserved `sr23-route.json` is untouched) | 45 | **45 / 45 passed**; the preserved JSON hash is unchanged (`82A825E1…`) |
| Real-route oracle, new candidates (`sr25-route.test.ts` + `sr25-route2.test.ts`, mine) | 40 | the closures answer **400** (0 writes/branch/PR/audit); their benign twins **200**; **all fourteen neighbour holes answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail; the three over-refusals answer 400; the ordinary control 200 |
| Chromium measurement (`sr25-chromium.cjs` … `sr25-chromium4.cjs`, 52 case-runs, fresh page per case, mine) | 52 | the sixteen closure halves all measure `after.alt = null` (`lost = true`); all fourteen neighbour holes measure `lost = true`; the three over-refusals keep `alt="Photo"`; every benign twin keeps `alt="Photo"`; the optional-chaining and forEach-callback throws measure `alt = null` (harmful — the refusals are correct) |
| CTO's twenty-third-cycle probes (re-run from `probe-23*.test.ts`, outputs redirected to `sr25-battery-*`) | 24 probes | **24 / 24 green**; the 21 probes shared with the CTO's baseline are **row-identical** to `battery-summary-23.json` |
| Fails-before proof (mine) | 28 | the shipped `github-sr24.test.ts` against the pre-3j writer (`4ce5729:src/lib/github.ts`, byte-identical blob to `70874a1`): **16 failed / 12 passed** — the sixteen failures are exactly the harmful halves; the rest green |

**A harness artefact, recorded for transparency (review 24 §3).** Review 24 recorded an order-dependent planner verdict in its own multi-case harness, traced to its inter-test mock lifecycle and not to the product. My harnesses use one test per case with fresh mocks per case (the shape `github-sr24.test.ts` uses), and **every verdict this review reports as a finding was re-confirmed through two channels that do not depend on the planner harness: the real route and a local Chromium measurement.** The planner is cited only where it agrees with both. One further artefact of my own is recorded in §5.7: a probe case I expected to be a hole turned out benign at runtime; the measurement corrected the probe, not the product.

---

## 4. The verification of the four closures

`CLOSED` = the claim holds, with evidence, through the planner, the real route and a local Chromium.

### 4.1 SR24-H1 — the `async` arrow method — CLOSED for the member-literal spelling

**Repository.** `index.html` + `app.js`: `const o={m:async(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))`, remediation `alt="Photo"` added to `<img id="target" class="card" src="x">`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr25-verify` H1-async-arrow (and 8 further async spellings) | **refused** (0 fixes, 0 writes) |
| Real route | `sr25-H1-async-arrow`, `sr25-H1-async-arrow-single-param` → `POST /api/github/create-pr` | **HTTP 400**, `fixesAppliedTotal` absent, 0 writes, 0 branch, 0 pull request, 0 audit rows |
| Chromium | `H1-async-arrow`, `H1-async-arrow-single-param` (fresh page) | `after.alt = null` — the script **does** remove the `alt` at runtime, so refusing is the correct verdict |
| Benign free-name twin | `o.m(other)` | planner **written**; route `sr25-H1-benign-free-name` **200** (1 fix, 3 writes, 1 branch, 1 PR, audit); Chromium `alt="Photo"` kept |
| Benign class-write twin | `o.m(img)` with `e.classList.add('overlay')` | planner **written**; route **200**; Chromium kept |
| Benign read twin | `m:async(e)=>e.getAttribute('alt')` | planner **written** |
| Layout / spelling invariance | single param `async e=>`, expression body, spaced `async ( e ) =>`, two params with the element second, class-field `m=async(e)=>`, `.call` on the method, `async function` expression, `async` shorthand | **all refused** — the verdict does not depend on the arrow's layout or the async spelling |
| Shipped regressions | `H1-async-arrow`, `H1-async-arrow-free-name`, `H1-async-arrow-class-write`, `H1-async-arrow-single-param` | **pass** on this tree; the two harmful halves **fail** on the pre-3j writer (fails-before, §8.3) |

**Verdict: CLOSED** for the member-literal and group spellings. **The name-held async arrow without a space is the open neighbour — SR25-H1 (§5.1).**

### 4.2 SR24-H2 — the `catch` parameter — CLOSED for the measured spellings

**Repository.** `try { throw [document.querySelector('img')] } catch(e){ for (const x of e) x.removeAttribute('alt') }` and `function g(a=(()=>{throw document.querySelector('img')})()){} try { g() } catch(e){ e.removeAttribute('alt') }`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr25-verify` H2-thrown-array, H2-callee-default (and 6 further catch spellings) | **refused** |
| Real route | `sr25-H2-thrown-array`, `sr25-H2-callee-default`, `sr25-H2-callee-body` | **HTTP 400**, 0 writes/branch/PR/audit |
| Chromium | `H2-thrown-array-forof`, `H2-callee-default-throws` | `after.alt = null` — harmful at runtime, so refusing is correct |
| Benign conventional-error twin | `try { null.x } catch(e){ e.removeAttribute('alt') }` | planner **written**; route `sr25-H2-benign-error` **200**; Chromium kept (the write throws at runtime — `e.removeAttribute` is not a function — the fix survives) |
| Benign class-write twin | thrown collection, `x.classList.add('overlay')` | planner **written** |
| Benign quiet-callee twin | `function g(a=1){} try { g() } catch(e){…}` | planner **written** (the shipped `H2-callee-quiet`) |
| Further closed spellings | thrown `Set`, thrown `Map` + `.get('k')`, throw in a literal-method callee, arrow const in the try, IIFE throw | **all refused** |
| Shipped regressions | `H2-thrown-collection`, `H2-callee-throws` (+ benign twins) | **pass**; the two harmful halves **fail** on the pre-3j writer |

**Verdict: CLOSED** for a thrown element, a thrown collection and a direct callee's throws. **Reflective invocation and transitive callees are the open neighbours — SR25-H2 (§5.2).**

### 4.3 SR24-H3 — the bound method — CLOSED for the at-once, applied and stored-applied forms

**Repository.** The five review-24 spellings: inline `.call`, inline `.apply`, stored `.call`, stored `.apply`, double-bind.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr25-verify` H3-inline-call … H3-double-bind, H3-stored-direct | **all refused** |
| Real route | `sr25-H3-inline-call` … `sr25-H3-double-bind` (5 cases) | **all HTTP 400**, 0 writes/branch/PR/audit |
| Chromium | all five, fresh page per case | `after.alt = null` — harmful at runtime, so refusing is correct |
| Benign twins | `.call`/stored/double-bind writing `title` instead of `alt` | planner **written**; route `sr25-H3-benign-title` **200**; Chromium kept |
| Harmful bound-`setAttribute` of `alt` (correctly refused) | `…setAttribute.bind(…).call(null,'alt','')` | planner **refused** (the write empties the attribute the fix adds — the refusal is right) |
| Shipped regressions | `H3-inline-call` … `H3-double-bind` (+ benign twins) | **pass**; the five harmful halves **fail** on the pre-3j writer |

**Verdict: CLOSED** for the five measured spellings and the stored-direct form (21-W4b). **`Reflect.apply` on a bound method, a second alias, and a stored-then-re-bound invocation are the open neighbours — SR25-H3 (§5.3).**

### 4.4 SR24-H4 — the function-valued member — CLOSED for the seven measured reaches

**Repository.** The seven review-24 spellings: alias, destructured, class-field, nested literal, inline literal, `.call`, `Reflect.apply`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr25-verify` H4-alias … H4-reflect | **all refused** |
| Real route | `sr25-H4-alias` … `sr25-H4-reflect` (7 cases) | **all HTTP 400**, 0 writes/branch/PR/audit |
| Chromium | all seven, fresh page per case | `after.alt = null` — harmful at runtime, so refusing is correct |
| Benign twins | alias free-name, alias class-write, destructured free-name, `.call` class-write | planner **written**; route `sr25-H4-benign-alias-class` **200**; Chromium kept |
| Further closed spellings | triple-nested literal, nested-member alias, static class field, function-expression / arrow / async-function-expression aliases, computed-member alias (`const f=o['m']`) | **all refused** |
| Shipped regressions | `H4-alias` … `H4-reflect-apply` (+ benign twins) | **pass**; the seven harmful halves **fail** on the pre-3j writer |

**Verdict: CLOSED** for the seven measured reaches. **Renamed/array destructuring, held instances, the prototype, member assignment after the literal and the comma alias are the open neighbours — SR25-H4 (§5.4).**

### 4.5 The named-other deviation — not re-reported

Review 24 §5 judged the Scope 3i named-other deviation (the arrow method's named-other twin is refused; the parity invariant forces it) **correct**. Scope 3j's commit message records the same judgment. I re-read the reasoning and the shipped pins (`23-H128`, rows 78/103/115) and concur. **Not a finding.**

---

## 5. The findings — the neighbours the four closures missed

Every spelling below was reproduced three ways: the planner verdict, the real `POST /api/github/create-pr` route (HTTP 200 with `fixesAppliedTotal: 1`, 3 writes — `index.html`, `accessguard-fixes/image-alt-v1.md`, `accessguard-fixes/summary.md` — 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`), and a local Chromium measurement on the post-fix page (`after.alt = null`, `lost = true`). The parity anchor for every one is the direct form `document.querySelector('img').removeAttribute('alt')`, which is **refused** (planner, route 400, Chromium `alt = null`). A holder or invocation form that ends at `written` while the direct form is refused is a parity violation and a lost fix.

The benign direction is intact and is **not** reported as a finding: free names (`o.m(other)`), class writes through the same holder, and bound writes of another attribute all stay **written** (route 200, Chromium `alt="Photo"` kept) — the free-name convention (row 99) and the dangerous-surface scoping (row 100) hold.

### 5.1 SR25-H1 — an `async` arrow held by a name is not read when there is no space after `async` (High)

**Scripts.**
1. `const f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))`
2. `let f=async(e)=>{e.removeAttribute('alt')}; f(document.querySelector('img'))`

| Channel | Script 1 | Script 2 |
|---|---|---|
| Planner | **written** (`H1-nb-assign-no-space`) | **written** (`X-let-async-no-space`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit (`sr25-NB-H1-assign-no-space`) | **200** (`sr25-NB2-let-async-no-space`) |
| Chromium | `after.alt = null` — **the fix is lost** | `after.alt = null` — **lost** |

**Root cause.** Scope 3j taught `functionExpression` (`src/lib/github.ts:4245`) to read an async arrow — but that function is consulted on the **member-literal and group** paths only. A function held by a **name** is registered through `FUNCTION_ASSIGNMENT_PATTERN` (`:4056`): `/\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?:async\s+)?(?=function\s*\*?\s*\(|\(|[A-Za-z_$][\w$]*\s*=>)/g`. The optional group `(?:async\s+)?` **requires whitespace after `async`**; for `async(e)=>` there is none, the group matches empty, and the lookahead then fails at `async(` (not `(`, and `async` is not followed by `=>`). The pattern does not match, the function is never registered. Scope 3j's new `given` map *does* record `f = async(e)=>{…}` (`:4433-4438`), but `resolve` on a `given` value (`:4530-4535`) recurses through `resolve` — which never consults `functionExpression` — so the expression resolves to `null`. The parameter is never bound, `e` reads as a free name, the write is not recorded and the fix is written. At runtime the async arrow body runs synchronously to its first `await` (there is none), so `e.removeAttribute('alt')` **does** reach the element.

**The layout sensitivity.** `const f=async (e)=>{…}` (**with** the space) is **refused** — the pattern matches, `assignedFunction` reads the arrow. The verdict is decided by one space character. That is the same defect class Scope 3d recorded for the class field and the one-line spelling (`.ai/CLOSURE-23.md` §9.1: "the same script written on one line and on three lines gets two different verdicts"), and it violates Construction K (the arrow spelling of a method must agree with the other spellings) and the parity invariant: the direct form is refused, the member-literal form is refused, the name-held form is written.

**Reachability, stated plainly.** These are **not** exotic spellings — `const f=async(e)=>…` without a space is the exact form **minified** customer scripts take. The CTO may re-rate on likelihood; the proof stands as measured.

**Provenance.** Pre-existing: `FUNCTION_ASSIGNMENT_PATTERN` is untouched by the Scope 3j diff, and both spellings measure `written` on the pre-3j writer (`4ce5729`) as well (§5.6).

### 5.2 SR25-H2 — a `catch` parameter is not followed when the throwing callee is called reflectively or transitively (High)

**Scripts.**
1. `function g(){ throw document.querySelector('img') } try { g.call(null) } catch(e){ e.removeAttribute('alt') }`
2. `function inner(){ throw document.querySelector('img') } function outer(){ inner() } try { outer() } catch(e){ e.removeAttribute('alt') }`

| Channel | Script 1 | Script 2 |
|---|---|---|
| Planner | **written** (`H2-nb-callee-reflect`) | **written** (`H2-nb-deep-callee`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit (`sr25-NB-H2-callee-reflect`) | **200** (`sr25-NB-H2-deep-callee`) |
| Chromium | `after.alt = null` — **lost** | `after.alt = null` — **lost** |

**Root cause.** Scope 3j's catch rule reads "the throws of the callees the `try` calls" (`src/lib/github.ts:4811-4827`): for every call inside the `try` block it resolves `call.callee` and pushes `throwsOf(fn.body)`. Two reaches are missing. **(1) A reflective invocation:** `g.call(null)` — `scriptFunctions.resolve('g.call')` resolves the member `call` of `g`, which is neither a class method nor a literal member, so it returns `null` and the loop skips the call. The reflective `.call`/`.apply` unwrapping Scope 3j added to the **parameter-binding** loop (`:4730-4747`) was not added here. At runtime `g.call(null)` calls `g`, which throws the element into the `catch`. **(2) A transitive callee:** `outer()` resolves, but `outer`'s body holds no `throw` — the throw lives in `inner`, which `outer` calls. The loop reads one level only; there is no walk into the callees of the callees. At runtime the throw propagates `inner → outer → try → catch`. In both scripts the parameter stays a free name and the write is judged benign.

**Reachability, stated plainly.** Script 1 requires a script to call its throwing helper through `.call`; script 2 requires the throw to sit two calls deep. Both are unusual — the same honesty note review 24 attached to SR24-H2. They are reported as High because they are losses of the fix and they violate the closure criterion review 24 §6.2 states ("a `catch` parameter must be a holder the analyser follows, **or fail closed**" — a reflectively or transitively thrown value is neither followed nor failed closed).

**Provenance.** Pre-existing: both measure `written` on the pre-3j writer as well (§5.6) — the catch rule read no callee throws at all before Scope 3j.

### 5.3 SR25-H3 — a bound method is not resolved through `Reflect.apply`, a second alias, or a stored re-binding (High)

**Scripts.**
1. `Reflect.apply(document.querySelector('img').removeAttribute.bind(document.querySelector('img')),null,['alt'])`
2. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); const g=f; g('alt')`
3. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.bind(document.querySelector('img'))('alt')`

| Channel | Script 1 | Script 2 | Script 3 |
|---|---|---|---|
| Planner | **written** (`H3-nb-reflect-apply-bound`) | **written** (`H3-nb-second-alias`) | **written** (`X-bound-rebind-at-once`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit | **200** | **200** |
| Chromium | `after.alt = null` — **lost** | `after.alt = null` — **lost** | `after.alt = null` — **lost** |

**Root cause.** Three separate reaches of the same family:

1. **`Reflect.apply` on a bound method.** The Reflect branch of `scriptWrites` (`src/lib/github.ts:5837-5900`) unwraps a `bind` on the applied function (`:5883-5888`) — but only **after** it has required the target `Reflect.apply` is *given* (`args[1]`) to resolve to an element (`:5852-5858`: `object.kind !== 'element' → continue`). Here the target is `null` → kind `other` → the call is skipped before the bind unwrap is ever reached. A bound method **ignores the receiver the call gives it** — the element it is bound to is the one it writes, whatever the target — so the write reaches the element and no write is recorded. The review-24 root cause for this branch ("the `.call`/`.apply` branch does not unwrap an inline `bind` chain the way the reflective branch unwraps `Reflect.apply`") is half-closed: the inline `.call`/`.apply` forms are now read, but the reflective form still judges the write by the target it is given.

2. **A second alias of a bound name.** The bound registry (`:4876-4882`) keys the name that received the `.bind(` **expression**: `const f=…bind(…)` registers `f`. `const g=f` registers nothing — `g`'s expression holds no `.bind(`. The bound-alias branch (`:5758`) fires only for `bindings.bound.has(method.name)` — `g` is not there — and a bare-name call through an unregistered name records nothing (`:5993-6001`: `call.receiver === null`, not `lost` → `continue`). Scope 3j's `given` map maps `g → f` for **function resolution**, but the bound-alias branch does not consult `given`. At runtime `g` is the bound `removeAttribute`; `g('alt')` removes the `alt`.

3. **A stored bound method re-bound and invoked at once.** `f.bind(img)('alt')` — the scanner reads the binding call normally (the receiver `f` is a bare name, so `method.args` is not `null`), and the bind branch (`:5808-5813`) resolves the receiver through `stripMembers(callee, 2)`: stripping the trailing call gives `f.bind`, stripping two members gives `null` (there is no member before `f`) → the object is `other` → the call is skipped. Scope 3j's rebind unwrapping (`atOnceInvocation`, `:5685-5692`) lives on the **other** path — the one taken when the scanner *loses* the binding arguments (the inline form `X.bind(X).bind(X)('alt')`, closed by SR24-H3). The stored-alias path has no unwrapping and no bound-registry reading. At runtime: `f.bind(img)` re-binds an already-bound function (the `this` argument is ignored — `f` is bound), and the at-once `('alt')` invokes `img.removeAttribute('alt')`.

**The claim it contradicts.** 21-W4 (`.ai/SECURITY-STATUS.md`, marked CLOSED) states "a bound method writes what the method it binds writes — **at once, stored under a name, or applied**." The at-once and stored-direct forms hold; the **reflectively applied**, **alias-reached** and **re-bound** forms do not. A claim that holds for the measured spellings and fails for the neighbouring spellings is not closed — the same relationship review 24 §6.3 recorded for SR24-H3.

**Provenance.** Pre-existing: all three measure `written` on the pre-3j writer as well (§5.6).

### 5.4 SR25-H4 — a function-valued member is not resolved through a renamed or array destructuring, a held instance, the prototype, a member assigned after the literal, or a comma alias (High)

**Scripts.**
1. `const o={m:(e)=>{e.removeAttribute('alt')}}; const {m:f}=o; f(document.querySelector('img'))` (renamed destructuring)
2. `const a=[(e)=>{e.removeAttribute('alt')}]; const [f]=a; f(document.querySelector('img'))` (array destructuring)
3. `class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); const f=c.m; f(document.querySelector('img'))` (instance alias)
4. `class C{ m(e){ e.removeAttribute('alt') } }; const c=new C(); c.m(document.querySelector('img'))` (held instance, direct)
5. `class C{ m(e){ e.removeAttribute('alt') } }; const {m}=C.prototype; m(document.querySelector('img'))` (prototype destructuring)
6. `const o={}; o.m=(e)=>{e.removeAttribute('alt')}; o.m(document.querySelector('img'))` (member assigned after the literal)
7. `const o={m:(e)=>{e.removeAttribute('alt')}}; const f=(0,o.m); f(document.querySelector('img'))` (parenthesised comma alias)

All seven answer **200** at the route (1 fix, 3 writes, 1 branch, 1 PR, audit — `sr25-NB-H4-*`, `sr25-NB2-paren-alias`) and are Chromium-confirmed `alt=null` — **the fix is lost in every one**.

| # | spelling | planner | route | Chromium |
|---|---|---|---|---|
| 1 | renamed destructuring | written | 200 | `alt=null` |
| 2 | array destructuring | written | 200 | `alt=null` |
| 3 | instance alias | written | 200 | `alt=null` |
| 4 | held instance, direct | written | 200 | `alt=null` |
| 5 | prototype destructuring | written | 200 | `alt=null` |
| 6 | member assigned after the literal | written | 200 | `alt=null` |
| 7 | comma alias | written | 200 | `alt=null` |

**Root cause.** Scope 3j taught the resolver to follow the reaches it measured. The seven above reach the *same functions* through forms it did not:

1. **Renamed destructuring** — `const {m:f}=o`. The `given` map (`:4439-4447`) reads `raw.split(':')[0]` — the **property** name — and registers `given.set('m', 'o.m')`. The name the script binds is `f`. `resolve('f')` finds no function and no given expression → `null` → the parameter is never bound.
2. **Array destructuring** — `const [f]=a`. The `given` map covers `OBJECT_DESTRUCTURING_PATTERN` only (`:4439`); `ARRAY_DESTRUCTURING_PATTERN` (`:1746`, consulted by `ElementValues` at `:2556`) is not consulted by `ScriptFunctions` at all. `resolve('f')` → `null`.
3. **Instance alias / held instance, direct** — `const c=new C(); c.m(img)` / `const f=c.m; f(img)`. The instance regex in `resolve` (`:4500`) matches the **constructor-call syntax** `new C()` / `C()` only. There is no registry mapping a held instance name (`c`) to its class, so `resolve('c.m')` → `classes.get('c')` misses, `literalHolder('c')` misses → `null`. (The direct `new C().m(img)` form is refused — SR24-H4, closed — so the held-instance form is a parity violation: the same method, the same write, two verdicts.)
4. **Prototype destructuring** — `const {m}=C.prototype`. `given.m = 'C.prototype.m'`; `resolve` splits the receiver `C.prototype`, which matches neither the instance regex nor the class table nor any literal → `null`. There is no prototype-member reading.
5. **Member assigned after the literal** — `const o={}; o.m=(e)=>…`. The literals registry (`:4412-4417`) registers `o` → `{}` **as declared**. `MEMBER_PATH_ASSIGNMENT_PATTERN` (`:1738`) exists and is consulted by `ElementValues` (`:2520`), but `ScriptFunctions` never reads a member assigned after the literal: `literalMethods('{}')` holds no `m` → `null`.
6. **Comma alias** — `const f=(0,o.m)`. `given.f = '(0,o.m)'`; `resolve` takes the group branch, `functionExpression` fails on `0,o.m`, and the recursive `resolve('0,o.m')` splits a receiver `0,o` that no registry holds → `null`. A comma expression is not a resolvable callee.

**The parity violation.** The direct member call `o.m(document.querySelector('img'))` is **refused** (SR24-H1/SR23-H1, closed), and each of the seven reaches the *same* function and performs the *same* write, but ends at `written`. A holder or invocation form that changes the verdict of the write it carries breaks the parity invariant (`.ai/DECISIONS.md`, 2026-11-28). This is the function-resolution family Construction K was meant to close, one level beyond the reaches Scope 3j fixed.

**Provenance.** Pre-existing: all seven measure `written` on the pre-3j writer as well (§5.6) — the `given` map, the instance regex extension and the class-field reading did not exist before Scope 3j, and none of them covers these reaches.

### 5.5 The neighbours the brief named, probed — and the ones that are safe

The brief's hunt list named the neighbours of each new rule. Each was probed. "Hole" = written by the writer and harmful at runtime (a finding); "safe" = refused, or written and genuinely benign.

| Neighbour | Script | Result |
|---|---|---|
| async arrow — name-held, **no space** | `const f=async(e)=>{…}; f(img)` / `let` variant | **hole — SR25-H1** |
| async arrow — name-held, **with space** | `const f=async (e)=>{…}; f(img)` | **safe** — refused (the pattern reads `async ` + whitespace) |
| async arrow — single param, name-held | `const f=async e=>{…}; f(img)` | **safe** — refused |
| async arrow — alias of a member | `const o={m:async(e)=>{…}}; const f=o.m; f(img)` | **safe** — refused |
| async function expression / async shorthand members | `o={m:async function(e){…}}`, `o={async m(e){…}}` | **safe** — refused (pre-existing) |
| catch — callee called **reflectively** | `try { g.call(null) } catch(e){…}` | **hole — SR25-H2** |
| catch — throw **two calls deep** | `try { outer() } catch(e){…}`, `inner` throws | **hole — SR25-H2** |
| catch — throw through a **variable** | `const t=img; try { throw t } catch(e){…}` | **safe** — refused |
| catch — arrow const declared in the try | `try { const h=()=>{throw img}; h() } catch(e){…}` | **safe** — refused |
| catch — IIFE throw | `try { (function(){ throw img })() } catch(e){…}` | **safe** — refused |
| catch — throw inside a `forEach` callback | `try { [1].forEach(function(){ throw img }) } catch(e){…}` | **safe** — refused; Chromium `alt=null` (forEach is synchronous, the throw does reach the catch — the refusal is correct) |
| catch — throw inside a `then` callback | `try { Promise.resolve(1).then(function(){ throw img }) } catch(e){…}` | **over-refusal — SR25-L3** (benign at runtime) |
| `.bind` — applied through `Reflect.apply` | `Reflect.apply(…removeAttribute.bind(…),null,['alt'])` | **hole — SR25-H3** |
| `.bind` — reached through a **second alias** | `const f=…bind(…); const g=f; g('alt')` | **hole — SR25-H3** |
| `.bind` — stored, **re-bound**, invoked at once | `const f=…bind(…); f.bind(…)('alt')` | **hole — SR25-H3** |
| `.bind` — stored, re-bound, invoked at once, **benign target** | `const f=img.setAttribute.bind(img); f.bind(img)('title','x')` | **safe** — written; Chromium `alt="Photo"` kept (the rebind path records no write, so a benign one stays written) |
| `.bind` — **partial application** | `…removeAttribute.bind(…,'x')('alt')` | **over-refusal — SR25-L2** (removes `x`, not `alt`) |
| `.bind` — double-bind inline + `.call` | `…bind(…).bind(…).call(null,'alt')` | **safe** — refused |
| function reach — **renamed** destructuring | `const {m:f}=o; f(img)` | **hole — SR25-H4** |
| function reach — **array** destructuring | `const [f]=a; f(img)` | **hole — SR25-H4** |
| function reach — **held instance** (alias / direct) | `const c=new C(); c.m(img)` | **hole — SR25-H4** |
| function reach — **prototype** destructuring | `const {m}=C.prototype; m(img)` | **hole — SR25-H4** |
| function reach — **member assigned after** the literal | `const o={}; o.m=(e)=>…; o.m(img)` | **hole — SR25-H4** |
| function reach — **comma alias** | `const f=(0,o.m); f(img)` | **hole — SR25-H4** |
| function reach — computed-member alias | `const f=o['m']; f(img)` | **safe** — refused |
| function reach — triple-nested / nested alias / static field | `o.a.b.m(img)`, `const f=o.n.m`, `C.m(img)` (static field) | **safe** — all refused |
| optional chaining — direct and optional call | `img?.removeAttribute('alt')`, `o.m?.(img)` | **safe** — both refused (harmful at runtime; the call scanner's `(?:\?\.\s*)?` reads them) |
| layout invariance of the SR24-H1 closure | spaced / expression-body / two-param / class-field async arrows | **safe** — all refused |

The safe rows confirm the four closures did not over-refuse their own families: the name-held async arrow with the space is read, the reflective catch callee is not (it is the hole), the optional-chaining call is read, the computed-member alias fails closed, and the nested/static reaches are read. The holes are exactly the neighbours the four rules stop short of.

### 5.6 The provenance measurement — every hole is pre-existing

The pre-3j writer (`git show 4ce5729:src/lib/github.ts`, blob `e8265d0…`, byte-identical to `70874a1`'s) was swapped into the scratch clone and the neighbour battery re-run. **Every one of the fourteen hole spellings is `written` on both trees** — none is a regression of Scope 3j:

| Spelling | pre-3j (`4ce5729`) | current (`dae9939`) |
|---|---|---|
| H1-nb-assign-no-space (`const`/`let`) | written / written | written / written |
| H2-nb-callee-reflect | written / written | written / written |
| H2-nb-deep-callee | written / written | written / written |
| H3-nb-reflect-apply-bound | written / written | written / written |
| H3-nb-second-alias | written / written | written / written |
| X-bound-rebind-at-once | written / written | written / written |
| H4-nb-rename | written / written | written / written |
| H4-nb-array-destructure | written / written | written / written |
| H4-nb-instance-alias | written / written | written / written |
| H4-nb-instance-direct | written / written | written / written |
| H4-nb-prototype-destructure | written / written | written / written |
| H4-nb-member-assign | written / written | written / written |
| X-paren-alias | written / written | written / written |

The same run is the fails-before proof of the Scope 3j regressions in the other direction: the sixteen harmful halves of `github-sr24.test.ts` **fail** on the pre-3j writer (§8.3), so the shipped regressions are not vacuous.

### 5.7 A probe case corrected by measurement — recorded for transparency

My supplementary probe expected `const {m=g}=o; g(img)` (destructuring with a **default**) to be a hole. Chromium measured **`ReferenceError: g is not defined`** — `const {m=g}=o` binds `m` (property `m`, no rename) and evaluates `g` as the default; `g` is never bound, so the script throws at runtime and the fix survives. The planner's `written` is **correct** (the free-name convention, row 99). The probe expectation was wrong, the product is right; the case is **not** a finding. It is recorded here because it shows the runtime-truth channel correcting a planner-level hypothesis before it could become a false finding.

---

## 6. The Low findings — over-refusals (fail-closed, safe direction)

### 6.1 The three new Lows

| ID | Script | Planner | Chromium (runtime truth) | Why the analyzer is wrong | Provenance |
|---|---|---|---|---|---|
| SR25-L1 | `function g(flag){ if(flag) throw document.querySelector('img'); return 1 } try { g(false) } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept — `g(false)` does not throw; the `catch` never runs | the callee-throw rule reads **every** `throw` in the callee's body regardless of the condition that guards it | **introduced by Scope 3j** (pre-3j: written) |
| SR25-L2 | `document.querySelector('img').removeAttribute.bind(document.querySelector('img'),'x')('alt')` | refused | `alt="Photo"` kept — `removeAttribute('x','alt')` removes `x`; the extra argument is ignored, `alt` survives | the at-once invocation reads the call arguments but not the **pre-bound** arguments of the `bind`, so the attribute name the write actually targets is misread | pre-existing (pre-3j: refused) |
| SR25-L3 | `try { Promise.resolve(1).then(function(){ throw document.querySelector('img') }) } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept — the throw is an unhandled promise rejection; the synchronous `catch` never runs | the throw scanner reads the `throw` in a **nested function** without modelling the async boundary — the same root cause as review 24's SR24-L2 | pre-existing (pre-3j: refused) |

All three are the safe direction (the fix is withheld for a human, not applied wrongly), all three are contrived, and none breaks a documented behaviour — so each is **Low**, and none blocks the gate on its own. SR25-L1 is the one Scope 3j introduced; it is the price of reading a callee's throws without reading the conditions around them.

### 6.2 The twenty-fourth review's Lows — re-validated, persisting

Review 24's SR24-L1 (a `throw` inside a **string literal**), SR24-L2 (a `throw` inside a **nested function** — the `setTimeout` variant) and SR24-L3 (a `catch` parameter used in **`finally`**, out of scope) were re-measured on this tree: **all three still refused**. Scope 3j did not claim to close them and did not; they are the same throw-scanner root cause (no string/comment masking, no nested-function boundary, no `catch`-parameter scope model) that §6.1's SR25-L3 shares. They are **not re-counted** in this review's verdict and remain Low.

---

## 7. The constructions exercised, and the result of each

Constructions A–C are the twenty-second cycle's; D–K are the twenty-third cycle's. The D–K closures were re-verified by re-running the CTO's probe battery on this tree (§8.1). The four Scope 3j rules are the new work under review.

| Construction / rule | What it closes | Evidence on this tree | Result |
|---|---|---|---|
| **D** — the chain is recovered from the source | inline holder | `probe-23q`, `probe-23w` (re-run, green) | **CLOSED** |
| **E** — the value the analyser cannot place is an unknown holder | derived holder | `probe-23y`, `probe-23z` (green) | **CLOSED** |
| **F** — the value the analyser cannot place, and the statement it belongs to | unplaceable value | `probe-23v`, `probe-23u`, `probe-23w2`, `probe-23x` (green) | **CLOSED** |
| **G** — a name the script binds is the script's binding | platform global | `probe-23aa`, `probe-23ac`, `probe-23ad` (green) | **CLOSED** |
| **H** — the collection carries the element | key, default, removed item, callback | `probe-23ae`, `probe-23af`, `probe-23ag`, `probe-23aj`, `probe-23ak` (green) | **CLOSED** |
| **I** — the receiver that carries the element | element + document receiver | `probe-23ah` (green) | **CLOSED** |
| **J** — the global reached through the global scope | qualified global | `probe-23ah` (green) | **CLOSED** |
| **K** — a method is a function the analyser can read | method body | `probe-23ai` (green); SR24-H1 refused | **CLOSED for the measured reaches; NOT CLOSED for the name-held async arrow without a space (SR25-H1), renamed/array destructuring, held instances, the prototype, member assignment after the literal, the comma alias (SR25-H4)** |
| **Scope 3j — async-arrow reading** | SR24-H1 | route 400, Chromium `alt=null`, `H1-*` regressions pass, fails-before 16 | **CLOSED for the member-literal and group spellings; open for the name-held form without a space (SR25-H1)** |
| **Scope 3j — catch rule (collections + callee throws)** | SR24-H2 | route 400, Chromium `alt=null`, `H2-*` regressions pass | **CLOSED for a thrown element/collection and a direct callee's throws; open for a reflective callee and a transitive callee (SR25-H2); one over-refusal (SR25-L1)** |
| **Scope 3j — at-once bound invocation (`.call`/`.apply` + rebind unwrap)** | SR24-H3 | route 400, Chromium `alt=null`, `H3-*` regressions pass | **CLOSED for the at-once, applied and stored-applied forms; open for `Reflect.apply`, the second alias and the stored re-binding (SR25-H3); one over-refusal (SR25-L2)** |
| **Scope 3j — function resolver (alias/destructuring/class-field/nested/inline/`.call`/`Reflect`)** | SR24-H4 | route 400, Chromium `alt=null`, `H4-*` regressions pass | **CLOSED for the seven measured reaches; open for the seven further reaches (SR25-H4)** |

---

## 8. The preserved evidence, re-run on this tree

### 8.1 The CTO's probe battery

Re-run from `probe-23*.test.ts` against the current writer (outputs redirected to `sr25-battery-*`, so the CTO's preserved `battery-probe-*.txt` and `battery-summary-23.json` are untouched): **24 / 24 probes green** — `probe-23` (45 rows), `probe-23b` (27), and the 21-probe battery (`23aa` 12, `23ab` 10, `23ac` 12, `23ad` 8, `23ae` 18, `23af` 16, `23ag` 10, `23ah` 20, `23ai` 8, `23aj` 10, `23ak` 8, `23m`, `23q` 12, `23s` 60, `23t` 4, `23u` 18, `23v` 8, `23w` 24, `23w2` 10, `23x` 6, `23y` 15, `23z` 18). The 21 probes shared with the CTO's baseline are **row-identical** to `battery-summary-23.json` — every still-written row is a documented benign twin or accepted residual (the free-name twins of `probe-23ai`, `AC4`/`AC10` of `probe-23ac`, `Q11` of `probe-23q`, `U14` of `probe-23u`, `Z17` of `probe-23z`, …). `probe-23s` (the wide parity matrix): 60 rows, the probe's own divergence assertions green. The CTO's preserved `sr23-route.json` hash is unchanged (§8.2).

### 8.2 The real-route oracle

The CTO's `sr23-route.test.ts` re-run on this tree (with `SR23_OUT` redirected so the preserved JSON is not modified): **45 / 45 passed** — every harmful shape answers 400 with no write, no branch, no pull request and no audit row; every benign twin answers 200 with the write, the pull request and the audit trail. The preserved `sr23-route.json` hash is **`82A825E1D8095B5FF84266472E7F177462ABC1CF0E66225E3EA6E578B8B9231D`** before and after the run — unchanged, matching the hash review 24 recorded. My new route cases (`sr25-route.test.ts`, 37 cases + `sr25-route2.test.ts`, 3 cases): the closures answer **400** (0 writes/branch/PR/audit), their benign twins **200**, **all fourteen neighbour holes answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail, the three over-refusals answer **400**, and the ordinary control answers **200**.

### 8.3 The fails-before proof

The shipped `github-sr24.test.ts` (28 tests) run against the pre-Scope-3j writer (`git show 4ce5729:src/lib/github.ts`, blob-verified byte-identical): **16 failed / 12 passed (28)**. The sixteen failures are exactly the harmful halves — `H1-async-arrow`, `H1-async-arrow-single-param`, `H2-thrown-collection`, `H2-callee-throws`, `H3-inline-call`, `H3-inline-apply`, `H3-stored-call`, `H3-stored-apply`, `H3-double-bind`, `H4-alias`, `H4-destructured`, `H4-class-field`, `H4-nested-literal`, `H4-inline-literal`, `H4-call`, `H4-reflect-apply` — and the benign halves and the anchor stay green. Scope 3j's regressions are not vacuous.

### 8.4 The gate suite

Run on the reviewed tree (`dae9939`) with no dev server running during the build:

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS** — exit 0 — **55 files, 1574 / 1574 tests** |
| Writer suite | `npx vitest run src/lib/__tests__/github.test.ts` | **PASS** — **667 / 667** (Scope 3j's claim, reproduced) |
| Coverage | — | **PASS** — statements 73.84 %, branches 65.95 %, functions 77.07 %, lines 76.96 % against the 55 / 50 / 58 / 57 gate |
| Production build | `npm run build` | **PASS** — exit 0 — compiled successfully, **116 / 116** static pages |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **79 passed, 0 failed** (review 24's one flaky a11y test passed this run) |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (17 moderate advisories, all in the development tooling chain) |

The gate suite is green. It does not cover the fourteen reproductions above, because the shipped regressions pin the spellings the twenty-fourth review measured and not their neighbours.

---

## 9. What Scope 3j claimed, and what I could not reproduce

Scope 3j's report (the `dae9939` commit message) claims: it closes the four Highs **at their root cause**; twenty-eight permanent regressions (`github-sr24.test.ts`); the probe battery row-identical to the baseline; the route oracle 45/45; the writer suite 667/667; lint 0; typecheck 0.

| Claim | Reproduced? |
|---|---|
| Closes SR24-H1 / H2 / H3 / H4 (the measured spellings) | **Yes** — planner refused, route 400, Chromium `alt=null`, shipped regressions pass, fails-before 16 |
| Twenty-eight permanent regressions pass | **Yes** — `github-sr24.test.ts` green on this tree; the sixteen harmful halves fail on the pre-3j writer |
| The writer suite is 667/667 | **Yes** — `github.test.ts` 667/667 on this tree |
| Route oracle 45/45 | **Yes** (§8.2); the preserved JSON hash unchanged |
| Probe battery row-identical to the baseline | **Yes** (§8.1) — 24/24 green, the 21 shared probes row-identical |
| Lint 0, typecheck 0 | **Yes** (§8.4) |
| **"at their root cause"** | **No — this is the finding.** The four rules stop at the measured spelling. Fourteen neighbouring spellings in the same four families still end at `written` and lose the fix (§5). SR25-H3 contradicts a claim the cycle marks closed (21-W4); SR25-H1 and SR25-H4 violate Construction K and the parity invariant; SR25-H2 violates the closure criterion review 24 §6.2 states. |

Nothing Scope 3j claimed was false; the gap is between "closes the measured spellings" (true) and "closes at the root cause" (not yet — the family is wider than the measured spellings, for the third cycle running). One further note: Scope 3j's commit message says the regressions cover "the fifteen spellings in both directions" — the shipped file has **sixteen** harmful halves (it adds `H1-async-arrow-single-param`, which review 24 did not list) and twelve benign/anchor tests; that is an accurate superset, not a discrepancy.

---

## 10. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-25.md`. Every temporary harness (the four verify batteries, the four Chromium measurements, the two route harnesses, the fails-before run, the probe-battery re-run, the route-oracle re-run) was deleted or confined to the scratch clone and the temp directory; `git status --short` shows **only** `.ai/SECURITY-REVIEW-25.md`.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with no network and no server. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no secret was read or printed (`.env` was never opened).
- **No Strix was used and no Strix result is claimed.**
- **The fourteen neighbour spellings are pre-existing**, not regressions of Scope 3j — measured `written` on both the current tree and the pre-3j writer (§5.6). They are reported because the brief asks for what the closure missed, and because three of the four families contradict a closure criterion or a closed claim (21-W4, Construction K, review 24 §6.2).
- **The accepted-risk rows 80–117 were re-read and are not re-reported as findings.** None of the fourteen is an accepted row: the free-name convention (row 99) and the dangerous-surface scoping (row 100) are intact (the benign twins stay written); row 106 is the opposite direction (members the house cannot read are refused; these are written); row 115 (Scope 3h) covers the method shorthand and class method reached through `new C()`, not a held instance, the prototype, or a member assigned after the literal; rows 80/106 (computed members on a plain object) do not cover the call-side reaches, and the computed-member alias I probed (`const f=o['m']`) is refused anyway.
- **The probe-case correction (§5.7) is recorded and not attributed to the product.** Every finding was re-confirmed through the real route and a local Chromium, neither of which depends on the planner harness.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The hunt concentrated on the neighbours of the four new Scope 3j rules (the holder and function families, Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices, not re-hunted from scratch.
- This tree is **not releasable** until every High reproduction is blocked in the unsafe direction, permanent regressions cover the neighbours of the four new rules, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 4, Medium 0, Low 3