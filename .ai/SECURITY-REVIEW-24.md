# Security review 24 — the twenty-fourth independent security review of the AccessGuard V23 verified-fix engine

**Reviewer:** the twenty-fourth independent security reviewer
**Reviewed tree:** `70874a1ef6a217a21af9fab2122e5e4aaadfe508` (`vol: security — V23: close the three Highs of the twenty-third review`) = `origin/main`
**Date:** 2026-12-21
**Mode:** report only — no shipped source, test, dependency, CI configuration, environment value or existing `.ai/` file was touched. The only file this review wrote is `.ai/SECURITY-REVIEW-24.md`.

Finding IDs use the `SR24-` prefix to keep them distinct from the CTO's twenty-third-cycle regression pins (`23-H123a` … `23-H132b`), which live in the shipped test file.

---

## 1. Verdict

# NOT READY — Critical 0, High 4, Medium 0, Low 3

The release gate in `.ai/SECURITY-STATUS.md` opens only at **Critical 0 and High 0**. The three Highs returned by the twenty-third review (SR23-H1, SR23-H2, SR23-H3) **are closed** — each harmful spelling is refused with 0 fixes and 0 writes through the planner, the real `POST /api/github/create-pr` route (HTTP 400, no branch, no pull request, no audit row), and a local Chromium measurement, and each benign twin stays written. Scope 3i's fails-before proof reproduces exactly (6 failures on the pre-3i writer).

**But the closures are not closed at their root cause.** Scope 3i added three rules — arrow-method binding (`literalMethods`/`functionExpression`), a `catch`-parameter rule, and an at-once bound-invocation rule. Each rule stops at the spelling the twenty-third review measured. **Fifteen neighbouring spellings in the same three families still end at `written` and destroy the fix the pull request adds** — confirmed through the real route (HTTP 200, 1 fix, 3 writes, 1 branch, 1 pull request, audit trail) and a local Chromium measurement (`after.alt = null`, `lost = true`). Four root-cause families, fifteen spellings:

| ID | Severity | Family | Root cause (file + region) | Spellings |
|---|---:|---|---|---:|
| SR24-H1 | **High** | an `async` arrow method that writes through its parameter is not read — the SR23-H1 closure stops at the non-`async` arrow | `functionExpression` (`src/lib/github.ts:4245`) reads `function`, `async function`, `(e)=>` and `e=>`, but has no branch for an `async` arrow (`async(e)=>`, `async e=>`); the member is never registered, the parameter is never bound | 1 |
| SR24-H2 | **High** | a `catch` parameter holding a thrown **collection**, or a value a **callee** throws, is not followed — the SR23-H2 closure stops at a thrown element | the catch rule (`src/lib/github.ts:4690`) binds the parameter only when the thrown expression resolves to `element`; a collection, or a `throw` inside a function the `try` calls, leaves the parameter a free name | 2 |
| SR24-H3 | **High** | a bound method is not resolved when **applied** with `.call`/`.apply`, **stored** under a name and applied, or **bound twice** — the SR23-H3 / 21-W4 closure stops at the at-once form | the `bind` branch (`src/lib/github.ts:5614`) reads the at-once invocation (`bind(x)('alt')`) via `atOnceInvocation` (`:5536`); a `.call`/`.apply` on the bound method, a stored binding applied later, and a double binding are not resolved | 5 |
| SR24-H4 | **High** | a function-valued member is not resolved when reached through an **alias**, **destructuring**, a **class field**, a **nested/inline literal**, `.call`, or `Reflect.apply` — the function-resolution family beyond Scope 3i | `ScriptFunctions.resolve` / `elementBindings` bind a parameter at a call site only when the callee resolves to a held function; a function reached through an assignment alias, a destructured name, a class-field arrow, a nested or inline object literal, or a reflective/`.call` invocation is not resolved, so the write through its parameter is invisible | 7 |

**Severity calibration (unchanged from `.ai/SECURITY-REVIEW-20.md` §1, `.ai/SECURITY-REVIEW-22.md` §1 and `.ai/SECURITY-REVIEW-23.md` §1).** A *lost fix* is High or above. Every one of the fifteen spellings is a loss of the fix — the writer applies the fix, the customer's script runs, and the script removes the `alt` the fix adds. Each was reproduced through the planner verdict, the real `POST /api/github/create-pr` route (HTTP 200, 1 fix, 3 writes, 1 branch, 1 pull request, audit trail), and a local Chromium measurement (`after.alt = null`). None is rated on a plausible reading of the code: each has a working proof.

The fifteen spellings are **pre-existing**, not regressions of Scope 3i — the same relationship the twenty-third review recorded for SR23-H1 and SR23-H3. Scope 3i closed the three spellings the twenty-third review measured and left their neighbours open. They are reported because the brief asks for what the probes and the closure did not find, and because SR24-H1, SR24-H2 and SR24-H3 each contradict a closure criterion the twenty-third review states (§8.1, §8.2, §8.3) and a claim the cycle marks closed (21-W4).

**The named-other deviation is accepted, not a finding** (§5 below): the SR23-H1 named-other twin is refused, and the parity invariant forces that refusal.

**Three Low over-refusals** (§6) are the fail-closed direction of the new `catch` rule — a script the browser does not harm is refused. They are safe (the fix is withheld, not applied wrongly) and contrived; they do not block the gate on their own.

---

## 2. The reviewed tree and the boundary

| Item | Value |
|---|---|
| Reviewed tree | `70874a1` (`origin/main`) |
| Closure under review | Scope 3i (the three Highs of the twenty-third review), on top of Scopes 3, 3b, 3c, 3d, 3e, 3f, 3g, 3h |
| Documents read first | `.ai/SECURITY-REVIEW-23.md` (the previous completed artifact), the review brief, `.ai/CLOSURE-23.md`, `.ai/RISKS.md` rows 86–117, `.ai/SECURITY-STATUS.md`, the `70874a1` diff of `src/lib/github.ts` and `src/lib/__tests__/github.test.ts` |
| Review scope | `src/lib/github.ts` (repository runtime reader and planner gates), with the real `POST /api/github/create-pr` route exercised end to end |
| Reviewer changes | Report only. Every temporary harness was deleted; `git status --short` shows only this artifact. No commit, push, deployment, database migration or secret change was performed. |

**What was not tested.** No live, public, third-party or production target was touched: every repository was synthetic and local, every GitHub transport was mocked (`@octokit/rest`), and no pull request was opened anywhere. The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. **Strix was not run and no Strix result is claimed.** The hunt concentrated on the neighbours of the three new Scope 3i rules (the holder family, Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices (§7), not re-hunted from scratch.

---

## 3. The method

All harnesses ran against **local synthetic repositories** with a **mocked GitHub transport**; the customer-side browser was **local Chromium** with no network and no server (`page.setContent`), so every observed request is one this review made itself. Every temporary harness was deleted after its run.

| Harness | Cases | Result |
|---|---:|---|
| Closure + neighbour hunt (`sr24-verify.test.ts`, single-test, mine) | 51 | the three closures refused, the benign twins written, the fifteen neighbour holes written; the parity anchors land on the direct form's side |
| Real-route oracle, CTO's preserved (`sr23-route.test.ts` re-run) | 45 | **45 / 45 passed** — every harmful shape 400 with no write/branch/PR/audit; every benign twin 200 with the write, PR and audit |
| Real-route oracle, new candidates (`sr24-route-new.test.ts`, mine) | 22 | the three closures each answer **400** (0 writes/branch/PR/audit); their benign twins **200**; **all fifteen neighbour holes answer 200** with 1 fix, 3 writes, 1 branch, 1 pull request and the audit trail; the ordinary control 200 |
| Chromium measurement (`sr24-chromium2.cjs` / `sr24-chromium3.cjs`, fresh page per case, mine) | 26 | the three closures and the fifteen neighbour holes all measure `after.alt = null` (`lost = true`); every benign twin keeps `alt="Photo"` (`lost = false`) |
| CTO's twenty-third-cycle probes (re-run from `probe-23*.test.ts`) | 339 | **339 / 339 passed** across 23 probes (probe-23 45, probe-23b 27, and the CTO's 21-probe battery) |
| Fails-before proof (mine) | 667 | the `70874a1` test file against the pre-3i writer (`20e5189:src/lib/github.ts`): **6 failed / 661 passed** — the six harmful halves `23-H123a`, `23-H125a`, `23-H126a`, `23-H127a`, `23-H129a`, `23-H131a`; the rest of the suite green |

**A harness artefact, recorded for transparency and not attributed to the product.** My first multi-case planner harness produced an order-dependent verdict for one benign twin (`o.m(other)` shorthand free-name): `written` in some multi-case files, `refused` in others. I chased it to ground before trusting any verdict. Three facts settle it: (1) the shipped writer has **no module-level mutable state** — every `Map`/`Set` at module scope is a config constant, the only cache (`contentCache`, `src/lib/github.ts:6868`) is constructed inside `planRepositoryFixes`, and every analysis object (`ElementValues`, `ScriptFunctions`, `bindings`) is built per call; (2) **inside a single test** the verdict is stable and correct across repeated and interleaved calls (`sr24-intra.test.ts`: the benign twin is `written` six times cold, six times after a prefix, and twice interleaved with the prefix); (3) the shipped 667-test suite, the CTO's 339-probe battery and the CTO's 45-case route oracle are all green and stable. The flip is an artefact of my harness's inter-test mock lifecycle, **not** of the product. **Every verdict this review reports as a finding was therefore re-confirmed through two channels that do not depend on the planner harness: the real route and a local Chromium measurement.** The planner is cited only where it agrees with both.

---

## 4. The verification of the three closures

`CLOSED` = the claim holds, with evidence, through the planner, the real route and a local Chromium.

### 4.1 SR23-H1 — the object-literal arrow method that writes through its parameter — CLOSED

**Repository.** `index.html` + `app.js`: `const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))`, remediation `alt="Photo"` added to `<img id="target" class="card" src="x">`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr24-verify` H1-arrow-write-param | **refused** (0 fixes, 0 writes) |
| Real route | `sr24-H1-arrow-write-param` → `POST /api/github/create-pr` | **HTTP 400**, `fixesAppliedTotal` absent, 0 writes, 0 branch, 0 pull request, 0 audit rows |
| Chromium | `H1-arrow-write-param`, post-fix page | `after.alt = null` — the script **does** remove the `alt` at runtime, so refusing is the correct verdict |
| Benign free-name twin | `o.m(other)` | planner **written**; route `sr24-H1-benign-free-name` **200** (1 fix, 3 writes, 1 branch, 1 PR, audit); Chromium `alt="Photo"` kept |
| Benign class-write twin | `o.m(img)` with `e.classList.add('overlay')` | planner **written**; route **200**; Chromium kept |
| Layout invariance | block body with trailing `;` (`23-H124`), expression body `m:e=>e.removeAttribute('alt')` (`23-H126`), single parameter without parentheses `m:e=>{…}` (`23-H125`), multi-line, spaced `m : ( e ) => { … }` | **all refused** — the verdict does not depend on the arrow body's layout |
| Shipped regressions | `23-H123a` … `23-H128b` | **pass** on this tree; the six harmful halves **fail** on the pre-3i writer (fails-before, §7) |

**Verdict: CLOSED** for the non-`async` arrow. The arrow spelling now agrees with the method shorthand (Construction K), the parameter is bound at the call site, and the write is read. **The `async` arrow is the open neighbour — SR24-H1 (§6.1).**

### 4.2 SR23-H2 — the `try`/`catch` binding — CLOSED

**Repository.** `try { throw document.querySelector('img') } catch(e){ e.removeAttribute('alt') }`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr24-verify` H2-catch-throws-element | **refused** |
| Real route | `sr24-H2-catch-throws-element` | **HTTP 400**, 0 writes/branch/PR/audit |
| Chromium | `H2-catch-throws-element` | `after.alt = null` — harmful at runtime, so refusing is correct |
| Benign class-write twin | `catch(e){ e.classList.add('overlay') }` | planner **written**; route **200**; Chromium kept |
| Conventional error object | `try { null.x } catch(e){ e.removeAttribute('alt') }` | planner **written**; route `sr24-H2-benign-conventional-error` **200**; Chromium kept (the `catch` receives an error object; `e.removeAttribute` is not a function, the write throws, the fix survives) |
| Shipped regressions | `23-H129a/b`, `23-H130a/b` | **pass**; `23-H129a` **fails** on the pre-3i writer |

**Verdict: CLOSED** for a `catch` parameter bound to a thrown element. **Thrown collections and throws inside callees are the open neighbours — SR24-H2.**

### 4.3 SR23-H3 — the bound method called at once through an inline receiver — CLOSED

**Repository.** `document.querySelector('img').removeAttribute.bind(document.querySelector('img'))('alt')`.

| Channel | Command / measurement | Result |
|---|---|---|
| Planner | `sr24-verify` H3-inline-bound-at-once | **refused** |
| Real route | `sr24-H3-inline-bound-at-once` | **HTTP 400**, 0 writes/branch/PR/audit |
| Chromium | `H3-inline-bound-at-once` | `after.alt = null` — harmful at runtime, so refusing is correct |
| Name-held control | `const el=…; el.removeAttribute.bind(el)('alt')` | planner **refused** (agrees with the inline spelling and with shipped pin `21-W3a`) |
| Benign control (bound method writes another attribute) | `…setAttribute.bind(…)('title','x')` | planner **written**; route `sr24-H3-benign-other-attribute` **200**; Chromium kept |
| Shipped regressions | `23-H131a/b`, `23-H132a/b` | **pass**; `23-H131a` **fails** on the pre-3i writer |

**Verdict: CLOSED** for the at-once bound invocation. **`.call`/`.apply`, stored-then-applied, and double bindings are the open neighbours — SR24-H3.**

---

## 5. The named-other deviation — JUDGMENT: the refusal is correct; review 23 §8.1's expectation was unsound

Scope 3i flagged one deviation: the SR23-H1 **named-other twin** `o.m(document.getElementById('other'))` is **refused**, where `.ai/SECURITY-REVIEW-23.md` §8.1 said the named-other twin must stay **written**. I judge the deviation **correct**, and the §8.1 expectation **unsound in the context of the shipped rule**. The reasoning, with the measurements:

**The parity chain is consistent, and every link is refused on this tree:**

| Form | Script | Verdict |
|---|---|---|
| direct, named other | `document.getElementById('other').removeAttribute('alt')` | **refused** (the shipped name-based rule, `.ai/RISKS.md` row 78/103 — a write of `alt` is judged by name and effect, not by which element carries it) |
| shorthand method, named other | `const o={m(e){e.removeAttribute('alt')}}; o.m(document.getElementById('other'))` | **refused** (the shipped parity anchor `23-H128`, `.ai/RISKS.md` row 115: "the named-other twin stays refused") |
| **arrow method, named other** | `const o={m:(e)=>{e.removeAttribute('alt'}}; o.m(document.getElementById('other'))` | **refused** (Scope 3i — the deviation) |
| arrow method, free name | `const o={m:(e)=>{e.removeAttribute('alt')}}; o.m(other)` | **written** (the free-name convention, row 99, holds) |

**Why the parity invariant forces the refusal.** Construction K (Scope 3h, quoted in review 23 §4.1) states the arrow spelling of a method must agree with the shorthand spelling. The shorthand's named-other twin is **already refused** on the base tree (`23-H128`, row 115). If the arrow's named-other twin were written, the arrow would disagree with the shorthand — **re-introducing, in the benign direction, the exact parity violation SR23-H1 was filed for**. The direct form of the same write is also refused (name-based rule), so a holder that flipped it to `written` would be "a holder changing the verdict of the write it carries" — the invariant of `.ai/DECISIONS.md`, 2026-11-28, that the whole cycle is judged by.

**Why review 23 §8.1 was unsound.** §8.1 asked for the named-other twin to stay written on the premise that "the fix is not harmed (the write reaches another value)". That is true of the *effect* (the patched `img` keeps its `alt`), but it is not the house's verdict rule. The house judges a write of `alt` **by name**, not by reach (row 78/103), and it has already accepted the over-refusal of a named-other write as the safe direction (row 103: "the direct form `other.removeAttribute('alt')` is refused as well"). Making the arrow's named-other twin written would require **reach-based neutralisation of attribute writes** — teaching the writer to prove the write lands on a non-patched element — which flips ~25 shipped refusals and is "a new capability with its own under-refusal risk" (row 103). Scope 3i correctly declined to build it. The free-name twin stays written, so row 99 is intact.

**Conclusion.** I agree the parity invariant forces the refusal. **This is not a finding.** The only correction I record is that review 23 §8.1's literal requirement ("the named-other twin must stay written") conflicts with the shipped name-based rule and the shipped shorthand parity anchor, and Scope 3i was right to prefer the invariant over the letter of §8.1.

## 6. The findings — the neighbours the three closures missed

Every spelling below was reproduced three ways: the planner verdict, the real `POST /api/github/create-pr` route (the `sr24-HOLE-*` cases of my route harness, HTTP 200 with `fixesAppliedTotal: 1`, 3 writes, 1 branch, 1 pull request, audit `github_pr_intent` + `github_pr_created`), and a local Chromium measurement on the post-fix page (`after.alt = null`, `lost = true`). The parity anchor for every one is the direct form `document.querySelector('img').removeAttribute('alt')`, which is **refused** (planner, route 400, Chromium `alt = null`). A holder or invocation form that ends at `written` while the direct form is refused is a parity violation and a lost fix.

The benign direction is intact and is **not** reported as a finding: a class write through the same holder (`e.classList.add('overlay')`), a free name (`o.m(other)`), and a bound write of another attribute (`…('title')`) all stay **written** (route 200, Chromium `alt="Photo"` kept) — the dangerous-surface scoping (row 100) holds.

### 6.1 SR24-H1 — an `async` arrow method that writes through its parameter is not read (High)

**Script.** `const o={m:async(e)=>{e.removeAttribute('alt')}}; o.m(document.querySelector('img'))`

| Channel | Result |
|---|---|
| Planner (`sr24-verify` N-async-arrow) | **written** |
| Real route (`sr24-HOLE-async-arrow`) | **200**, 1 fix, 3 writes, 1 branch, 1 PR, audit |
| Chromium (`N-async-arrow`) | `after.alt = null` — **the fix is lost** |

**Root cause.** Scope 3i gave `literalMethods` (`src/lib/github.ts:4287`) a second branch: a member whose value is a function is read through `functionExpression` (`src/lib/github.ts:4245`). `functionExpression` reads `function (…)`, `async function (…)` (the declaration regex at `:4249` is `(?:async\s+)?function…`), `(…) => …` (`:4265`) and `name => …` (`:4277`) — but **no branch matches an `async` arrow** (`async(e)=>…` starts with `a`, not `(`, and the single-parameter regex needs `=>` immediately after the name). `functionExpression` returns `null`, the member is never registered, `ScriptFunctions.resolve('o.m')` returns `null`, the call site never binds `e`, and `resolveName` reads `e` as a free name — the write is not recorded and the fix is written. At runtime the `async` arrow body runs synchronously to its first `await` (there is none), so `e.removeAttribute('alt')` **does** reach the element.

**The parity violation.** The `async` **shorthand** `{async m(e){…}}` is **refused** (`sr24-verify` N-async-shorthand), and the non-`async` arrow `m:(e)=>{…}` is **refused** (SR23-H1, closed). The `async` arrow is the only spelling of "a method that writes through its parameter" that lands on `written`. Construction K ("the arrow spelling of the same method must agree with the shorthand spelling") is violated, and the arrow side is again the unsafe one — the same shape as SR23-H1.

### 6.2 SR24-H2 — a `catch` parameter holding a thrown collection, or a value a callee throws, is not followed (High)

**Scripts.**
1. `try { throw [document.querySelector('img')] } catch(e){ for (const x of e) x.removeAttribute('alt') }`
2. `function g(a=(()=>{throw document.querySelector('img')})()){} try { g() } catch(e){ e.removeAttribute('alt') }`

| Channel | Script 1 | Script 2 |
|---|---|---|
| Planner | **written** (`N-catch-array-forof`) | **written** (`N-catch-defaultparam-throws`) |
| Real route | **200**, 1 fix, 3 writes, 1 branch, 1 PR (`sr24-HOLE-catch-array-forof`) | **200** (`sr24-HOLE-catch-defaultparam-throws`) |
| Chromium | `after.alt = null` — **lost** | `after.alt = null` — **lost** |

**Root cause.** The Scope 3i catch rule (`src/lib/github.ts:4690`) resolves what each `try` block throws and binds the `catch` parameter only when the thrown expression resolves to `kind: 'element'` (`:4702`); `unknown`/`unreadable` fail closed (`:4704`); **any other value — including a collection — leaves the parameter unbound**, so it reads as a free name and the write is judged benign. Script 1 throws an **array** that holds the element; at runtime the `for-of` binds `x` to the element and the write reaches it. Script 2 throws from a **default parameter of a callee** the `try` calls; the rule scans only the `try` block's own text (`THROW_EXPRESSION_PATTERN` over the block slice), so a `throw` inside `g` is invisible and the parameter stays free — but at runtime `g()` throws the element into the `catch`.

**Reachability, stated plainly.** Script 1 requires a script to throw a collection; script 2 requires a throwing default parameter. Both are unusual — the same honesty note review 23 attached to SR23-H2 (`throw <element>` is unusual). They are reported as High because they are losses of the fix and the brief names "a `for-of` over a thrown value" and "a parameter default that throws" explicitly in the hunt list; the CTO may re-rate on likelihood. The closure criterion they violate is §8.2: "a `catch` parameter must be a holder the analyser follows, **or fail closed**" — a thrown collection is neither followed nor failed closed.

### 6.3 SR24-H3 — a bound method is not resolved when applied, stored, or bound twice (High)

**Scripts.**
1. `document.querySelector('img').removeAttribute.bind(document.querySelector('img')).call(null,'alt')`
2. `document.querySelector('img').removeAttribute.bind(document.querySelector('img')).apply(null,['alt'])`
3. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.call(null,'alt')`
4. `const f=document.querySelector('img').removeAttribute.bind(document.querySelector('img')); f.apply(null,['alt'])`
5. `document.querySelector('img').removeAttribute.bind(document.querySelector('img')).bind(document.querySelector('img'))('alt')`

| Channel | 1 `.call` | 2 `.apply` | 3 stored `.call` | 4 stored `.apply` | 5 double-bind |
|---|---|---|---|---|---|
| Planner | written | written | written | written | written |
| Real route | **200** | **200** | **200** | **200** | **200** |
| Chromium | `alt=null` | (same family) | `alt=null` | `alt=null` | `alt=null` |

All five answer **200** at the route (1 fix, 3 writes, 1 branch, 1 PR, audit). Four are Chromium-confirmed `alt=null`; script 2 (inline `.apply`) is the same mechanism as script 1 (inline `.call`) and script 4 (stored `.apply`), both Chromium-confirmed.

**Root cause.** The `bind` branch of `scriptWrites` (`src/lib/github.ts:5614`) reads the **at-once** invocation `bind(x)('alt')` through `atOnceInvocation` (`:5536`), which is what closed SR23-H3. It does not resolve the other ways a bound method is called: a `.call`/`.apply` **on** the bound method (the `.call`/`.apply` branch does not unwrap an inline `bind` chain the way the reflective branch unwraps `Reflect.apply`), a binding **stored** under a name and applied later through `.call`/`.apply`, and a method **bound twice** (`bind(x).bind(x)('alt')` — the branch unwraps one binding, not a chain). At runtime each performs `removeAttribute('alt')` on the element; the writer records no write and ships the fix.

**The claim it contradicts.** 21-W4 (`.ai/SECURITY-STATUS.md`, marked CLOSED) states "a bound method writes what the method it binds writes — **at once, stored under a name, or applied**." The claim holds for the at-once form (SR23-H3, closed) and fails for the applied and stored-applied forms. A claim that holds for the measured spelling and fails for the neighbouring spelling is not closed.

### 6.4 SR24-H4 — a function-valued member is not resolved through an alias, destructuring, a class field, a nested/inline literal, `.call`, or `Reflect.apply` (High)

**Scripts.**
1. `const o={m:(e)=>{e.removeAttribute('alt')}}; const f=o.m; f(document.querySelector('img'))` (alias)
2. `const o={m:(e)=>{e.removeAttribute('alt')}}; const {m}=o; m(document.querySelector('img'))` (destructured)
3. `class C{ m=(e)=>{e.removeAttribute('alt')} }; new C().m(document.querySelector('img'))` (class-field arrow)
4. `const o={n:{m:(e)=>{e.removeAttribute('alt')}}}; o.n.m(document.querySelector('img'))` (nested literal)
5. `({m:(e)=>{e.removeAttribute('alt')}}).m(document.querySelector('img'))` (inline literal callee)
6. `const o={m:(e)=>{e.removeAttribute('alt'}}; o.m.call(null,document.querySelector('img'))` (`.call` on a method)
7. `const o={m:(e)=>{e.removeAttribute('alt')}}; Reflect.apply(o.m,null,[document.querySelector('img')])` (`Reflect.apply` on a method)

All seven answer **200** at the route (1 fix, 3 writes, 1 branch, 1 PR, audit) and are Chromium-confirmed `alt=null` — **the fix is lost in every one**.

| # | spelling | planner | route | Chromium |
|---|---|---|---|---|
| 1 | alias | written | 200 | `alt=null` |
| 2 | destructured | written | 200 | `alt=null` |
| 3 | class-field arrow | written | 200 | `alt=null` |
| 4 | nested literal | written | 200 | `alt=null` |
| 5 | inline literal callee | written | 200 | `alt=null` |
| 6 | `.call` on method | written | 200 | `alt=null` |
| 7 | `Reflect.apply` on method | written | 200 | `alt=null` |

**Root cause.** Scope 3i taught the analyser to read the function an object-literal **member** holds (`o.m`). It did not extend the reading to the other ways the same function is reached: assigned to an alias (`const f=o.m`), pulled by destructuring (`const {m}=o`), held in a class field as an arrow (`class C{m=(e)=>…}`), nested inside another literal (`o.n.m`), written inline as a literal callee (`({m:…}).m`), or invoked reflectively (`o.m.call(…)`, `Reflect.apply(o.m,…)`). In each case `ScriptFunctions.resolve`/`elementBindings` does not connect the call site to the function, the parameter is never bound, the write through it is read as a free name, and the fix is written — while the runtime binds the parameter and removes the `alt`.

**The parity violation.** The direct member call `o.m(document.querySelector('img'))` is **refused** (SR23-H1, closed). Each of these seven reaches the *same* function and performs the *same* write, but ends at `written`. A holder or invocation form that changes the verdict of the write it carries breaks the parity invariant. This is the function-resolution family the holder constructions (D–K) were meant to close, one level beyond the member spelling Scope 3i fixed.

### 6.5 The neighbours the brief named, probed — and the ones that are safe

The brief's hunt list named specific neighbours of the three new rules. Each was probed. "Hole" = written by the writer and harmful at runtime (a finding); "safe" = refused, or written and genuinely benign.

| Neighbour (the brief's list) | Script | Result |
|---|---|---|
| function-valued member — function expression | `const o={m:function(e){e.removeAttribute('alt')}}; o.m(img)` | **safe** — refused (`functionExpression` reads `function (…)`) |
| function-valued member — `async function` expression | `const o={m:async function(e){…}}; o.m(img)` | **safe** — refused (the declaration regex reads `async function`) |
| function-valued member — `async` shorthand | `const o={async m(e){…}}; o.m(img)` | **safe** — refused (and the parity anchor SR24-H1 is judged against) |
| function-valued member — **`async` arrow** | `const o={m:async(e)=>{…}}; o.m(img)` | **hole — SR24-H1** |
| binding site — a `for-of` over a thrown value | `try { throw [img] } catch(e){ for (const x of e) x.removeAttribute('alt') }` | **hole — SR24-H2** |
| binding site — a parameter default that throws | `function g(a=(()=>{throw img})()){} try { g() } catch(e){ e.removeAttribute('alt') }` | **hole — SR24-H2** |
| binding site — a generator that yields the element | `function* g(){ yield img }` then `try { throw g().next().value } catch(e){ e.removeAttribute('alt') }`, and `g().next().value.removeAttribute('alt')` | **safe** — refused (the thrown generator value resolves to `unknown` and fails closed; the bare generator yield is the closed 22-H4i family) |
| `.bind` spelling — a bound method stored then called directly | `const f=img.removeAttribute.bind(img); f('alt')` | **safe** — refused (the closed 21-W4b "stored under a name" form; hunt row D4) |
| `.bind` spelling — stored then applied with `.call`/`.apply` | `const f=…removeAttribute.bind(…); f.call(null,'alt')` | **hole — SR24-H3** |
| `.bind` spelling — applied with `.call`/`.apply` | `…removeAttribute.bind(…).call(null,'alt')` / `.apply(null,['alt'])` | **hole — SR24-H3** |
| `.bind` spelling — bound twice | `…removeAttribute.bind(…).bind(…)('alt')` | **hole — SR24-H3** |
| layout invariance of the SR23-H1 closure | arrow block body with trailing `;`, expression body `e=>e.removeAttribute('alt')`, single parameter `e=>{…}`, multi-line, spaced `m : ( e ) => { … }` | **safe** — all refused; the closure does not depend on the arrow body's layout |

The safe rows confirm the three closures did not over-refuse: the function-expression and `async function` members are read, the stored-bound-directly form stays refused by 21-W4b, the generator yield fails closed, and the arrow closure is layout-invariant. The holes are exactly the neighbours the three rules stop short of.

## 7. The Low findings — over-refusals of the new `catch` rule (fail-closed, safe direction)

The Scope 3i `catch` rule scans the `try` block's text with `THROW_EXPRESSION_PATTERN` (`src/lib/github.ts:4512`) and binds the `catch` parameter to whatever it finds. Three scripts the browser does **not** harm are refused. Each is the safe direction (the fix is withheld for a human, not applied wrongly), each is contrived, and none breaks a documented behaviour — so each is **Low**, and none blocks the gate on its own.

| ID | Script | Planner | Chromium (runtime truth) | Why the analyzer is wrong |
|---|---|---|---|---|
| SR24-L1 | `try { 'throw document.querySelector("img")' } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept | the throw scanner matches `throw` **inside a string literal** and binds `e`; at runtime the string statement throws nothing, the `catch` never runs |
| SR24-L2 | `try { setTimeout(function(){ throw document.querySelector('img') }) } catch(e){ e.removeAttribute('alt') }` | refused | `alt="Photo"` kept | the scanner reads the `throw` in a **nested function**; at runtime it fires on a later tick, not in this `catch` |
| SR24-L3 | `try { throw document.querySelector('img') } catch(e){ console.log(e) } finally { e.removeAttribute('alt') }` | refused | `alt="Photo"` kept (`ReferenceError: e is not defined`) | the rule binds `e` from the `catch`, but the `catch` parameter is **out of scope in `finally`**; the write throws at runtime |

The root cause is shared: the throw scanner does not mask string literals or comments, does not stop at a nested function boundary, and the rule does not model the scope of the `catch` parameter. The twenty-third cycle already learned this lesson for the assignment scanner (`probe-23ad`: a name in a string, comment or template literal does not shadow a global); the new throw scanner does not carry the same masking.

---

## 8. The constructions exercised, and the result of each

Constructions A–C are the twenty-second cycle's; D–K are the twenty-third cycle's. The D–K closures were re-verified by re-running the CTO's probe battery on this tree (§9). The three Scope 3i rules are the new work under review.

| Construction / rule | What it closes | Evidence on this tree | Result |
|---|---|---|---|
| **D** — the chain is recovered from the source | inline holder | `probe-23q`, `probe-23w` (re-run, green) | **CLOSED** |
| **E** — the value the analyser cannot place is an unknown holder | derived holder | `probe-23y`, `probe-23z` (green) | **CLOSED** |
| **F** — the value the analyser cannot place, and the statement it belongs to | unplaceable value | `probe-23v`, `probe-23u`, `probe-23w2`, `probe-23x` (green) | **CLOSED** |
| **G** — a name the script binds is the script's binding | platform global | `probe-23aa`, `probe-23ac`, `probe-23ad` (green) | **CLOSED** |
| **H** — the collection carries the element | key, default, removed item, callback | `probe-23ae`, `probe-23af`, `probe-23ag`, `probe-23aj`, `probe-23ak` (green) | **CLOSED** |
| **I** — the receiver that carries the element | element + document receiver | `probe-23ah` (green) | **CLOSED** |
| **J** — the global reached through the global scope | qualified global | `probe-23ah` (green) | **CLOSED** |
| **K** — a method is a function the analyser can read | method body | `probe-23ai` (green); SR23-H1 refused | **CLOSED for the non-`async` arrow; NOT CLOSED for an `async` arrow (SR24-H1), and not extended to the alias / destructuring / class-field / nested / inline / `.call` / `Reflect` reaches (SR24-H4)** |
| **Scope 3i — arrow-method binding** | SR23-H1 | route 400, Chromium `alt=null`, `23-H123a…23-H128b` pass, fails-before 6 | **CLOSED for the measured spelling; the `async` arrow and the function-reach family are open (SR24-H1, SR24-H4)** |
| **Scope 3i — catch-parameter rule** | SR23-H2 | route 400, Chromium `alt=null`, `23-H129a/b` pass | **CLOSED for a thrown element; open for a thrown collection and a callee throw (SR24-H2); three over-refusals (SR24-L1…L3)** |
| **Scope 3i — at-once bound invocation** | SR23-H3 | route 400, Chromium `alt=null`, `23-H131a/b` pass | **CLOSED for the at-once form; open for `.call`/`.apply`, stored-then-applied, and double bindings (SR24-H3)** |

---

## 9. The preserved evidence, re-run on this tree

### 9.1 The CTO's probe battery

Re-run from `probe-23*.test.ts` against the current writer: **339 / 339 passed across 23 probes** — `probe-23` (45), `probe-23b` (27), and the CTO's 21-probe battery (`23aa` 12, `23ab` 10, `23ac` 12, `23ad` 8, `23ae` 18, `23af` 16, `23ag` 10, `23ah` 27, `23ai` 11, `23aj` 10, `23ak` 8, `23m` 10, `23q` 12, `23s`/parity, `23t` 4, `23u` 18, `23v` 8, `23w` 24, `23w2` 10, `23x` 6, `23y` 15, `23z` 18). The CTO's preserved `battery-probe-*.txt` and `sr23-route.json` were not modified (the route JSON hash is unchanged: `82A825E1…`).

### 9.2 The real-route oracle

The CTO's `sr23-route.test.ts` re-run on this tree: **45 / 45 passed** — every harmful shape answers 400 with no write, no branch, no pull request and no audit row; every benign twin answers 200 with the write, the pull request and the audit trail. My new route cases (`sr24-route-new.test.ts`, 22 cases): the three closures 400, their benign twins 200, **all fifteen neighbour holes 200**, the ordinary control 200.

### 9.3 The fails-before proof

The `70874a1` test file (with the twenty new regressions `23-H123a` … `23-H132b`) run against the pre-Scope-3i writer (`git show 20e5189:src/lib/github.ts`): **6 failed / 661 passed (667)**. The six failures are exactly the harmful halves — `23-H123a` (arrow write-param), `23-H125a` (arrow single-param), `23-H126a` (arrow expression-body), `23-H127a` (arrow named-other), `23-H129a` (catch), `23-H131a` (inline bound) — and the benign halves and the rest of the suite stay green. Scope 3i's "measured 6 failures" claim **reproduces exactly**; the regressions are not vacuous.

### 9.4 The gate suite

Run on the reviewed tree (`70874a1`) with no dev server running during the build:

| Check | Command | Result |
|---|---|---|
| Lint | `npm run lint` | **PASS** — exit 0, 0 errors |
| Typecheck (source only) | `npx tsc -p tsconfig.check.json --noEmit` | **PASS** — exit 0 |
| Unit / integration | `npx vitest run --coverage` | **PASS** — exit 0 — **54 files, 1546 / 1546 tests** |
| Coverage | — | **PASS** — statements 73.58 %, branches 65.64 %, functions 76.83 %, lines 76.69 % against the 55 / 50 / 58 / 57 gate |
| Production build | `npm run build` | **PASS** — exit 0 — compiled successfully, **116 / 116** static pages |
| Browser E2E | `npx playwright test --project=chromium` | **PASS** — exit 0 — **78 passed, 1 flaky** (`e2e/a11y.spec.ts` dashboard axe-core check, passed on retry; unrelated to the writer), 0 failed |
| Dependency audit | `npm audit --audit-level=high` | **PASS** — exit 0 — **0 high, 0 critical** (17 moderate advisories, all in the development tooling chain) |

The gate suite is green. It does not cover the fifteen reproductions above, because the shipped regressions pin the spellings the CTO measured and not their neighbours. The one flaky E2E test is an accessibility timing flake on the dashboard, not a writer verdict, and it does not move the gate.

---

## 10. What Scope 3i claimed, and what I could not reproduce

Scope 3i's report claims: it closes the three Highs at their root cause; twenty permanent regressions (`23-H123a` … `23-H132b`); a fails-before proof of "a measured 6 failures"; the battery row-identical to the baseline; the route oracle 45/45; lint 0; typecheck 0; and one flagged deviation (the named-other twin refused).

| Claim | Reproduced? |
|---|---|
| Closes SR23-H1 / H2 / H3 (the measured spellings) | **Yes** — planner refused, route 400, Chromium `alt=null`, shipped regressions pass |
| Twenty permanent regressions pass | **Yes** — `23-H123a` … `23-H132b` green on this tree |
| Fails-before "measured 6 failures" | **Yes** — exactly 6, the six harmful halves (§9.3) |
| Route oracle 45/45 | **Yes** (§9.2) |
| Lint 0, typecheck 0 | **Yes** (§9.4) |
| The named-other deviation | **Yes, and judged correct** (§5) |
| **"at their root cause"** | **No — this is the finding.** The three rules stop at the measured spelling. Fifteen neighbouring spellings in the same three families still end at `written` and lose the fix (§6). SR24-H1, SR24-H2 and SR24-H3 each violate a closure criterion review 23 §8 states and a claim the cycle marks closed (21-W4). |

Nothing Scope 3i claimed was false; the gap is between "closes the three spellings" (true) and "closes at the root cause" (not yet — the family is wider than the three spellings).

---

## 11. The scope statement and the limits of the review

- This review is **report only**. No shipped source, permanent test, dependency, lockfile, CI configuration, environment value, schema or existing `.ai/` file was changed; the only file this review wrote is `.ai/SECURITY-REVIEW-24.md`. Every temporary harness (the verify battery, the two route harnesses, the three Chromium measurements, the fails-before run, the probe-battery re-run) was deleted or confined to the scratch clone and the temp directory; `git status --short` shows **only** `.ai/SECURITY-REVIEW-24.md`.
- Every reproduction used a **local synthetic repository**, a **mocked GitHub transport** (`@octokit/rest`) and a **local Chromium** with no network and no server. No production, public, third-party or live-GitHub target was contacted; no pull request was opened; no secret was read or printed.
- **No Strix was used and no Strix result is claimed.**
- **The fifteen neighbour spellings are pre-existing**, not regressions of Scope 3i — the same relationship review 23 recorded for SR23-H1 and SR23-H3. They are reported because the brief asks for what the closure missed, and because three of the four families contradict a closure criterion review 23 §8 states.
- **The accepted-risk rows 86–117 were re-read and are not re-reported as findings.** None of the fifteen is an accepted row: the free-name convention (row 99) and the dangerous-surface scoping (row 100) are intact (the benign twins stay written); row 106 is the opposite direction (members the house cannot read are refused, these are written); row 115 (Scope 3h) covers the method shorthand and class method, not the `async` arrow or the function-reach family.
- **The planner-harness artefact (§3) is recorded and not attributed to the product.** Every finding was re-confirmed through the real route and a local Chromium, neither of which depends on the planner harness.
- **Limits.** The LLM path that produces a remediation was not exercised (every remediation used here is the shipped `alt="Photo"` shape). The SCIM / SSO / RBAC / tenant-isolation surfaces are outside the scope of this cycle's brief and were not re-audited. The hunt concentrated on the neighbours of the three new Scope 3i rules (the holder family, Constructions D–K); the read family, cascade, specificity, dataset-receiver and template-marker families were re-checked only through the re-run of the preserved matrices, not re-hunted from scratch.
- This tree is **not releasable** until every High reproduction is blocked in the unsafe direction, permanent regressions cover the neighbours of the three new rules, and a fresh independent review returns READY (Critical 0, High 0).

# NOT READY — Critical 0, High 4, Medium 0, Low 3